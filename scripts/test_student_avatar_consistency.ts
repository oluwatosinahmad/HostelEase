/**
 * MULTI-STUDENT AVATAR CONSISTENCY & PERSISTENCE VERIFICATION SUITE
 * Tests that Top-Right Profile Menu and Welcome Banner always show each student's
 * actual profile photo (never initials when a photo exists), fallback cleanly when
 * no photo exists, update consistently on change/removal, and survive logout/login.
 */

import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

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
    origin: 'https://hostele.netlify.app'
  },
  localStorage: mockLocalStorage,
  sessionStorage: mockLocalStorage,
  dispatchEvent: () => true,
  addEventListener: () => {},
  removeEventListener: () => {}
};
(global as any).localStorage = mockLocalStorage;
(global as any).sessionStorage = mockLocalStorage;

async function runTests() {
  const { api } = await import('../src/services/api');
  const { safeStorage } = await import('../src/utils/safeStorage');
  const { UserAvatar } = await import('../src/components/UserAvatar');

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

  function extractImgSrc(html: string): string | null {
    const m = html.match(/<img[^>]+src="([^"]+)"/);
    return m ? m[1].replace(/&amp;/g, '&') : null;
  }

  // Exact resolution logic used by StudentDashboard welcome banner & sidebar card
  function resolveBannerAvatar(user: any, dashboardData: any): { fullName: string; avatarUrl: string } {
    const fullName = user?.fullName || dashboardData?.user?.fullName || 'Student';
    const avatarUrl =
      (typeof user?.avatarUrl === 'string' && user.avatarUrl.trim() ? user.avatarUrl.trim() : '') ||
      (typeof dashboardData?.user?.avatarUrl === 'string' && dashboardData.user.avatarUrl.trim() ? dashboardData.user.avatarUrl.trim() : '') ||
      (typeof dashboardData?.user?.avatar_url === 'string' && dashboardData.user.avatar_url.trim() ? dashboardData.user.avatar_url.trim() : '');
    return { fullName, avatarUrl };
  }

  console.log('\n=======================================================================');
  console.log('🧪 MULTI-STUDENT AVATAR & WELCOME BANNER VERIFICATION');
  console.log('=======================================================================\n');

  // -------------------------------------------------------------------------
  // TEST 1: Student 1 — Muhammad with custom uploaded Data URL photo
  // -------------------------------------------------------------------------
  console.log('1. Testing Student 1 (Muhammad — Custom Photo, Dashboard Load, Update, Logout/Login)...');
  const muhammadEmail = `muhammad_${Date.now()}@lautech.edu.ng`;
  const muhammadPhoto1 = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=';
  const muhammadPhoto2 = 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&w=300&q=80';

  const muhReg = await api.auth.register({
    fullName: 'Muhammad Ibrahim',
    email: muhammadEmail,
    password: 'Password123!',
    phone: '+2348012345678',
    role: 'STUDENT',
    avatarUrl: muhammadPhoto1
  });

  assert(Boolean(muhReg.user), 'Muhammad registered successfully');
  assert(muhReg.user.avatarUrl === muhammadPhoto1, 'Muhammad registration preserved his photo');

  const muhDash = await api.student.getDashboard();
  assert(Boolean(muhDash && muhDash.user), 'api.student.getDashboard() succeeded without crashing on Netlify');
  assert(muhDash.user.avatarUrl === muhammadPhoto1, 'dashboardData.user.avatarUrl matches Muhammad photo');

  const muhTopRightHtml = renderToStaticMarkup(
    React.createElement(UserAvatar, { fullName: muhReg.user.fullName, avatarUrl: muhReg.user.avatarUrl, size: 'md' })
  );
  const muhBannerResolved = resolveBannerAvatar(muhReg.user, muhDash);
  const muhBannerHtml = renderToStaticMarkup(
    React.createElement(UserAvatar, { fullName: muhBannerResolved.fullName, avatarUrl: muhBannerResolved.avatarUrl, size: 'xl' })
  );

  assert(extractImgSrc(muhTopRightHtml) === muhammadPhoto1, 'Top-right profile menu renders Muhammad actual photo');
  assert(extractImgSrc(muhBannerHtml) === muhammadPhoto1, 'Welcome banner renders Muhammad actual photo (not initials)');
  assert(!muhBannerHtml.includes('>MU<') && !muhBannerHtml.includes('>MI<'), 'Welcome banner does NOT render MU/MI initials when photo exists');

  // Simulate profile photo change
  const muhUpdateRes = await api.student.updateProfile({
    fullName: 'Muhammad Ibrahim',
    avatarUrl: muhammadPhoto2
  });
  const muhDashAfterUpdate = await api.student.getDashboard();
  const muhUpdatedBanner = resolveBannerAvatar(muhUpdateRes.user, muhDashAfterUpdate);
  const muhUpdatedTopHtml = renderToStaticMarkup(
    React.createElement(UserAvatar, { fullName: muhUpdateRes.user.fullName, avatarUrl: muhUpdateRes.user.avatarUrl, size: 'md' })
  );
  const muhUpdatedBannerHtml = renderToStaticMarkup(
    React.createElement(UserAvatar, { fullName: muhUpdatedBanner.fullName, avatarUrl: muhUpdatedBanner.avatarUrl, size: 'xl' })
  );
  assert(extractImgSrc(muhUpdatedTopHtml) === muhammadPhoto2 && extractImgSrc(muhUpdatedBannerHtml) === muhammadPhoto2, 'Profile photo change updates BOTH top-right menu and welcome banner');

  // Simulate page refresh (getMe)
  const muhMe = await api.auth.getMe();
  assert(muhMe.user?.avatarUrl === muhammadPhoto2, 'getMe() after refresh preserves Muhammad updated photo');

  // Simulate logout & login back in as Muhammad
  safeStorage.purgeUserSessionData();
  assert(safeStorage.getJSON('hostel_ease_user', null) === null, 'Logout purges active session storage');

  const muhRelogin = await api.auth.login({ email: muhammadEmail, password: 'Password123!' });
  const muhDashRelogin = await api.student.getDashboard();
  const muhReloginBanner = resolveBannerAvatar(muhRelogin.user, muhDashRelogin);
  assert(muhRelogin.user?.avatarUrl === muhammadPhoto2, 'After logout/login, top-right user retains Muhammad updated photo');
  assert(muhReloginBanner.avatarUrl === muhammadPhoto2, 'After logout/login, welcome banner retains Muhammad updated photo');

  // -------------------------------------------------------------------------
  // TEST 2: Student 2 — Zainab with a DIFFERENT photo (isolation check)
  // -------------------------------------------------------------------------
  console.log('\n2. Testing Student 2 (Zainab — Different Photo, Strict Account Isolation)...');
  safeStorage.purgeUserSessionData();
  const zainabEmail = `zainab_${Date.now()}@lautech.edu.ng`;
  const zainabPhoto = 'https://images.unsplash.com/photo-1524504388940-b1c1722653e1?auto=format&fit=crop&w=300&q=80';

  const zaiReg = await api.auth.register({
    fullName: 'Zainab Adewale',
    email: zainabEmail,
    password: 'Password123!',
    role: 'STUDENT',
    avatarUrl: zainabPhoto
  });
  const zaiDash = await api.student.getDashboard();
  const zaiBanner = resolveBannerAvatar(zaiReg.user, zaiDash);
  const zaiBannerHtml = renderToStaticMarkup(
    React.createElement(UserAvatar, { fullName: zaiBanner.fullName, avatarUrl: zaiBanner.avatarUrl, size: 'xl' })
  );
  assert(extractImgSrc(zaiBannerHtml) === zainabPhoto, 'Zainab welcome banner renders Zainab own photo');
  assert(extractImgSrc(zaiBannerHtml) !== muhammadPhoto2 && extractImgSrc(zaiBannerHtml) !== muhammadPhoto1, 'Zainab does NOT inherit Muhammad photo');

  // -------------------------------------------------------------------------
  // TEST 3: Student 3 — Chinedu with NO photo (initials fallback)
  // -------------------------------------------------------------------------
  console.log('\n3. Testing Student 3 (Chinedu — No Profile Photo, Clean Initials Fallback)...');
  safeStorage.purgeUserSessionData();
  const chineduEmail = `chinedu_${Date.now()}@lautech.edu.ng`;

  const chiReg = await api.auth.register({
    fullName: 'Chinedu Okafor',
    email: chineduEmail,
    password: 'Password123!',
    role: 'STUDENT',
    avatarUrl: ''
  });
  const chiDash = await api.student.getDashboard();
  const chiBanner = resolveBannerAvatar(chiReg.user, chiDash);
  const chiTopHtml = renderToStaticMarkup(
    React.createElement(UserAvatar, { fullName: chiReg.user.fullName, avatarUrl: chiReg.user.avatarUrl, size: 'md' })
  );
  const chiBannerHtml = renderToStaticMarkup(
    React.createElement(UserAvatar, { fullName: chiBanner.fullName, avatarUrl: chiBanner.avatarUrl, size: 'xl' })
  );
  assert(!chiTopHtml.includes('<img') && chiTopHtml.includes('>CO<'), 'Top-right menu shows CO initials when student has no photo');
  assert(!chiBannerHtml.includes('<img') && chiBannerHtml.includes('>CO<'), 'Welcome banner shows CO initials when student has no photo');

  // -------------------------------------------------------------------------
  // TEST 4: Existing Demo Student Account (student@lautech.edu.ng)
  // -------------------------------------------------------------------------
  console.log('\n4. Testing Existing Student Account (student@lautech.edu.ng)...');
  safeStorage.purgeUserSessionData();
  const demoLogin = await api.auth.login({ email: 'student@lautech.edu.ng', password: 'Student123!' });
  const demoDash = await api.student.getDashboard();
  const demoBanner = resolveBannerAvatar(demoLogin.user, demoDash);
  const demoBannerHtml = renderToStaticMarkup(
    React.createElement(UserAvatar, { fullName: demoBanner.fullName, avatarUrl: demoBanner.avatarUrl, size: 'xl' })
  );
  assert(Boolean(demoLogin.user?.avatarUrl), 'Existing demo student has profile photo');
  assert(extractImgSrc(demoBannerHtml) === demoLogin.user.avatarUrl, 'Existing demo student welcome banner displays actual profile photo');

  // -------------------------------------------------------------------------
  // TEST 5: Relative /uploads/ Avatar Path Resolution on Netlify
  // -------------------------------------------------------------------------
  console.log('\n5. Testing Relative /uploads/ Avatar Path Resolution on Netlify...');
  const relHtml = renderToStaticMarkup(
    React.createElement(UserAvatar, { fullName: 'Muhammad', avatarUrl: '/uploads/muhammad-avatar.jpg', size: 'xl' })
  );
  assert(
    relHtml.includes('https://hostelease.oluwatosinahmad.workers.dev/uploads/muhammad-avatar.jpg'),
    'UserAvatar resolves relative /uploads/ path to cloud backend origin on Netlify'
  );

  // -------------------------------------------------------------------------
  // TEST 6: Explicit Photo Removal Reverts Both Banner & Top-Right to Initials
  // -------------------------------------------------------------------------
  console.log('\n6. Testing Explicit Photo Removal Reverts to Initials...');
  const clearedRes = await api.student.updateProfile({
    fullName: demoLogin.user.fullName,
    avatarUrl: ''
  });
  const clearedDash = await api.student.getDashboard();
  const clearedBanner = resolveBannerAvatar(clearedRes.user, clearedDash);
  const clearedBannerHtml = renderToStaticMarkup(
    React.createElement(UserAvatar, { fullName: clearedBanner.fullName, avatarUrl: clearedBanner.avatarUrl, size: 'xl' })
  );
  assert(!clearedBannerHtml.includes('<img') && clearedBannerHtml.includes('>TA<'), 'Removing photo cleanly falls back to initials in welcome banner');

  console.log('\n=======================================================================');
  console.log(`🏁 AVATAR CONSISTENCY TEST RESULTS: ${passed} PASSED, ${failed} FAILED`);
  console.log('=======================================================================\n');

  if (failed > 0) process.exit(1);
  process.exit(0);
}

runTests().catch(err => {
  console.error('Fatal test error:', err);
  process.exit(1);
});
