/**
 * COMPREHENSIVE VERIFICATION SUITE:
 * 1. New Account Data Isolation & Zero-Leakage Dashboard Counts (Agent A, Agent B, Student A, Student B, Unauthenticated)
 * 2. Portal-Specific Error Screens, Role Authorization & Try Again Recovery (Admin, Student, Agent)
 */

import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import worker from '../src/worker';
import {
  getPortalConfigForRole,
  getDefaultPortalViewForUser,
  isPortalViewAuthorizedForRole
} from '../src/utils/portalRouting';
import { ErrorBoundary } from '../src/components/ErrorBoundary';

// Setup isolated browser-like storage for clientMockApi & api tests
const storageStore: Record<string, string> = {};
const mockLocalStorage = {
  getItem: (k: string) => (k in storageStore ? storageStore[k] : null),
  setItem: (k: string, v: string) => { storageStore[k] = String(v); },
  removeItem: (k: string) => { delete storageStore[k]; },
  clear: () => { for (const k in storageStore) delete storageStore[k]; },
  get length() { return Object.keys(storageStore).length; },
  key: (i: number) => Object.keys(storageStore)[i] || null
};

(global as any).window = {
  location: {
    hostname: 'hostele.netlify.app',
    href: 'https://hostele.netlify.app',
    origin: 'https://hostele.netlify.app',
    hash: ''
  },
  localStorage: mockLocalStorage,
  sessionStorage: mockLocalStorage,
  dispatchEvent: () => true,
  addEventListener: () => {},
  removeEventListener: () => {},
  fetch: async () => new Response('<html>SPA fallback</html>', { status: 200, headers: { 'Content-Type': 'text/html' } })
};
(global as any).localStorage = mockLocalStorage;
(global as any).sessionStorage = mockLocalStorage;

const mockEnv = {
  ASSETS: { fetch: async () => new Response('ok', { status: 200 }) }
};
const mockCtx = { waitUntil: () => {}, passThroughOnException: () => {} };

async function workerFetch(path: string, method = 'GET', token?: string, body?: any) {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (token) headers['Authorization'] = `Bearer ${token}`;
  const req = new Request(`https://hostelease.workers.dev${path}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined
  });
  const res = await worker.fetch(req, mockEnv as any, mockCtx);
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
}

async function runTests() {
  const { safeStorage } = await import('../src/utils/safeStorage');
  const { setupClientMockApi } = await import('../src/services/clientMockApi');

  let passed = 0;
  let failed = 0;

  function assert(condition: boolean, msg: string) {
    if (condition) {
      console.log(`  ✅ [PASS] ${msg}`);
      passed++;
    } else {
      console.error(`  ❌ [FAIL] ${msg}`);
      failed++;
    }
  }

  console.log('\n=======================================================================');
  console.log('🔒 PART 1: NEW ACCOUNT DATA ISOLATION & DASHBOARD COUNTS (WORKER + CLIENT)');
  console.log('=======================================================================\n');

  // 1. Unauthenticated requests must be rejected (401)
  const unauthMnt = await workerFetch('/api/maintenance/tickets');
  const unauthInsp = await workerFetch('/api/inspections');
  const unauthBk = await workerFetch('/api/bookings');
  const unauthNotif = await workerFetch('/api/notifications');
  const unauthSaved = await workerFetch('/api/saved');
  assert(unauthMnt.status === 401, 'Unauthenticated GET /api/maintenance/tickets returns 401');
  assert(unauthInsp.status === 401, 'Unauthenticated GET /api/inspections returns 401');
  assert(unauthBk.status === 401, 'Unauthenticated GET /api/bookings returns 401');
  assert(unauthNotif.status === 401, 'Unauthenticated GET /api/notifications returns 401');
  assert(unauthSaved.status === 401, 'Unauthenticated GET /api/saved returns 401');

  // 2. Register brand-new Agent A
  const agentAEmail = `agent_a_${Date.now()}@test.ng`;
  const regAgentA = await workerFetch('/api/auth/register', 'POST', undefined, {
    fullName: 'Agent Alpha Properties',
    email: agentAEmail,
    password: 'Password123!',
    role: 'PROVIDER',
    providerDetails: { businessName: 'Alpha Hostels' }
  });
  assert(regAgentA.status === 201 && Boolean(regAgentA.data.token), 'Brand-new Agent A registered cleanly');
  const tokenA = regAgentA.data.token;
  const userA = regAgentA.data.user;

  // Verify ALL dashboard counts for brand-new Agent A are 0
  const mntA0 = await workerFetch('/api/maintenance/tickets', 'GET', tokenA);
  const dashA0 = await workerFetch('/api/provider/dashboard', 'GET', tokenA);
  const perfA0 = await workerFetch('/api/provider/performance', 'GET', tokenA);
  const finA0 = await workerFetch('/api/payments/provider/financials', 'GET', tokenA);
  const bkA0 = await workerFetch('/api/bookings', 'GET', tokenA);
  const inspA0 = await workerFetch('/api/inspections', 'GET', tokenA);
  const notifA0 = await workerFetch('/api/notifications', 'GET', tokenA);
  const vidA0 = await workerFetch('/api/provider/videos', 'GET', tokenA);

  assert(mntA0.status === 200 && mntA0.data.tickets.length === 0, 'Brand-new Agent A starts with 0 Maintenance Issues');
  assert(dashA0.status === 200 && dashA0.data.stats.totalHostels === 0 && dashA0.data.stats.pendingBookings === 0 && dashA0.data.stats.totalRevenue === 0, 'Brand-new Agent A dashboard starts with 0 hostels, 0 bookings, 0 revenue');
  assert(perfA0.status === 200 && perfA0.data.funnel.views === 0 && perfA0.data.reviews.count === 0, 'Brand-new Agent A performance starts with 0 views and 0 reviews');
  assert(finA0.status === 200 && finA0.data.financials.totalEarnings === 0 && finA0.data.financials.totalBookingsCount === 0, 'Brand-new Agent A financials start with ₦0 earnings and 0 bookings');
  assert(bkA0.status === 200 && bkA0.data.bookings.length === 0, 'Brand-new Agent A starts with 0 bookings');
  assert(inspA0.status === 200 && inspA0.data.inspections.length === 0, 'Brand-new Agent A starts with 0 inspections');
  assert(notifA0.status === 200 && notifA0.data.notifications.length === 0 && notifA0.data.unreadCount === 0, 'Brand-new Agent A starts with 0 notifications');
  assert(vidA0.status === 200 && vidA0.data.videos.length === 0, 'Brand-new Agent A starts with 0 videos');

  // 3. Create a maintenance issue under Agent A -> count becomes 1
  const createMntA = await workerFetch('/api/maintenance/tickets', 'POST', tokenA, {
    propertyId: 'prop-alpha-1',
    roomNumber: 'Room 2A',
    category: 'PLUMBING',
    priority: 'HIGH',
    description: 'Water pipe leaking near upstairs corridor bathroom'
  });
  assert(createMntA.status === 201 && Boolean(createMntA.data.ticket?.id), 'Created maintenance ticket under Agent A');
  const ticketAId = createMntA.data.ticket.id;

  const mntA1 = await workerFetch('/api/maintenance/tickets', 'GET', tokenA);
  assert(mntA1.data.tickets.length === 1 && mntA1.data.tickets[0].id === ticketAId, 'Agent A Maintenance Issues count is now 1');

  // 4. Register brand-new Agent B -> must NOT see Agent A's ticket and gets 403 on direct access
  const agentBEmail = `agent_b_${Date.now()}@test.ng`;
  const regAgentB = await workerFetch('/api/auth/register', 'POST', undefined, {
    fullName: 'Agent Bravo Properties',
    email: agentBEmail,
    password: 'Password123!',
    role: 'PROVIDER'
  });
  const tokenB = regAgentB.data.token;

  const mntB0 = await workerFetch('/api/maintenance/tickets', 'GET', tokenB);
  assert(mntB0.status === 200 && mntB0.data.tickets.length === 0, 'Agent B starts with 0 Maintenance Issues (does NOT see Agent A ticket)');

  const crossReadB = await workerFetch(`/api/maintenance/tickets/${ticketAId}`, 'GET', tokenB);
  const crossPatchB = await workerFetch(`/api/maintenance/tickets/${ticketAId}/status`, 'PATCH', tokenB, { status: 'CLOSED' });
  assert(crossReadB.status === 403, 'Agent B receives HTTP 403 when attempting to view Agent A ticket');
  assert(crossPatchB.status === 403, 'Agent B receives HTTP 403 when attempting to modify Agent A ticket');

  // 5. Fresh Student A & Student B isolation
  const studentAEmail = `student_a_${Date.now()}@lautech.edu.ng`;
  const regStudentA = await workerFetch('/api/auth/register', 'POST', undefined, {
    fullName: 'Student Alpha',
    email: studentAEmail,
    password: 'Password123!',
    role: 'STUDENT'
  });
  const sTokenA = regStudentA.data.token;
  const sMntA0 = await workerFetch('/api/maintenance/tickets', 'GET', sTokenA);
  const sBkA0 = await workerFetch('/api/bookings', 'GET', sTokenA);
  const sInspA0 = await workerFetch('/api/inspections', 'GET', sTokenA);
  const sSavedA0 = await workerFetch('/api/saved', 'GET', sTokenA);
  const sNotifA0 = await workerFetch('/api/notifications', 'GET', sTokenA);

  assert(sMntA0.data.tickets.length === 0, 'Brand-new Student A starts with 0 maintenance issues');
  assert(sBkA0.data.bookings.length === 0, 'Brand-new Student A starts with 0 bookings');
  assert(sInspA0.data.inspections.length === 0, 'Brand-new Student A starts with 0 inspections');
  assert(sSavedA0.data.savedProperties.length === 0, 'Brand-new Student A starts with 0 saved hostels');
  assert(sNotifA0.data.notifications.length === 0, 'Brand-new Student A starts with 0 notifications');

  const createStudentMnt = await workerFetch('/api/maintenance/tickets', 'POST', sTokenA, {
    propertyId: 'prop-alpha-1',
    providerId: userA.id,
    roomNumber: 'Room 104',
    category: 'ELECTRICITY',
    priority: 'MEDIUM',
    description: 'Room ceiling socket tripping breaker when plugged in'
  });
  assert(createStudentMnt.status === 201, 'Student A created maintenance ticket');

  const studentBEmail = `student_b_${Date.now()}@lautech.edu.ng`;
  const regStudentB = await workerFetch('/api/auth/register', 'POST', undefined, {
    fullName: 'Student Beta',
    email: studentBEmail,
    password: 'Password123!',
    role: 'STUDENT'
  });
  const sTokenB = regStudentB.data.token;
  const sMntA1 = await workerFetch('/api/maintenance/tickets', 'GET', sTokenA);
  const sMntB0 = await workerFetch('/api/maintenance/tickets', 'GET', sTokenB);
  const crossStudentRead = await workerFetch(`/api/maintenance/tickets/${createStudentMnt.data.ticket.id}`, 'GET', sTokenB);

  assert(sMntA1.data.tickets.length === 1, 'Student A sees their 1 created maintenance ticket');
  assert(sMntB0.data.tickets.length === 0, 'Student B sees 0 maintenance tickets');
  assert(crossStudentRead.status === 403, 'Student B gets HTTP 403 accessing Student A ticket');

  // 6. Verify Client-Side Resilient Interceptor (Netlify fallback) has ZERO seed tickets & strict isolation
  console.log('\nTesting Client-Side Interceptor (Netlify Non-JSON Fallback)...');
  // Inject legacy poisoned keys to confirm purge on init
  mockLocalStorage.setItem('hostel_ease_client_maintenance_tickets', JSON.stringify([{ id: 'ticket-seed-1', status: 'IN_PROGRESS' }]));
  mockLocalStorage.setItem('hostel_ease_current_view', 'admin-portal');
  setupClientMockApi();

  assert(mockLocalStorage.getItem('hostel_ease_client_maintenance_tickets') === null, 'Legacy poisoned ticket-seed-1 key purged automatically');

  // Login as fresh Agent A in client storage
  safeStorage.setJSON('hostel_ease_user', userA, true);
  const clientMntA0 = await (await (global as any).window.fetch('/api/maintenance/tickets')).json();
  const clientSplitA0 = await (await (global as any).window.fetch('/api/split-rent/my')).json();
  assert(Array.isArray(clientMntA0.tickets) && clientMntA0.tickets.length === 0, 'Client fallback returns 0 maintenance tickets for brand-new Agent A (no seed ticket)');
  assert(Array.isArray(clientSplitA0.agreements) && clientSplitA0.agreements.length === 0, 'Client fallback returns 0 split-rent agreements for brand-new account');

  // Create ticket under Agent A in client fallback
  const clientCreateA = await (await (global as any).window.fetch('/api/maintenance/tickets', {
    method: 'POST',
    body: JSON.stringify({ propertyId: 'prop-a1', roomNumber: 'Room 1', category: 'WATER', description: 'Borehole tap needs washer replacement' })
  })).json();
  assert(clientCreateA.success === true, 'Client fallback creates maintenance ticket for Agent A');

  const clientMntA1 = await (await (global as any).window.fetch('/api/maintenance/tickets')).json();
  assert(clientMntA1.tickets.length === 1, 'Client fallback shows count = 1 for Agent A');

  // Logout & switch to Agent B -> verify purge + count = 0
  safeStorage.purgeUserSessionData();
  assert(mockLocalStorage.getItem('hostel_ease_current_view') === null, 'Logout purges hostel_ease_current_view so previous Admin portal does not stick');
  safeStorage.setJSON('hostel_ease_user', regAgentB.data.user, true);
  const clientMntB0 = await (await (global as any).window.fetch('/api/maintenance/tickets')).json();
  assert(clientMntB0.tickets.length === 0, 'After account switch to Agent B, client fallback shows 0 tickets (strict isolation)');

  console.log('\n=======================================================================');
  console.log('🛡️ PART 2: PORTAL-SPECIFIC ERROR SCREENS, ROLE GUARDS & RETRY RECOVERY');
  console.log('=======================================================================\n');

  const adminUser = { id: 'user-admin-1', role: 'ADMIN', email: 'admin@hostelease.ng' };
  const studentUser = { id: 'usr-student-1', role: 'STUDENT', email: 'student@lautech.edu.ng' };
  const agentUser = { id: 'usr-agent-1', role: 'PROVIDER', email: 'landlord@hostelease.ng' };
  const agentAliasUser = { id: 'usr-agent-2', role: 'AGENT', email: 'agent@hostelease.ng' };

  const adminCfg = getPortalConfigForRole(adminUser);
  const studentCfg = getPortalConfigForRole(studentUser);
  const agentCfg = getPortalConfigForRole(agentUser);
  const agentAliasCfg = getPortalConfigForRole(agentAliasUser);

  assert(adminCfg.title === 'Admin Command Portal' && adminCfg.portalView === 'admin-portal', 'Admin maps to Admin Command Portal & admin-portal');
  assert(studentCfg.title === 'Student Portal' && studentCfg.portalView === 'student-dashboard' && !studentCfg.errorMessage.toLowerCase().includes('admin'), 'Student maps to Student Portal & student-dashboard (never Admin error text)');
  assert(agentCfg.title === 'Agent Portal' && agentCfg.portalView === 'provider-portal' && !agentCfg.errorMessage.toLowerCase().includes('admin'), 'Agent (PROVIDER) maps to Agent Portal & provider-portal');
  assert(agentAliasCfg.title === 'Agent Portal' && agentAliasCfg.portalView === 'provider-portal', 'Agent (AGENT alias) maps to Agent Portal & provider-portal');

  // Strict authorization checks
  assert(isPortalViewAuthorizedForRole('admin-portal', adminUser) === true, 'Admin is authorized for admin-portal');
  assert(isPortalViewAuthorizedForRole('admin-portal', studentUser) === false, 'Student is NEVER authorized for admin-portal');
  assert(isPortalViewAuthorizedForRole('admin-portal', agentUser) === false, 'Agent is NEVER authorized for admin-portal');
  assert(isPortalViewAuthorizedForRole('provider-portal', studentUser) === false, 'Student is NOT authorized for provider-portal');
  assert(isPortalViewAuthorizedForRole('student-dashboard', agentUser) === false, 'Agent is NOT authorized for student-dashboard');
  assert(getDefaultPortalViewForUser(studentUser) === 'student-dashboard', 'Student default portal view is student-dashboard');
  assert(getDefaultPortalViewForUser(agentUser) === 'provider-portal', 'Agent default portal view is provider-portal');
  assert(getDefaultPortalViewForUser(adminUser) === 'admin-portal', 'Admin default portal view is admin-portal');

  // Verify ErrorBoundary renders role-specific error screen & executes async onRetry
  for (const [label, cfg] of [
    ['Admin', adminCfg],
    ['Student', studentCfg],
    ['Agent', agentCfg]
  ] as const) {
    let retryCalled = false;
    const eb = new ErrorBoundary({
      children: React.createElement('div', null, 'OK'),
      isolated: true,
      title: cfg.title,
      message: cfg.errorMessage,
      resetKey: `${cfg.portalView}-${cfg.role}-0`,
      onRetry: async () => { retryCalled = true; }
    });
    // Simulate error state
    eb.state = { hasError: true, error: new Error('Simulated portal load failure'), isRetrying: false };
    const rendered = renderToStaticMarkup(eb.render() as React.ReactElement);

    assert(rendered.includes(cfg.title), `${label} ErrorBoundary displays "${cfg.title}"`);
    assert(rendered.includes(cfg.errorMessage), `${label} ErrorBoundary displays role-specific error message`);
    assert(rendered.includes('Try Again') && rendered.includes('Return Home'), `${label} ErrorBoundary renders Try Again and Return Home buttons`);
    if (label !== 'Admin') {
      assert(!rendered.includes('Admin Command Portal'), `${label} ErrorBoundary NEVER displays "Admin Command Portal"`);
    }

    // Verify Try Again invokes async onRetry and clears error state
    (eb as any).setState = (next: any) => { eb.state = { ...eb.state, ...next }; };
    await (eb as any).handleRetry();
    assert(retryCalled && eb.state.hasError === false, `${label} Try Again runs session/portal retry handler and clears error state`);
  }

  // Verify ErrorBoundary auto-resets when resetKey changes (e.g., Admin -> Student switch)
  const switchEb = new ErrorBoundary({
    children: React.createElement('div', null, 'Portal Content'),
    title: 'Student Portal',
    message: studentCfg.errorMessage,
    resetKey: 'student-dashboard-usr-student-1-STUDENT-0'
  });
  switchEb.state = { hasError: true, error: new Error('Old error'), isRetrying: false };
  (switchEb as any).setState = (next: any) => { switchEb.state = { ...switchEb.state, ...next }; };
  switchEb.componentDidUpdate({
    children: React.createElement('div', null, 'Old Content'),
    title: 'Admin Command Portal',
    message: adminCfg.errorMessage,
    resetKey: 'admin-portal-user-admin-1-ADMIN-0'
  });
  assert(switchEb.state.hasError === false, 'ErrorBoundary automatically clears stale error state when user/portal resetKey changes');

  // Verify createRetryableLazy genuinely re-executes importer when retryKey increments (no permanent rejection lock)
  const { createRetryableLazy } = await import('../src/utils/lazyWithRetry');
  let importCalls = 0;
  const FakePortal: React.FC<{ label: string }> = ({ label }) => React.createElement('div', null, label);
  const RetryableFakePortal = createRetryableLazy(
    async () => {
      importCalls++;
      if (importCalls <= 2) {
        throw new Error(`Simulated chunk failure #${importCalls}`);
      }
      return { default: FakePortal };
    },
    { retries: 0, delayMs: 1, allowAutoReload: false }
  );

  // Attempt 0 (fails)
  const el0: any = RetryableFakePortal({ label: 'Loaded', retryKey: 0 });
  const lazy0 = el0.type;
  assert(typeof lazy0?._init === 'function', 'createRetryableLazy returns a React.lazy element on initial render');
  let threw0 = false;
  try { await lazy0._payload._result(); } catch { threw0 = true; }
  assert(threw0 && importCalls === 1, 'Initial chunk load failure throws cleanly (attempt 1)');

  // Attempt 1 (repeated failure after Try Again #1 — MUST create a new React.lazy instance)
  const el1: any = RetryableFakePortal({ label: 'Loaded', retryKey: 1 });
  const lazy1 = el1.type;
  assert(lazy1 !== lazy0, 'Incrementing retryKey creates a brand-new React.lazy wrapper (defeats permanent rejection cache)');
  let threw1 = false;
  try { await lazy1._payload._result(); } catch { threw1 = true; }
  assert(threw1 && importCalls === 2, 'Repeated failure re-executes dynamic import cleanly (attempt 2)');

  // Attempt 2 (succeeds after Try Again #2)
  const el2: any = RetryableFakePortal({ label: 'Recovered Portal', retryKey: 2 });
  const lazy2 = el2.type;
  const mod2 = await lazy2._payload._result();
  assert(mod2.default === FakePortal && importCalls === 3, 'Try Again succeeds after transient failures and resolves component');

  // Subsequent render uses cached component directly (no extra import call)
  const el3: any = RetryableFakePortal({ label: 'Cached Render', retryKey: 2 });
  const renderedCached = renderToStaticMarkup(el3);
  assert(renderedCached.includes('Cached Render') && importCalls === 3, 'Resolved portal component is cached for instant subsequent renders');

  console.log('\n=======================================================================');
  console.log(`🏁 COMPLETE ISOLATION & PORTAL RECOVERY AUDIT: ${passed} PASSED, ${failed} FAILED`);
  console.log('=======================================================================\n');

  if (failed > 0) process.exit(1);
  process.exit(0);
}

runTests().catch(err => {
  console.error('Fatal test error:', err);
  process.exit(1);
});
