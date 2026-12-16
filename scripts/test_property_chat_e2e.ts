import express from 'express';
import http from 'http';
import crypto from 'crypto';
import db from '../server/db';
import authRoutes from '../server/routes/authRoutes';
import messageRoutes from '../server/routes/messageRoutes';
import { handleUserDirectoryRequest, BlobStoreAdapter } from '../netlify/functions/user-directory';
import type { TrustedPropertyInfo } from '../netlify/functions/messagingHandler';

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
  console.log('💬 HOSTELEASE PROPERTY CHAT & AGENT MESSAGING — FULL E2E ACCEPTANCE SUITE');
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

  const prevRequireOtp = process.env.REQUIRE_EMAIL_OTP;
  process.env.REQUIRE_EMAIL_OTP = 'false';

  const initialUsersCount = (db.prepare('SELECT COUNT(*) as c FROM users').get() as any).c;
  const initialPropsCount = (db.prepare('SELECT COUNT(*) as c FROM properties').get() as any).c;
  const initialConvsCount = (db.prepare('SELECT COUNT(*) as c FROM conversations').get() as any).c;

  const ts = Date.now();
  const studentAEmail = `chat_student_a_${ts}@lautech.edu.ng`;
  const studentBEmail = `chat_student_b_${ts}@lautech.edu.ng`;
  const agentAEmail = `chat_agent_a_${ts}@hostelease.ng`;
  const agentBEmail = `chat_agent_b_${ts}@hostelease.ng`;
  const propAId = `prop-chat-a-${ts}`;
  const propBId = `prop-chat-b-${ts}`;

  const app = express();
  app.use(express.json());
  app.use('/api/auth', authRoutes);
  app.use('/api/messages', messageRoutes);

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const port = (server.address() as any).port;
  const baseUrl = `http://127.0.0.1:${port}`;

  const apiCall = async (path: string, init?: RequestInit) => {
    const res = await fetch(`${baseUrl}${path}`, init);
    const json = await res.json().catch(() => ({}));
    return { status: res.status, json };
  };

  const createdUserIds: string[] = [];
  const createdConvIds: string[] = [];

  try {
    console.log('--- PART A: Localhost Express + SQLite (data/hostel_ease.db) ---');

    // Unauthenticated access rejected
    const unauth = await apiCall('/api/messages/conversations');
    assert(unauth.status === 401, '[Localhost] Unauthenticated GET /api/messages/conversations rejected (401)');

    // Register 2 Students and 2 Agents
    const reg = async (email: string, fullName: string, role: 'STUDENT' | 'PROVIDER') => {
      const r = await apiCall('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password: 'ChatTestPassword1!', fullName, role })
      });
      if (r.json.user?.id) createdUserIds.push(r.json.user.id);
      return r.json;
    };

    const studentA = await reg(studentAEmail, 'Student Alpha', 'STUDENT');
    const studentB = await reg(studentBEmail, 'Student Beta', 'STUDENT');
    const agentA = await reg(agentAEmail, 'Agent Alpha', 'PROVIDER');
    const agentB = await reg(agentBEmail, 'Agent Beta', 'PROVIDER');

    assert(Boolean(studentA.token && studentB.token && agentA.token && agentB.token), '[Localhost] Two Students and two Agents registered cleanly');

    // Create 2 real property listings owned by Agent A and Agent B respectively (using real university/area FKs)
    const sampleFk = db.prepare('SELECT university_id, area_id FROM properties LIMIT 1').get() as any;
    const realUniId = sampleFk?.university_id || 'lautech-ogbomoso';
    const realAreaId = sampleFk?.area_id || 'area-under-g';

    db.prepare(`
      INSERT INTO properties (id, title, slug, description, address, provider_id, university_id, distance_from_campus_km, property_type, area_id, verification_status, availability_status)
      VALUES (?, 'Alpha Royal Lodge', ?, 'Verified student lodge', 'Under G Gate, Ogbomoso', ?, ?, 0.4, 'SELF_CONTAIN', ?, 'VERIFIED', 'AVAILABLE')
    `).run(propAId, `alpha-lodge-${ts}`, agentA.user.id, realUniId, realAreaId);

    db.prepare(`
      INSERT INTO properties (id, title, slug, description, address, provider_id, university_id, distance_from_campus_km, property_type, area_id, verification_status, availability_status)
      VALUES (?, 'Beta Executive Suites', ?, 'Verified student suites', 'Adenike Junction, Ogbomoso', ?, ?, 0.8, 'SELF_CONTAIN', ?, 'VERIFIED', 'AVAILABLE')
    `).run(propBId, `beta-suites-${ts}`, agentB.user.id, realUniId, realAreaId);

    // 1. Non-existent property returns 404 (never fabricates fake property)
    const missingProp = await apiCall('/api/messages/conversations', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${studentA.token}` },
      body: JSON.stringify({ propertyId: 'prop-does-not-exist-999' })
    });
    assert(missingProp.status === 404, '[Localhost] Non-existent property returns HTTP 404 (never fabricates fake property)');

    // 2. Student A clicks Chat on Agent A's hostel (even with spoofed providerId/studentId in payload!)
    const startA = await apiCall('/api/messages/conversations', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${studentA.token}` },
      body: JSON.stringify({
        propertyId: propAId,
        providerId: agentB.user.id, // Attempted spoof — MUST be ignored!
        studentId: studentB.user.id // Attempted spoof — MUST be ignored!
      })
    });
    const convAId = startA.json.conversationId;
    if (convAId) createdConvIds.push(convAId);
    assert(
      startA.status === 201 && Boolean(convAId) && startA.json.conversation?.providerId === agentA.user.id && startA.json.conversation?.studentId === studentA.user.id,
      '[Localhost] Student A opens real conversation with responsible Agent A (ignores spoofed IDs)'
    );

    // 3. Reopening Chat for same property reuses exact existing conversation (idempotent, zero duplicates)
    const startA2 = await apiCall('/api/messages/conversations', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${studentA.token}` },
      body: JSON.stringify({ propertyId: propAId })
    });
    assert(
      startA2.status === 200 && startA2.json.conversationId === convAId && startA2.json.created === false,
      '[Localhost] Reopening Chat on same property reuses existing conversationId (zero duplicates)'
    );

    // 4. Student A sends a message
    const sendA = await apiCall(`/api/messages/conversations/${encodeURIComponent(convAId)}/messages`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${studentA.token}` },
      body: JSON.stringify({ content: 'Hello Agent Alpha, is Alpha Royal Lodge available?' })
    });
    assert(
      sendA.status === 201 && sendA.json.message?.content === 'Hello Agent Alpha, is Alpha Royal Lodge available?' && !sendA.json.autoReply,
      '[Localhost] Student A sends real message (zero fake auto-replies)'
    );

    // 5. Agent A sees Student A's conversation with unreadCount=1 and replies
    const agentAList = await apiCall('/api/messages/conversations', {
      headers: { Authorization: `Bearer ${agentA.token}` }
    });
    assert(
      agentAList.status === 200 && agentAList.json.conversations.length === 1 && agentAList.json.conversations[0].id === convAId && agentAList.json.conversations[0].unreadCount === 1,
      '[Localhost] Agent A receives Student A conversation with accurate unreadCount=1'
    );

    const agentAReply = await apiCall(`/api/messages/conversations/${encodeURIComponent(convAId)}/messages`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${agentA.token}` },
      body: JSON.stringify({ content: 'Yes, two self-contain units are available for inspection!' })
    });
    assert(agentAReply.status === 201, '[Localhost] Agent A sends reply successfully');

    // 6. Student A refreshes/reopens conversation and sees full persisted history
    const studentADetail = await apiCall(`/api/messages/conversations/${encodeURIComponent(convAId)}`, {
      headers: { Authorization: `Bearer ${studentA.token}` }
    });
    assert(
      studentADetail.status === 200 &&
        studentADetail.json.messages?.length === 2 &&
        studentADetail.json.messages[0].content === 'Hello Agent Alpha, is Alpha Royal Lodge available?' &&
        studentADetail.json.messages[1].content === 'Yes, two self-contain units are available for inspection!',
      '[Localhost] Student A sees both messages persisted cleanly on reload'
    );

    // 7. Student B starts conversation with Agent B for Property B
    const startB = await apiCall('/api/messages/conversations', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${studentB.token}` },
      body: JSON.stringify({ propertyId: propBId, initialMessage: 'Hi Agent Beta, asking about Beta Executive Suites' })
    });
    const convBId = startB.json.conversationId;
    if (convBId) createdConvIds.push(convBId);
    assert(
      startB.status === 201 && startB.json.conversation?.providerId === agentB.user.id,
      '[Localhost] Student B starts separate conversation with Agent B for Property B'
    );

    // 8. Strict Participant Isolation (403 on unauthorized access)
    const studentAList = await apiCall('/api/messages/conversations', {
      headers: { Authorization: `Bearer ${studentA.token}` }
    });
    assert(
      studentAList.json.conversations.length === 1 && studentAList.json.conversations[0].id === convAId,
      '[Localhost] Student A sees ONLY their own conversation'
    );

    const agentBList = await apiCall('/api/messages/conversations', {
      headers: { Authorization: `Bearer ${agentB.token}` }
    });
    assert(
      agentBList.json.conversations.length === 1 && agentBList.json.conversations[0].id === convBId,
      '[Localhost] Agent B sees ONLY their own property conversation'
    );

    const sAToSB = await apiCall(`/api/messages/conversations/${encodeURIComponent(convBId)}`, {
      headers: { Authorization: `Bearer ${studentA.token}` }
    });
    assert(sAToSB.status === 403, '[Localhost] Student A blocked (403) from reading Student B conversation');

    const sAToSBPost = await apiCall(`/api/messages/conversations/${encodeURIComponent(convBId)}/messages`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${studentA.token}` },
      body: JSON.stringify({ content: 'Intrusion attempt' })
    });
    assert(sAToSBPost.status === 403, '[Localhost] Student A blocked (403) from sending message in Student B conversation');

    const aAToAB = await apiCall(`/api/messages/conversations/${encodeURIComponent(convBId)}`, {
      headers: { Authorization: `Bearer ${agentA.token}` }
    });
    assert(aAToAB.status === 403, '[Localhost] Agent A blocked (403) from reading Agent B conversation');

    const aAStartOnPropB = await apiCall('/api/messages/conversations', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${agentA.token}` },
      body: JSON.stringify({ propertyId: propBId, studentId: studentB.user.id })
    });
    assert(aAStartOnPropB.status === 403, '[Localhost] Agent A blocked (403) from starting conversation on Agent B property');

    const nonexistentGet = await apiCall(`/api/messages/conversations/conv_fake_${crypto.randomUUID()}`, {
      headers: { Authorization: `Bearer ${studentA.token}` }
    });
    assert(nonexistentGet.status === 404, '[Localhost] GET on non-existent conversation returns 404 (never auto-creates)');

    // =========================================================================
    // PART B: Netlify Serverless Function + Netlify Blobs (messagingHandler.ts)
    // =========================================================================
    console.log('\n--- PART B: Netlify Function + Durable Blobs (messagingHandler.ts) ---');

    const memStore = createMemoryBlobStore();
    const customProps = new Map<string, TrustedPropertyInfo>();

    const callNetlify = async (path: string, init?: RequestInit) => {
      const req = new Request(`https://hostele.netlify.app${path}`, init);
      const res = await handleUserDirectoryRequest(
        req,
        memStore,
        undefined,
        async (propId) => customProps.get(propId) || null
      );
      return { status: res.status, json: await res.json().catch(() => ({})) };
    };

    const nfUnauth = await callNetlify('/api/messages/conversations');
    assert(nfUnauth.status === 401, '[Netlify] Unauthenticated GET /api/messages/conversations rejected (401)');

    const nfReg = async (email: string, fullName: string, role: 'STUDENT' | 'PROVIDER') => {
      const r = await callNetlify('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password: 'ChatTestPassword1!', fullName, role })
      });
      return r.json;
    };

    const nfStudentA = await nfReg(`nf_sa_${ts}@lautech.edu.ng`, 'Netlify Student A', 'STUDENT');
    const nfStudentB = await nfReg(`nf_sb_${ts}@lautech.edu.ng`, 'Netlify Student B', 'STUDENT');
    const nfAgentA = await nfReg(`nf_aa_${ts}@hostelease.ng`, 'Netlify Agent A', 'PROVIDER');
    const nfAgentB = await nfReg(`nf_ab_${ts}@hostelease.ng`, 'Netlify Agent B', 'PROVIDER');

    customProps.set(propAId, {
      id: propAId,
      title: 'Alpha Royal Lodge',
      address: 'Under G Gate, Ogbomoso',
      areaName: 'Under G',
      propertyType: 'SELF_CONTAIN',
      distanceFromCampusKm: 0.3,
      rentAmount: 220000,
      totalMandatoryCost: 255000,
      coverImage: 'https://images.unsplash.com/photo-1555854877-bab0e564b8d5?auto=format&fit=crop&w=1200&q=80',
      providerId: nfAgentA.user.id
    });
    customProps.set(propBId, {
      id: propBId,
      title: 'Beta Executive Suites',
      address: 'Adenike Junction, Ogbomoso',
      areaName: 'Adenike',
      propertyType: 'SELF_CONTAIN',
      distanceFromCampusKm: 0.7,
      rentAmount: 180000,
      totalMandatoryCost: 210000,
      coverImage: 'https://images.unsplash.com/photo-1555854877-bab0e564b8d5?auto=format&fit=crop&w=1200&q=80',
      providerId: nfAgentB.user.id
    });

    const nfStartA = await callNetlify('/api/messages/conversations', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${nfStudentA.token}` },
      body: JSON.stringify({ propertyId: propAId, providerId: nfAgentB.user.id })
    });
    const nfConvAId = nfStartA.json.conversationId;
    assert(
      nfStartA.status === 201 && Boolean(nfConvAId) && nfStartA.json.conversation?.providerId === nfAgentA.user.id,
      '[Netlify] Student A opens real conversation with responsible Agent A (ignores spoofed providerId)'
    );

    const nfStartA2 = await callNetlify('/api/messages/conversations', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${nfStudentA.token}` },
      body: JSON.stringify({ propertyId: propAId })
    });
    assert(
      nfStartA2.status === 200 && nfStartA2.json.conversationId === nfConvAId,
      '[Netlify] Reopening Chat reuses existing conversationId (zero duplicates)'
    );

    const nfSendA = await callNetlify(`/api/messages/conversations/${encodeURIComponent(nfConvAId)}/messages`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${nfStudentA.token}` },
      body: JSON.stringify({ content: 'Hello from Netlify Student A!' })
    });
    assert(nfSendA.status === 201, '[Netlify] Student A sends message cleanly');

    const nfAgentAList = await callNetlify('/api/messages/conversations', {
      headers: { Authorization: `Bearer ${nfAgentA.token}` }
    });
    assert(
      nfAgentAList.status === 200 && nfAgentAList.json.conversations.length === 1 && nfAgentAList.json.conversations[0].unreadCount === 1,
      '[Netlify] Agent A sees Student A conversation with unreadCount=1'
    );

    const nfReplyA = await callNetlify(`/api/messages/conversations/${encodeURIComponent(nfConvAId)}/messages`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${nfAgentA.token}` },
      body: JSON.stringify({ content: 'Welcome! Room is ready for inspection.' })
    });
    assert(nfReplyA.status === 201, '[Netlify] Agent A replies cleanly');

    const nfDetailA = await callNetlify(`/api/messages/conversations/${encodeURIComponent(nfConvAId)}`, {
      headers: { Authorization: `Bearer ${nfStudentA.token}` }
    });
    assert(
      nfDetailA.status === 200 && nfDetailA.json.messages?.length === 2,
      '[Netlify] Student A reloads conversation and sees full message history'
    );

    const nfStartB = await callNetlify('/api/messages/conversations', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${nfStudentB.token}` },
      body: JSON.stringify({ propertyId: propBId, initialMessage: 'Hello Agent B' })
    });
    const nfConvBId = nfStartB.json.conversationId;
    assert(nfStartB.status === 201 && nfStartB.json.conversation?.providerId === nfAgentB.user.id, '[Netlify] Student B starts conversation with Agent B');

    const nfSAToSB = await callNetlify(`/api/messages/conversations/${encodeURIComponent(nfConvBId)}`, {
      headers: { Authorization: `Bearer ${nfStudentA.token}` }
    });
    assert(nfSAToSB.status === 403, '[Netlify] Student A blocked (403) from Student B conversation');

    const nfAAToAB = await callNetlify(`/api/messages/conversations/${encodeURIComponent(nfConvBId)}`, {
      headers: { Authorization: `Bearer ${nfAgentA.token}` }
    });
    assert(nfAAToAB.status === 403, '[Netlify] Agent A blocked (403) from Agent B conversation');

    const nfAAStartPropB = await callNetlify('/api/messages/conversations', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${nfAgentA.token}` },
      body: JSON.stringify({ propertyId: propBId, studentId: nfStudentB.user.id })
    });
    assert(nfAAStartPropB.status === 403, '[Netlify] Agent A blocked (403) from starting conversation on Agent B property');
  } finally {
    if (prevRequireOtp === undefined) delete process.env.REQUIRE_EMAIL_OTP;
    else process.env.REQUIRE_EMAIL_OTP = prevRequireOtp;

    await new Promise<void>((resolve) => server.close(() => resolve()));

    // Clean up ONLY synthetic test records from SQLite
    for (const cid of createdConvIds) {
      db.prepare('DELETE FROM messages WHERE conversation_id = ?').run(cid);
      db.prepare('DELETE FROM notifications WHERE conversation_id = ?').run(cid);
      db.prepare('DELETE FROM conversations WHERE id = ?').run(cid);
    }
    db.prepare('DELETE FROM properties WHERE id IN (?, ?)').run(propAId, propBId);
    for (const uid of createdUserIds) {
      db.prepare('DELETE FROM notifications WHERE user_id = ?').run(uid);
      db.prepare('DELETE FROM user_presence WHERE user_id = ?').run(uid);
      db.prepare('DELETE FROM student_profiles WHERE user_id = ?').run(uid);
      db.prepare('DELETE FROM provider_profiles WHERE user_id = ?').run(uid);
      db.prepare('DELETE FROM users WHERE id = ?').run(uid);
    }

    const finalUsers = (db.prepare('SELECT COUNT(*) as c FROM users').get() as any).c;
    const finalProps = (db.prepare('SELECT COUNT(*) as c FROM properties').get() as any).c;
    const finalConvs = (db.prepare('SELECT COUNT(*) as c FROM conversations').get() as any).c;
    assert(
      finalUsers === initialUsersCount && finalProps === initialPropsCount && finalConvs === initialConvsCount,
      `Existing SQLite data preserved intact (users=${finalUsers}, properties=${finalProps}, conversations=${finalConvs})`
    );
  }

  console.log('\n===========================================================================');
  console.log(`🏁 PROPERTY CHAT & MESSAGING E2E SUITE: ${passed} PASSED, ${failed} FAILED`);
  console.log('===========================================================================\n');

  if (failed > 0) process.exit(1);
}

run().catch((err) => {
  console.error('Fatal test error:', err);
  process.exit(1);
});
