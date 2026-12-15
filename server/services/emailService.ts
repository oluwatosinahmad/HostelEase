import nodemailer from 'nodemailer';
import { Resend } from 'resend';

interface SendEmailResult {
  success: boolean;
  messageId?: string;
  previewUrl?: string | false;
  provider: 'RESEND_API' | 'BREVO_API' | 'RESEND_SMTP' | 'CUSTOM_SMTP' | 'DEVELOPMENT_FALLBACK';
  error?: string;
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

class EmailService {
  private transporter: nodemailer.Transporter | null = null;
  private resendClient: Resend | null = null;

  /**
   * Diagnostic check of email service configuration (never exposes secrets)
   */
  public getConfigStatus(): EmailDeliveryConfigStatus {
    const hasResend = Boolean(process.env.RESEND_API_KEY && !process.env.RESEND_API_KEY.includes('placeholder'));
    const hasBrevo = Boolean(process.env.BREVO_API_KEY && !process.env.BREVO_API_KEY.includes('placeholder'));
    const hasSmtp = Boolean(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS);
    const isResendSmtp = hasSmtp && (process.env.SMTP_HOST?.includes('resend.com') || process.env.SMTP_USER === 'resend');

    let activeProvider: EmailDeliveryConfigStatus['activeProvider'] = 'NONE';
    if (hasResend) activeProvider = 'RESEND_API';
    else if (hasBrevo) activeProvider = 'BREVO_API';
    else if (isResendSmtp) activeProvider = 'RESEND_SMTP';
    else if (hasSmtp) activeProvider = 'CUSTOM_SMTP';

    const fromEmail =
      process.env.RESEND_FROM_EMAIL ||
      process.env.BREVO_FROM_EMAIL ||
      process.env.SMTP_FROM ||
      'Hostel Ease <onboarding@resend.dev>';
    const notes: string[] = [];

    if (activeProvider === 'RESEND_API') {
      notes.push('Direct Resend API is active. Real emails will be delivered via Resend.');
    } else if (activeProvider === 'BREVO_API') {
      notes.push('Direct Brevo API is active. Real emails will be delivered via Brevo.');
    } else if (activeProvider === 'RESEND_SMTP') {
      notes.push('Resend SMTP is active (smtp.resend.com).');
    } else if (activeProvider === 'CUSTOM_SMTP') {
      notes.push(`Custom SMTP is active (${process.env.SMTP_HOST}).`);
    } else {
      notes.push('No real email credentials found in .env (missing RESEND_API_KEY, BREVO_API_KEY, or SMTP credentials).');
      notes.push('To send real emails to inboxes, add RESEND_API_KEY or BREVO_API_KEY in .env.');
    }

    return {
      isConfigured: activeProvider !== 'NONE',
      activeProvider,
      fromEmail,
      hasResendApiKey: hasResend,
      hasBrevoApiKey: hasBrevo,
      hasSmtpHost: hasSmtp,
      notes
    };
  }

  private getResendClient(): Resend | null {
    const key = process.env.RESEND_API_KEY;
    if (key && !key.includes('placeholder')) {
      if (!this.resendClient) {
        this.resendClient = new Resend(key);
      }
      return this.resendClient;
    }
    return null;
  }

  private async getSmtpTransporter(): Promise<nodemailer.Transporter | null> {
    if (this.transporter) return this.transporter;

    const host = process.env.SMTP_HOST;
    const user = process.env.SMTP_USER;
    const pass = process.env.SMTP_PASS;
    const port = parseInt(process.env.SMTP_PORT || '587', 10);
    const secure = process.env.SMTP_SECURE === 'true' || port === 465;

    if (host && user && pass) {
      this.transporter = nodemailer.createTransport({
        host,
        port,
        secure,
        auth: { user, pass },
        tls: {
          rejectUnauthorized: process.env.NODE_ENV === 'production'
        }
      });
      return this.transporter;
    }

    return null;
  }

  private async sendViaBrevo(
    toEmail: string,
    toName: string,
    subject: string,
    html: string,
    text: string
  ): Promise<SendEmailResult | null> {
    const apiKey = process.env.BREVO_API_KEY;
    if (!apiKey || apiKey.includes('placeholder')) return null;

    const rawFrom = process.env.BREVO_FROM_EMAIL || process.env.RESEND_FROM_EMAIL || 'no-reply@hostelease.ng';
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
      throw new Error(`Brevo API error (${res.status}): ${errBody.slice(0, 200)}`);
    }

    const data = (await res.json().catch(() => ({}))) as any;
    return {
      success: true,
      messageId: data?.messageId || `brevo-${Date.now()}`,
      provider: 'BREVO_API'
    };
  }

  private async dispatchEmail(
    toEmail: string,
    toName: string,
    subject: string,
    text: string,
    html: string,
    devLabel: string,
    devOtp?: string
  ): Promise<SendEmailResult> {
    // 1. Resend API
    const resend = this.getResendClient();
    if (resend) {
      try {
        const from = process.env.RESEND_FROM_EMAIL || 'Hostel Ease <onboarding@resend.dev>';
        const { data, error } = await resend.emails.send({
          from,
          to: [toEmail],
          subject,
          text,
          html
        });
        if (error) {
          throw new Error(`Resend API Error: ${error.message}`);
        }
        console.log(`📬 [Resend] ${devLabel} delivered to ${toEmail} (ID: ${data?.id})`);
        return {
          success: true,
          messageId: data?.id,
          provider: 'RESEND_API'
        };
      } catch (err: any) {
        console.error(`❌ [EmailService] Resend API failed for ${toEmail}:`, err?.message || 'Unknown error');
      }
    }

    // 2. Brevo API
    if (process.env.BREVO_API_KEY && !process.env.BREVO_API_KEY.includes('placeholder')) {
      try {
        const brevoRes = await this.sendViaBrevo(toEmail, toName, subject, html, text);
        if (brevoRes) {
          console.log(`📬 [Brevo] ${devLabel} delivered to ${toEmail} (ID: ${brevoRes.messageId})`);
          return brevoRes;
        }
      } catch (err: any) {
        console.error(`❌ [EmailService] Brevo API failed for ${toEmail}:`, err?.message || 'Unknown error');
      }
    }

    // 3. SMTP (Resend SMTP or custom SMTP)
    const transporter = await this.getSmtpTransporter();
    if (transporter) {
      try {
        const from = process.env.SMTP_FROM || process.env.RESEND_FROM_EMAIL || '"Hostel Ease" <no-reply@hostelease.ng>';
        const info = await transporter.sendMail({
          from,
          to: toEmail,
          subject,
          text,
          html
        });
        console.log(`📬 [SMTP] ${devLabel} delivered to ${toEmail} (ID: ${info.messageId})`);
        return {
          success: true,
          messageId: info.messageId,
          provider: process.env.SMTP_HOST?.includes('resend.com') ? 'RESEND_SMTP' : 'CUSTOM_SMTP'
        };
      } catch (err: any) {
        console.error(`❌ [EmailService] SMTP delivery failed for ${toEmail}:`, err?.message || 'Unknown error');
        throw new Error(`Email delivery failed: ${err?.message || 'SMTP error'}`);
      }
    }

    // 4. Local development fallback ONLY (never print OTP codes in production logs)
    if (process.env.NODE_ENV !== 'production') {
      console.warn(`⚠️ [EmailService] No RESEND_API_KEY/BREVO_API_KEY/SMTP configured in .env.`);
      console.log(`📬 [DEV EMAIL] ${devLabel} for ${toEmail}${devOtp ? ` | OTP: ${devOtp}` : ''}`);
    } else {
      console.error(`❌ [EmailService] Email provider not configured in production for ${devLabel}.`);
    }

    return {
      success: true,
      messageId: `dev-${Date.now()}`,
      provider: 'DEVELOPMENT_FALLBACK'
    };
  }

  /**
   * Send 6-digit Email Verification OTP to new Student or Agent (expires in 5 minutes)
   */
  async sendVerificationOTP(email: string, otp: string, fullName: string): Promise<SendEmailResult> {
    const cleanEmail = email.trim().toLowerCase();
    const cleanName = fullName.trim() || 'Student / Agent';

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
          <p>Hello <strong>${cleanName}</strong>,</p>
          <p>Thank you for signing up on Hostel Ease — the trusted student accommodation platform for LAUTECH, Ogbomoso.</p>
          <p>Enter the 6-digit verification code below to confirm your email and activate your account:</p>
          
          <div class="otp-box">
            <div class="otp-code">${otp}</div>
            <div class="otp-note">Code expires in <strong>5 minutes</strong> and can only be used once. Do not share this code with anyone.</div>
          </div>

          <p style="font-size: 12px; color: #64748b;">If you did not initiate this registration, you can safely ignore this email.</p>
          
          <div class="footer">
            Hostel Ease Platform • Under G, Stadium, Adenike, General, & Ogbomoso Campus Areas<br/>
            © ${new Date().getFullYear()} Hostel Ease. All rights reserved.
          </div>
        </div>
      </body>
      </html>
    `;

    return this.dispatchEmail(cleanEmail, cleanName, subject, text, html, 'Verification OTP', otp);
  }

  /**
   * Send 6-digit Password Recovery OTP to registered user (expires in 5 minutes)
   */
  async sendPasswordResetEmail(email: string, resetToken: string, fullName: string, resetCode?: string): Promise<SendEmailResult> {
    const cleanEmail = email.trim().toLowerCase();
    const cleanName = fullName.trim() || 'User';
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
          <p>Hello <strong>${cleanName}</strong>,</p>
          <p>We received a request to reset the password for your Hostel Ease account (<strong>${cleanEmail}</strong>).</p>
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

    return this.dispatchEmail(cleanEmail, cleanName, subject, text, html, 'Password Reset OTP', otpCode);
  }
}

export const emailService = new EmailService();
export default emailService;
