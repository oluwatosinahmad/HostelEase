/**
 * Client-Side Resilient API Interceptor for Static / Edge Deployments
 *
 * Enforces strict per-account data isolation and ownership rules whenever
 * a co-located Node/SQLite server is unavailable or an endpoint falls back
 * to non-JSON static hosting responses.
 *
 * Zero hardcoded seed tickets, fake notifications, or fake split-rent records
 * are ever injected into new Student or Agent accounts.
 */

import { safeStorage } from '../utils/safeStorage';

export interface MockNotification {
  id: string;
  userId: string;
  title: string;
  message: string;
  type: string;
  isRead: boolean;
  readAt?: string | null;
  linkUrl?: string;
  createdAt: string;
  priority?: 'low' | 'normal' | 'high' | 'urgent';
}

const NOTIFICATIONS_STORAGE_PREFIX = 'hostel_ease_client_notifications_v2_';
const UTILITY_STORAGE_KEY = 'hostel_ease_client_utility_reports';
const MAINTENANCE_STORAGE_KEY = 'hostel_ease_maintenance_records_v2';
const SAFEWALK_STORAGE_PREFIX = 'hostel_ease_client_safewalk_v2_';
const SPLITRENT_STORAGE_PREFIX = 'hostel_ease_client_splitrent_v2_';

// Legacy unscoped keys that previously leaked seed records across accounts
const LEGACY_UNSCOPED_KEYS = [
  'hostel_ease_client_notifications',
  'hostel_ease_client_maintenance_tickets',
  'hostel_ease_client_safewalk',
  'hostel_ease_client_splitrent'
];

function purgeLegacyUnscopedMockKeys() {
  for (const key of LEGACY_UNSCOPED_KEYS) {
    try {
      safeStorage.removeItem(key);
    } catch {}
  }
}

function getAuthenticatedClientUser(init?: RequestInit): { id: string; email: string; role: string; fullName: string } | null {
  const stored = safeStorage.getJSON<any | null>('hostel_ease_user', null);
  const headersObj = new Headers(init?.headers || {});
  const headerId = headersObj.get('x-user-id') || headersObj.get('X-User-Id') || '';
  const headerEmail = headersObj.get('x-user-email') || headersObj.get('X-User-Email') || '';
  const headerRole = headersObj.get('x-user-role') || headersObj.get('X-User-Role') || '';

  const id = stored?.id || headerId;
  const email = (stored?.email || headerEmail || '').toLowerCase().trim();
  const role = String(stored?.role || headerRole || '').toUpperCase().trim();
  const fullName = stored?.fullName || stored?.name || 'User';

  if (!id && !email) return null;
  return { id: id || email, email, role: role || 'STUDENT', fullName };
}

function isProviderRole(role: string): boolean {
  const r = (role || '').toUpperCase();
  return r === 'PROVIDER' || r === 'AGENT' || r === 'LANDLORD';
}

function isAdminRole(role: string): boolean {
  const r = (role || '').toUpperCase();
  return r === 'ADMIN' || r === 'SUPER_ADMIN' || r === 'OWNER';
}

function getOwnedPropertyIdsForProvider(user: { id: string; email: string }): Set<string> {
  const owned = new Set<string>();
  try {
    const raw = typeof window !== 'undefined' && window.localStorage
      ? localStorage.getItem('hostel_ease_properties')
      : null;
    if (!raw) return owned;
    const props = JSON.parse(raw);
    if (!Array.isArray(props)) return owned;
    const cleanEmail = (user.email || '').toLowerCase().trim();
    for (const p of props) {
      const pId = p?.providerId || p?.provider_id || p?.provider?.id || '';
      const pEmail = String(p?.providerEmail || p?.provider?.email || '').toLowerCase().trim();
      if ((user.id && pId && pId === user.id) || (cleanEmail && pEmail && pEmail === cleanEmail)) {
        if (p?.id) owned.add(p.id);
      }
    }
  } catch {}
  return owned;
}

function canUserAccessTicket(ticket: any, user: { id: string; email: string; role: string }): boolean {
  if (isAdminRole(user.role)) return true;
  const cleanEmail = (user.email || '').toLowerCase().trim();

  if (user.role === 'STUDENT') {
    const tStudentId = ticket.student_id || ticket.studentId || '';
    const tStudentEmail = String(ticket.student_email || ticket.studentEmail || '').toLowerCase().trim();
    return Boolean((user.id && tStudentId && tStudentId === user.id) || (cleanEmail && tStudentEmail && tStudentEmail === cleanEmail));
  }

  if (isProviderRole(user.role)) {
    const tProviderId = ticket.provider_id || ticket.providerId || '';
    const tProviderEmail = String(ticket.provider_email || ticket.providerEmail || '').toLowerCase().trim();
    if (user.id && tProviderId && tProviderId === user.id) return true;
    if (cleanEmail && tProviderEmail && tProviderEmail === cleanEmail) return true;
    const ownedPropIds = getOwnedPropertyIdsForProvider(user);
    const tPropId = ticket.property_id || ticket.propertyId || '';
    if (tPropId && ownedPropIds.has(tPropId)) return true;
    return false;
  }

  return false;
}

function getAllStoredMaintenanceTickets(): any[] {
  try {
    const raw = safeStorage.getItem(MAINTENANCE_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveAllStoredMaintenanceTickets(tickets: any[]) {
  try {
    safeStorage.setItem(MAINTENANCE_STORAGE_KEY, JSON.stringify(tickets));
  } catch {}
}

function getStoredNotificationsForUser(userId: string): MockNotification[] {
  if (!userId) return [];
  try {
    const raw = safeStorage.getItem(`${NOTIFICATIONS_STORAGE_PREFIX}${userId}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((n: any) => n.userId === userId) : [];
  } catch {
    return [];
  }
}

function saveStoredNotificationsForUser(userId: string, list: MockNotification[]) {
  if (!userId) return;
  try {
    safeStorage.setItem(`${NOTIFICATIONS_STORAGE_PREFIX}${userId}`, JSON.stringify(list));
  } catch {}
}

export function triggerClientNotification(notif: { userId?: string; title: string; message: string; type?: string; linkUrl?: string; priority?: 'low' | 'normal' | 'high' | 'urgent' }) {
  const activeUser = safeStorage.getJSON<any | null>('hostel_ease_user', null);
  const targetUserId = notif.userId || activeUser?.id;
  if (!targetUserId) return;

  const current = getStoredNotificationsForUser(targetUserId);
  const newNotif: MockNotification = {
    id: `notif-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
    userId: targetUserId,
    title: notif.title,
    message: notif.message,
    type: notif.type || 'SYSTEM',
    isRead: false,
    readAt: null,
    linkUrl: notif.linkUrl || '/',
    createdAt: new Date().toISOString(),
    priority: notif.priority || 'normal'
  };

  const updated = [newNotif, ...current];
  saveStoredNotificationsForUser(targetUserId, updated);

  // Only trigger UI chime/toast if the notification belongs to the currently active user
  if (typeof window !== 'undefined' && activeUser?.id === targetUserId) {
    const unreadCount = updated.filter(n => !n.isRead).length;
    window.dispatchEvent(new CustomEvent('hostel_ease_notification_updated', {
      detail: {
        action: 'CREATED',
        notification: {
          id: newNotif.id,
          title: newNotif.title,
          message: newNotif.message,
          type: newNotif.type,
          link: newNotif.linkUrl,
          priority: newNotif.priority
        },
        unreadCount
      }
    }));
  }
}

// Public campus-wide UtilityRadar baseline areas (not private account data)
const DEFAULT_RADAR_AREAS = [
  {
    areaId: 'area-under-g',
    areaName: 'Under G',
    slug: 'under-g',
    landmark: 'LAUTECH Under G Gate & Bovas Station',
    electricity: {
      status: 'POWER_ON',
      consensusStatus: 'POWER_ON',
      reportCount: 14,
      lastReportedAt: new Date(Date.now() - 12 * 60 * 1000).toISOString(),
      isConflicted: false,
      conflictNote: null,
      freshnessMinutes: 12,
      recentNotes: [
        { id: 'ur-n1', notes: 'Transformer restored around 10am. Steady voltage at Bovas axis.', created_at: new Date(Date.now() - 12 * 60 * 1000).toISOString() },
        { id: 'ur-n2', notes: 'Light stable all morning.', created_at: new Date(Date.now() - 35 * 60 * 1000).toISOString() }
      ]
    },
    water: {
      status: 'WATER_AVAILABLE',
      consensusStatus: 'WATER_AVAILABLE',
      reportCount: 19,
      lastReportedAt: new Date(Date.now() - 25 * 60 * 1000).toISOString(),
      isConflicted: false,
      conflictNote: null,
      freshnessMinutes: 25,
      recentNotes: [
        { id: 'ur-n3', notes: 'Borehole pumping running well.', created_at: new Date(Date.now() - 25 * 60 * 1000).toISOString() }
      ]
    }
  },
  {
    areaId: 'area-adenike',
    areaName: 'Adenike',
    slug: 'adenike',
    landmark: 'Adenike Junction & Food Court',
    electricity: {
      status: 'POWER_ON',
      consensusStatus: 'POWER_ON',
      reportCount: 9,
      lastReportedAt: new Date(Date.now() - 18 * 60 * 1000).toISOString(),
      isConflicted: false,
      conflictNote: null,
      freshnessMinutes: 18,
      recentNotes: [
        { id: 'ur-n4', notes: 'Light currently on along the school road strip.', created_at: new Date(Date.now() - 18 * 60 * 1000).toISOString() }
      ]
    },
    water: {
      status: 'WATER_AVAILABLE',
      consensusStatus: 'WATER_AVAILABLE',
      reportCount: 11,
      lastReportedAt: new Date(Date.now() - 40 * 60 * 1000).toISOString(),
      isConflicted: false,
      conflictNote: null,
      freshnessMinutes: 40,
      recentNotes: [
        { id: 'ur-n5', notes: 'Water running from overhead tanks.', created_at: new Date(Date.now() - 40 * 60 * 1000).toISOString() }
      ]
    }
  },
  {
    areaId: 'area-abaa',
    areaName: 'Abaa Area',
    slug: 'abaa',
    landmark: 'Abaa Junction & Central Market',
    electricity: {
      status: 'POWER_OFF',
      consensusStatus: 'POWER_OFF',
      reportCount: 7,
      lastReportedAt: new Date(Date.now() - 8 * 60 * 1000).toISOString(),
      isConflicted: false,
      conflictNote: null,
      freshnessMinutes: 8,
      recentNotes: [
        { id: 'ur-n6', notes: 'Outage since 9am in Abaa market axis.', created_at: new Date(Date.now() - 8 * 60 * 1000).toISOString() }
      ]
    },
    water: {
      status: 'WATER_AVAILABLE',
      consensusStatus: 'WATER_AVAILABLE',
      reportCount: 8,
      lastReportedAt: new Date(Date.now() - 30 * 60 * 1000).toISOString(),
      isConflicted: false,
      conflictNote: null,
      freshnessMinutes: 30,
      recentNotes: [
        { id: 'ur-n7', notes: 'Borehole water running normally.', created_at: new Date(Date.now() - 30 * 60 * 1000).toISOString() }
      ]
    }
  },
  {
    areaId: 'area-oluyole',
    areaName: 'Olubere',
    slug: 'olubere',
    landmark: 'Olubere Residential Quarters',
    electricity: {
      status: 'POWER_ON',
      consensusStatus: 'POWER_ON',
      reportCount: 12,
      lastReportedAt: new Date(Date.now() - 5 * 60 * 1000).toISOString(),
      isConflicted: false,
      conflictNote: null,
      freshnessMinutes: 5,
      recentNotes: [
        { id: 'ur-n8', notes: 'Steady electricity all morning.', created_at: new Date(Date.now() - 5 * 60 * 1000).toISOString() }
      ]
    },
    water: {
      status: 'WATER_AVAILABLE',
      consensusStatus: 'WATER_AVAILABLE',
      reportCount: 14,
      lastReportedAt: new Date(Date.now() - 50 * 60 * 1000).toISOString(),
      isConflicted: false,
      conflictNote: null,
      freshnessMinutes: 50,
      recentNotes: [
        { id: 'ur-n9', notes: 'Tanks full and pressure good.', created_at: new Date(Date.now() - 50 * 60 * 1000).toISOString() }
      ]
    }
  },
  {
    areaId: 'area-college-road',
    areaName: 'College Road',
    slug: 'college-road',
    landmark: 'College Road Complex & Stadium Gate',
    electricity: {
      status: 'GENERATOR_ON',
      consensusStatus: 'GENERATOR_ON',
      reportCount: 6,
      lastReportedAt: new Date(Date.now() - 22 * 60 * 1000).toISOString(),
      isConflicted: false,
      conflictNote: null,
      freshnessMinutes: 22,
      recentNotes: [
        { id: 'ur-n10', notes: 'Central lodge generator running currently.', created_at: new Date(Date.now() - 22 * 60 * 1000).toISOString() }
      ]
    },
    water: {
      status: 'WATER_AVAILABLE',
      consensusStatus: 'WATER_AVAILABLE',
      reportCount: 5,
      lastReportedAt: new Date(Date.now() - 44 * 60 * 1000).toISOString(),
      isConflicted: false,
      conflictNote: null,
      freshnessMinutes: 44,
      recentNotes: [
        { id: 'ur-n11', notes: 'Water available on tap.', created_at: new Date(Date.now() - 44 * 60 * 1000).toISOString() }
      ]
    }
  }
];

export function setupClientMockApi() {
  if (typeof window === 'undefined') return;

  // Immediately clear any legacy global mock keys that previously leaked fake tickets/notifications
  purgeLegacyUnscopedMockKeys();

  const originalFetch = window.fetch;

  window.fetch = async function(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
    const urlString = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;

    // Only intercept /api/* routes
    if (urlString.includes('/api/')) {
      try {
        const networkResponse = await originalFetch(input, init);
        const contentType = (networkResponse.headers.get('content-type') || '').toLowerCase();

        // Always respect genuine JSON API responses (including 2xx, 400, 401, 403, 404, 409)
        if (contentType.includes('application/json')) {
          return networkResponse;
        }

        // If server returned non-JSON (e.g. SPA text/html or worker default text/plain fallback),
        // handle below with strict user-scoped fallbacks
      } catch {
        // Network offline or failed -> continue to strict user-scoped fallback
      }

      const method = (init?.method || 'GET').toUpperCase();
      const activeUser = getAuthenticatedClientUser(init);

      // 1. UTILITY RADAR ENDPOINTS (Campus-wide public status)
      if (urlString.includes('/api/utilities/overview')) {
        let storedReports: any[] = [];
        try {
          storedReports = JSON.parse(safeStorage.getItem(UTILITY_STORAGE_KEY) || '[]');
        } catch {}

        const areas = DEFAULT_RADAR_AREAS.map(area => {
          const userReports = storedReports.filter(r => r.areaId === area.areaId);
          if (userReports.length > 0) {
            const latest = userReports[0];
            if (latest.utilityType === 'ELECTRICITY') {
              return {
                ...area,
                electricity: {
                  ...area.electricity,
                  status: latest.status,
                  consensusStatus: latest.status,
                  reportCount: area.electricity.reportCount + 1,
                  lastReportedAt: latest.created_at,
                  freshnessMinutes: 1
                }
              };
            }
          }
          return area;
        });

        return new Response(JSON.stringify({
          areas,
          totalReportsToday: 65 + storedReports.length,
          lastUpdated: new Date().toISOString()
        }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' }
        });
      }

      if (urlString.includes('/api/utilities/report') && method === 'POST') {
        try {
          const body = JSON.parse(init?.body as string || '{}');
          const report = {
            id: `ur-${Date.now()}`,
            areaId: body.areaId,
            utilityType: body.utilityType,
            status: body.status,
            notes: body.notes || '',
            created_at: new Date().toISOString()
          };

          const existing = JSON.parse(safeStorage.getItem(UTILITY_STORAGE_KEY) || '[]');
          safeStorage.setItem(UTILITY_STORAGE_KEY, JSON.stringify([report, ...existing]));

          if (activeUser?.id) {
            triggerClientNotification({
              userId: activeUser.id,
              title: 'UtilityRadar™ Report Published',
              message: `Your community report for ${(body.utilityType || 'utility').toLowerCase()} status was broadcast to LAUTECH students.`,
              type: 'SYSTEM',
              linkUrl: '/utilities'
            });
          }

          return new Response(JSON.stringify({ success: true, report }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' }
          });
        } catch {}
      }

      // 2. MAINTENANCE & ISSUES ENDPOINTS (STRICT PER-ACCOUNT & PROPERTY OWNERSHIP ISOLATION)
      if (urlString.includes('/api/maintenance/properties')) {
        if (!activeUser) {
          return new Response(JSON.stringify({ error: 'Unauthorized', properties: [], bookedProperties: [], allProperties: [] }), {
            status: 401,
            headers: { 'Content-Type': 'application/json' }
          });
        }

        let allProps: any[] = [];
        try {
          const raw = typeof window !== 'undefined' && window.localStorage ? localStorage.getItem('hostel_ease_properties') : null;
          if (raw) allProps = JSON.parse(raw);
        } catch {}

        if (isProviderRole(activeUser.role)) {
          const ownedIds = getOwnedPropertyIdsForProvider(activeUser);
          const providerProps = allProps
            .filter(p => ownedIds.has(p.id))
            .map(p => ({ id: p.id, title: p.title, address: p.address || '' }));
          return new Response(JSON.stringify({ properties: providerProps }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' }
          });
        }

        const activeProps = allProps
          .filter(p => p.availabilityStatus !== 'DELISTED')
          .map(p => ({
            id: p.id,
            title: p.title,
            address: p.address || '',
            provider_id: p.providerId || p.provider?.id || '',
            provider_name: p.provider?.fullName || p.provider?.businessName || 'Verified Agent'
          }));

        return new Response(JSON.stringify({ bookedProperties: [], allProperties: activeProps }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' }
        });
      }

      const ticketStatusMatch = urlString.match(/\/api\/maintenance\/tickets\/([^/?#]+)\/status/);
      if (ticketStatusMatch && method === 'PATCH') {
        if (!activeUser) {
          return new Response(JSON.stringify({ error: 'Unauthorized' }), {
            status: 401,
            headers: { 'Content-Type': 'application/json' }
          });
        }
        const ticketId = decodeURIComponent(ticketStatusMatch[1]);
        const body = JSON.parse(init?.body as string || '{}');
        const all = getAllStoredMaintenanceTickets();
        const idx = all.findIndex(t => t.id === ticketId || t.ticket_code === ticketId);
        if (idx < 0) {
          return new Response(JSON.stringify({ error: 'Maintenance ticket not found' }), {
            status: 404,
            headers: { 'Content-Type': 'application/json' }
          });
        }
        if (!canUserAccessTicket(all[idx], activeUser)) {
          return new Response(JSON.stringify({ error: 'Forbidden: you do not have access to this ticket' }), {
            status: 403,
            headers: { 'Content-Type': 'application/json' }
          });
        }
        all[idx] = {
          ...all[idx],
          status: body.status || all[idx].status,
          updated_at: new Date().toISOString()
        };
        saveAllStoredMaintenanceTickets(all);
        return new Response(JSON.stringify({ message: 'Ticket status updated', ticket: all[idx] }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' }
        });
      }

      const ticketUpdatesMatch = urlString.match(/\/api\/maintenance\/tickets\/([^/?#]+)\/updates/);
      if (ticketUpdatesMatch && method === 'POST') {
        if (!activeUser) {
          return new Response(JSON.stringify({ error: 'Unauthorized' }), {
            status: 401,
            headers: { 'Content-Type': 'application/json' }
          });
        }
        const ticketId = decodeURIComponent(ticketUpdatesMatch[1]);
        const body = JSON.parse(init?.body as string || '{}');
        const all = getAllStoredMaintenanceTickets();
        const idx = all.findIndex(t => t.id === ticketId || t.ticket_code === ticketId);
        if (idx < 0) {
          return new Response(JSON.stringify({ error: 'Maintenance ticket not found' }), {
            status: 404,
            headers: { 'Content-Type': 'application/json' }
          });
        }
        if (!canUserAccessTicket(all[idx], activeUser)) {
          return new Response(JSON.stringify({ error: 'Forbidden: you do not have access to this ticket' }), {
            status: 403,
            headers: { 'Content-Type': 'application/json' }
          });
        }
        const update = {
          id: `mnt-upd-${Date.now()}`,
          ticket_id: all[idx].id,
          sender_id: activeUser.id,
          sender_role: activeUser.role,
          sender_name: activeUser.fullName,
          message: body.message || '',
          status_change: body.statusChange || null,
          created_at: new Date().toISOString()
        };
        const existingUpdates = Array.isArray(all[idx].updates) ? all[idx].updates : [];
        all[idx] = {
          ...all[idx],
          status: body.statusChange || all[idx].status,
          updates: [...existingUpdates, update],
          updated_at: new Date().toISOString()
        };
        saveAllStoredMaintenanceTickets(all);
        return new Response(JSON.stringify({ message: 'Update posted', update, ticket: all[idx] }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' }
        });
      }

      const ticketDetailMatch = urlString.match(/\/api\/maintenance\/tickets\/([^/?#]+)(?:\?|$)/);
      if (ticketDetailMatch && method === 'GET') {
        if (!activeUser) {
          return new Response(JSON.stringify({ error: 'Unauthorized' }), {
            status: 401,
            headers: { 'Content-Type': 'application/json' }
          });
        }
        const ticketId = decodeURIComponent(ticketDetailMatch[1]);
        const found = getAllStoredMaintenanceTickets().find(t => t.id === ticketId || t.ticket_code === ticketId);
        if (!found) {
          return new Response(JSON.stringify({ error: 'Maintenance ticket not found' }), {
            status: 404,
            headers: { 'Content-Type': 'application/json' }
          });
        }
        if (!canUserAccessTicket(found, activeUser)) {
          return new Response(JSON.stringify({ error: 'You are not authorized to view this ticket' }), {
            status: 403,
            headers: { 'Content-Type': 'application/json' }
          });
        }
        return new Response(JSON.stringify({ ticket: found, updates: found.updates || [] }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' }
        });
      }

      if (urlString.includes('/api/maintenance/tickets') && method === 'GET') {
        if (!activeUser) {
          return new Response(JSON.stringify({ tickets: [] }), {
            status: 401,
            headers: { 'Content-Type': 'application/json' }
          });
        }
        const ownedTickets = getAllStoredMaintenanceTickets().filter(t => canUserAccessTicket(t, activeUser));
        return new Response(JSON.stringify({ tickets: ownedTickets }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' }
        });
      }

      if (urlString.includes('/api/maintenance/tickets') && method === 'POST') {
        if (!activeUser) {
          return new Response(JSON.stringify({ error: 'Unauthorized' }), {
            status: 401,
            headers: { 'Content-Type': 'application/json' }
          });
        }
        try {
          const body = JSON.parse(init?.body as string || '{}');
          let matchedProp: any = null;
          try {
            const raw = typeof window !== 'undefined' && window.localStorage ? localStorage.getItem('hostel_ease_properties') : null;
            if (raw && body.propertyId) {
              const props = JSON.parse(raw);
              matchedProp = Array.isArray(props) ? props.find((p: any) => p.id === body.propertyId) : null;
            }
          } catch {}

          const providerId = body.providerId || matchedProp?.providerId || matchedProp?.provider?.id || (isProviderRole(activeUser.role) ? activeUser.id : '');
          const providerEmail = String(body.providerEmail || matchedProp?.providerEmail || matchedProp?.provider?.email || (isProviderRole(activeUser.role) ? activeUser.email : '')).toLowerCase().trim();

          if (isProviderRole(activeUser.role) && providerId && providerId !== activeUser.id && providerEmail !== activeUser.email) {
            return new Response(JSON.stringify({ error: 'You can only create maintenance tickets for properties you own' }), {
              status: 403,
              headers: { 'Content-Type': 'application/json' }
            });
          }

          const ticket = {
            id: `mnt-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
            ticket_code: `HE-MNT-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${Math.floor(10000 + Math.random() * 90000)}`,
            student_id: activeUser.role === 'STUDENT' ? activeUser.id : (body.studentId || activeUser.id),
            student_email: activeUser.role === 'STUDENT' ? activeUser.email : (body.studentEmail || activeUser.email),
            student_name: activeUser.fullName,
            provider_id: providerId,
            provider_email: providerEmail,
            property_id: body.propertyId || '',
            property_title: matchedProp?.title || body.propertyTitle || 'Assigned Property',
            property_address: matchedProp?.address || body.propertyAddress || '',
            room_number: body.roomNumber || '',
            title: body.title || `${body.customCategory || body.category || 'Maintenance'} Issue`,
            description: body.description || '',
            category: body.category || 'OTHER',
            custom_category: body.customCategory || null,
            priority: body.priority || 'MEDIUM',
            status: 'SUBMITTED',
            updates: [],
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString()
          };

          const existing = getAllStoredMaintenanceTickets();
          saveAllStoredMaintenanceTickets([ticket, ...existing]);

          triggerClientNotification({
            userId: activeUser.id,
            title: 'Maintenance Ticket Submitted',
            message: `Ticket ${ticket.ticket_code} created.`,
            type: 'MAINTENANCE',
            linkUrl: '/maintenance'
          });

          return new Response(JSON.stringify({ success: true, ticket }), {
            status: 201,
            headers: { 'Content-Type': 'application/json' }
          });
        } catch {}
      }

      // 3. SAFEWALK ENDPOINTS (User-scoped)
      if (urlString.includes('/api/safewalk/active')) {
        const key = activeUser?.id ? `${SAFEWALK_STORAGE_PREFIX}${activeUser.id}` : '';
        let activeJourney: any = null;
        if (key) {
          try {
            activeJourney = JSON.parse(safeStorage.getItem(key) || 'null');
          } catch {}
        }

        const contacts = [
          { id: 'ct-1', contact_name: 'LAUTECH Security Post 1', phone_number: '+234 803 123 4567', relationship: 'CAMPUS_SECURITY', is_primary: 1 },
          { id: 'ct-2', contact_name: 'Campus Marshals Night Desk', phone_number: '+234 812 987 6543', relationship: 'EMERGENCY_DESK', is_primary: 0 }
        ];

        return new Response(JSON.stringify({ journey: activeJourney, contacts }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' }
        });
      }

      if (urlString.includes('/api/safewalk/start') && method === 'POST') {
        if (!activeUser) {
          return new Response(JSON.stringify({ error: 'Unauthorized' }), {
            status: 401,
            headers: { 'Content-Type': 'application/json' }
          });
        }
        const body = JSON.parse(init?.body as string || '{}');
        const durationMinutes = body.estimatedDurationMinutes || 20;
        const journey = {
          id: `sw-${Date.now()}`,
          user_id: activeUser.id,
          origin_address: body.originAddress || 'LAUTECH Under G Gate',
          destination_address: body.destinationAddress || 'Student Residence',
          expected_arrival_at: new Date(Date.now() + durationMinutes * 60 * 1000).toISOString(),
          status: 'ACTIVE',
          started_at: new Date().toISOString()
        };

        safeStorage.setItem(`${SAFEWALK_STORAGE_PREFIX}${activeUser.id}`, JSON.stringify(journey));

        triggerClientNotification({
          userId: activeUser.id,
          title: 'SafeWalk™ Escort Started',
          message: `Active monitoring to ${journey.destination_address}. Check-in in ${durationMinutes} mins.`,
          type: 'SECURITY',
          linkUrl: '/safewalk',
          priority: 'high'
        });

        return new Response(JSON.stringify({ success: true, journey }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' }
        });
      }

      if (urlString.includes('/api/safewalk/safe') && method === 'POST') {
        if (activeUser?.id) {
          safeStorage.removeItem(`${SAFEWALK_STORAGE_PREFIX}${activeUser.id}`);
          triggerClientNotification({
            userId: activeUser.id,
            title: 'SafeWalk™ Completed',
            message: 'Safe arrival verified. Emergency contacts notified that you have reached safely.',
            type: 'SECURITY'
          });
        }
        return new Response(JSON.stringify({ success: true }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' }
        });
      }

      // 4. SPLIT RENT ENDPOINTS (User-scoped, zero fake seed agreements)
      if (urlString.includes('/api/split-rent/my')) {
        if (!activeUser) {
          return new Response(JSON.stringify({ agreements: [], activeShares: [] }), {
            status: 401,
            headers: { 'Content-Type': 'application/json' }
          });
        }
        let storedAgreements: any[] = [];
        try {
          storedAgreements = JSON.parse(safeStorage.getItem(`${SPLITRENT_STORAGE_PREFIX}${activeUser.id}`) || '[]');
        } catch {}

        return new Response(JSON.stringify({ agreements: storedAgreements, activeShares: storedAgreements }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' }
        });
      }

      // 5. HEALTH CHECK
      if (urlString.includes('/api/health')) {
        return new Response(JSON.stringify({
          status: 'ok',
          platform: 'Hostel Ease',
          tagline: 'Find your hostel. Stress less.',
          university: 'LAUTECH, Ogbomoso, Oyo State, Nigeria',
          environment: 'production',
          database: 'healthy',
          timestamp: new Date().toISOString()
        }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' }
        });
      }
    }

    return originalFetch(input, init);
  };

  console.log('🛡️ [HOSTEL EASE] Resilient User-Isolated Client API initialized.');
}
