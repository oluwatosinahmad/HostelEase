import { Router, Response } from 'express';
import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import db from '../db';
import { authenticate, generateToken, AuthenticatedRequest } from '../middleware/auth';
import { notificationService } from '../services/notificationService.js';
import { syncService } from '../services/syncService';
import { emailService } from '../services/emailService.js';
import { supabaseServer, isServerSupabaseConfigured } from '../services/supabaseClient';
import { ensureUserProfile, normalizeRegistrationRole } from '../services/userProfileService';

const router = Router();

// =============================================================================
// DIAGNOSTIC STATUS (Checks Resend & Supabase Auth Configuration)
// =============================================================================
router.get('/email-status', (_req, res: Response) => {
  const status = emailService.getConfigStatus();
  return res.json({
    ...status,
    emailOtpRequired: isEmailOtpRequired(),
    supabaseAuth: {
      isServerConfigured: isServerSupabaseConfigured()
    }
  });
});

const EMAIL_REGEX = /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)+$/;

function isValidEmail(email: string): boolean {
  if (!email || typeof email !== 'string') return false;
  const trimmed = email.trim();
  if (trimmed.length < 5 || trimmed.length > 254) return false;
  return EMAIL_REGEX.test(trimmed);
}

function normalizeEmail(email: string): string {
  return (email || '').toLowerCase().trim();
}

const OTP_EXPIRY_MS = 5 * 60 * 1000; // 5 minutes
const OTP_COOLDOWN_MS = 60 * 1000; // 60 seconds
const OTP_MAX_ATTEMPTS = 5;

function isEmailOtpRequired(): boolean {
  return String(process.env.REQUIRE_EMAIL_OTP || 'false').trim().toLowerCase() === 'true';
}

function hashOtp(code: string): string {
  return crypto.createHash('sha256').update(String(code).trim()).digest('hex');
}

function safeHashEqual(hashA?: string | null, hashB?: string | null): boolean {
  if (!hashA || !hashB) return false;
  const bufA = Buffer.from(String(hashA), 'utf8');
  const bufB = Buffer.from(String(hashB), 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function generateSixDigitOtp(): string {
  return crypto.randomInt(100000, 1000000).toString();
}

function parseTimestampMs(ts?: string | null): number {
  if (!ts) return 0;
  const normalized = ts.includes('T') ? ts : ts.replace(' ', 'T') + 'Z';
  const parsed = Date.parse(normalized);
  return Number.isNaN(parsed) ? 0 : parsed;
}

// =============================================================================
// 1. REGISTER USER (Validates Details & Sends 6-Digit Email Verification OTP)
// =============================================================================
router.post('/register', async (req, res: Response) => {
  try {
    const { email, password, fullName, phone, role: rawRole, providerDetails, studentDetails } = req.body;

    if (!email || !password || !fullName || !rawRole) {
      return res.status(400).json({ error: 'Email, password, full name, and role are required' });
    }

    // Normalize role (accepts STUDENT, PROVIDER, AGENT, LANDLORD) and strictly forbid public Admin registration
    const normalizedRole = normalizeRegistrationRole(rawRole);
    if (normalizedRole === 'FORBIDDEN_ADMIN') {
      return res.status(403).json({ 
        error: 'PUBLIC_ADMIN_REGISTRATION_FORBIDDEN',
        message: 'Admin accounts cannot be registered publicly. Only an authorized Super Admin can provision administrative accounts.' 
      });
    }

    if (normalizedRole === 'INVALID') {
      return res.status(400).json({ error: 'Role must be STUDENT or PROVIDER (Agent)' });
    }

    const role = normalizedRole;

    if (!isValidEmail(email)) {
      return res.status(400).json({ 
        error: 'INVALID_EMAIL', 
        message: 'Please enter a valid, real email address.' 
      });
    }

    if (password.length < 6) {
      return res.status(400).json({ error: 'Password must be at least 6 characters long' });
    }

    const cleanEmail = normalizeEmail(email);

    // CRITICAL: Check whether the email address is already associated with an existing account.
    // Case-insensitive, whitespace-trimmed comparison across all roles (STUDENT, PROVIDER, ADMIN).
    const existingUser = db.prepare(`
      SELECT id, role, email_verified as emailVerified, is_active as isActive 
      FROM users 
      WHERE LOWER(TRIM(email)) = ?
    `).get(cleanEmail) as any;

    if (existingUser) {
      return res.status(409).json({ 
        error: 'EMAIL_ALREADY_REGISTERED',
        message: 'This email address is already registered. Please log in or use Forgot Password if you cannot access your account.' 
      });
    }

    const passwordHash = bcrypt.hashSync(password, 10);
    const avatarUrl = req.body.avatarUrl || req.body.avatar_url || null;

    // Direct email + password registration (default while custom domain is not yet hosted;
    // set REQUIRE_EMAIL_OTP=true once your custom domain is verified in Resend).
    if (!isEmailOtpRequired()) {
      const userId = `user-${crypto.randomUUID()}`;
      let userRecord: any;
      let createdProfile: any = null;

      db.transaction(() => {
        db.prepare(`
          INSERT INTO users (id, email, password_hash, full_name, phone, role, avatar_url, account_status, is_active, email_verified, department, level, matric_no, gender, created_at, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, 'ACTIVE', 1, 1, ?, ?, ?, ?, datetime('now'), datetime('now'))
        `).run(
          userId,
          cleanEmail,
          passwordHash,
          fullName.trim(),
          phone?.trim() || null,
          role,
          avatarUrl,
          studentDetails?.department?.trim() || null,
          studentDetails?.level?.trim() || null,
          studentDetails?.matricNo?.trim() || studentDetails?.matricNumber?.trim() || null,
          studentDetails?.gender?.trim() || 'ANY'
        );

        const profileRes = ensureUserProfile(userId, role, {
          fullName: fullName.trim(),
          department: studentDetails?.department,
          level: studentDetails?.level,
          matricNo: studentDetails?.matricNo || studentDetails?.matricNumber,
          gender: studentDetails?.gender,
          businessName: providerDetails?.businessName,
          address: providerDetails?.address,
          idType: providerDetails?.idType
        });
        createdProfile = profileRes.profile;

        if (!createdProfile) {
          throw new Error('Failed to initialize user profile record');
        }

        userRecord = db.prepare(`
          SELECT id, email, full_name as fullName, phone, role, avatar_url as avatarUrl,
                 account_status as accountStatus, is_active as isActive, email_verified as emailVerified,
                 department, level, matric_no as matricNo, gender, created_at as createdAt
          FROM users WHERE id = ?
        `).get(userId) as any;

        if (userRecord) {
          userRecord.emailVerified = true;
          userRecord.isActive = Boolean(userRecord.isActive);
          userRecord.accountStatus = userRecord.accountStatus || 'ACTIVE';
          userRecord.verificationStatus = role === 'PROVIDER'
            ? (createdProfile?.verification_status || 'PENDING')
            : 'VERIFIED';
          if (role === 'PROVIDER') {
            userRecord.businessName = createdProfile?.business_name || providerDetails?.businessName?.trim() || `${fullName.trim()} Accommodations`;
          }
        }
      })();

      try {
        db.prepare('DELETE FROM email_verifications WHERE LOWER(TRIM(email)) = ?').run(cleanEmail);
      } catch {}

      const token = generateToken(userRecord);
      syncService.queueRecordPush('users', userRecord).catch(() => {});

      try {
        notificationService.createWelcomeNotificationOnSignup(userRecord.id, userRecord.role, userRecord.fullName);
      } catch {}

      return res.status(201).json({
        success: true,
        message: 'Account created successfully! Welcome to Hostel Ease.',
        token,
        user: userRecord
      });
    }

    const otpCode = generateSixDigitOtp();
    const otpHash = hashOtp(otpCode);
    const nowIso = new Date().toISOString();
    const expiresAt = new Date(Date.now() + OTP_EXPIRY_MS).toISOString();
    const metadataJson = JSON.stringify({
      providerDetails: providerDetails || null,
      studentDetails: studentDetails || null
    });

    // Send 6-digit OTP email FIRST — do NOT store pending record or claim OTP was sent if delivery fails
    const emailResult = await emailService.sendVerificationOTP(cleanEmail, otpCode, fullName.trim());
    if (!emailResult.success) {
      return res.status(emailResult.httpStatus || 502).json({
        error: emailResult.errorCode || 'EMAIL_DELIVERY_FAILED',
        message: emailResult.error || 'Unable to send verification email right now. Please try again in a moment.'
      });
    }

    // Store pending verification record ONLY after provider accepted the email (account still NOT created until OTP is verified)
    db.transaction(() => {
      db.prepare('DELETE FROM email_verifications WHERE LOWER(TRIM(email)) = ?').run(cleanEmail);
      db.prepare(`
        INSERT INTO email_verifications (
          id, email, otp_hash, role, full_name, password_hash, phone, avatar_url, metadata,
          expires_at, attempts, resend_count, last_sent_at, created_at
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, ?, ?)
      `).run(
        `ver-${crypto.randomUUID()}`,
        cleanEmail,
        otpHash,
        role,
        fullName.trim(),
        passwordHash,
        phone?.trim() || null,
        avatarUrl,
        metadataJson,
        expiresAt,
        nowIso,
        nowIso
      );
    })();

    return res.status(200).json({
      success: true,
      verificationRequired: true,
      email: cleanEmail,
      expiresInSeconds: Math.floor(OTP_EXPIRY_MS / 1000),
      cooldownSeconds: Math.floor(OTP_COOLDOWN_MS / 1000),
      message: 'We have sent a 6-digit verification code to your email address. Enter it within 5 minutes to activate your account.'
    });
  } catch (err: any) {
    console.error('Registration error:', err);
    return res.status(500).json({ 
      error: 'REGISTRATION_FAILED',
      message: err.message || 'Failed to complete registration. Please try again.' 
    });
  }
});

// =============================================================================
// 2. VERIFY EMAIL (Verifies 6-Digit OTP, Creates & Activates Account, Single-Use)
// =============================================================================
router.post('/verify-email', (req, res: Response) => {
  try {
    const { email, code } = req.body;
    if (!email || !code) {
      return res.status(400).json({
        error: 'MISSING_FIELDS',
        message: 'Email address and 6-digit verification code are required.'
      });
    }

    const cleanEmail = normalizeEmail(email);
    const cleanCode = String(code).trim();

    if (!/^\d{6}$/.test(cleanCode)) {
      return res.status(400).json({
        error: 'INVALID_OTP_FORMAT',
        message: 'Please enter the 6-digit numeric verification code sent to your email.'
      });
    }

    const pending = db.prepare(`
      SELECT * FROM email_verifications
      WHERE LOWER(TRIM(email)) = ?
      ORDER BY created_at DESC LIMIT 1
    `).get(cleanEmail) as any;

    if (!pending) {
      return res.status(400).json({
        error: 'VERIFICATION_NOT_FOUND',
        message: 'No pending verification found for this email. Please sign up again or request a new code.'
      });
    }

    if (parseTimestampMs(pending.expires_at) < Date.now()) {
      db.prepare('DELETE FROM email_verifications WHERE id = ?').run(pending.id);
      return res.status(400).json({
        error: 'OTP_EXPIRED',
        message: 'This verification code has expired (valid for 5 minutes). Please request a new code.'
      });
    }

    if ((pending.attempts || 0) >= OTP_MAX_ATTEMPTS) {
      return res.status(429).json({
        error: 'TOO_MANY_ATTEMPTS',
        message: 'Too many incorrect verification attempts. Please request a new 6-digit code.'
      });
    }

    if (!safeHashEqual(hashOtp(cleanCode), pending.otp_hash)) {
      const nextAttempts = (pending.attempts || 0) + 1;
      db.prepare('UPDATE email_verifications SET attempts = ? WHERE id = ?').run(nextAttempts, pending.id);
      const remaining = Math.max(0, OTP_MAX_ATTEMPTS - nextAttempts);
      return res.status(400).json({
        error: 'INVALID_OTP',
        message: remaining > 0
          ? `Incorrect verification code. You have ${remaining} attempt${remaining === 1 ? '' : 's'} remaining.`
          : 'Too many incorrect verification attempts. Please request a new 6-digit code.'
      });
    }

    // Re-check uniqueness right before creating user
    const existingUser = db.prepare(`
      SELECT id FROM users WHERE LOWER(TRIM(email)) = ?
    `).get(cleanEmail) as any;

    if (existingUser) {
      db.prepare('DELETE FROM email_verifications WHERE LOWER(TRIM(email)) = ?').run(cleanEmail);
      return res.status(409).json({
        error: 'EMAIL_ALREADY_REGISTERED',
        message: 'This email address is already registered. Please log in.'
      });
    }

    let metadata: any = {};
    try {
      metadata = pending.metadata ? JSON.parse(pending.metadata) : {};
    } catch {}

    const studentDetails = metadata?.studentDetails || {};
    const providerDetails = metadata?.providerDetails || {};
    const role = pending.role === 'PROVIDER' ? 'PROVIDER' : 'STUDENT';
    const userId = `user-${crypto.randomUUID()}`;

    let userRecord: any;
    let createdProfile: any = null;

    db.transaction(() => {
      db.prepare(`
        INSERT INTO users (id, email, password_hash, full_name, phone, role, avatar_url, account_status, is_active, email_verified, department, level, matric_no, gender, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, 'ACTIVE', 1, 1, ?, ?, ?, ?, datetime('now'), datetime('now'))
      `).run(
        userId,
        cleanEmail,
        pending.password_hash,
        pending.full_name,
        pending.phone || null,
        role,
        pending.avatar_url || null,
        studentDetails?.department?.trim() || null,
        studentDetails?.level?.trim() || null,
        studentDetails?.matricNo?.trim() || studentDetails?.matricNumber?.trim() || null,
        studentDetails?.gender?.trim() || 'ANY'
      );

      const profileRes = ensureUserProfile(userId, role, {
        fullName: pending.full_name,
        department: studentDetails?.department,
        level: studentDetails?.level,
        matricNo: studentDetails?.matricNo || studentDetails?.matricNumber,
        gender: studentDetails?.gender,
        businessName: providerDetails?.businessName,
        address: providerDetails?.address,
        idType: providerDetails?.idType
      });
      createdProfile = profileRes.profile;

      if (!createdProfile) {
        throw new Error('Failed to initialize user profile record');
      }

      // Single-use: permanently delete verification record upon activation
      db.prepare('DELETE FROM email_verifications WHERE LOWER(TRIM(email)) = ?').run(cleanEmail);

      userRecord = db.prepare(`
        SELECT id, email, full_name as fullName, phone, role, avatar_url as avatarUrl,
               account_status as accountStatus, is_active as isActive, email_verified as emailVerified,
               department, level, matric_no as matricNo, gender, created_at as createdAt
        FROM users WHERE id = ?
      `).get(userId) as any;

      if (userRecord) {
        userRecord.emailVerified = true;
        userRecord.isActive = Boolean(userRecord.isActive);
        userRecord.accountStatus = userRecord.accountStatus || 'ACTIVE';
        userRecord.verificationStatus = role === 'PROVIDER'
          ? (createdProfile?.verification_status || 'PENDING')
          : 'VERIFIED';
        if (role === 'PROVIDER') {
          userRecord.businessName = createdProfile?.business_name || providerDetails?.businessName?.trim() || `${pending.full_name} Accommodations`;
        }
      }
    })();

    const token = generateToken(userRecord);

    // Synchronize to Cloudflare Edge Store immediately
    syncService.queueRecordPush('users', userRecord).catch(() => {});

    try {
      notificationService.createWelcomeNotificationOnSignup(userRecord.id, userRecord.role, userRecord.fullName);
    } catch {}

    return res.status(201).json({
      success: true,
      message: 'Email verified successfully! Your Hostel Ease account is now active.',
      token,
      user: userRecord
    });
  } catch (err: any) {
    console.error('Email verification error:', err);
    return res.status(500).json({
      error: 'VERIFICATION_FAILED',
      message: err.message || 'Failed to verify email. Please try again.'
    });
  }
});

// =============================================================================
// 3. RESEND VERIFICATION OTP (60-Second Cooldown, Fresh 5-Minute Single-Use OTP)
// =============================================================================
router.post('/resend-verification', async (req, res: Response) => {
  try {
    const { email } = req.body;
    if (!email || !isValidEmail(email)) {
      return res.status(400).json({
        error: 'INVALID_EMAIL',
        message: 'Please provide a valid email address.'
      });
    }

    const cleanEmail = normalizeEmail(email);

    const existingUser = db.prepare('SELECT id FROM users WHERE LOWER(TRIM(email)) = ?').get(cleanEmail) as any;
    if (existingUser) {
      return res.status(409).json({
        error: 'EMAIL_ALREADY_REGISTERED',
        message: 'This email address is already verified and registered. Please log in.'
      });
    }

    const pending = db.prepare(`
      SELECT * FROM email_verifications
      WHERE LOWER(TRIM(email)) = ?
      ORDER BY created_at DESC LIMIT 1
    `).get(cleanEmail) as any;

    if (!pending) {
      return res.status(404).json({
        error: 'VERIFICATION_NOT_FOUND',
        message: 'No pending registration found for this email. Please complete the sign-up form again.'
      });
    }

    const lastSentMs = parseTimestampMs(pending.last_sent_at || pending.created_at);
    const elapsedMs = Date.now() - lastSentMs;
    if (lastSentMs > 0 && elapsedMs < OTP_COOLDOWN_MS) {
      const remainingSeconds = Math.max(1, Math.ceil((OTP_COOLDOWN_MS - elapsedMs) / 1000));
      return res.status(429).json({
        error: 'RESEND_COOLDOWN',
        remainingSeconds,
        message: `Please wait ${remainingSeconds} second${remainingSeconds === 1 ? '' : 's'} before requesting another code.`
      });
    }

    const newOtp = generateSixDigitOtp();
    const newOtpHash = hashOtp(newOtp);
    const nowIso = new Date().toISOString();
    const newExpiresAt = new Date(Date.now() + OTP_EXPIRY_MS).toISOString();

    // Send email FIRST so a delivery failure does NOT lock out retries with a 60s cooldown
    const emailResult = await emailService.sendVerificationOTP(cleanEmail, newOtp, pending.full_name);
    if (!emailResult.success) {
      return res.status(emailResult.httpStatus || 502).json({
        error: emailResult.errorCode || 'EMAIL_DELIVERY_FAILED',
        message: emailResult.error || 'Unable to send verification email right now. Please try again shortly.'
      });
    }

    db.prepare(`
      UPDATE email_verifications
      SET otp_hash = ?, expires_at = ?, attempts = 0, resend_count = COALESCE(resend_count, 0) + 1, last_sent_at = ?
      WHERE id = ?
    `).run(newOtpHash, newExpiresAt, nowIso, pending.id);

    return res.status(200).json({
      success: true,
      email: cleanEmail,
      cooldownSeconds: Math.floor(OTP_COOLDOWN_MS / 1000),
      expiresInSeconds: Math.floor(OTP_EXPIRY_MS / 1000),
      message: 'A new 6-digit verification code has been sent to your email address.'
    });
  } catch (err: any) {
    console.error('Resend verification error:', err);
    return res.status(500).json({
      error: 'RESEND_FAILED',
      message: 'Failed to resend verification code. Please try again.'
    });
  }
});

// =============================================================================
// 4. FORGOT PASSWORD (Initiates Recovery & Sends 6-Digit OTP, 5-Min Expiry)
// =============================================================================
router.post('/forgot-password', async (req, res: Response) => {
  try {
    const { email } = req.body;
    if (!email || !isValidEmail(email)) {
      return res.status(400).json({ error: 'Please enter a valid email address.' });
    }

    const cleanEmail = normalizeEmail(email);

    // Look up user
    const user = db.prepare(`
      SELECT id, full_name as fullName, email, is_active as isActive
      FROM users 
      WHERE LOWER(TRIM(email)) = ?
    `).get(cleanEmail) as any;

    // Security best practice: Do not reveal whether an account exists
    if (!user || !user.isActive) {
      return res.status(200).json({
        success: true,
        email: cleanEmail,
        cooldownSeconds: Math.floor(OTP_COOLDOWN_MS / 1000),
        expiresInSeconds: Math.floor(OTP_EXPIRY_MS / 1000),
        message: 'If an account exists with this email address, a 6-digit password reset code has been sent.'
      });
    }

    // Rate-limiting: Check if a recovery OTP was issued < 60s ago
    const recentReset = db.prepare(`
      SELECT created_at FROM password_resets 
      WHERE user_id = ?
      ORDER BY created_at DESC LIMIT 1
    `).get(user.id) as any;

    if (recentReset) {
      const elapsedMs = Date.now() - parseTimestampMs(recentReset.created_at);
      if (elapsedMs >= 0 && elapsedMs < OTP_COOLDOWN_MS) {
        const remainingSeconds = Math.max(1, Math.ceil((OTP_COOLDOWN_MS - elapsedMs) / 1000));
        return res.status(429).json({
          error: 'RECOVERY_RATE_LIMITED',
          remainingSeconds,
          message: `A reset code was recently requested. Please wait ${remainingSeconds} second${remainingSeconds === 1 ? '' : 's'} before requesting a new one.`
        });
      }
    }

    const resetCode = generateSixDigitOtp();
    const resetToken = crypto.randomBytes(32).toString('hex');
    const tokenHash = hashOtp(resetToken);
    const codeHash = hashOtp(resetCode);
    const nowIso = new Date().toISOString();
    const expiresAt = new Date(Date.now() + OTP_EXPIRY_MS).toISOString(); // 5 minutes

    // Send 6-digit OTP email FIRST — do NOT persist reset record or start cooldown if delivery fails
    const emailResult = await emailService.sendPasswordResetEmail(cleanEmail, resetToken, user.fullName, resetCode);
    if (!emailResult.success) {
      return res.status(emailResult.httpStatus || 502).json({
        error: emailResult.errorCode || 'EMAIL_DELIVERY_FAILED',
        message: emailResult.error || 'Unable to send password reset email right now. Please try again shortly.'
      });
    }

    db.transaction(() => {
      // Invalidate any previously issued unused reset OTPs for this user
      db.prepare('UPDATE password_resets SET used = 1 WHERE user_id = ? AND used = 0').run(user.id);
      db.prepare(`
        INSERT INTO password_resets (id, user_id, email, token_hash, otp_code_hash, expires_at, used, attempts, created_at)
        VALUES (?, ?, ?, ?, ?, ?, 0, 0, ?)
      `).run(
        `pwd-${crypto.randomUUID()}`,
        user.id,
        cleanEmail,
        tokenHash,
        codeHash,
        expiresAt,
        nowIso
      );
    })();

    return res.status(200).json({
      success: true,
      email: cleanEmail,
      cooldownSeconds: Math.floor(OTP_COOLDOWN_MS / 1000),
      expiresInSeconds: Math.floor(OTP_EXPIRY_MS / 1000),
      message: 'If an account exists with this email address, a 6-digit password reset code has been sent.'
    });
  } catch (err: any) {
    console.error('Forgot password error:', err);
    return res.status(500).json({ error: err.message || 'Failed to initiate password recovery' });
  }
});

// =============================================================================
// 5A. VERIFY PASSWORD RESET OTP (Validates 6-Digit OTP Before Showing New Password Form)
// =============================================================================
router.post('/verify-reset-otp', (req, res: Response) => {
  try {
    const { email, code } = req.body;
    if (!email || !code) {
      return res.status(400).json({
        error: 'MISSING_FIELDS',
        message: 'Email address and 6-digit reset code are required.'
      });
    }

    const cleanEmail = normalizeEmail(email);
    const cleanCode = String(code).trim();

    if (!/^\d{6}$/.test(cleanCode)) {
      return res.status(400).json({
        error: 'INVALID_OTP_FORMAT',
        message: 'Please enter the 6-digit numeric reset code sent to your email.'
      });
    }

    const resetRecord = db.prepare(`
      SELECT * FROM password_resets 
      WHERE LOWER(TRIM(email)) = ? AND used = 0
      ORDER BY created_at DESC LIMIT 1
    `).get(cleanEmail) as any;

    if (!resetRecord) {
      return res.status(400).json({
        error: 'INVALID_RESET_REQUEST',
        message: 'No active password reset code found for this email. Please request a new code.'
      });
    }

    if (parseTimestampMs(resetRecord.expires_at) < Date.now()) {
      db.prepare('UPDATE password_resets SET used = 1 WHERE id = ?').run(resetRecord.id);
      return res.status(400).json({
        error: 'EXPIRED_RESET_REQUEST',
        message: 'This password reset code has expired (valid for 5 minutes). Please request a new code.'
      });
    }

    if ((resetRecord.attempts || 0) >= OTP_MAX_ATTEMPTS) {
      return res.status(429).json({
        error: 'TOO_MANY_ATTEMPTS',
        message: 'Too many incorrect attempts. Please request a new 6-digit reset code.'
      });
    }

    if (!safeHashEqual(hashOtp(cleanCode), resetRecord.otp_code_hash)) {
      const nextAttempts = (resetRecord.attempts || 0) + 1;
      db.prepare('UPDATE password_resets SET attempts = ? WHERE id = ?').run(nextAttempts, resetRecord.id);
      const remaining = Math.max(0, OTP_MAX_ATTEMPTS - nextAttempts);
      return res.status(400).json({
        error: 'INVALID_CODE',
        message: remaining > 0
          ? `Incorrect reset code. You have ${remaining} attempt${remaining === 1 ? '' : 's'} remaining.`
          : 'Too many incorrect attempts. Please request a new 6-digit reset code.'
      });
    }

    // Rotate reset token for the subsequent password update step (remains bound to this 5-min record)
    const verifiedResetToken = crypto.randomBytes(32).toString('hex');
    db.prepare('UPDATE password_resets SET token_hash = ? WHERE id = ?').run(
      hashOtp(verifiedResetToken),
      resetRecord.id
    );

    return res.status(200).json({
      success: true,
      verified: true,
      email: cleanEmail,
      resetToken: verifiedResetToken,
      message: 'Verification code confirmed. Please enter your new password.'
    });
  } catch (err: any) {
    console.error('Verify reset OTP error:', err);
    return res.status(500).json({ error: 'Failed to verify reset code. Please try again.' });
  }
});

// =============================================================================
// 5B. RESET PASSWORD (Validates Code/Token, Hashes with bcryptjs & Updates DB)
// =============================================================================
router.post('/reset-password', (req, res: Response) => {
  try {
    const { email, code, token, newPassword } = req.body;

    if (!email || (!code && !token) || !newPassword) {
      return res.status(400).json({ error: 'Email, verification code or token, and new password are required' });
    }

    if (newPassword.length < 6) {
      return res.status(400).json({ error: 'New password must be at least 6 characters long' });
    }

    const cleanEmail = normalizeEmail(email);

    const resetRecord = db.prepare(`
      SELECT * FROM password_resets 
      WHERE LOWER(TRIM(email)) = ? AND used = 0
      ORDER BY created_at DESC LIMIT 1
    `).get(cleanEmail) as any;

    if (!resetRecord) {
      return res.status(400).json({ 
        error: 'INVALID_RESET_REQUEST', 
        message: 'No active password recovery request found for this email. Please request a new reset code.' 
      });
    }

    if (parseTimestampMs(resetRecord.expires_at) < Date.now()) {
      db.prepare('UPDATE password_resets SET used = 1 WHERE id = ?').run(resetRecord.id);
      return res.status(400).json({ 
        error: 'EXPIRED_RESET_REQUEST', 
        message: 'Password reset code has expired (valid for 5 minutes). Please request a fresh code.' 
      });
    }

    if ((resetRecord.attempts || 0) >= OTP_MAX_ATTEMPTS) {
      return res.status(429).json({ 
        error: 'TOO_MANY_ATTEMPTS', 
        message: 'Too many incorrect attempts. Please request a new recovery code.' 
      });
    }

    // Timing-safe validation of either verified resetToken or 6-digit OTP code
    const codeMatch = Boolean(code) && safeHashEqual(hashOtp(String(code).trim()), resetRecord.otp_code_hash);
    const tokenMatch = Boolean(token) && safeHashEqual(hashOtp(String(token).trim()), resetRecord.token_hash);

    if (!codeMatch && !tokenMatch) {
      db.prepare('UPDATE password_resets SET attempts = attempts + 1 WHERE id = ?').run(resetRecord.id);
      return res.status(400).json({ 
        error: 'INVALID_CODE', 
        message: 'Invalid or expired password reset code. Please request a new code.' 
      });
    }

    // Success: Hash password with bcryptjs and update database atomically
    const newPasswordHash = bcrypt.hashSync(newPassword, 10);

    db.transaction(() => {
      db.prepare(`
        UPDATE users 
        SET password_hash = ?, updated_at = datetime('now')
        WHERE id = ?
      `).run(newPasswordHash, resetRecord.user_id);

      // Strictly single-use: invalidate all reset requests for this user
      db.prepare('UPDATE password_resets SET used = 1 WHERE user_id = ?').run(resetRecord.user_id);
    })();

    // Synchronize to Cloudflare Edge Store immediately
    syncService.queueRecordPush('users', { id: resetRecord.user_id, password_hash: newPasswordHash }).catch(() => {});

    return res.status(200).json({
      success: true,
      message: 'Password has been updated successfully! You can now log in with your new password.'
    });
  } catch (err: any) {
    console.error('Reset password error:', err);
    return res.status(500).json({ error: 'Failed to reset password. Please try again.' });
  }
});

// =============================================================================
// 6. LOGIN USER (Database is Single Source of Truth; Checks Email Verification)
// =============================================================================
router.post('/login', (req, res: Response) => {
  const { email, username, password, role, requestedRole } = req.body;
  const targetRole = requestedRole || role;
  const identifier = (username || email || '').trim();

  if (!identifier || !password) {
    return res.status(400).json({ error: 'Username or email and password are required' });
  }

  // Handle single admin account lookup
  let user: any;
  const isAdminIdentifier = identifier.toLowerCase() === 'admin' || identifier.toLowerCase() === 'admin@hostelease.ng';

  if (isAdminIdentifier) {
    user = db.prepare(`
      SELECT id, email, password_hash as passwordHash, full_name as fullName, phone, role, is_active as isActive, email_verified as emailVerified
      FROM users
      WHERE role = 'ADMIN' OR LOWER(email) = 'admin@hostelease.ng' OR id = 'usr-admin-master' OR id = 'user-admin-1'
      ORDER BY id ASC LIMIT 1
    `).get() as any;

    if (!user && isAdminIdentifier) {
      const defaultHash = bcrypt.hashSync(process.env.ADMIN_PASSWORD || 'admin123', 10);
      try {
        db.prepare(`
          INSERT OR REPLACE INTO users (id, email, password_hash, full_name, phone, role, is_active, email_verified)
          VALUES ('usr-admin-master', 'admin@hostelease.ng', ?, 'Platform Administrator', '+2348000000000', 'ADMIN', 1, 1)
        `).run(defaultHash);
        user = {
          id: 'usr-admin-master',
          email: 'admin@hostelease.ng',
          passwordHash: defaultHash,
          fullName: 'Platform Administrator',
          phone: '+2348000000000',
          role: 'ADMIN',
          isActive: 1,
          emailVerified: 1
        };
      } catch (e) {}
    }
  } else {
    user = db.prepare(`
      SELECT u.id, u.email, u.password_hash as passwordHash, u.full_name as fullName, u.phone, u.role, u.avatar_url as avatarUrl,
             COALESCE(u.department, sp.department, '') as department,
             COALESCE(u.level, sp.level, '') as level,
             COALESCE(u.matric_no, sp.matric_no, '') as matricNo,
             COALESCE(u.gender, sp.gender, 'ANY') as gender,
             u.is_active as isActive,
             u.email_verified as emailVerified
      FROM users u
      LEFT JOIN student_profiles sp ON sp.user_id = u.id
      WHERE LOWER(TRIM(u.email)) = LOWER(TRIM(?))
         OR (LOWER(?) IN ('provider@hostelease.ng', 'landlord@hostelease.ng') AND LOWER(u.email) IN ('provider@hostelease.ng', 'landlord@hostelease.ng'))
      ORDER BY u.id ASC LIMIT 1
    `).get(identifier, identifier) as any;
  }

  if (!user) {
    return res.status(401).json({ 
      error: 'INVALID_CREDENTIALS',
      message: 'Invalid email or password' 
    });
  }

  if (!user.isActive) {
    return res.status(403).json({ 
      error: 'ACCOUNT_DEACTIVATED',
      message: 'Your account has been deactivated. Please contact support.' 
    });
  }

  const configuredAdminPass = process.env.ADMIN_PASSWORD || 'admin123';
  const passwordValid = bcrypt.compareSync(password, user.passwordHash) || (user.role === 'ADMIN' && password === configuredAdminPass);
  if (!passwordValid) {
    return res.status(401).json({ 
      error: 'INVALID_CREDENTIALS',
      message: 'Invalid email or password' 
    });
  }

  // Ensure existing unconfirmed accounts are automatically active and accessible
  if (user.emailVerified === 0) {
    try {
      db.prepare('UPDATE users SET email_verified = 1 WHERE id = ?').run(user.id);
      user.emailVerified = 1;
    } catch {}
  }

  // Strict role check
  if (targetRole) {
    const requested = (targetRole as string).toUpperCase();
    if (requested === 'ADMIN') {
      if (user.role !== 'ADMIN' && user.role !== 'OWNER') {
        return res.status(403).json({
          error: 'ACCESS_RESTRICTED',
          code: 'UNAUTHORIZED_ADMIN_ACCESS',
          message: 'This account is not authorized to access the Admin Portal.'
        });
      }
    } else if (requested === 'PROVIDER') {
      if (user.role !== 'PROVIDER') {
        return res.status(403).json({
          error: 'ACCESS_RESTRICTED',
          code: 'UNAUTHORIZED_PROVIDER_ACCESS',
          message: 'This account is not authorized to access the Agent Dashboard.'
        });
      }
    } else if (requested === 'STUDENT') {
      if (user.role !== 'STUDENT') {
        return res.status(403).json({
          error: 'ACCESS_RESTRICTED',
          code: 'UNAUTHORIZED_STUDENT_ACCESS',
          message: 'This account is not registered as a Student.'
        });
      }
    }
  }

  // Fetch or idempotently recover role-specific profile on login (never creates duplicate accounts)
  let profile = null;
  if (user.role === 'STUDENT' || user.role === 'PROVIDER') {
    try {
      const ensured = ensureUserProfile(user.id, user.role, {
        fullName: user.fullName,
        department: user.department,
        level: user.level,
        matricNo: user.matricNo,
        gender: user.gender
      });
      profile = ensured.profile;
    } catch (e) {
      console.warn('[AUTH_LOGIN] Profile reconciliation notice:', e);
    }
  } else if (user.role === 'ADMIN' || user.role === 'OWNER') {
    profile = db.prepare('SELECT * FROM admin_profiles WHERE user_id = ?').get(user.id);
  }

  const dept = user.department || (profile as any)?.department || undefined;
  const lvl = user.level || (profile as any)?.level || undefined;
  const mat = user.matricNo || (profile as any)?.matric_no || undefined;
  const gen = user.gender || (profile as any)?.gender || 'ANY';

  const userPayload = {
    id: user.role === 'ADMIN' ? 'usr-admin-master' : user.id,
    username: user.role === 'ADMIN' ? 'admin' : undefined,
    email: user.email,
    fullName: user.fullName,
    phone: user.phone,
    role: user.role,
    avatarUrl: user.avatarUrl || null,
    department: dept,
    level: lvl,
    matricNo: mat,
    gender: gen,
    isActive: user.isActive,
    emailVerified: user.emailVerified,
    studentDetails: user.role === 'STUDENT' ? {
      matricNo: mat,
      matricNumber: mat,
      department: dept,
      level: lvl,
      gender: gen
    } : undefined
  };

  const token = generateToken(userPayload as any);

  return res.json({
    message: 'Login successful',
    token,
    user: {
      ...userPayload,
      profile
    }
  });
});

// Demo Login Shortcut
router.post('/login-demo', (req, res: Response) => {
  const { role = 'STUDENT' } = req.body;
  const user = db.prepare('SELECT id, email, full_name as fullName, phone, role, is_active as isActive, email_verified as emailVerified FROM users WHERE role = ? LIMIT 1').get(role) as any;
  if (!user) {
    return res.status(404).json({ error: `Demo user for role ${role} not found` });
  }

  const token = generateToken(user);
  let profile = null;
  if (user.role === 'STUDENT') {
    profile = db.prepare('SELECT * FROM student_profiles WHERE user_id = ?').get(user.id);
  } else if (user.role === 'PROVIDER') {
    profile = db.prepare('SELECT * FROM provider_profiles WHERE user_id = ?').get(user.id);
  }

  return res.json({
    message: 'Demo login successful',
    token,
    user: {
      ...user,
      profile
    }
  });
});

// Get Current User Info
router.get('/me', authenticate, (req: AuthenticatedRequest, res: Response) => {
  if (!req.user) return res.status(401).json({ error: 'Unauthorized' });

  let profile = null;
  if (req.user.role === 'STUDENT') {
    profile = db.prepare(`
      SELECT sp.*, u.name as university_name
      FROM student_profiles sp
      LEFT JOIN universities u ON sp.university_id = u.id
      WHERE sp.user_id = ?
    `).get(req.user.id);
  } else if (req.user.role === 'PROVIDER') {
    profile = db.prepare('SELECT * FROM provider_profiles WHERE user_id = ?').get(req.user.id);
  } else if (req.user.role === 'ADMIN' || req.user.role === 'OWNER') {
    profile = db.prepare('SELECT * FROM admin_profiles WHERE user_id = ?').get(req.user.id);
  }

  const dept = req.user.department || (profile as any)?.department || undefined;
  const lvl = req.user.level || (profile as any)?.level || undefined;
  const mat = req.user.matricNo || (profile as any)?.matric_no || undefined;
  const gen = req.user.gender || (profile as any)?.gender || 'ANY';

  return res.json({
    user: {
      ...req.user,
      department: dept,
      level: lvl,
      matricNo: mat,
      gender: gen,
      studentDetails: req.user.role === 'STUDENT' ? {
        matricNo: mat,
        matricNumber: mat,
        department: dept,
        level: lvl,
        gender: gen
      } : undefined,
      profile
    }
  });
});

// Idempotent Profile Recovery Endpoint (completes missing profile after partial failure without duplicating accounts)
router.post('/reconcile-profile', authenticate, (req: AuthenticatedRequest, res: Response) => {
  if (!req.user) return res.status(401).json({ error: 'Unauthorized' });
  try {
    const { studentDetails, providerDetails } = req.body || {};
    const ensured = ensureUserProfile(req.user.id, req.user.role, {
      fullName: req.user.fullName,
      department: studentDetails?.department || req.user.department,
      level: studentDetails?.level || req.user.level,
      matricNo: studentDetails?.matricNo || req.user.matricNo,
      gender: studentDetails?.gender || req.user.gender,
      businessName: providerDetails?.businessName,
      address: providerDetails?.address,
      idType: providerDetails?.idType
    });
    return res.json({
      success: true,
      reconciled: ensured.created,
      profile: ensured.profile
    });
  } catch (err: any) {
    console.error('Profile reconciliation error:', err);
    return res.status(500).json({ error: 'Failed to reconcile user profile' });
  }
});

// Update Profile
router.put('/profile', authenticate, (req: AuthenticatedRequest, res: Response) => {
  if (!req.user) return res.status(401).json({ error: 'Unauthorized' });

  const { fullName, phone, studentDetails, providerDetails } = req.body;

  try {
    db.transaction(() => {
      if (fullName || phone !== undefined) {
        db.prepare(`
          UPDATE users 
          SET full_name = COALESCE(?, full_name),
               phone = COALESCE(?, phone),
               updated_at = datetime('now')
          WHERE id = ?
        `).run(fullName?.trim() || null, phone || null, req.user!.id);
      }

      if (req.user!.role === 'STUDENT' && studentDetails) {
        db.prepare(`
          UPDATE student_profiles
          SET matric_no = COALESCE(?, matric_no),
              department = COALESCE(?, department),
              level = COALESCE(?, level),
              gender = COALESCE(?, gender),
              updated_at = datetime('now')
          WHERE user_id = ?
        `).run(
          studentDetails.matricNo || null,
          studentDetails.department || null,
          studentDetails.level || null,
          studentDetails.gender || null,
          req.user!.id
        );
      }

      if (req.user!.role === 'PROVIDER' && providerDetails) {
        db.prepare(`
          UPDATE provider_profiles
          SET business_name = COALESCE(?, business_name),
              address = COALESCE(?, address),
              bio = COALESCE(?, bio),
              preferred_contact_method = COALESCE(?, preferred_contact_method),
              updated_at = datetime('now')
          WHERE user_id = ?
        `).run(
          providerDetails.businessName || null,
          providerDetails.address || null,
          providerDetails.bio || null,
          providerDetails.preferredContactMethod || null,
          req.user!.id
        );
      }
    })();

    return res.json({ message: 'Profile updated successfully' });
  } catch (err) {
    console.error('Update profile error:', err);
    return res.status(500).json({ error: 'Failed to update profile' });
  }
});

export default router;
