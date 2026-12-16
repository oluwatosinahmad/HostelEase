import express from 'express';
import http from 'http';
import bcrypt from 'bcryptjs';
import db from '../server/db';
import authRoutes from '../server/routes/authRoutes';
import { emailService } from '../server/services/emailService.js';
import { handleUserDirectoryRequest, BlobStoreAdapter } from '../netlify/functions/user-directory';

interface CapturedEmail {
  kind: 'VERIFY_EMAIL' | 'PASSWORD_RESET';
  to: string;
  code: string;
  token?: string;
}

function createMemoryBlobStore(): BlobStoreAdapter & { raw: Map<string, any> } {
  const data = new Map<string, any>();
  return {
    raw: data,
    async getJSON<T>(key: string): Promise<T | null> {
      const v = data.get(key);
      return v !== undefined ? JSON.parse(JSON.stringify(v)) : null;
    },
    async setJSON(key: string, value: unknown): Promise<void> {
      data.set(key, JSON.parse(JSON.stringify(value)));
    },
    async delete(key: string): Promise<void> {
      data.delete(key);
    }
  };
}

async function run() {
  console.log('\n===========================================================================');
  console.log('🧪 HOSTELEASE EMAIL OTP & PASSWORD RECOVERY — FULL END-TO-END TEST SUITE');
  console.log('===========================================================================\n');

  let passed = 0;
  let failed = 0;
  const assert = (cond: boolean, msg: string) => {
    if (cond) {
      console.log(`  ✅ [PASS] ${msg}`);
      passed++;
    } else {
      console.error(`  ❌ [FAIL] ${msg}`);
      failed++;
    }
  };

  // Record initial SQLite user count to prove zero existing data loss
  const initialUsersCount = (db.prepare('SELECT COUNT(*) as c FROM users').get() as any).c;

  const ts = Date.now();
  const directStudentEmail = `direct_student_${ts}@lautech.edu.ng`;
  const studentEmail = `otp_student_${ts}@lautech.edu.ng`;
  const agentEmail = `otp_agent_${ts}@hostelease.ng`;
  const expiredEmail = `otp_expired_${ts}@lautech.edu.ng`;
  const testEmails = [directStudentEmail, studentEmail, agentEmail, expiredEmail];

  // Spy on emailService to capture generated 6-digit OTPs while testing BOTH failure & delivery paths
  const captured: CapturedEmail[] = [];
  const origSendVerify = emailService.sendVerificationOTP.bind(emailService);
  const origSendReset = emailService.sendPasswordResetEmail.bind(emailService);

  let simulateMode: 'PASS_THROUGH' | 'ACCEPT_WITH_MSG_ID' | 'REJECT_UNVERIFIED_SENDER' = 'PASS_THROUGH';

  emailService.sendVerificationOTP = async (toEmail: string, otpCode: string, fullName?: string) => {
    captured.push({ kind: 'VERIFY_EMAIL', to: toEmail.toLowerCase(), code: otpCode });
    if (simulateMode === 'PASS_THROUGH') {
      return await origSendVerify(toEmail, otpCode, fullName);
    }
    if (simulateMode === 'REJECT_UNVERIFIED_SENDER') {
      return {
        success: false,
        provider: 'RESEND_API',
        errorCode: 'EMAIL_SENDER_NOT_VERIFIED',
        error: 'Email delivery was rejected because the sender email/domain is not verified with Resend.',
        httpStatus: 502
      };
    }
    return {
      success: true,
      provider: 'RESEND_API',
      messageId: `re_test_verify_${Date.now()}`
    };
  };
  emailService.sendPasswordResetEmail = async (toEmail: string, resetToken: string, fullName?: string, resetCode?: string) => {
    captured.push({ kind: 'PASSWORD_RESET', to: toEmail.toLowerCase(), code: resetCode || '', token: resetToken });
    if (simulateMode === 'PASS_THROUGH') {
      return await origSendReset(toEmail, resetToken, fullName, resetCode);
    }
    if (simulateMode === 'REJECT_UNVERIFIED_SENDER') {
      return {
        success: false,
        provider: 'RESEND_API',
        errorCode: 'EMAIL_SENDER_NOT_VERIFIED',
        error: 'Email delivery was rejected because the sender email/domain is not verified with Resend.',
        httpStatus: 502
      };
    }
    return {
      success: true,
      provider: 'RESEND_API',
      messageId: `re_test_reset_${Date.now()}`
    };
  };

  const getLatestCode = (kind: 'VERIFY_EMAIL' | 'PASSWORD_RESET', email: string) => {
    const matches = captured.filter((c) => c.kind === kind && c.to === email.toLowerCase());
    return matches[matches.length - 1]?.code || '';
  };

  // Boot an isolated Express server mounting the exact production authRoutes against real SQLite
  const app = express();
  app.use(express.json());
  app.use('/api/auth', authRoutes);

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const port = (server.address() as any).port;
  const baseUrl = `http://127.0.0.1:${port}`;

  const post = async (path: string, body: any) => {
    const res = await fetch(`${baseUrl}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    });
    const json = await res.json().catch(() => ({}));
    return { status: res.status, json };
  };

  const prevRequireOtp = process.env.REQUIRE_EMAIL_OTP;
  try {
    console.log('--- PART 0: Default Direct Email + Password Registration (REQUIRE_EMAIL_OTP=false) ---');
    process.env.REQUIRE_EMAIL_OTP = 'false';
    const directReg = await post('/api/auth/register', {
      email: directStudentEmail,
      password: 'DirectPassword1!',
      fullName: 'Direct Signup Student',
      role: 'STUDENT'
    });
    assert(
      directReg.status === 201 && Boolean(directReg.json.token) && directReg.json.user?.email === directStudentEmail,
      'Default mode creates account immediately with email + password (HTTP 201, no OTP required)'
    );
    const directLogin = await post('/api/auth/login', {
      email: directStudentEmail,
      password: 'DirectPassword1!'
    });
    assert(
      directLogin.status === 200 && directLogin.json.user?.email === directStudentEmail,
      'Direct-registered user logs in immediately with email + password'
    );

    console.log('\n--- PART A: Real Error Handling When Email OTP Is Enabled (REQUIRE_EMAIL_OTP=true) ---');
    process.env.REQUIRE_EMAIL_OTP = 'true';

    // 0A. Without API credentials configured, backend MUST NOT return fake 200 success
    simulateMode = 'PASS_THROUGH';
    const prevResend = process.env.RESEND_API_KEY;
    const prevBrevo = process.env.BREVO_API_KEY;
    const prevSmtpPass = process.env.SMTP_PASS;
    delete process.env.RESEND_API_KEY;
    delete process.env.BREVO_API_KEY;
    delete process.env.SMTP_PASS;

    const noProviderReg = await post('/api/auth/register', {
      email: studentEmail,
      password: 'StudentPassword1!',
      fullName: 'Kemi Adeyemi',
      phone: '08030001122',
      role: 'STUDENT'
    });
    assert(
      noProviderReg.status === 503 && noProviderReg.json.error === 'EMAIL_PROVIDER_NOT_CONFIGURED',
      'Missing email provider returns HTTP 503 EMAIL_PROVIDER_NOT_CONFIGURED (never fake HTTP 200)'
    );
    assert(
      !db.prepare('SELECT id FROM email_verifications WHERE LOWER(email) = ?').get(studentEmail) &&
        !db.prepare('SELECT id FROM users WHERE LOWER(email) = ?').get(studentEmail),
      'Failed delivery does NOT create user or leave orphan verification record (safe to retry)'
    );

    const noProviderForgot = await post('/api/auth/forgot-password', { email: 'student@lautech.edu.ng' });
    assert(
      noProviderForgot.status === 503 && noProviderForgot.json.error === 'EMAIL_PROVIDER_NOT_CONFIGURED',
      'Forgot password with missing provider returns HTTP 503 (never claims reset email was sent)'
    );

    // 0B. When provider rejects unverified sender, return HTTP 502 and allow immediate retry
    simulateMode = 'REJECT_UNVERIFIED_SENDER';
    const rejectedReg = await post('/api/auth/register', {
      email: studentEmail,
      password: 'StudentPassword1!',
      fullName: 'Kemi Adeyemi',
      phone: '08030001122',
      role: 'STUDENT'
    });
    assert(
      rejectedReg.status === 502 && rejectedReg.json.error === 'EMAIL_SENDER_NOT_VERIFIED',
      'Unverified sender rejection returns HTTP 502 EMAIL_SENDER_NOT_VERIFIED with actionable error'
    );
    assert(
      !db.prepare('SELECT id FROM email_verifications WHERE LOWER(email) = ?').get(studentEmail),
      'Rejected delivery leaves zero pending records so user can retry safely'
    );

    // Restore original env vars and switch to provider-accepted mode for full E2E OTP flow
    if (prevResend !== undefined) process.env.RESEND_API_KEY = prevResend;
    if (prevBrevo !== undefined) process.env.BREVO_API_KEY = prevBrevo;
    if (prevSmtpPass !== undefined) process.env.SMTP_PASS = prevSmtpPass;
    simulateMode = 'ACCEPT_WITH_MSG_ID';

    console.log('\n--- PART B: Express + SQLite Full OTP Lifecycle (data/hostel_ease.db) ---');

    // 1. New Student Registration -> Pending OTP (Account NOT yet created)
    const regStudent = await post('/api/auth/register', {
      email: studentEmail,
      password: 'StudentPassword1!',
      fullName: 'Kemi Adeyemi',
      phone: '08030001122',
      role: 'STUDENT'
    });
    assert(
      regStudent.status === 200 && regStudent.json.verificationRequired === true && !regStudent.json.token,
      'Student sign up triggers 6-digit OTP verification without prematurely issuing session'
    );
    assert(regStudent.json.expiresInSeconds === 300 && regStudent.json.cooldownSeconds === 60, 'OTP expiry is 300s (5 min) and resend cooldown is 60s');

    const userBeforeVerify = db.prepare('SELECT id FROM users WHERE LOWER(email) = ?').get(studentEmail);
    assert(!userBeforeVerify, 'User row is NOT inserted in SQLite users table before OTP verification');

    const pendingRow = db.prepare('SELECT * FROM email_verifications WHERE LOWER(email) = ?').get(studentEmail) as any;
    assert(Boolean(pendingRow && pendingRow.otp_hash && pendingRow.password_hash.startsWith('$2')), 'Pending verification stores hashed OTP & bcryptjs password_hash');

    const firstStudentOtp = getLatestCode('VERIFY_EMAIL', studentEmail);
    assert(/^\d{6}$/.test(firstStudentOtp), 'Email service dispatched a valid 6-digit verification OTP');

    // 2. Incorrect OTP rejected & increments attempts
    const wrongOtp = firstStudentOtp === '000000' ? '111111' : '000000';
    const wrongVerify = await post('/api/auth/verify-email', { email: studentEmail, code: wrongOtp });
    assert(wrongVerify.status === 400 && wrongVerify.json.error === 'INVALID_OTP', 'Incorrect 6-digit OTP is rejected with HTTP 400 INVALID_OTP');
    const afterWrongRow = db.prepare('SELECT attempts FROM email_verifications WHERE LOWER(email) = ?').get(studentEmail) as any;
    assert(afterWrongRow?.attempts === 1, 'Failed OTP verification increments attempts counter');

    // 3. Resend OTP within 60s blocked with 429 cooldown
    const resendTooSoon = await post('/api/auth/resend-verification', { email: studentEmail });
    assert(
      resendTooSoon.status === 429 && resendTooSoon.json.error === 'RESEND_COOLDOWN' && resendTooSoon.json.remainingSeconds > 0,
      'Resend OTP enforces 60-second cooldown (HTTP 429 with remainingSeconds)'
    );

    // 4. Simulate 61 seconds elapsed -> Resend OTP succeeds & rotates code
    db.prepare('UPDATE email_verifications SET last_sent_at = ? WHERE LOWER(email) = ?').run(
      new Date(Date.now() - 61_000).toISOString(),
      studentEmail
    );
    const resendOk = await post('/api/auth/resend-verification', { email: studentEmail });
    assert(resendOk.status === 200 && resendOk.json.success === true, 'Resend OTP succeeds after 60-second cooldown');
    const freshStudentOtp = getLatestCode('VERIFY_EMAIL', studentEmail);
    assert(/^\d{6}$/.test(freshStudentOtp), 'Resend OTP dispatches a fresh 6-digit OTP');

    // 5. Successful OTP Verification activates account & creates student profile
    const verifyOk = await post('/api/auth/verify-email', { email: studentEmail, code: freshStudentOtp });
    assert(
      verifyOk.status === 201 && Boolean(verifyOk.json.token) && verifyOk.json.user?.email === studentEmail && verifyOk.json.user?.role === 'STUDENT',
      'Correct 6-digit OTP verifies email, activates Student account, and returns JWT + user profile'
    );
    assert(!('password_hash' in (verifyOk.json.user || {})) && !('passwordHash' in (verifyOk.json.user || {})), 'Verify response never leaks password hash');

    const activatedUser = db.prepare('SELECT * FROM users WHERE LOWER(email) = ?').get(studentEmail) as any;
    const studentProfile = db.prepare('SELECT * FROM student_profiles WHERE user_id = ?').get(activatedUser.id) as any;
    assert(Boolean(activatedUser && activatedUser.is_active === 1 && activatedUser.email_verified === 1 && studentProfile), 'SQLite users & student_profiles created and marked verified/active');

    // 6. Single-use enforcement: Replaying the same OTP fails
    const replayVerify = await post('/api/auth/verify-email', { email: studentEmail, code: freshStudentOtp });
    assert(replayVerify.status === 400, 'Replaying an already-used verification OTP is rejected (single-use)');

    // 7. Expired OTP (>5 min) rejected cleanly
    const regExpired = await post('/api/auth/register', {
      email: expiredEmail,
      password: 'ExpiredPassword1!',
      fullName: 'Expired Test Student',
      role: 'STUDENT'
    });
    assert(regExpired.status === 200 && regExpired.json.verificationRequired === true, 'Expired-OTP test registration created pending record');
    const expiredOtp = getLatestCode('VERIFY_EMAIL', expiredEmail);
    db.prepare('UPDATE email_verifications SET expires_at = ? WHERE LOWER(email) = ?').run(
      new Date(Date.now() - 10_000).toISOString(),
      expiredEmail
    );
    const verifyExpired = await post('/api/auth/verify-email', { email: expiredEmail, code: expiredOtp });
    assert(verifyExpired.status === 400 && verifyExpired.json.error === 'OTP_EXPIRED', 'Expired verification OTP (>5 min) is rejected with HTTP 400 OTP_EXPIRED');
    assert(!db.prepare('SELECT id FROM users WHERE LOWER(email) = ?').get(expiredEmail), 'Account is NOT created when OTP is expired');

    // 8. New Agent Registration + Email OTP Verification
    const regAgent = await post('/api/auth/register', {
      email: agentEmail,
      password: 'AgentPassword1!',
      fullName: 'Seyi Balogun',
      phone: '08090001122',
      role: 'PROVIDER',
      providerDetails: { businessName: 'Balogun Homes LAUTECH' }
    });
    assert(regAgent.status === 200 && regAgent.json.verificationRequired === true, 'New Agent sign up triggers 6-digit OTP verification');
    const agentOtp = getLatestCode('VERIFY_EMAIL', agentEmail);
    const verifyAgent = await post('/api/auth/verify-email', { email: agentEmail, code: agentOtp });
    assert(
      verifyAgent.status === 201 && verifyAgent.json.user?.role === 'PROVIDER' && verifyAgent.json.user?.businessName === 'Balogun Homes LAUTECH',
      'Agent OTP verification activates PROVIDER account with business profile'
    );

    // 9. Existing User Accounts Compatibility (Student, Landlord/Agent, Admin)
    const existingStudentLogin = await post('/api/auth/login', { email: 'student@lautech.edu.ng', password: 'Student123!' });
    assert(existingStudentLogin.status === 200 && existingStudentLogin.json.user?.role === 'STUDENT', 'Existing Student account login remains 100% compatible');
    const existingProviderLogin = await post('/api/auth/login', { email: 'landlord@hostelease.ng', password: 'Provider123!' });
    assert(existingProviderLogin.status === 200 && existingProviderLogin.json.user?.role === 'PROVIDER', 'Existing Landlord/Agent account login remains 100% compatible');
    const existingAdminLogin = await post('/api/auth/login', { username: 'admin', password: process.env.ADMIN_PASSWORD || 'admin123', requestedRole: 'ADMIN' });
    assert(existingAdminLogin.status === 200 && existingAdminLogin.json.user?.role === 'ADMIN', 'Existing Admin account login remains 100% compatible');

    // 10. Forgot Password -> 6-Digit Reset OTP -> Verify Reset OTP -> Reset Password -> Login with New Password
    const forgotRes = await post('/api/auth/forgot-password', { email: studentEmail });
    assert(forgotRes.status === 200 && forgotRes.json.success === true && forgotRes.json.expiresInSeconds === 300, 'Forgot Password sends 6-digit OTP with 5-minute expiry');

    // Rate limit within 60s
    const forgotTooSoon = await post('/api/auth/forgot-password', { email: studentEmail });
    assert(forgotTooSoon.status === 429 && forgotTooSoon.json.error === 'RECOVERY_RATE_LIMITED', 'Forgot Password enforces 60-second resend cooldown');

    const resetOtp = getLatestCode('PASSWORD_RESET', studentEmail);
    assert(/^\d{6}$/.test(resetOtp), 'Email service dispatched a valid 6-digit password reset OTP');

    // Wrong reset OTP rejected
    const wrongResetOtp = resetOtp === '999999' ? '888888' : '999999';
    const verifyWrongReset = await post('/api/auth/verify-reset-otp', { email: studentEmail, code: wrongResetOtp });
    assert(verifyWrongReset.status === 400 && verifyWrongReset.json.error === 'INVALID_CODE', 'Incorrect password reset OTP is rejected');

    // Valid reset OTP verified
    const verifyResetOk = await post('/api/auth/verify-reset-otp', { email: studentEmail, code: resetOtp });
    assert(verifyResetOk.status === 200 && verifyResetOk.json.verified === true && Boolean(verifyResetOk.json.resetToken), 'Valid 6-digit reset OTP verified via /verify-reset-otp and returns resetToken');

    // Reset password using verified token
    const resetPwdOk = await post('/api/auth/reset-password', {
      email: studentEmail,
      token: verifyResetOk.json.resetToken,
      newPassword: 'NewSecurePassword2026!'
    });
    assert(resetPwdOk.status === 200 && resetPwdOk.json.success === true, 'Password reset updates password in SQLite using bcryptjs');

    const updatedUserRow = db.prepare('SELECT password_hash FROM users WHERE LOWER(email) = ?').get(studentEmail) as any;
    assert(bcrypt.compareSync('NewSecurePassword2026!', updatedUserRow.password_hash), 'Stored SQLite password_hash verifies against new password with bcryptjs');

    // Single-use enforcement on reset OTP/token
    const replayReset = await post('/api/auth/reset-password', {
      email: studentEmail,
      token: verifyResetOk.json.resetToken,
      newPassword: 'AnotherPassword999!'
    });
    assert(replayReset.status === 400, 'Replaying a used password reset token/OTP is rejected (single-use)');

    // Old password fails, new password succeeds
    const oldLogin = await post('/api/auth/login', { email: studentEmail, password: 'StudentPassword1!' });
    assert(oldLogin.status === 401, 'Old password is rejected after password reset');

    const newLogin = await post('/api/auth/login', { email: studentEmail, password: 'NewSecurePassword2026!' });
    assert(newLogin.status === 200 && newLogin.json.user?.email === studentEmail, 'User logs in successfully with new password');

    // Expired reset OTP rejected
    db.prepare('UPDATE password_resets SET created_at = ? WHERE LOWER(email) = ?').run(
      new Date(Date.now() - 120_000).toISOString(),
      studentEmail
    );
    const forgotAgain = await post('/api/auth/forgot-password', { email: studentEmail });
    assert(forgotAgain.status === 200, 'Second password reset OTP requested cleanly after cooldown');
    const expiredResetOtp = getLatestCode('PASSWORD_RESET', studentEmail);
    db.prepare('UPDATE password_resets SET expires_at = ? WHERE LOWER(email) = ? AND used = 0').run(
      new Date(Date.now() - 10_000).toISOString(),
      studentEmail
    );
    const verifyExpiredReset = await post('/api/auth/verify-reset-otp', { email: studentEmail, code: expiredResetOtp });
    assert(verifyExpiredReset.status === 400 && verifyExpiredReset.json.error === 'EXPIRED_RESET_REQUEST', 'Expired password reset OTP (>5 min) is rejected');

    console.log('\n--- PART C: Netlify Serverless Function (netlify/functions/user-directory.ts) ---');

    const memStore = createMemoryBlobStore();

    // Verify Netlify function returns HTTP 503 when no provider is configured (never fake 200)
    const savedNfResend = process.env.RESEND_API_KEY;
    const savedNfBrevo = process.env.BREVO_API_KEY;
    delete process.env.RESEND_API_KEY;
    delete process.env.BREVO_API_KEY;
    const nfNoCredsReq = new Request('https://hostele.netlify.app/api/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: `netlify_nocreds_${ts}@lautech.edu.ng`,
        password: 'NetlifyPass123!',
        fullName: 'No Creds Test',
        role: 'STUDENT'
      })
    });
    const nfNoCredsRes = await handleUserDirectoryRequest(nfNoCredsReq, memStore);
    const nfNoCredsJson = (await nfNoCredsRes.json().catch(() => ({}))) as any;
    assert(
      nfNoCredsRes.status === 503 && nfNoCredsJson.error === 'EMAIL_PROVIDER_NOT_CONFIGURED',
      '[Netlify] Missing email credentials returns HTTP 503 EMAIL_PROVIDER_NOT_CONFIGURED (never fake HTTP 200)'
    );
    const nfStatusRes = await handleUserDirectoryRequest(new Request('https://hostele.netlify.app/api/auth/email-status'), memStore);
    const nfStatusJson = (await nfStatusRes.json().catch(() => ({}))) as any;
    assert(
      nfStatusRes.status === 200 && nfStatusJson.isConfigured === false && nfStatusJson.activeProvider === 'NONE',
      '[Netlify] GET /api/auth/email-status reports accurate sanitized diagnostic status'
    );
    if (savedNfResend !== undefined) process.env.RESEND_API_KEY = savedNfResend;
    if (savedNfBrevo !== undefined) process.env.BREVO_API_KEY = savedNfBrevo;

    const fnEmails: Array<{ type: string; to: string; otpCode: string }> = [];
    const callFn = async (path: string, body: any) => {
      const req = new Request(`https://hostele.netlify.app${path}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      });
      const res = await handleUserDirectoryRequest(req, memStore, async (p) => {
        fnEmails.push({ type: p.type, to: p.to, otpCode: p.otpCode });
        return { success: true, provider: 'RESEND_API', messageId: `re_nf_${Date.now()}` };
      });
      return { status: res.status, json: await res.json().catch(() => ({})) };
    };

    const fnEmail = `netlify_otp_${ts}@lautech.edu.ng`;
    const fnReg = await callFn('/api/auth/register', {
      email: fnEmail,
      password: 'NetlifyPass123!',
      fullName: 'Tobi Ogunleye',
      role: 'STUDENT'
    });
    assert(fnReg.status === 200 && fnReg.json.verificationRequired === true, '[Netlify] Sign up triggers 6-digit OTP verification');
    const fnOtp = fnEmails[fnEmails.length - 1]?.otpCode || '';
    const fnWrong = await callFn('/api/auth/verify-email', { email: fnEmail, code: fnOtp === '123456' ? '654321' : '123456' });
    assert(fnWrong.status === 400 && fnWrong.json.error === 'INVALID_OTP', '[Netlify] Wrong OTP rejected');
    const fnCooldown = await callFn('/api/auth/resend-verification', { email: fnEmail });
    assert(fnCooldown.status === 429 && fnCooldown.json.error === 'RESEND_COOLDOWN', '[Netlify] Resend OTP enforces 60s cooldown');
    const fnVerify = await callFn('/api/auth/verify-email', { email: fnEmail, code: fnOtp });
    assert(fnVerify.status === 201 && Boolean(fnVerify.json.token), '[Netlify] Valid OTP activates account');
    const fnReplay = await callFn('/api/auth/verify-email', { email: fnEmail, code: fnOtp });
    assert(fnReplay.status === 400, '[Netlify] Replayed verification OTP rejected (single-use)');

    // Netlify Forgot Password -> Verify Reset OTP -> Reset Password -> Login
    const fnForgot = await callFn('/api/auth/forgot-password', { email: fnEmail });
    assert(fnForgot.status === 200 && fnForgot.json.success === true, '[Netlify] Forgot password sends 6-digit reset OTP');
    const fnResetOtp = fnEmails[fnEmails.length - 1]?.otpCode || '';
    const fnVerifyReset = await callFn('/api/auth/verify-reset-otp', { email: fnEmail, code: fnResetOtp });
    assert(fnVerifyReset.status === 200 && fnVerifyReset.json.verified === true, '[Netlify] Verify reset OTP succeeds');
    const fnResetPwd = await callFn('/api/auth/reset-password', {
      email: fnEmail,
      token: fnVerifyReset.json.resetToken,
      newPassword: 'NetlifyNewPass2026!'
    });
    assert(fnResetPwd.status === 200 && fnResetPwd.json.success === true, '[Netlify] Password updated cleanly');
    const fnLoginNew = await callFn('/api/auth/login', { email: fnEmail, password: 'NetlifyNewPass2026!' });
    assert(fnLoginNew.status === 200 && fnLoginNew.json.user?.email === fnEmail, '[Netlify] Login succeeds with new password');
  } finally {
    if (prevRequireOtp === undefined) delete process.env.REQUIRE_EMAIL_OTP;
    else process.env.REQUIRE_EMAIL_OTP = prevRequireOtp;
    // Restore original emailService methods
    emailService.sendVerificationOTP = origSendVerify;
    emailService.sendPasswordResetEmail = origSendReset;

    // Close ephemeral HTTP server
    await new Promise<void>((resolve) => server.close(() => resolve()));

    // Clean up ONLY synthetic test rows created during this run
    for (const email of testEmails) {
      const u = db.prepare('SELECT id FROM users WHERE LOWER(email) = ?').get(email) as any;
      if (u) {
        db.prepare('DELETE FROM notifications WHERE user_id = ?').run(u.id);
        db.prepare('DELETE FROM student_profiles WHERE user_id = ?').run(u.id);
        db.prepare('DELETE FROM provider_profiles WHERE user_id = ?').run(u.id);
        db.prepare('DELETE FROM password_resets WHERE user_id = ?').run(u.id);
        db.prepare('DELETE FROM users WHERE id = ?').run(u.id);
      }
      db.prepare('DELETE FROM email_verifications WHERE LOWER(email) = ?').run(email);
      db.prepare('DELETE FROM password_resets WHERE LOWER(email) = ?').run(email);
    }

    const finalUsersCount = (db.prepare('SELECT COUNT(*) as c FROM users').get() as any).c;
    assert(finalUsersCount === initialUsersCount, `Existing SQLite database preserved intact (${initialUsersCount} users before & after test)`);
  }

  console.log('\n===========================================================================');
  console.log(`🏁 EMAIL OTP AUTH SUITE: ${passed} PASSED, ${failed} FAILED`);
  console.log('===========================================================================\n');

  if (failed > 0) process.exit(1);
}

run().catch((err) => {
  console.error('Fatal test error:', err);
  process.exit(1);
});
