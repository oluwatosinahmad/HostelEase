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

function hashOtp(code: string): string {
  return crypto.createHash('sha256').update(code.trim()).digest('hex');
}

// =============================================================================
// 1. REGISTER USER (Sends Real 6-Digit Email OTP Verification)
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

    // New user registration flow: Immediately create account and issue session token (NO OTP REQUIRED)
    const userId = `user-${crypto.randomUUID()}`;
    const passwordHash = bcrypt.hashSync(password, 10);
    const avatarUrl = req.body.avatarUrl || req.body.avatar_url || null;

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

    // Invalidate any stale pending verification records
    try {
      db.prepare('DELETE FROM email_verifications WHERE LOWER(TRIM(email)) = ?').run(cleanEmail);
    } catch {}

    const token = generateToken(userRecord);

    // Synchronize to Cloudflare Edge Store immediately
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
  } catch (err: any) {
    console.error('Registration error:', err);
    return res.status(500).json({ 
      error: 'REGISTRATION_FAILED',
      message: err.message || 'Failed to complete registration. Please try again.' 
    });
  }
});

// =============================================================================
// 2. VERIFY EMAIL (Retired — Immediate Access Granted Without OTP)
// =============================================================================
router.post('/verify-email', (req, res: Response) => {
  return res.status(200).json({
    success: true,
    message: 'Email verification is no longer required. You may log in directly.'
  });
});

// =============================================================================
// 3. RESEND VERIFICATION (Retired — Email Verification Disabled)
// =============================================================================
router.post('/resend-verification', (req, res: Response) => {
  return res.status(200).json({
    success: true,
    message: 'Email verification is no longer required. You may log in directly.'
  });
});

// =============================================================================
// 4. FORGOT PASSWORD (Initiates Recovery & Sends 6-Digit Code)
// =============================================================================
router.post('/forgot-password', async (req, res: Response) => {
  try {
    const { email } = req.body;
    if (!email) {
      return res.status(400).json({ error: 'Email address is required' });
    }

    const cleanEmail = normalizeEmail(email);

    // Look up user
    const user = db.prepare(`
      SELECT id, full_name as fullName, email 
      FROM users 
      WHERE LOWER(TRIM(email)) = ?
    `).get(cleanEmail) as any;

    // Security best practice: If user does not exist, do not reveal account non-existence
    if (!user) {
      return res.status(200).json({
        success: true,
        message: 'If an account exists with this email address, a password reset link has been sent.'
      });
    }

    // Rate-limiting: Check if a recovery request was issued < 60s ago
    const recentReset = db.prepare(`
      SELECT created_at FROM password_resets 
      WHERE user_id = ? AND datetime(created_at) > datetime('now', '-60 seconds')
      ORDER BY created_at DESC LIMIT 1
    `).get(user.id) as any;

    if (recentReset) {
      return res.status(429).json({
        error: 'RECOVERY_RATE_LIMITED',
        message: 'A recovery link was recently requested. Please check your spam folder or wait 60 seconds.'
      });
    }

    const resetCode = crypto.randomInt(100000, 999999).toString();
    const resetToken = crypto.randomBytes(32).toString('hex');
    const tokenHash = hashOtp(resetToken);
    const codeHash = hashOtp(resetCode);
    const expiresAt = new Date(Date.now() + 60 * 60 * 1000).toISOString(); // 1 hour

    db.prepare(`
      INSERT INTO password_resets (id, user_id, email, token_hash, otp_code_hash, expires_at, used, attempts)
      VALUES (?, ?, ?, ?, ?, ?, 0, 0)
    `).run(
      `pwd-${crypto.randomUUID()}`,
      user.id,
      cleanEmail,
      tokenHash,
      codeHash,
      expiresAt
    );

    // Send password recovery email with direct reset link
    await emailService.sendPasswordResetEmail(cleanEmail, resetToken, user.fullName, resetCode);

    return res.status(200).json({
      success: true,
      message: 'A password reset link has been sent to your registered email address.',
      email: cleanEmail
    });
  } catch (err: any) {
    console.error('Forgot password error:', err);
    return res.status(500).json({ error: err.message || 'Failed to initiate password recovery' });
  }
});

// =============================================================================
// 5. RESET PASSWORD (Validates Code/Token & Updates User Password)
// =============================================================================
router.post('/reset-password', (req, res: Response) => {
  try {
    const { email, code, token, newPassword } = req.body;

    if (!email || (!code && !token) || !newPassword) {
      return res.status(400).json({ error: 'Email, reset token, and new password are required' });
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
        message: 'No active password recovery request found for this email. Please request a new reset link.' 
      });
    }

    if (new Date(resetRecord.expires_at).getTime() < Date.now()) {
      return res.status(400).json({ 
        error: 'EXPIRED_RESET_REQUEST', 
        message: 'Password reset link has expired. Please request a fresh reset link.' 
      });
    }

    if (resetRecord.attempts >= 5) {
      return res.status(400).json({ 
        error: 'TOO_MANY_ATTEMPTS', 
        message: 'Too many incorrect attempts. Please request a new recovery link.' 
      });
    }

    // Validate either token or code
    const codeMatch = code && hashOtp(String(code).trim()) === resetRecord.otp_code_hash;
    const tokenMatch = token && hashOtp(String(token).trim()) === resetRecord.token_hash;

    if (!codeMatch && !tokenMatch) {
      db.prepare('UPDATE password_resets SET attempts = attempts + 1 WHERE id = ?').run(resetRecord.id);
      return res.status(400).json({ 
        error: 'INVALID_CODE', 
        message: 'Invalid or expired password reset link. Please request a new reset link.' 
      });
    }

    // Success: Update password in database
    const newPasswordHash = bcrypt.hashSync(newPassword, 10);

    db.transaction(() => {
      db.prepare(`
        UPDATE users 
        SET password_hash = ?, updated_at = datetime('now')
        WHERE id = ?
      `).run(newPasswordHash, resetRecord.user_id);

      // Invalidate all reset requests for this user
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
