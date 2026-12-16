import dotenv from 'dotenv';
import nodemailer from 'nodemailer';
import { Resend } from 'resend';

dotenv.config();

export type EmailErrorCode =
  | 'EMAIL_PROVIDER_NOT_CONFIGURED'
  | 'EMAIL_PROVIDER_AUTH_FAILED'
  | 'EMAIL_SENDER_NOT_VERIFIED'
  | 'EMAIL_DELIVERY_FAILED';

export interface SendEmailResult {
  success: boolean;
  messageId?: string;
  provider: 'RESEND_API' | 'BREVO_API' | 'RESEND_SMTP' | 'CUSTOM_SMTP' | 'NONE';
  errorCode?: EmailErrorCode;
  error?: string;
  httpStatus?: number;
}

export interface EmailDeliveryConfigStatus {
  isConfigured: boolean;
  activeProvider: 'RESEND_API' | 'BREVO_API' | 'RESEND_SMTP' | 'CUSTOM_SMTP' | 'NONE';
  fromEmail: string;
  hasResendApiKey: boolean;
  hasBrevoApiKey: boolean;
  hasSmtpHost: boolean;
  notes: string[];
}

function isPlaceholderValue(val?: string | null): boolean {
  if (!val) return true;
  const trimmed = val.trim();
  if (!trimmed) return true;
  const lower = trimmed.toLowerCase();
  return (
    lower.includes('placeholder') ||
    lower.includes('your_resend_api_key') ||
    lower.includes('your_brevo_api_key') ||
    lower.includes('demo_key') ||
    lower === 'changeme'
  );
}

function classifyProviderError(rawMessage: string, statusCode?: number): {
  errorCode: EmailErrorCode;
  userMessage: string;
  httpStatus: number;
} {
  const msg = (rawMessage || '').toLowerCase();

  if (
    statusCode === 401 ||
    msg.includes('invalid api key') ||
    msg.includes('api key is invalid') ||
    msg.includes('unauthorized') ||
    msg.includes('missing api key') ||
    msg.includes('invalid login') ||
    msg.includes('535') ||
    msg.includes('authentication credentials invalid')
  ) {
    return {
      errorCode: 'EMAIL_PROVIDER_AUTH_FAILED',
      userMessage: 'Email delivery failed due to invalid email provider credentials. Please verify RESEND_API_KEY.',
      httpStatus: 502
    };
  }

  if (
    msg.includes('only send testing emails to your own email') ||
    msg.includes('verify a domain') ||
    msg.includes('domain is not verified') ||
    msg.includes('not verified') ||
    msg.includes('sender') ||
    msg.includes('validation_error')
  ) {
    return {
      errorCode: 'EMAIL_SENDER_NOT_VERIFIED',
      userMessage:
        'Email delivery was rejected because the sender email/domain is not verified with Resend. Verify your domain in Resend and set EMAIL_FROM to an address on that verified domain.',
      httpStatus: 502
    };
  }

  return {
    errorCode: 'EMAIL_DELIVERY_FAILED',
    userMessage: 'Unable to deliver the verification email right now. Please try again in a moment.',
    httpStatus: 502
  };
}

function escapeHtml(raw: string): string {
  return String(raw || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

class EmailService {
  private transporter: nodemailer.Transporter | null = null;
  private cachedSmtpSig = '';
  private resendClient: Resend | null = null;
  private cachedResendKey = '';

  public resolveFromEmail(): string {
    const candidates = [
      process.env.EMAIL_FROM,
      process.env.RESEND_FROM_EMAIL,
      process.env.BREVO_FROM_EMAIL,
      process.env.SMTP_FROM
    ];
    for (const candidate of candidates) {
      if (candidate && candidate.trim() && !candidate.toLowerCase().includes('yourdomain.com')) {
        return candidate.trim();
      }
    }
    return 'Hostel Ease <onboarding@resend.dev>';
  }

  /**
   * Diagnostic check of email service configuration (never exposes secrets)
   */
  public getConfigStatus(): EmailDeliveryConfigStatus {
    const resendKey = (process.env.RESEND_API_KEY || '').trim();
    const brevoKey = (process.env.BREVO_API_KEY || '').trim();
    const hasResend = !isPlaceholderValue(resendKey);
    const hasBrevo = !isPlaceholderValue(brevoKey);
    const hasSmtp = Boolean(
      process.env.SMTP_HOST?.trim() &&
      process.env.SMTP_USER?.trim() &&
      !isPlaceholderValue(process.env.SMTP_PASS)
    );
    const isResendSmtp =
      hasSmtp && (process.env.SMTP_HOST?.includes('resend.com') || process.env.SMTP_USER === 'resend');

    const fromEmail = this.resolveFromEmail();
    const brevoFrom = (process.env.BREVO_FROM_EMAIL || '').trim() || fromEmail;
    const resendIsSandbox = fromEmail.toLowerCase().includes('onboarding@resend.dev');

    let activeProvider: EmailDeliveryConfigStatus['activeProvider'] = 'NONE';
    if (hasBrevo && (!hasResend || resendIsSandbox)) activeProvider = 'BREVO_API';
    else if (hasResend) activeProvider = 'RESEND_API';
    else if (hasBrevo) activeProvider = 'BREVO_API';
    else if (isResendSmtp) activeProvider = 'RESEND_SMTP';
    else if (hasSmtp) activeProvider = 'CUSTOM_SMTP';

    const effectiveFrom = activeProvider === 'BREVO_API' ? brevoFrom : fromEmail;
    const notes: string[] = [];

    if (activeProvider === 'RESEND_API') {
      notes.push('Resend API is configured.');
      if (resendIsSandbox) {
        notes.push(
          'Sender is currently onboarding@resend.dev (Resend test mode only delivers to your own Resend account email). Set EMAIL_FROM to an address on a verified domain to email all users.'
        );
      }
    } else if (activeProvider === 'BREVO_API') {
      notes.push('Brevo transactional email API is active for all user inboxes.');
    } else if (activeProvider === 'RESEND_SMTP') {
      notes.push('Resend SMTP is configured (smtp.resend.com).');
    } else if (activeProvider === 'CUSTOM_SMTP') {
      notes.push(`Custom SMTP is configured (${process.env.SMTP_HOST}).`);
    } else {
      notes.push('No email provider credentials configured (RESEND_API_KEY / BREVO_API_KEY is empty).');
      notes.push('Set BREVO_API_KEY + BREVO_FROM_EMAIL (or RESEND_API_KEY + EMAIL_FROM) in .env and Netlify Environment Variables.');
    }

    return {
      isConfigured: activeProvider !== 'NONE',
      activeProvider,
      fromEmail: effectiveFrom,
      hasResendApiKey: hasResend,
      hasBrevoApiKey: hasBrevo,
      hasSmtpHost: hasSmtp,
      notes
    };
  }

  private getResendClient(): Resend | null {
    const key = (process.env.RESEND_API_KEY || '').trim();
    if (isPlaceholderValue(key)) {
      this.resendClient = null;
      this.cachedResendKey = '';
      return null;
    }
    if (!this.resendClient || this.cachedResendKey !== key) {
      this.resendClient = new Resend(key);
      this.cachedResendKey = key;
    }
    return this.resendClient;
  }

  private async getSmtpTransporter(): Promise<nodemailer.Transporter | null> {
    const host = (process.env.SMTP_HOST || '').trim();
    const user = (process.env.SMTP_USER || '').trim();
    const pass = (process.env.SMTP_PASS || '').trim();
    const port = parseInt(process.env.SMTP_PORT || '587', 10);
    const secure = process.env.SMTP_SECURE === 'true' || port === 465;

    if (!host || !user || isPlaceholderValue(pass)) {
      return null;
    }

    const sig = `${host}:${port}:${secure}:${user}:${pass.length}`;
    if (!this.transporter || this.cachedSmtpSig !== sig) {
      this.transporter = nodemailer.createTransport({
        host,
        port,
        secure,
        auth: { user, pass },
        tls: {
          rejectUnauthorized: process.env.NODE_ENV === 'production'
        }
      });
      this.cachedSmtpSig = sig;
    }
    return this.transporter;
  }

  private async sendViaBrevo(
    toEmail: string,
    toName: string,
    subject: string,
    html: string,
    text: string
  ): Promise<SendEmailResult | null> {
    const apiKey = (process.env.BREVO_API_KEY || '').trim();
    if (isPlaceholderValue(apiKey)) return null;

    const rawFrom =
      (process.env.BREVO_FROM_EMAIL || '').trim() ||
      this.resolveFromEmail();
    const match = rawFrom.match(/^(.*?)<([^>]+)>$/);
    const senderName = match ? match[1].trim().replace(/^"|"$/g, '') || 'Hostel Ease' : 'Hostel Ease';
    const senderEmail = match ? match[2].trim() : rawFrom.trim();

    const res = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'api-key': apiKey
      },
      body: JSON.stringify({
        sender: { name: senderName, email: senderEmail },
        to: [{ email: toEmail, name: toName }],
        subject,
        htmlContent: html,
        textContent: text
      })
    });

    if (!res.ok) {
      const errBody = await res.text().catch(() => '');
      const classified = classifyProviderError(errBody, res.status);
      return {
        success: false,
        provider: 'BREVO_API',
        errorCode: classified.errorCode,
        error: classified.userMessage,
        httpStatus: classified.httpStatus
      };
    }

    const data = (await res.json().catch(() => ({}))) as any;
    if (!data?.messageId) {
      return {
        success: false,
        provider: 'BREVO_API',
        errorCode: 'EMAIL_DELIVERY_FAILED',
        error: 'Email provider did not return a delivery confirmation ID.',
        httpStatus: 502
      };
    }

    return {
      success: true,
      messageId: String(data.messageId),
      provider: 'BREVO_API'
    };
  }

  private async dispatchEmail(
    toEmail: string,
    toName: string,
    subject: string,
    text: string,
    html: string,
    emailType: string
  ): Promise<SendEmailResult> {
    let lastFailure: SendEmailResult | null = null;
    const hasBrevo = !isPlaceholderValue(process.env.BREVO_API_KEY);
    const resendFrom = this.resolveFromEmail();
    const resendIsSandbox = resendFrom.toLowerCase().includes('onboarding@resend.dev');

    // If Brevo is configured and Resend is still in onboarding@resend.dev sandbox mode,
    // dispatch via Brevo FIRST so external user inboxes succeed immediately with zero wasted attempt.
    if (hasBrevo && resendIsSandbox) {
      try {
        const brevoRes = await this.sendViaBrevo(toEmail, toName, subject, html, text);
        if (brevoRes?.success) {
          console.log(`[EmailService] Brevo accepted ${emailType} (messageId: ${brevoRes.messageId})`);
          return brevoRes;
        }
        if (brevoRes) {
          lastFailure = brevoRes;
        }
      } catch (err: any) {
        const classified = classifyProviderError(err?.message || '');
        console.error(`[EmailService] Brevo request failed for ${emailType}:`, (err?.message || 'Unknown error').slice(0, 180));
        lastFailure = {
          success: false,
          provider: 'BREVO_API',
          errorCode: classified.errorCode,
          error: classified.userMessage,
          httpStatus: classified.httpStatus
        };
      }
    }

    // 1. Official Resend API (Primary when custom verified domain is set, or fallback)
    const resend = this.getResendClient();
    if (resend && !(hasBrevo && resendIsSandbox && lastFailure)) {
      try {
        const from = this.resolveFromEmail();
        const { data, error } = await resend.emails.send({
          from,
          to: [toEmail],
          subject,
          text,
          html
        });

        if (error) {
          const classified = classifyProviderError(error.message || '', (error as any).statusCode);
          console.error(
            `[EmailService] Resend rejected ${emailType} (${classified.errorCode}): ${(error.message || 'Unknown error').slice(0, 180)}`
          );
          lastFailure = {
            success: false,
            provider: 'RESEND_API',
            errorCode: classified.errorCode,
            error: classified.userMessage,
            httpStatus: classified.httpStatus
          };
        } else if (!data?.id) {
          lastFailure = {
            success: false,
            provider: 'RESEND_API',
            errorCode: 'EMAIL_DELIVERY_FAILED',
            error: 'Resend did not return a message ID. Email delivery could not be confirmed.',
            httpStatus: 502
          };
        } else {
          console.log(`[EmailService] Resend accepted ${emailType} (messageId: ${data.id})`);
          return {
            success: true,
            messageId: data.id,
            provider: 'RESEND_API'
          };
        }
      } catch (err: any) {
        const classified = classifyProviderError(err?.message || '');
        console.error(`[EmailService] Resend request failed for ${emailType}:`, (err?.message || 'Unknown error').slice(0, 180));
        lastFailure = {
          success: false,
          provider: 'RESEND_API',
          errorCode: classified.errorCode,
          error: classified.userMessage,
          httpStatus: classified.httpStatus
        };
      }
    }

    // 2. Brevo API (Secondary fallback if not already attempted first)
    if (hasBrevo && !resendIsSandbox) {
      try {
        const brevoRes = await this.sendViaBrevo(toEmail, toName, subject, html, text);
        if (brevoRes?.success) {
          console.log(`[EmailService] Brevo accepted ${emailType} (messageId: ${brevoRes.messageId})`);
          return brevoRes;
        }
        if (brevoRes) {
          lastFailure = brevoRes;
        }
      } catch (err: any) {
        const classified = classifyProviderError(err?.message || '');
        console.error(`[EmailService] Brevo request failed for ${emailType}:`, (err?.message || 'Unknown error').slice(0, 180));
        lastFailure = {
          success: false,
          provider: 'BREVO_API',
          errorCode: classified.errorCode,
          error: classified.userMessage,
          httpStatus: classified.httpStatus
        };
      }
    }

    // 3. SMTP (Fallback if explicitly configured)
    const transporter = await this.getSmtpTransporter();
    if (transporter) {
      try {
        const from = this.resolveFromEmail();
        const info = await transporter.sendMail({
          from,
          to: toEmail,
          subject,
          text,
          html
        });
        const provider = process.env.SMTP_HOST?.includes('resend.com') ? 'RESEND_SMTP' : 'CUSTOM_SMTP';
        console.log(`[EmailService] SMTP accepted ${emailType} (messageId: ${info.messageId})`);
        return {
          success: true,
          messageId: info.messageId,
          provider
        };
      } catch (err: any) {
        const classified = classifyProviderError(err?.message || '');
        console.error(`[EmailService] SMTP failed for ${emailType}:`, (err?.message || 'Unknown error').slice(0, 180));
        lastFailure = {
          success: false,
          provider: process.env.SMTP_HOST?.includes('resend.com') ? 'RESEND_SMTP' : 'CUSTOM_SMTP',
          errorCode: classified.errorCode,
          error: classified.userMessage,
          httpStatus: classified.httpStatus
        };
      }
    }

    // 4. NEVER report fake success and NEVER log OTP codes or secrets
    if (lastFailure) {
      return lastFailure;
    }

    console.error(`[EmailService] Cannot send ${emailType}: no email provider configured (set RESEND_API_KEY and EMAIL_FROM).`);
    return {
      success: false,
      provider: 'NONE',
      errorCode: 'EMAIL_PROVIDER_NOT_CONFIGURED',
      error:
        'Email delivery service is not configured yet. Please set RESEND_API_KEY and EMAIL_FROM on the server before requesting verification codes.',
      httpStatus: 503
    };
  }

  /**
   * Send 6-digit Email Verification OTP to new Student or Agent (expires in 5 minutes)
   */
  async sendVerificationOTP(email: string, otp: string, fullName: string): Promise<SendEmailResult> {
    const cleanEmail = email.trim().toLowerCase();
    const cleanName = fullName.trim() || 'Student / Agent';
    const safeName = escapeHtml(cleanName);

    const subject = `${otp} is your Hostel Ease verification code`;
    const text = `Hello ${cleanName},\n\nYour Hostel Ease email verification code is: ${otp}\n\nThis 6-digit code expires in 5 minutes and can only be used once.\nDo not share this code with anyone.\n\nHostel Ease • LAUTECH, Ogbomoso`;
    const html = `
      <!DOCTYPE html>
      <html>
      <head>
        <meta charset="utf-8">
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
        <title>Verify Your Hostel Ease Account</title>
        <style>
          body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; background-color: #0f172a; margin: 0; padding: 24px; color: #f8fafc; }
          .container { max-width: 520px; margin: 0 auto; background: #1e293b; border-radius: 24px; padding: 36px 28px; border: 1px solid #334155; box-shadow: 0 20px 25px -5px rgba(0, 0, 0, 0.5); }
          .badge { display: inline-block; background: rgba(16, 185, 129, 0.15); color: #34d399; font-size: 11px; font-weight: 800; padding: 6px 14px; border-radius: 9999px; text-transform: uppercase; letter-spacing: 0.05em; border: 1px solid rgba(16, 185, 129, 0.3); }
          h1 { font-size: 22px; font-weight: 900; margin: 20px 0 8px 0; color: #ffffff; }
          p { font-size: 14px; line-height: 1.6; color: #94a3b8; margin: 8px 0; }
          .otp-box { background: #0f172a; border: 2px dashed #10b981; border-radius: 16px; padding: 24px; text-align: center; margin: 28px 0; }
          .otp-code { font-family: 'Courier New', Courier, monospace; font-size: 38px; font-weight: 900; letter-spacing: 8px; color: #10b981; margin: 0; }
          .otp-note { font-size: 12px; color: #64748b; margin-top: 8px; }
          .footer { border-top: 1px solid #334155; margin-top: 32px; padding-top: 20px; font-size: 11px; color: #64748b; text-align: center; }
        </style>
      </head>
      <body>
        <div class="container">
          <div style="text-align: center; margin-bottom: 16px;">
            <span class="badge">Hostel Ease • LAUTECH Ogbomoso</span>
          </div>
          <h1>Verify Your Email Address</h1>
          <p>Hello <strong>${safeName}</strong>,</p>
          <p>Thank you for signing up on Hostel Ease — the trusted student accommodation platform for LAUTECH, Ogbomoso.</p>
          <p>Enter the 6-digit verification code below to confirm your email and activate your account:</p>
          
          <div class="otp-box">
            <div class="otp-code">${otp}</div>
            <div class="otp-note">Code expires in <strong>5 minutes</strong> and can only be used once. Do not share this code with anyone.</div>
          </div>

          <p style="font-size: 12px; color: #64748b;">If you did not initiate this registration, you can safely ignore this email.</p>
          
          <div class="footer">
            Hostel Ease Platform • Under G, Stadium, Adenike, General, &amp; Ogbomoso Campus Areas<br/>
            © ${new Date().getFullYear()} Hostel Ease. All rights reserved.
          </div>
        </div>
      </body>
      </html>
    `;

    return this.dispatchEmail(cleanEmail, cleanName, subject, text, html, 'Verification OTP');
  }

  /**
   * Send 6-digit Password Recovery OTP to registered user (expires in 5 minutes)
   */
  async sendPasswordResetEmail(email: string, _resetToken: string, fullName: string, resetCode?: string): Promise<SendEmailResult> {
    const cleanEmail = email.trim().toLowerCase();
    const cleanName = fullName.trim() || 'User';
    const safeName = escapeHtml(cleanName);
    const otpCode = resetCode || '';

    const subject = otpCode
      ? `${otpCode} is your Hostel Ease password reset code`
      : 'Reset Your Hostel Ease Password';
    const text = `Hello ${cleanName},\n\nWe received a request to reset the password for your Hostel Ease account (${cleanEmail}).\n\nYour 6-digit password reset verification code is: ${otpCode}\n\nThis code expires in 5 minutes and can only be used once.\nIf you did not request a password reset, your account is safe and you can ignore this email.\n\nHostel Ease Security Team • LAUTECH, Ogbomoso`;
    const html = `
      <!DOCTYPE html>
      <html>
      <head>
        <meta charset="utf-8">
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
        <title>Reset Your Hostel Ease Password</title>
        <style>
          body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; background-color: #0f172a; margin: 0; padding: 24px; color: #f8fafc; }
          .container { max-width: 520px; margin: 0 auto; background: #1e293b; border-radius: 24px; padding: 36px 28px; border: 1px solid #334155; box-shadow: 0 20px 25px -5px rgba(0, 0, 0, 0.5); }
          .badge { display: inline-block; background: rgba(245, 158, 11, 0.15); color: #fbbf24; font-size: 11px; font-weight: 800; padding: 6px 14px; border-radius: 9999px; text-transform: uppercase; letter-spacing: 0.05em; border: 1px solid rgba(245, 158, 11, 0.3); }
          h1 { font-size: 22px; font-weight: 900; margin: 20px 0 8px 0; color: #ffffff; }
          p { font-size: 14px; line-height: 1.6; color: #94a3b8; margin: 8px 0; }
          .otp-box { background: #0f172a; border: 2px dashed #10b981; border-radius: 16px; padding: 24px; text-align: center; margin: 28px 0; }
          .otp-code { font-family: 'Courier New', Courier, monospace; font-size: 38px; font-weight: 900; letter-spacing: 8px; color: #10b981; margin: 0; }
          .otp-note { font-size: 12px; color: #64748b; margin-top: 8px; }
          .footer { border-top: 1px solid #334155; margin-top: 32px; padding-top: 20px; font-size: 11px; color: #64748b; text-align: center; }
        </style>
      </head>
      <body>
        <div class="container">
          <div style="text-align: center; margin-bottom: 16px;">
            <span class="badge">Password Recovery • Hostel Ease</span>
          </div>
          <h1>Reset Your Password</h1>
          <p>Hello <strong>${safeName}</strong>,</p>
          <p>We received a request to reset the password for your Hostel Ease account (<strong>${escapeHtml(cleanEmail)}</strong>).</p>
          <p>Enter the 6-digit verification code below on the Hostel Ease password recovery screen:</p>
          
          <div class="otp-box">
            <div class="otp-code">${otpCode}</div>
            <div class="otp-note">Code expires in <strong>5 minutes</strong> and can only be used once. Do not share this code with anyone.</div>
          </div>

          <p style="font-size: 12px; color: #64748b;">If you did not request this password reset, your account remains secure and no changes have been made.</p>
          
          <div class="footer">
            Hostel Ease Security Team • LAUTECH, Ogbomoso<br/>
            © ${new Date().getFullYear()} Hostel Ease. All rights reserved.
          </div>
        </div>
      </body>
      </html>
    `;

    return this.dispatchEmail(cleanEmail, cleanName, subject, text, html, 'Password Reset OTP');
  }
}

export const emailService = new EmailService();
