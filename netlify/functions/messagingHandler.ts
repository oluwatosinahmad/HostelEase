import crypto from 'crypto';
import snapshotData from '../../src/data/initialDataSnapshot.json';
import type { BlobStoreAdapter, DurableUserRecord } from './user-directory';

const CONVERSATIONS_KEY = 'conversations-v1';
const PRESENCE_KEY = 'presence-v1';
const TYPING_KEY = 'typing-v1';
const REPORTS_KEY = 'message-reports-v1';
const CALLS_KEY = 'webrtc-calls-v1';
const CALL_RING_TTL_MS = 65_000;
const CALL_MAX_RETENTION_MS = 2 * 60 * 60 * 1000; // 2 hours cleanup
const DEFAULT_COVER_IMAGE =
  'https://images.unsplash.com/photo-1555854877-bab0e564b8d5?auto=format&fit=crop&w=1200&q=85';

export interface DurableCallSession {
  id: string;
  conversationId: string;
  propertyId: string;
  propertyTitle: string;
  callerId: string;
  callerName: string;
  callerRole: string;
  callerAvatar: string | null;
  calleeId: string;
  calleeName: string;
  calleeRole: string;
  calleeAvatar: string | null;
  calleePhone: string | null;
  callType: 'VOICE' | 'VIDEO';
  status: 'RINGING' | 'ACTIVE' | 'DECLINED' | 'ENDED' | 'MISSED';
  offer: any;
  answer: any | null;
  callerIceCandidates: any[];
  calleeIceCandidates: any[];
  createdAt: string;
  answeredAt: string | null;
  endedAt: string | null;
  endedBy: string | null;
}

export interface DurableConversation {
  id: string;
  propertyId: string;
  propertyTitle: string;
  propertyAddress: string;
  propertyType: string;
  distanceFromCampusKm: number;
  rentAmount: number;
  totalMandatoryCost: number;
  areaName: string;
  propertyCoverImage: string;
  studentId: string;
  providerId: string;
  lastMessageText: string;
  lastMessageAt: string;
  status: 'ACTIVE' | 'ARCHIVED';
  createdAt: string;
  updatedAt: string;
}

export interface DurableMessage {
  id: string;
  conversationId: string;
  senderId: string;
  senderRole: string;
  messageType: string;
  content: string;
  metadata: Record<string, any> | null;
  isRead: boolean;
  readAt: string | null;
  createdAt: string;
}

export interface TrustedPropertyInfo {
  id: string;
  slug?: string;
  title: string;
  address: string;
  areaName: string;
  propertyType: string;
  distanceFromCampusKm: number;
  rentAmount: number;
  totalMandatoryCost: number;
  coverImage: string;
  providerId: string;
}

export interface MessagingHandlerDeps {
  store: BlobStoreAdapter;
  authenticateRequest: (
    req: Request,
    store: BlobStoreAdapter
  ) => Promise<{ user: DurableUserRecord; claims: any } | null>;
  loadUsers: (store: BlobStoreAdapter) => Promise<DurableUserRecord[]>;
  jsonResponse: (data: unknown, status?: number) => Response;
  propertyResolverOverride?: (propertyId: string) => Promise<TrustedPropertyInfo | null>;
}

function messagesKeyFor(conversationId: string): string {
  return `messages-conv-${conversationId}`;
}

function normalizePropertyFromRaw(raw: any): TrustedPropertyInfo | null {
  if (!raw || !raw.id) return null;
  const providerId = String(
    raw.provider_id || raw.providerId || raw.provider?.id || ''
  ).trim();
  if (!providerId) return null;

  const rentAmount = Number(
    raw.priceSummary?.rentAmount ?? raw.rent_amount ?? raw.rentAmount ?? 0
  );
  const totalMandatoryCost = Number(
    raw.priceSummary?.totalMandatoryCost ?? raw.total_mandatory_cost ?? raw.totalMandatoryCost ?? rentAmount
  );

  return {
    id: String(raw.id),
    slug: raw.slug ? String(raw.slug) : undefined,
    title: String(raw.title || 'Hostel Accommodation'),
    address: String(raw.address || 'LAUTECH Area, Ogbomoso'),
    areaName: String(raw.area?.name || raw.areaName || raw.area_name || 'Under G'),
    propertyType: String(raw.propertyType || raw.property_type || 'SELF_CONTAIN'),
    distanceFromCampusKm: Number(raw.distanceFromCampusKm ?? raw.distance_from_campus_km ?? 0.5),
    rentAmount,
    totalMandatoryCost,
    coverImage: String(raw.coverImage || raw.cover_image || DEFAULT_COVER_IMAGE),
    providerId
  };
}

async function resolveTrustedProperty(
  propertyIdOrSlug: string,
  override?: (propertyId: string) => Promise<TrustedPropertyInfo | null>
): Promise<TrustedPropertyInfo | null> {
  const cleanId = String(propertyIdOrSlug || '').trim();
  if (!cleanId) return null;

  if (override) {
    const durableMatch = await override(cleanId);
    if (durableMatch) return durableMatch;
  }

  // 1. Resolve from trusted built-in database snapshot (all seeded/exported LAUTECH properties)
  const snapshotProps: any[] = Array.isArray((snapshotData as any)?.properties)
    ? (snapshotData as any).properties
    : [];
  const snapMatch = snapshotProps.find(
    (p) => String(p.id) === cleanId || (p.slug && String(p.slug) === cleanId)
  );
  if (snapMatch) {
    return normalizePropertyFromRaw(snapMatch);
  }

  // 2. Fallback: verify newly created property directly from trusted backend properties API
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4000);
    const res = await fetch(
      `https://hostelease.oluwatosinahmad.workers.dev/api/properties/${encodeURIComponent(cleanId)}`,
      { signal: controller.signal }
    );
    clearTimeout(timer);
    if (res.ok) {
      const json = (await res.json().catch(() => null)) as any;
      const prop = json?.property || json;
      if (prop && prop.id) {
        return normalizePropertyFromRaw(prop);
      }
    }
  } catch {
    // Trusted remote lookup unavailable
  }

  return null;
}

function isUserParticipant(conv: DurableConversation, user: DurableUserRecord): boolean {
  if (!conv || !user) return false;
  if (user.role === 'ADMIN') return true;
  return conv.studentId === user.id || conv.providerId === user.id;
}

function isOnlineFromTimestamp(ts?: string | null): boolean {
  if (!ts) return false;
  const ms = Date.parse(ts);
  return !Number.isNaN(ms) && Date.now() - ms < 65_000;
}

async function loadConversations(store: BlobStoreAdapter): Promise<DurableConversation[]> {
  const data = await store.getJSON<DurableConversation[]>(CONVERSATIONS_KEY);
  return Array.isArray(data) ? data : [];
}

async function saveConversations(store: BlobStoreAdapter, convs: DurableConversation[]): Promise<void> {
  await store.setJSON(CONVERSATIONS_KEY, convs);
}

async function loadMessages(store: BlobStoreAdapter, conversationId: string): Promise<DurableMessage[]> {
  const data = await store.getJSON<DurableMessage[]>(messagesKeyFor(conversationId));
  return Array.isArray(data) ? data : [];
}

async function saveMessages(
  store: BlobStoreAdapter,
  conversationId: string,
  messages: DurableMessage[]
): Promise<void> {
  await store.setJSON(messagesKeyFor(conversationId), messages);
}

async function touchPresence(store: BlobStoreAdapter, userId: string): Promise<Record<string, string>> {
  const map = (await store.getJSON<Record<string, string>>(PRESENCE_KEY)) || {};
  map[userId] = new Date().toISOString();
  await store.setJSON(PRESENCE_KEY, map);
  return map;
}

async function getPresenceMap(store: BlobStoreAdapter): Promise<Record<string, string>> {
  return (await store.getJSON<Record<string, string>>(PRESENCE_KEY)) || {};
}

function buildConversationSummary(
  conv: DurableConversation,
  viewer: DurableUserRecord,
  usersById: Map<string, DurableUserRecord>,
  presenceMap: Record<string, string>,
  unreadCount: number
) {
  const student = usersById.get(conv.studentId);
  const provider = usersById.get(conv.providerId);
  const isViewerStudent = viewer.role === 'STUDENT';
  const otherUser = isViewerStudent ? provider : student;
  const otherLastSeen = otherUser ? presenceMap[otherUser.id] || null : null;
  const cover = conv.propertyCoverImage || DEFAULT_COVER_IMAGE;
  const bestAvatar = otherUser?.avatarUrl || cover;

  return {
    id: conv.id,
    propertyId: conv.propertyId,
    propertyTitle: conv.propertyTitle,
    propertyAddress: conv.propertyAddress,
    propertyCoverImage: cover,
    areaName: conv.areaName,
    studentId: conv.studentId,
    studentName: student?.fullName || 'Student',
    providerId: conv.providerId,
    providerName: provider?.fullName || 'Verified Agent',
    avatarUrl: bestAvatar,
    providerAvatarUrl: provider?.avatarUrl || cover,
    studentAvatarUrl: student?.avatarUrl || null,
    isOnline: isOnlineFromTimestamp(otherLastSeen),
    lastSeenAt: otherLastSeen,
    lastMessageText: conv.lastMessageText || 'No messages yet',
    lastMessageAt: conv.lastMessageAt || conv.createdAt,
    unreadCount,
    status: conv.status || 'ACTIVE',
    createdAt: conv.createdAt
  };
}

function buildConversationDetail(
  conv: DurableConversation,
  usersById: Map<string, DurableUserRecord>,
  presenceMap: Record<string, string>,
  messages: DurableMessage[],
  typingUser: { userId: string; userName: string } | null
) {
  const student = usersById.get(conv.studentId);
  const provider = usersById.get(conv.providerId);
  const studentLastSeen = presenceMap[conv.studentId] || null;
  const providerLastSeen = presenceMap[conv.providerId] || null;
  const cover = conv.propertyCoverImage || DEFAULT_COVER_IMAGE;

  return {
    conversation: {
      id: conv.id,
      property: {
        id: conv.propertyId,
        title: conv.propertyTitle,
        address: conv.propertyAddress,
        areaName: conv.areaName,
        propertyType: conv.propertyType || 'SELF_CONTAIN',
        distanceFromCampusKm: conv.distanceFromCampusKm ?? 0.5,
        rentAmount: conv.rentAmount || 0,
        totalMandatoryCost: conv.totalMandatoryCost || conv.rentAmount || 0,
        coverImage: cover
      },
      student: {
        id: conv.studentId,
        name: student?.fullName || 'Student',
        avatarUrl: student?.avatarUrl || null,
        phone: student?.phone || null,
        isOnline: isOnlineFromTimestamp(studentLastSeen),
        lastSeenAt: studentLastSeen
      },
      provider: {
        id: conv.providerId,
        name: provider?.fullName || 'Verified Agent',
        avatarUrl: provider?.avatarUrl || cover,
        phone: provider?.phone || null,
        isOnline: isOnlineFromTimestamp(providerLastSeen),
        lastSeenAt: providerLastSeen
      },
      status: conv.status || 'ACTIVE',
      createdAt: conv.createdAt
    },
    typingUser,
    messages
  };
}

export async function handleMessagingRequest(
  req: Request,
  pathname: string,
  deps: MessagingHandlerDeps
): Promise<Response | null> {
  if (!pathname.startsWith('/api/messages') && !pathname.startsWith('/api/presence')) {
    return null;
  }

  const { store, authenticateRequest, loadUsers, jsonResponse, propertyResolverOverride } = deps;

  // All messaging & presence routes require valid authenticated session
  const auth = await authenticateRequest(req, store);
  if (!auth) {
    return jsonResponse({ error: 'Authentication required' }, 401);
  }
  const authUser = auth.user;

  // =========================================================================
  // PRESENCE HEARTBEAT & OFFLINE
  // =========================================================================
  if (pathname === '/api/presence/heartbeat' && req.method === 'POST') {
    await touchPresence(store, authUser.id);
    return jsonResponse({ success: true, timestamp: new Date().toISOString() }, 200);
  }

  if (pathname === '/api/presence/offline' && req.method === 'POST') {
    const map = await getPresenceMap(store);
    delete map[authUser.id];
    await store.setJSON(PRESENCE_KEY, map);
    return jsonResponse({ success: true }, 200);
  }

  // =========================================================================
  // REAL-TIME WEBRTC VOICE & VIDEO CALL SIGNALING (Student <-> Real Agent)
  // =========================================================================
  if (pathname.startsWith('/api/messages/calls')) {
    const now = Date.now();
    const rawCalls = (await store.getJSON<DurableCallSession[]>(CALLS_KEY)) || [];
    let callsChanged = false;
    const calls: DurableCallSession[] = [];
    for (const c of rawCalls) {
      const createdMs = Date.parse(c.createdAt || '');
      if (!isNaN(createdMs) && now - createdMs > CALL_MAX_RETENTION_MS) {
        callsChanged = true;
        continue;
      }
      if (c.status === 'RINGING' && !isNaN(createdMs) && now - createdMs > CALL_RING_TTL_MS) {
        c.status = 'MISSED';
        c.endedAt = new Date(now).toISOString();
        callsChanged = true;
      }
      calls.push(c);
    }
    if (callsChanged) {
      await store.setJSON(CALLS_KEY, calls);
    }

    // 1. POST /api/messages/calls/initiate — Caller initiates a real call to the conversation's other party
    if (pathname === '/api/messages/calls/initiate' && req.method === 'POST') {
      await touchPresence(store, authUser.id);
      let body: any = {};
      try {
        body = await req.json();
      } catch {
        return jsonResponse({ error: 'Invalid JSON request body' }, 400);
      }

      const conversationId = String(body.conversationId || '').trim();
      const callType: 'VOICE' | 'VIDEO' = body.callType === 'VIDEO' ? 'VIDEO' : 'VOICE';
      const offer = body.offer || null;

      if (!conversationId || !offer) {
        return jsonResponse({ error: 'conversationId and WebRTC offer are required' }, 400);
      }

      const [convs, users] = await Promise.all([loadConversations(store), loadUsers(store)]);
      const conv = convs.find((c) => c.id === conversationId);
      if (!conv) {
        return jsonResponse({ error: 'Conversation not found' }, 404);
      }
      if (!isUserParticipant(conv, authUser)) {
        return jsonResponse({ error: 'Access denied: You are not a participant of this conversation' }, 403);
      }

      // Resolve the REAL target callee strictly from trusted conversation participants!
      const isCallerProvider = conv.providerId === authUser.id;
      const calleeId = isCallerProvider ? conv.studentId : conv.providerId;
      if (!calleeId || calleeId === authUser.id) {
        return jsonResponse({ error: 'Cannot place a call to yourself' }, 400);
      }

      const usersById = new Map(users.map((u) => [u.id, u]));
      const calleeUser = usersById.get(calleeId);
      const nowIso = new Date().toISOString();

      // Auto-cancel any prior RINGING call from this caller on this conversation
      for (const existing of calls) {
        if (existing.conversationId === conversationId && existing.status === 'RINGING') {
          existing.status = 'ENDED';
          existing.endedAt = nowIso;
          existing.endedBy = authUser.id;
        }
      }

      const newCall: DurableCallSession = {
        id: `call-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`,
        conversationId: conv.id,
        propertyId: conv.propertyId,
        propertyTitle: conv.propertyTitle || 'Hostel Accommodation',
        callerId: authUser.id,
        callerName: authUser.fullName || 'Hostel Ease User',
        callerRole: authUser.role,
        callerAvatar: authUser.avatarUrl || null,
        calleeId,
        calleeName: calleeUser?.fullName || (isCallerProvider ? 'Student' : 'Verified Agent'),
        calleeRole: calleeUser?.role || (isCallerProvider ? 'STUDENT' : 'PROVIDER'),
        calleeAvatar: calleeUser?.avatarUrl || (!isCallerProvider ? conv.propertyCoverImage : null),
        calleePhone: calleeUser?.phone || null,
        callType,
        status: 'RINGING',
        offer,
        answer: null,
        callerIceCandidates: [],
        calleeIceCandidates: [],
        createdAt: nowIso,
        answeredAt: null,
        endedAt: null,
        endedBy: null
      };

      calls.push(newCall);
      await store.setJSON(CALLS_KEY, calls);
      return jsonResponse({ call: newCall }, 201);
    }

    // 2. GET /api/messages/calls/incoming — Poll for any live incoming call ringing for authUser
    if (pathname === '/api/messages/calls/incoming' && req.method === 'GET') {
      await touchPresence(store, authUser.id);
      const incoming = calls
        .filter((c) => c.calleeId === authUser.id && c.status === 'RINGING')
        .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))[0] || null;
      return jsonResponse({ call: incoming }, 200);
    }

    // 3. POST /api/messages/calls/:callId/answer — Real Agent/Student answers the call with SDP answer
    const answerMatch = pathname.match(/^\/api\/messages\/calls\/([^/]+)\/answer$/);
    if (answerMatch && req.method === 'POST') {
      const callId = decodeURIComponent(answerMatch[1]);
      const call = calls.find((c) => c.id === callId);
      if (!call) return jsonResponse({ error: 'Call session not found' }, 404);
      if (call.calleeId !== authUser.id) {
        return jsonResponse({ error: 'Only the called participant can answer this call' }, 403);
      }
      if (call.status !== 'RINGING') {
        return jsonResponse({ error: `Call is no longer ringing (${call.status})`, call }, 409);
      }
      let body: any = {};
      try {
        body = await req.json();
      } catch {
        return jsonResponse({ error: 'Invalid JSON request body' }, 400);
      }
      if (!body.answer) {
        return jsonResponse({ error: 'WebRTC SDP answer is required' }, 400);
      }
      call.status = 'ACTIVE';
      call.answer = body.answer;
      call.answeredAt = new Date().toISOString();
      await store.setJSON(CALLS_KEY, calls);
      return jsonResponse({ call }, 200);
    }

    // 4. POST /api/messages/calls/:callId/ice — Exchange WebRTC ICE candidates
    const iceMatch = pathname.match(/^\/api\/messages\/calls\/([^/]+)\/ice$/);
    if (iceMatch && req.method === 'POST') {
      const callId = decodeURIComponent(iceMatch[1]);
      const call = calls.find((c) => c.id === callId);
      if (!call) return jsonResponse({ error: 'Call session not found' }, 404);
      if (call.callerId !== authUser.id && call.calleeId !== authUser.id) {
        return jsonResponse({ error: 'Access denied to this call session' }, 403);
      }
      let body: any = {};
      try {
        body = await req.json();
      } catch {
        return jsonResponse({ error: 'Invalid JSON request body' }, 400);
      }
      const candidates = Array.isArray(body.candidates)
        ? body.candidates
        : body.candidate
          ? [body.candidate]
          : [];
      if (candidates.length > 0) {
        if (call.callerId === authUser.id) {
          call.callerIceCandidates.push(...candidates.slice(0, 25));
        } else {
          call.calleeIceCandidates.push(...candidates.slice(0, 25));
        }
        await store.setJSON(CALLS_KEY, calls);
      }
      return jsonResponse({ success: true }, 200);
    }

    // 5. POST /api/messages/calls/:callId/end — Hang up, decline, or mark missed
    const endMatch = pathname.match(/^\/api\/messages\/calls\/([^/]+)\/end$/);
    if (endMatch && req.method === 'POST') {
      const callId = decodeURIComponent(endMatch[1]);
      const call = calls.find((c) => c.id === callId);
      if (!call) return jsonResponse({ error: 'Call session not found' }, 404);
      if (call.callerId !== authUser.id && call.calleeId !== authUser.id) {
        return jsonResponse({ error: 'Access denied to this call session' }, 403);
      }
      let body: any = {};
      try {
        body = await req.json();
      } catch {}
      const reason = String(body.reason || '').toUpperCase();
      if (call.status === 'RINGING' || call.status === 'ACTIVE') {
        call.status =
          reason === 'DECLINED'
            ? 'DECLINED'
            : reason === 'MISSED'
              ? 'MISSED'
              : 'ENDED';
        call.endedAt = new Date().toISOString();
        call.endedBy = authUser.id;
        await store.setJSON(CALLS_KEY, calls);
      }
      return jsonResponse({ call }, 200);
    }

    // 6. GET /api/messages/calls/:callId — Poll call state, SDP answer & remote ICE candidates
    const getCallMatch = pathname.match(/^\/api\/messages\/calls\/([^/]+)$/);
    if (getCallMatch && req.method === 'GET') {
      const callId = decodeURIComponent(getCallMatch[1]);
      const call = calls.find((c) => c.id === callId);
      if (!call) return jsonResponse({ error: 'Call session not found' }, 404);
      if (call.callerId !== authUser.id && call.calleeId !== authUser.id) {
        return jsonResponse({ error: 'Access denied to this call session' }, 403);
      }
      return jsonResponse({ call }, 200);
    }

    return jsonResponse({ error: 'Call endpoint not found', path: pathname }, 404);
  }

  // =========================================================================
  // 1. POST /api/messages/conversations — Find or Idempotently Create Thread
  // =========================================================================
  if (pathname === '/api/messages/conversations' && req.method === 'POST') {
    const body = (await req.json().catch(() => ({}))) as any;
    const rawPropId = String(body.propertyId || '').trim();
    const initialMessage = typeof body.initialMessage === 'string' ? body.initialMessage.trim() : '';

    if (!rawPropId) {
      return jsonResponse({ error: 'propertyId is required' }, 400);
    }

    const trustedProperty = await resolveTrustedProperty(rawPropId, propertyResolverOverride);
    if (!trustedProperty) {
      return jsonResponse({ error: 'Hostel accommodation not found' }, 404);
    }

    const users = await loadUsers(store);
    const usersById = new Map(users.map((u) => [u.id, u]));

    let studentId = authUser.id;
    let providerId = trustedProperty.providerId;

    if (authUser.role === 'PROVIDER') {
      // Strictly verify the authenticated agent owns this property
      if (trustedProperty.providerId !== authUser.id) {
        return jsonResponse(
          { error: 'Access denied: You are not the responsible agent for this property' },
          403
        );
      }
      const requestedStudentId = String(body.studentId || '').trim();
      if (!requestedStudentId) {
        return jsonResponse({ error: 'studentId is required when agent initiates conversation' }, 400);
      }
      const studentExists = usersById.get(requestedStudentId);
      if (!studentExists) {
        return jsonResponse({ error: 'Student account not found' }, 404);
      }
      studentId = requestedStudentId;
      providerId = authUser.id;
    } else if (authUser.role === 'STUDENT') {
      // Never trust client-supplied studentId or providerId
      studentId = authUser.id;
      providerId = trustedProperty.providerId;
    }

    if (studentId === providerId) {
      return jsonResponse(
        { error: 'You cannot initiate a conversation with your own hostel listing' },
        400
      );
    }

    const presenceMap = await touchPresence(store, authUser.id);
    const convs = await loadConversations(store);

    // Idempotent match on (studentId, providerId, propertyId) — prevents duplicates on concurrent/repeated clicks
    let conv = convs.find(
      (c) =>
        c.propertyId === trustedProperty.id &&
        c.studentId === studentId &&
        c.providerId === providerId
    );

    const nowIso = new Date().toISOString();
    let createdNew = false;

    if (!conv) {
      const convId = `conv_${studentId}_${trustedProperty.id}`;
      conv = {
        id: convId,
        propertyId: trustedProperty.id,
        propertyTitle: trustedProperty.title,
        propertyAddress: trustedProperty.address,
        propertyType: trustedProperty.propertyType,
        distanceFromCampusKm: trustedProperty.distanceFromCampusKm,
        rentAmount: trustedProperty.rentAmount,
        totalMandatoryCost: trustedProperty.totalMandatoryCost,
        areaName: trustedProperty.areaName,
        propertyCoverImage: trustedProperty.coverImage,
        studentId,
        providerId,
        lastMessageText: initialMessage || 'No messages yet',
        lastMessageAt: nowIso,
        status: 'ACTIVE',
        createdAt: nowIso,
        updatedAt: nowIso
      };
      convs.unshift(conv);
      await saveConversations(store, convs);
      createdNew = true;
    }

    if (initialMessage) {
      const existingMsgs = await loadMessages(store, conv.id);
      const newMsg: DurableMessage = {
        id: `msg-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`,
        conversationId: conv.id,
        senderId: authUser.id,
        senderRole: authUser.role,
        messageType: 'TEXT',
        content: initialMessage,
        metadata: null,
        isRead: false,
        readAt: null,
        createdAt: nowIso
      };
      existingMsgs.push(newMsg);
      await saveMessages(store, conv.id, existingMsgs);

      conv.lastMessageText = initialMessage;
      conv.lastMessageAt = nowIso;
      conv.updatedAt = nowIso;
      await saveConversations(store, convs);
    }

    const msgs = await loadMessages(store, conv.id);
    const unreadCount = msgs.filter((m) => m.senderId !== authUser.id && !m.isRead).length;

    return jsonResponse(
      {
        conversationId: conv.id,
        created: createdNew,
        conversation: buildConversationSummary(conv, authUser, usersById, presenceMap, unreadCount)
      },
      createdNew ? 201 : 200
    );
  }

  // =========================================================================
  // 2. GET /api/messages/conversations — Authorized Conversations List
  // =========================================================================
  if (pathname === '/api/messages/conversations' && req.method === 'GET') {
    const presenceMap = await touchPresence(store, authUser.id);
    const [users, allConvs] = await Promise.all([loadUsers(store), loadConversations(store)]);
    const usersById = new Map(users.map((u) => [u.id, u]));
    const url = new URL(req.url);
    const scope = (url.searchParams.get('scope') || '').trim().toLowerCase();
    const roleUpper = String(authUser.role || '').toUpperCase();
    const isProviderRole = roleUpper === 'PROVIDER' || roleUpper === 'AGENT' || roleUpper === 'LANDLORD';

    const authorizedConvs = allConvs.filter((c) => {
      // Strict per-agent isolation when called from Agent Portal (?scope=provider) or by any Agent account
      if (scope === 'provider' || isProviderRole) {
        return c.providerId === authUser.id;
      }
      if (scope === 'student' || roleUpper === 'STUDENT') {
        return c.studentId === authUser.id;
      }
      // For Admin viewing their own messages, only show threads they participate in unless scope=admin
      if (roleUpper === 'ADMIN') {
        if (scope === 'admin') return true;
        return c.studentId === authUser.id || c.providerId === authUser.id;
      }
      return c.studentId === authUser.id || c.providerId === authUser.id;
    });

    const enriched = await Promise.all(
      authorizedConvs.map(async (c) => {
        const msgs = await loadMessages(store, c.id);
        const unreadCount = msgs.filter((m) => m.senderId !== authUser.id && !m.isRead).length;
        const lastMsg = msgs.length > 0 ? msgs[msgs.length - 1] : null;
        const syncedConv: DurableConversation = lastMsg
          ? { ...c, lastMessageText: lastMsg.content, lastMessageAt: lastMsg.createdAt }
          : c;
        return buildConversationSummary(syncedConv, authUser, usersById, presenceMap, unreadCount);
      })
    );

    enriched.sort(
      (a, b) => Date.parse(b.lastMessageAt || b.createdAt) - Date.parse(a.lastMessageAt || a.createdAt)
    );

    return jsonResponse({ conversations: enriched }, 200);
  }

  // =========================================================================
  // 3. GET /api/messages/unread-count
  // =========================================================================
  if (pathname === '/api/messages/unread-count' && req.method === 'GET') {
    const allConvs = await loadConversations(store);
    const mine = allConvs.filter((c) => isUserParticipant(c, authUser));
    let totalUnread = 0;
    for (const c of mine) {
      const msgs = await loadMessages(store, c.id);
      totalUnread += msgs.filter((m) => m.senderId !== authUser.id && !m.isRead).length;
    }
    return jsonResponse({ unreadCount: totalUnread }, 200);
  }

  // =========================================================================
  // 4. POST /api/messages/conversations/read-all
  // =========================================================================
  if (pathname === '/api/messages/conversations/read-all' && req.method === 'POST') {
    const allConvs = await loadConversations(store);
    const mine = allConvs.filter((c) => isUserParticipant(c, authUser));
    const nowIso = new Date().toISOString();
    for (const c of mine) {
      const msgs = await loadMessages(store, c.id);
      let changed = false;
      for (const m of msgs) {
        if (m.senderId !== authUser.id && !m.isRead) {
          m.isRead = true;
          m.readAt = nowIso;
          changed = true;
        }
      }
      if (changed) {
        await saveMessages(store, c.id, msgs);
      }
    }
    return jsonResponse({ success: true, unreadCount: 0, message: 'All conversations marked as read' }, 200);
  }

  // =========================================================================
  // 5. POST /api/messages/report
  // =========================================================================
  if (pathname === '/api/messages/report' && req.method === 'POST') {
    const body = (await req.json().catch(() => ({}))) as any;
    const reports = (await store.getJSON<any[]>(REPORTS_KEY)) || [];
    reports.unshift({
      id: `rep-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`,
      reporterId: authUser.id,
      reportedUserId: String(body.reportedUserId || ''),
      conversationId: body.conversationId ? String(body.conversationId) : null,
      reason: String(body.reason || 'INAPPROPRIATE_BEHAVIOR'),
      description: String(body.description || ''),
      createdAt: new Date().toISOString()
    });
    await store.setJSON(REPORTS_KEY, reports.slice(0, 500));
    return jsonResponse({ success: true, message: 'Report submitted for admin review.' }, 201);
  }

  // =========================================================================
  // 6. CONVERSATION-SCOPED ROUTES (/api/messages/conversations/:id/...)
  // =========================================================================
  const reactionMatch = pathname.match(
    /^\/api\/messages\/conversations\/([^/]+)\/messages\/([^/]+)\/reactions$/
  );
  if (reactionMatch && req.method === 'POST') {
    const convId = decodeURIComponent(reactionMatch[1]);
    const msgId = decodeURIComponent(reactionMatch[2]);
    const body = (await req.json().catch(() => ({}))) as any;
    const emoji = String(body.emoji || '').trim();
    if (!emoji) return jsonResponse({ error: 'emoji is required' }, 400);

    const convs = await loadConversations(store);
    const conv = convs.find((c) => c.id === convId);
    if (!conv) return jsonResponse({ error: 'Conversation not found' }, 404);
    if (!isUserParticipant(conv, authUser)) {
      return jsonResponse({ error: 'Access denied: You are not a participant in this conversation' }, 403);
    }

    const msgs = await loadMessages(store, conv.id);
    const msg = msgs.find((m) => m.id === msgId);
    if (!msg) return jsonResponse({ error: 'Message not found' }, 404);

    const meta = msg.metadata && typeof msg.metadata === 'object' ? { ...msg.metadata } : {};
    const reactions: Record<string, string[]> =
      meta.reactions && typeof meta.reactions === 'object' ? { ...meta.reactions } : {};
    const list = Array.isArray(reactions[emoji]) ? [...reactions[emoji]] : [];
    const idx = list.indexOf(authUser.id);
    if (idx >= 0) list.splice(idx, 1);
    else list.push(authUser.id);
    if (list.length === 0) delete reactions[emoji];
    else reactions[emoji] = list;

    meta.reactions = reactions;
    msg.metadata = meta;
    await saveMessages(store, conv.id, msgs);
    return jsonResponse({ success: true, reactions }, 200);
  }

  const singleMsgMatch = pathname.match(/^\/api\/messages\/conversations\/([^/]+)\/messages\/([^/]+)$/);
  if (singleMsgMatch && req.method === 'DELETE') {
    const convId = decodeURIComponent(singleMsgMatch[1]);
    const msgId = decodeURIComponent(singleMsgMatch[2]);
    const convs = await loadConversations(store);
    const conv = convs.find((c) => c.id === convId);
    if (!conv) return jsonResponse({ error: 'Conversation not found' }, 404);
    if (!isUserParticipant(conv, authUser)) {
      return jsonResponse({ error: 'Access denied' }, 403);
    }

    const msgs = await loadMessages(store, conv.id);
    const target = msgs.find((m) => m.id === msgId);
    if (!target) return jsonResponse({ error: 'Message not found' }, 404);
    if (target.senderId !== authUser.id && authUser.role !== 'ADMIN') {
      return jsonResponse({ error: 'You can only delete your own messages' }, 403);
    }

    const remaining = msgs.filter((m) => m.id !== msgId);
    await saveMessages(store, conv.id, remaining);
    const latest = remaining[remaining.length - 1];
    conv.lastMessageText = latest ? latest.content : 'No messages yet';
    conv.lastMessageAt = latest ? latest.createdAt : conv.createdAt;
    conv.updatedAt = new Date().toISOString();
    await saveConversations(store, convs);
    return jsonResponse({ success: true, message: 'Message deleted' }, 200);
  }

  const msgsMatch = pathname.match(/^\/api\/messages\/conversations\/([^/]+)\/messages$/);
  if (msgsMatch) {
    const convId = decodeURIComponent(msgsMatch[1]);
    const convs = await loadConversations(store);
    const conv = convs.find((c) => c.id === convId);
    if (!conv) return jsonResponse({ error: 'Conversation not found' }, 404);
    if (!isUserParticipant(conv, authUser)) {
      return jsonResponse(
        { error: 'Access denied: You are not authorized to access this conversation' },
        403
      );
    }

    if (req.method === 'POST') {
      const body = (await req.json().catch(() => ({}))) as any;
      const content = typeof body.content === 'string' ? body.content.trim() : '';
      if (!content) {
        return jsonResponse({ error: 'Message content cannot be empty' }, 400);
      }

      await touchPresence(store, authUser.id);
      const nowIso = new Date().toISOString();
      const newMsg: DurableMessage = {
        id: `msg-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`,
        conversationId: conv.id,
        senderId: authUser.id,
        senderRole: authUser.role,
        messageType: String(body.messageType || 'TEXT'),
        content,
        metadata: body.metadata && typeof body.metadata === 'object' ? body.metadata : null,
        isRead: false,
        readAt: null,
        createdAt: nowIso
      };

      const msgs = await loadMessages(store, conv.id);
      msgs.push(newMsg);
      await saveMessages(store, conv.id, msgs);

      conv.lastMessageText = content;
      conv.lastMessageAt = nowIso;
      conv.updatedAt = nowIso;
      await saveConversations(store, convs);

      return jsonResponse({ message: newMsg }, 201);
    }

    if (req.method === 'DELETE') {
      await saveMessages(store, conv.id, []);
      conv.lastMessageText = 'No messages yet';
      conv.updatedAt = new Date().toISOString();
      await saveConversations(store, convs);
      return jsonResponse({ success: true, message: 'Chat cleared' }, 200);
    }
  }

  const readMatch = pathname.match(/^\/api\/messages\/conversations\/([^/]+)\/read$/);
  if (readMatch && req.method === 'PATCH') {
    const convId = decodeURIComponent(readMatch[1]);
    const convs = await loadConversations(store);
    const conv = convs.find((c) => c.id === convId);
    if (!conv) return jsonResponse({ error: 'Conversation not found' }, 404);
    if (!isUserParticipant(conv, authUser)) {
      return jsonResponse({ error: 'Access denied' }, 403);
    }

    const msgs = await loadMessages(store, conv.id);
    const nowIso = new Date().toISOString();
    let changed = false;
    for (const m of msgs) {
      if (m.senderId !== authUser.id && !m.isRead) {
        m.isRead = true;
        m.readAt = nowIso;
        changed = true;
      }
    }
    if (changed) await saveMessages(store, conv.id, msgs);
    return jsonResponse({ success: true, message: 'Conversation marked as read' }, 200);
  }

  const typingMatch = pathname.match(/^\/api\/messages\/conversations\/([^/]+)\/typing$/);
  if (typingMatch) {
    const convId = decodeURIComponent(typingMatch[1]);
    const convs = await loadConversations(store);
    const conv = convs.find((c) => c.id === convId);
    if (!conv) return jsonResponse({ error: 'Conversation not found' }, 404);
    if (!isUserParticipant(conv, authUser)) {
      return jsonResponse({ error: 'Access denied' }, 403);
    }

    const typingMap = (await store.getJSON<Record<string, { userId: string; userName: string; expiresAt: number }>>(TYPING_KEY)) || {};
    if (req.method === 'POST') {
      const body = (await req.json().catch(() => ({}))) as any;
      if (body.isTyping) {
        typingMap[conv.id] = {
          userId: authUser.id,
          userName: authUser.fullName || 'User',
          expiresAt: Date.now() + 5000
        };
      } else if (typingMap[conv.id]?.userId === authUser.id) {
        delete typingMap[conv.id];
      }
      await store.setJSON(TYPING_KEY, typingMap);
      return jsonResponse({ success: true }, 200);
    }
    if (req.method === 'GET') {
      const entry = typingMap[conv.id];
      const active =
        entry && entry.expiresAt > Date.now() && entry.userId !== authUser.id
          ? { userId: entry.userId, userName: entry.userName }
          : null;
      return jsonResponse({ typing: Boolean(active), user: active }, 200);
    }
  }

  const singleConvMatch = pathname.match(/^\/api\/messages\/conversations\/([^/]+)$/);
  if (singleConvMatch) {
    const convId = decodeURIComponent(singleConvMatch[1]);
    const convs = await loadConversations(store);
    const conv = convs.find((c) => c.id === convId);
    if (!conv) {
      return jsonResponse({ error: 'Conversation not found' }, 404);
    }
    if (!isUserParticipant(conv, authUser)) {
      return jsonResponse(
        { error: 'Access denied: You are not authorized to view this conversation' },
        403
      );
    }

    if (req.method === 'GET') {
      const presenceMap = await touchPresence(store, authUser.id);
      const [users, msgs, typingMap] = await Promise.all([
        loadUsers(store),
        loadMessages(store, conv.id),
        store.getJSON<Record<string, { userId: string; userName: string; expiresAt: number }>>(TYPING_KEY)
      ]);
      const usersById = new Map(users.map((u) => [u.id, u]));

      // Mark opposite party's unread messages as read
      const nowIso = new Date().toISOString();
      let changed = false;
      for (const m of msgs) {
        if (m.senderId !== authUser.id && !m.isRead) {
          m.isRead = true;
          m.readAt = nowIso;
          changed = true;
        }
      }
      if (changed) await saveMessages(store, conv.id, msgs);

      const typingEntry = typingMap?.[conv.id];
      const typingUser =
        typingEntry && typingEntry.expiresAt > Date.now() && typingEntry.userId !== authUser.id
          ? { userId: typingEntry.userId, userName: typingEntry.userName }
          : null;

      return jsonResponse(
        buildConversationDetail(conv, usersById, presenceMap, msgs, typingUser),
        200
      );
    }

    if (req.method === 'DELETE') {
      const remaining = convs.filter((c) => c.id !== conv.id);
      await saveConversations(store, remaining);
      try {
        await store.delete(messagesKeyFor(conv.id));
      } catch {}
      return jsonResponse({ success: true, message: 'Conversation deleted' }, 200);
    }
  }

  return jsonResponse({ error: 'Messaging endpoint not found', path: pathname }, 404);
}
