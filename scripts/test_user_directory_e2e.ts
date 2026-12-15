import {
  handleUserDirectoryRequest,
  BlobStoreAdapter
} from '../netlify/functions/user-directory';

function createMemoryBlobStore(options?: { failNextProfileWrite?: boolean }) {
  const data = new Map<string, any>();
  let failProfileWritesRemaining = options?.failNextProfileWrite ? 2 : 0;

  const adapter: BlobStoreAdapter & { setFailProfileWrites: (n: number) => void; raw: Map<string, any> } = {
    raw: data,
    setFailProfileWrites(n: number) {
      failProfileWritesRemaining = n;
    },
    async getJSON<T>(key: string): Promise<T | null> {
      const v = data.get(key);
      return v !== undefined ? JSON.parse(JSON.stringify(v)) : null;
    },
    async setJSON(key: string, value: unknown): Promise<void> {
      if (key.startsWith('profile/') && failProfileWritesRemaining > 0) {
        failProfileWritesRemaining--;
        throw new Error('Simulated transient blob write failure');
      }
      data.set(key, JSON.parse(JSON.stringify(value)));
    },
    async delete(key: string): Promise<void> {
      data.delete(key);
    }
  };
  return adapter;
}

async function run() {
  console.log('\n=======================================================================');
  console.log('🧪 HOSTELEASE USER DIRECTORY — NETLIFY BLOBS & SECURITY ACCEPTANCE SUITE');
  console.log('=======================================================================\n');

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

  const store = createMemoryBlobStore();
  const sentEmails: Array<{ type: string; to: string; otpCode: string; subject: string }> = [];

  const callFn = async (path: string, init?: RequestInit) => {
    const req = new Request(`https://hostele.netlify.app${path}`, init);
    const res = await handleUserDirectoryRequest(req, store, async (payload) => {
      sentEmails.push({ type: payload.type, to: payload.to, otpCode: payload.otpCode, subject: payload.subject });
      return { success: true, provider: 'TEST_CAPTURE' };
    });
    const json = await res.json().catch(() => ({}));
    return { status: res.status, json };
  };

  const getLatestOtpFor = (email: string) => {
    const matching = sentEmails.filter((e) => e.to === email.toLowerCase());
    return matching[matching.length - 1]?.otpCode || '';
  };

  // 1. Admin login & baseline directory check
  const adminLogin = await callFn('/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'admin', password: 'Admin123!', requestedRole: 'ADMIN' })
  });
  assert(adminLogin.status === 200 && Boolean(adminLogin.json.token), 'Admin authenticates and receives signed HS256 JWT');
  assert(!('passwordHash' in (adminLogin.json.user || {})), 'Admin login response never exposes passwordHash');
  const adminToken = adminLogin.json.token;

  const baseDir = await callFn('/api/admin/users', {
    headers: { Authorization: `Bearer ${adminToken}` }
  });
  assert(baseDir.status === 200 && Array.isArray(baseDir.json.users) && baseDir.json.users.length > 0, `Baseline durable directory loads existing production users (${baseDir.json.users?.length})`);
  const baselineCount = baseDir.json.total;

  // 2. Register new Student (2-Step Email OTP Verification)
  const ts = Date.now();
  const studentEmail = `dir_student_${ts}@lautech.edu.ng`;
  const studentRegInit = await callFn('/api/auth/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email: studentEmail,
      password: 'TestStudentPass123!',
      fullName: 'Amina Bello',
      phone: '08031234567',
      role: 'STUDENT'
    })
  });
  assert(studentRegInit.status === 200 && studentRegInit.json.verificationRequired === true, 'New Student registration triggers 6-digit email OTP verification (account not yet active)');
  const studentOtp = getLatestOtpFor(studentEmail);
  assert(/^\d{6}$/.test(studentOtp), 'Student receives cryptographically generated 6-digit OTP email');

  const studentReg = await callFn('/api/auth/verify-email', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: studentEmail, code: studentOtp })
  });
  assert(studentReg.status === 201 && studentReg.json.user?.role === 'STUDENT', 'New Student verifies OTP and activates account (HTTP 201, role=STUDENT)');
  assert(!('passwordHash' in (studentReg.json.user || {})), 'Student verify response never exposes passwordHash');
  assert(store.raw.has(`profile/${studentReg.json.user.id}`), 'Student profile blob created durably');

  // 3. Register new Agent (using AGENT role alias + 2-Step Email OTP)
  const agentEmail = `dir_agent_${ts}@hostelease.ng`;
  const agentRegInit = await callFn('/api/auth/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email: agentEmail,
      password: 'TestAgentPass123!',
      fullName: 'Chidi Okafor',
      phone: '08098765432',
      role: 'AGENT',
      providerDetails: { businessName: 'Okafor Premier Lodges' }
    })
  });
  assert(agentRegInit.status === 200 && agentRegInit.json.verificationRequired === true, 'New Agent registration triggers 6-digit email OTP verification');
  const agentOtp = getLatestOtpFor(agentEmail);
  const agentReg = await callFn('/api/auth/verify-email', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: agentEmail, code: agentOtp })
  });
  assert(agentReg.status === 201 && agentReg.json.user?.role === 'PROVIDER', 'New Agent verifies OTP and activates account (HTTP 201, canonical role=PROVIDER)');
  assert(agentReg.json.user?.businessName === 'Okafor Premier Lodges', 'Agent businessName saved on profile');
  assert(agentReg.json.user?.verificationStatus === 'PENDING', 'New Agent starts with verificationStatus=PENDING');
  assert(store.raw.has(`profile/${agentReg.json.user.id}`), 'Agent profile blob created durably');

  // 4. Verify BOTH appear immediately in Admin User Directory + search + role filter + pagination
  const afterDir = await callFn('/api/admin/users', {
    headers: { Authorization: `Bearer ${adminToken}` }
  });
  assert(afterDir.json.total === baselineCount + 2, `Admin User Directory total incremented by 2 (${baselineCount} -> ${afterDir.json.total})`);
  const foundStudent = afterDir.json.users.find((u: any) => u.email === studentEmail);
  const foundAgent = afterDir.json.users.find((u: any) => u.email === agentEmail);
  assert(Boolean(foundStudent && foundStudent.fullName === 'Amina Bello' && foundStudent.phone === '08031234567' && foundStudent.createdAt), 'Newly registered Student appears in Admin User Directory with full details & timestamp');
  assert(Boolean(foundAgent && foundAgent.fullName === 'Chidi Okafor' && foundAgent.businessName === 'Okafor Premier Lodges' && foundAgent.verificationStatus === 'PENDING'), 'Newly registered Agent appears in Admin User Directory with full details & verification status');
  assert(!afterDir.json.users.some((u: any) => 'passwordHash' in u || 'password_hash' in u), 'Directory response never exposes passwordHash or password_hash');

  const searchStudent = await callFn(`/api/admin/users?search=${encodeURIComponent(studentEmail)}`, {
    headers: { Authorization: `Bearer ${adminToken}` }
  });
  assert(searchStudent.json.users.length === 1 && searchStudent.json.users[0].email === studentEmail, 'Directory search returns exact matching Student');

  const filterAgents = await callFn('/api/admin/users?role=PROVIDER', {
    headers: { Authorization: `Bearer ${adminToken}` }
  });
  assert(filterAgents.json.users.every((u: any) => u.role === 'PROVIDER') && filterAgents.json.users.some((u: any) => u.email === agentEmail), 'Role filter (PROVIDER/Agent) returns only Agents including newly registered Agent');

  const paged = await callFn('/api/admin/users?page=1&limit=10', {
    headers: { Authorization: `Bearer ${adminToken}` }
  });
  assert(paged.json.users.length === 10 && paged.json.totalPages >= 2, 'Directory pagination returns requested page size and accurate totalPages');

  // 5. Existing user logs in again -> NO duplicate profile created
  const relogin = await callFn('/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: studentEmail, password: 'TestStudentPass123!' })
  });
  assert(relogin.status === 200, 'Newly registered Student logs in again cleanly');
  const afterReloginDir = await callFn(`/api/admin/users?search=${encodeURIComponent(studentEmail)}`, {
    headers: { Authorization: `Bearer ${adminToken}` }
  });
  assert(afterReloginDir.json.users.length === 1, 'Re-login does NOT create duplicate profile record');

  // 6. Partial failure recovery test (profile write fails temporarily during verify -> retry succeeds without duplicate)
  const partialEmail = `dir_partial_${ts}@lautech.edu.ng`;
  const partialInit = await callFn('/api/auth/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email: partialEmail,
      password: 'RecoverPass123!',
      fullName: 'Toluwanimi Ade',
      role: 'STUDENT'
    })
  });
  assert(partialInit.status === 200 && partialInit.json.verificationRequired === true, 'Partial recovery test user receives OTP');
  const partialOtp = getLatestOtpFor(partialEmail);

  store.setFailProfileWrites(2); // Fails both initial attempt and automatic internal retry
  const partialReg1 = await callFn('/api/auth/verify-email', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: partialEmail, code: partialOtp })
  });
  assert(partialReg1.status === 503 && partialReg1.json.code === 'PROFILE_INITIALIZATION_FAILED', 'Partial profile failure returns HTTP 503 PROFILE_INITIALIZATION_FAILED (does NOT falsely report success)');

  // Now transient storage issue clears -> retry registration completes profile idempotently!
  store.setFailProfileWrites(0);
  const partialReg2 = await callFn('/api/auth/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email: partialEmail,
      password: 'RecoverPass123!',
      fullName: 'Toluwanimi Ade',
      role: 'STUDENT'
    })
  });
  assert(partialReg2.status === 200 && partialReg2.json.recovered === true && Boolean(partialReg2.json.token), 'Retry recovers missing profile safely without duplicate account error');
  const partialCheck = await callFn(`/api/admin/users?search=${encodeURIComponent(partialEmail)}`, {
    headers: { Authorization: `Bearer ${adminToken}` }
  });
  assert(partialCheck.json.users.length === 1 && partialCheck.json.users[0].profileInitialized === true, 'Recovered user appears ONCE in Admin User Directory with profileInitialized=true');

  // 7. Strict Security & Access Control Tests
  const unauthDir = await callFn('/api/admin/users');
  assert(unauthDir.status === 401, 'Unauthenticated request to GET /api/admin/users rejected with HTTP 401');

  const spoofedHeaderDir = await callFn('/api/admin/users', {
    headers: { 'x-user-role': 'ADMIN', 'x-user-email': 'admin@hostelease.ng' }
  });
  assert(spoofedHeaderDir.status === 401, 'Spoofed x-user-role: ADMIN header rejected with HTTP 401');

  const forgedJwtDir = await callFn('/api/admin/users', {
    headers: { Authorization: 'Bearer eyJhbGciOiJIUzI1NiJ9.eyJyb2xlIjoiQURNSU4iLCJlbWFpbCI6ImFkbWluQGhvc3RlbGVhc2UubmcifQ.forgedsig' }
  });
  assert(forgedJwtDir.status === 401, 'Forged unsigned/tampered Admin JWT rejected with HTTP 401');

  const studentDirReq = await callFn('/api/admin/users', {
    headers: { Authorization: `Bearer ${studentReg.json.token}` }
  });
  assert(studentDirReq.status === 403, 'Authenticated Student requesting Admin User Directory rejected with HTTP 403');

  const agentDirReq = await callFn('/api/admin/users', {
    headers: { Authorization: `Bearer ${agentReg.json.token}` }
  });
  assert(agentDirReq.status === 403, 'Authenticated Agent requesting Admin User Directory rejected with HTTP 403');

  const adminRegAttempt = await callFn('/api/auth/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email: `evil_admin_${ts}@test.ng`,
      password: 'Password123!',
      fullName: 'Evil Attacker',
      role: 'ADMIN'
    })
  });
  assert(adminRegAttempt.status === 403 && adminRegAttempt.json.error === 'PUBLIC_ADMIN_REGISTRATION_FORBIDDEN', 'Manipulated registration with role=ADMIN blocked with HTTP 403');

  console.log('\n=======================================================================');
  console.log(`🏁 NETLIFY FUNCTION USER DIRECTORY SUITE: ${passed} PASSED, ${failed} FAILED`);
  console.log('=======================================================================\n');

  if (failed > 0) process.exit(1);
}

run().catch(err => {
  console.error('Fatal error:', err);
  process.exit(1);
});
