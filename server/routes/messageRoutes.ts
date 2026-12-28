import { Router, Request, Response } from 'express';
import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import db from '../db.js';
import { authenticate, AuthenticatedRequest } from '../middleware/auth.js';
import { notificationService } from '../services/notificationService.js';
import { realtimeService } from '../services/realtimeService.js';

const JWT_SECRET = process.env.AUTH_JWT_SECRET || 'hostel-ease-jwt-secure-secret-key-2026';
const router = Router();

import { updateUserPresence, getUserPresence } from './presenceRoutes.js';
export { updateUserPresence, getUserPresence };

// In-memory typing indicator registry: conversationId -> { userId, userName, expiresAt }
export const conversationTypingMap = new Map<string, { userId: string; userName: string; expiresAt: number }>();

export function getTypingUser(conversationId: string): { userId: string; userName: string } | null {
  const entry = conversationTypingMap.get(conversationId);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    conversationTypingMap.delete(conversationId);
    return null;
  }
  return { userId: entry.userId, userName: entry.userName };
}

// In-memory rate limiting map for message spam prevention (per user: max 30 msgs per minute)
const messageRateMap = new Map<string, { count: number; resetAt: number }>();

function checkRateLimit(userId: string): boolean {
  const now = Date.now();
  const entry = messageRateMap.get(userId);
  if (!entry || now > entry.resetAt) {
    messageRateMap.set(userId, { count: 1, resetAt: now + 60000 });
    return true;
  }
  if (entry.count >= 30) {
    return false;
  }
  entry.count++;
  return true;
}

export function isAuthorizedParticipant(conv: any, reqUser: any): boolean {
  if (!conv || !reqUser) return false;
  const userRole = (reqUser.role || '').toUpperCase();
  const isAdminRole = userRole === 'ADMIN' || userRole === 'OWNER';
  if (isAdminRole) return true;

  const userEmail = (reqUser.email || '').toLowerCase().trim();
  const userId = (reqUser.id || '').toLowerCase().trim();
  const studentId = (conv.student_id || '').toLowerCase().trim();
  const studentEmail = (conv.student_email || '').toLowerCase().trim();
  const providerId = (conv.provider_id || '').toLowerCase().trim();
  const propertyProviderId = (conv.property_provider_id || '').toLowerCase().trim();
  const providerEmail = (conv.provider_email || '').toLowerCase().trim();

  const isStudent = (
    userId === studentId ||
    (userEmail && userEmail === studentEmail) ||
    (userEmail && userEmail === studentId) ||
    (userId && userId === studentEmail)
  );

  const isProvider = (
    userId === providerId ||
    userId === propertyProviderId ||
    (userEmail && userEmail === providerEmail) ||
    (userEmail && userEmail === providerId) ||
    (userId && userId === providerEmail)
  );

  return isStudent || isProvider;
}

export function findOrResolveConversation(id: string, _reqUser: any, _bodyPropertyId?: string): any {
  if (!id) return null;

  // Direct lookup by conversation ID ONLY — never fabricate properties or auto-create conversations during GET/read requests
  const conv = db.prepare(`
    SELECT c.*, COALESCE(p.title, 'Hostel Accommodation') as property_title,
           COALESCE(p.address, 'LAUTECH Area, Ogbomoso') as property_address,
           COALESCE(p.property_type, 'SELF_CONTAIN') as property_type,
           COALESCE(p.distance_from_campus_km, 0.5) as distance_from_campus_km,
           p.provider_id as property_provider_id,
           pr.rent_amount, pr.total_mandatory_cost,
           COALESCE(a.name, 'Under G') as area_name,
           COALESCE(u_s.full_name, 'Student') as student_name,
           u_s.avatar_url as student_avatar,
           u_s.email as student_email,
           u_p.email as provider_email,
           COALESCE(u_p.full_name, 'Verified Agent') as provider_name,
           u_p.avatar_url as provider_avatar,
           COALESCE(
             (SELECT url FROM property_media WHERE property_id = p.id AND is_cover = 1 LIMIT 1),
             (SELECT url FROM property_media WHERE property_id = p.id ORDER BY display_order ASC LIMIT 1),
             (SELECT url FROM property_media WHERE property_id = p.id LIMIT 1)
           ) as property_cover,
           up_s.last_seen_at as student_last_seen_at,
           up_p.last_seen_at as provider_last_seen_at
    FROM conversations c
    LEFT JOIN properties p ON c.property_id = p.id
    LEFT JOIN areas a ON p.area_id = a.id
    LEFT JOIN prices pr ON pr.property_id = p.id
    LEFT JOIN users u_s ON c.student_id = u_s.id
    LEFT JOIN users u_p ON c.provider_id = u_p.id
    LEFT JOIN user_presence up_s ON up_s.user_id = c.student_id
    LEFT JOIN user_presence up_p ON up_p.user_id = c.provider_id
    WHERE c.id = ?
  `).get(id) as any;

  return conv || null;
}

// ----------------------------------------------------
// 1. GET OR START CONVERSATION FOR A HOSTEL
// ----------------------------------------------------
router.post('/conversations', authenticate, (req: AuthenticatedRequest, res: Response) => {
  if (!req.user) return res.status(401).json({ error: 'Unauthorized' });
  const { propertyId, initialMessage } = req.body;

  if (!propertyId) {
    return res.status(400).json({ error: 'propertyId is required' });
  }

  try {
    updateUserPresence(req.user.id);

    const property = db.prepare(`
      SELECT p.id, p.title, p.address, p.provider_id,
             u.email as provider_email,
             COALESCE(u.full_name, 'Verified Agent') as provider_name,
             u.avatar_url as provider_avatar,
             COALESCE(
               (SELECT url FROM property_media WHERE property_id = p.id AND is_cover = 1 LIMIT 1),
               (SELECT url FROM property_media WHERE property_id = p.id ORDER BY display_order ASC LIMIT 1),
               (SELECT url FROM property_media WHERE property_id = p.id LIMIT 1)
             ) as cover_image,
             COALESCE(a.name, 'Under G') as area_name
      FROM properties p
      LEFT JOIN users u ON u.id = p.provider_id
      LEFT JOIN areas a ON a.id = p.area_id
      WHERE p.id = ? OR p.slug = ?
    `).get(propertyId, propertyId) as any;

    if (!property || !property.provider_id) {
      return res.status(404).json({ error: 'Hostel accommodation not found' });
    }

    const userRole = (req.user.role || '').toUpperCase();
    const isProviderUser = userRole === 'PROVIDER' || userRole === 'LANDLORD' || userRole === 'AGENT';

    let studentId = req.user.id;
    let providerId = property.provider_id;

    if (isProviderUser) {
      // Strictly verify the authenticated agent owns this property
      const ownsProperty =
        property.provider_id === req.user.id ||
        (property.provider_email &&
          req.user.email &&
          property.provider_email.toLowerCase().trim() === req.user.email.toLowerCase().trim());
      if (!ownsProperty) {
        return res.status(403).json({
          error: 'Access denied: You are not the responsible agent for this property'
        });
      }
      if (!req.body.studentId) {
        return res.status(400).json({ error: 'studentId is required when provider initiates conversation' });
      }
      const studentExists = db.prepare('SELECT id, full_name FROM users WHERE id = ?').get(req.body.studentId) as any;
      if (!studentExists) {
        return res.status(404).json({ error: 'Student account not found' });
      }
      studentId = studentExists.id;
      providerId = property.provider_id;
    }

    if (studentId === providerId) {
      return res.status(400).json({ error: 'You cannot initiate a conversation with your own hostel listing' });
    }

    // Atomic idempotent find-or-create on (property_id, student_id, provider_id)
    let conv: any;
    let createdNew = false;

    db.transaction(() => {
      conv = db.prepare(`
        SELECT * FROM conversations 
        WHERE property_id = ? AND student_id = ? AND provider_id = ?
        ORDER BY last_message_at DESC
        LIMIT 1
      `).get(property.id, studentId, providerId) as any;

      if (!conv) {
        const convId = `conv_${studentId}_${property.id}`;
        conv = db.prepare('SELECT * FROM conversations WHERE id = ?').get(convId) as any;
        if (!conv) {
          db.prepare(`
            INSERT OR IGNORE INTO conversations (id, property_id, student_id, provider_id, last_message_text, last_message_at)
            VALUES (?, ?, ?, ?, ?, datetime('now'))
          `).run(convId, property.id, studentId, providerId, initialMessage?.trim() || 'No messages yet');

          conv = db.prepare(`
            SELECT * FROM conversations 
            WHERE id = ? OR (property_id = ? AND student_id = ? AND provider_id = ?)
            LIMIT 1
          `).get(convId, property.id, studentId, providerId);
          createdNew = true;
        }
      }
    })();

    if (initialMessage && typeof initialMessage === 'string' && initialMessage.trim()) {
      const cleanMsg = initialMessage.trim();
      const msgId = `msg-${crypto.randomUUID()}`;
      db.prepare(`
        INSERT INTO messages (id, conversation_id, sender_id, sender_role, message_type, content, is_read)
        VALUES (?, ?, ?, ?, 'TEXT', ?, 0)
      `).run(msgId, conv.id, req.user.id, req.user.role, cleanMsg);

      db.prepare(`
        UPDATE conversations
        SET last_message_text = ?, last_message_at = datetime('now'), updated_at = datetime('now')
        WHERE id = ?
      `).run(cleanMsg, conv.id);

      const recipientId = req.user.id === conv.student_id ? conv.provider_id : conv.student_id;
      const senderName = req.user.fullName || (req.user.role === 'STUDENT' ? 'Student' : 'Agent');
      sendNotification(
        recipientId,
        `New Message about ${property.title}`,
        `${senderName}: "${cleanMsg.substring(0, 60)}${cleanMsg.length > 60 ? '...' : ''}"`,
        'NEW_MESSAGE',
        `/messages?conversationId=${conv.id}&propertyId=${property.id}`,
        conv.id,
        msgId,
        req.user.id
      );
    }

    const studentRow = db.prepare('SELECT full_name, avatar_url FROM users WHERE id = ?').get(conv.student_id) as any;
    const providerPresence = getUserPresence(providerId);
    const studentPresence = getUserPresence(studentId);
    const coverImage = property.cover_image || 'https://images.unsplash.com/photo-1555854877-bab0e564b8d5?auto=format&fit=crop&w=1200&q=85';

    return res.status(createdNew ? 201 : 200).json({
      conversationId: conv.id,
      created: createdNew,
      conversation: {
        id: conv.id,
        propertyId: property.id,
        propertyTitle: property.title,
        propertyAddress: property.address || 'LAUTECH Area, Ogbomoso',
        propertyCoverImage: coverImage,
        areaName: property.area_name,
        providerId: property.provider_id,
        providerName: property.provider_name,
        avatarUrl: property.provider_avatar || coverImage,
        providerAvatarUrl: property.provider_avatar || coverImage,
        providerIsOnline: providerPresence.isOnline,
        providerLastSeenAt: providerPresence.lastSeenAt,
        studentId: conv.student_id,
        studentName: studentRow?.full_name || 'Student',
        studentIsOnline: studentPresence.isOnline,
        studentLastSeenAt: studentPresence.lastSeenAt,
        lastMessageText: conv.last_message_text || 'No messages yet',
        lastMessageAt: conv.last_message_at || conv.created_at,
        unreadCount: 0,
        status: conv.status || 'ACTIVE',
        createdAt: conv.created_at
      }
    });
  } catch (err: any) {
    console.error('Start conversation error:', err);
    return res.status(500).json({ error: err.message || 'Failed to start conversation' });
  }
});

// ----------------------------------------------------
// 2. LIST USER'S CONVERSATIONS
// ----------------------------------------------------
router.get('/conversations', authenticate, (req: AuthenticatedRequest, res: Response) => {
  if (!req.user) return res.status(401).json({ error: 'Unauthorized' });

  try {
    updateUserPresence(req.user.id);
    let sql = '';
    const params: any[] = [];

    const reqScope = String(req.query.scope || '').trim().toLowerCase();
    const userRole = (req.user.role || '').toUpperCase();
    const isStudent = reqScope === 'student' || (reqScope !== 'provider' && userRole === 'STUDENT');
    const isProvider = reqScope === 'provider' || userRole === 'PROVIDER' || userRole === 'LANDLORD' || userRole === 'AGENT';
    const isAdmin = reqScope === 'admin' && (userRole === 'ADMIN' || userRole === 'OWNER');

    if (isStudent || (!isProvider && !isAdmin)) {
      sql = `
        SELECT c.id, c.property_id, c.student_id, c.provider_id, c.status, c.created_at, c.updated_at,
               COALESCE(
                 (SELECT content FROM messages WHERE conversation_id = c.id ORDER BY created_at DESC, rowid DESC LIMIT 1),
                 CASE 
                   WHEN c.last_message_text LIKE 'Inquiry for %' OR c.last_message_text = 'Conversation started' THEN 'No messages yet'
                   ELSE COALESCE(c.last_message_text, 'No messages yet')
                 END
               ) as last_message_text,
               COALESCE(
                 (SELECT created_at FROM messages WHERE conversation_id = c.id ORDER BY created_at DESC, rowid DESC LIMIT 1),
                 c.last_message_at,
                 c.created_at
               ) as last_message_at,
               p.title as property_title, p.address as property_address,
               COALESCE(a.name, 'Under G') as area_name,
               COALESCE(u.full_name, 'Verified Agent') as provider_name,
               COALESCE(u_s.full_name, 'Student') as student_name,
               u.avatar_url as other_avatar_url,
               COALESCE(
                 (SELECT url FROM property_media WHERE property_id = p.id AND is_cover = 1 LIMIT 1),
                 (SELECT url FROM property_media WHERE property_id = p.id ORDER BY display_order ASC LIMIT 1),
                 (SELECT url FROM property_media WHERE property_id = p.id LIMIT 1)
               ) as property_cover,
               up.last_seen_at as other_last_seen_at,
               (SELECT COUNT(*) FROM messages m 
                 WHERE m.conversation_id = c.id 
                   AND m.sender_id != ? 
                   AND m.is_read = 0 
                   AND m.message_type != 'AUTOMATED_ACKNOWLEDGEMENT' 
                   AND (m.metadata_json IS NULL OR m.metadata_json NOT LIKE '%"isAutoReply":true%')
                ) as unread_count
        FROM conversations c
        LEFT JOIN properties p ON c.property_id = p.id
        LEFT JOIN areas a ON p.area_id = a.id
        LEFT JOIN users u ON c.provider_id = u.id
        LEFT JOIN users u_s ON c.student_id = u_s.id
        LEFT JOIN user_presence up ON up.user_id = c.provider_id
        WHERE c.student_id = ? OR c.student_id IN (SELECT id FROM users WHERE LOWER(email) = LOWER(?))
        ORDER BY last_message_at DESC
      `;
      params.push(req.user.id, req.user.id, req.user.email || '');
    } else if (isProvider) {
      sql = `
        SELECT c.id, c.property_id, c.student_id, c.provider_id, c.status, c.created_at, c.updated_at,
               COALESCE(
                 (SELECT content FROM messages WHERE conversation_id = c.id ORDER BY created_at DESC, rowid DESC LIMIT 1),
                 CASE 
                   WHEN c.last_message_text LIKE 'Inquiry for %' OR c.last_message_text = 'Conversation started' THEN 'No messages yet'
                   ELSE COALESCE(c.last_message_text, 'No messages yet')
                 END
               ) as last_message_text,
               COALESCE(
                 (SELECT created_at FROM messages WHERE conversation_id = c.id ORDER BY created_at DESC, rowid DESC LIMIT 1),
                 c.last_message_at,
                 c.created_at
               ) as last_message_at,
               p.title as property_title, p.address as property_address,
               COALESCE(a.name, 'Under G') as area_name,
               COALESCE(u.full_name, 'Student') as student_name,
               COALESCE(u_p.full_name, 'Verified Agent') as provider_name,
               u.avatar_url as other_avatar_url,
               COALESCE(
                 (SELECT url FROM property_media WHERE property_id = p.id AND is_cover = 1 LIMIT 1),
                 (SELECT url FROM property_media WHERE property_id = p.id ORDER BY display_order ASC LIMIT 1),
                 (SELECT url FROM property_media WHERE property_id = p.id LIMIT 1)
               ) as property_cover,
               up.last_seen_at as other_last_seen_at,
               (SELECT COUNT(*) FROM messages m 
                 WHERE m.conversation_id = c.id 
                   AND m.sender_id != ? 
                   AND m.is_read = 0 
                   AND m.message_type != 'AUTOMATED_ACKNOWLEDGEMENT' 
                   AND (m.metadata_json IS NULL OR m.metadata_json NOT LIKE '%"isAutoReply":true%')
                ) as unread_count
        FROM conversations c
        LEFT JOIN properties p ON c.property_id = p.id
        LEFT JOIN areas a ON p.area_id = a.id
        LEFT JOIN users u ON c.student_id = u.id
        LEFT JOIN users u_p ON c.provider_id = u_p.id
        LEFT JOIN user_presence up ON up.user_id = c.student_id
        WHERE c.provider_id = ?
           OR c.provider_id IN (SELECT id FROM users WHERE LOWER(email) = LOWER(?))
           OR c.property_id IN (SELECT id FROM properties WHERE provider_id = ? OR provider_id IN (SELECT id FROM users WHERE LOWER(email) = LOWER(?)))
        ORDER BY last_message_at DESC
      `;
      params.push(req.user.id, req.user.id, req.user.email || '', req.user.id, req.user.email || '');
    } else if (isAdmin) {
      sql = `
        SELECT c.id, c.property_id, c.student_id, c.provider_id, c.status, c.created_at, c.updated_at,
               COALESCE(
                 (SELECT content FROM messages WHERE conversation_id = c.id ORDER BY created_at DESC, rowid DESC LIMIT 1),
                 CASE 
                   WHEN c.last_message_text LIKE 'Inquiry for %' OR c.last_message_text = 'Conversation started' THEN 'No messages yet'
                   ELSE COALESCE(c.last_message_text, 'No messages yet')
                 END
               ) as last_message_text,
               COALESCE(
                 (SELECT created_at FROM messages WHERE conversation_id = c.id ORDER BY created_at DESC, rowid DESC LIMIT 1),
                 c.last_message_at,
                 c.created_at
               ) as last_message_at,
               p.title as property_title, p.address as property_address,
               COALESCE(a.name, 'Under G') as area_name,
               COALESCE(u_s.full_name, 'Student') as student_name,
               u_s.avatar_url as student_avatar_url,
               COALESCE(u_p.full_name, 'Verified Agent') as provider_name,
               u_p.avatar_url as provider_avatar_url,
               COALESCE(
                 (SELECT url FROM property_media WHERE property_id = p.id AND is_cover = 1 LIMIT 1),
                 (SELECT url FROM property_media WHERE property_id = p.id ORDER BY display_order ASC LIMIT 1),
                 (SELECT url FROM property_media WHERE property_id = p.id LIMIT 1)
               ) as property_cover,
               up_s.last_seen_at as student_last_seen_at,
               up_p.last_seen_at as provider_last_seen_at,
               0 as unread_count
        FROM conversations c
        LEFT JOIN properties p ON c.property_id = p.id
        LEFT JOIN areas a ON p.area_id = a.id
        LEFT JOIN users u_s ON c.student_id = u_s.id
        LEFT JOIN users u_p ON c.provider_id = u_p.id
        LEFT JOIN user_presence up_s ON up_s.user_id = c.student_id
        LEFT JOIN user_presence up_p ON up_p.user_id = c.provider_id
        ORDER BY last_message_at DESC
      `;
    }

    const conversations = db.prepare(sql).all(...params) as any[];
    const now = Date.now();

    return res.json({
      conversations: conversations.map(c => {
        const lastSeenRaw = c.other_last_seen_at || (req.user!.role === 'ADMIN' ? c.provider_last_seen_at : null);
        const lastSeenMs = lastSeenRaw ? new Date(lastSeenRaw.endsWith('Z') ? lastSeenRaw : lastSeenRaw.replace(' ', 'T') + 'Z').getTime() : 0;
        const isOnline = !isNaN(lastSeenMs) && lastSeenMs > 0 && (now - lastSeenMs) < 65000;

        const coverImg = c.property_cover || 'https://images.unsplash.com/photo-1555854877-bab0e564b8d5?auto=format&fit=crop&w=1200&q=85';
        const bestAvatar = c.other_avatar_url || coverImg;

        return {
          id: c.id,
          propertyId: c.property_id,
          propertyTitle: c.property_title,
          propertyAddress: c.property_address,
          propertyCoverImage: coverImg,
          areaName: c.area_name,
          studentId: c.student_id,
          studentName: c.student_name || 'Student',
          providerId: c.provider_id,
          providerName: c.provider_name || 'Hostel Provider',
          avatarUrl: bestAvatar,
          isOnline,
          lastSeenAt: lastSeenRaw || null,
          lastMessageText: c.last_message_text,
          lastMessageAt: c.last_message_at,
          unreadCount: c.unread_count || 0,
          status: c.status,
          createdAt: c.created_at
        };
      })
    });
  } catch (err: any) {
    console.error('List conversations error:', err);
    return res.status(500).json({ error: 'Failed to retrieve conversations' });
  }
});

// ----------------------------------------------------
// 3. GET SINGLE CONVERSATION & MESSAGE HISTORY
// ----------------------------------------------------
router.get('/conversations/:id', authenticate, (req: AuthenticatedRequest, res: Response) => {
  if (!req.user) return res.status(401).json({ error: 'Unauthorized' });
  const { id } = req.params;

  try {
    updateUserPresence(req.user.id);

    const conv = findOrResolveConversation(id, req.user);

    if (!conv) {
      return res.status(404).json({ error: 'Conversation not found' });
    }

    if (!isAuthorizedParticipant(conv, req.user)) {
      return res.status(403).json({ error: 'Access denied: You are not authorized to view this conversation' });
    }

    // Mark unread messages sent by opposite party as read FIRST before SELECT
    db.prepare(`
      UPDATE messages
      SET is_read = 1, read_at = datetime('now')
      WHERE conversation_id = ? AND sender_id != ? AND is_read = 0
    `).run(conv.id, req.user.id);

    // Also mark notifications for this conversation as read
    db.prepare(`
      UPDATE notifications
      SET is_read = 1, read_at = datetime('now')
      WHERE user_id = ? AND conversation_id = ? AND is_read = 0
    `).run(req.user.id, conv.id);

    // Instant real-time read receipt delivery to sender
    const oppositePartyId = req.user.id === conv.student_id ? conv.provider_id : conv.student_id;
    try {
      realtimeService.sendToUser(oppositePartyId, 'message:read', {
        conversationId: conv.id,
        readBy: req.user.id,
        readAt: new Date().toISOString()
      });
      if (conv.provider_email && conv.provider_email !== oppositePartyId) {
        realtimeService.sendToUser(conv.provider_email, 'message:read', {
          conversationId: conv.id,
          readBy: req.user.id,
          readAt: new Date().toISOString()
        });
      }
      if (conv.student_email && conv.student_email !== oppositePartyId) {
        realtimeService.sendToUser(conv.student_email, 'message:read', {
          conversationId: conv.id,
          readBy: req.user.id,
          readAt: new Date().toISOString()
        });
      }
    } catch {}

    // Fetch message history - now all messages returned have is_read = 1
    let messages = db.prepare(`
      SELECT id, conversation_id, sender_id, sender_role, message_type, content,
             metadata_json, is_read, read_at, created_at
      FROM messages
      WHERE conversation_id = ?
      ORDER BY created_at ASC, rowid ASC
    `).all(conv.id) as any[];

    const now = Date.now();
    const studentLastSeenRaw = conv.student_last_seen_at;
    const studentLastSeenMs = studentLastSeenRaw ? new Date(studentLastSeenRaw.endsWith('Z') ? studentLastSeenRaw : studentLastSeenRaw.replace(' ', 'T') + 'Z').getTime() : 0;
    const studentIsOnline = !isNaN(studentLastSeenMs) && studentLastSeenMs > 0 && (now - studentLastSeenMs) < 65000;

    const providerLastSeenRaw = conv.provider_last_seen_at;
    const providerLastSeenMs = providerLastSeenRaw ? new Date(providerLastSeenRaw.endsWith('Z') ? providerLastSeenRaw : providerLastSeenRaw.replace(' ', 'T') + 'Z').getTime() : 0;
    const providerIsOnline = !isNaN(providerLastSeenMs) && providerLastSeenMs > 0 && (now - providerLastSeenMs) < 65000;

    const coverImage = conv.property_cover || 'https://images.unsplash.com/photo-1555854877-bab0e564b8d5?auto=format&fit=crop&w=1200&q=85';

    const typing = getTypingUser(id);
    const typingInfo = (typing && typing.userId !== req.user.id) ? typing : null;

    return res.json({
      conversation: {
        id: conv.id,
        property: {
          id: conv.property_id,
          title: conv.property_title,
          address: conv.property_address,
          areaName: conv.area_name,
          propertyType: conv.property_type,
          distanceFromCampusKm: conv.distance_from_campus_km,
          rentAmount: conv.rent_amount || 0,
          totalMandatoryCost: conv.total_mandatory_cost || conv.rent_amount || 0,
          coverImage
        },
        student: {
          id: conv.student_id,
          name: conv.student_name,
          avatarUrl: conv.student_avatar || null,
          isOnline: studentIsOnline,
          lastSeenAt: studentLastSeenRaw || null
        },
        provider: {
          id: conv.provider_id,
          name: conv.provider_name,
          avatarUrl: conv.provider_avatar || coverImage,
          isOnline: providerIsOnline,
          lastSeenAt: providerLastSeenRaw || null
        },
        status: conv.status,
        createdAt: conv.created_at
      },
      typingUser: typingInfo,
      messages: messages.map(m => ({
        id: m.id,
        conversationId: m.conversation_id,
        senderId: m.sender_id,
        senderRole: m.sender_role,
        messageType: m.message_type,
        content: m.content,
        metadata: m.metadata_json ? JSON.parse(m.metadata_json) : null,
        isRead: Boolean(m.is_read),
        readAt: m.read_at,
        createdAt: m.created_at
      }))
    });
  } catch (err: any) {
    console.error('Fetch conversation error:', err);
    return res.status(500).json({ error: 'Failed to retrieve conversation messages' });
  }
});

// ----------------------------------------------------
// 4. SEND MESSAGE IN CONVERSATION
// ----------------------------------------------------
router.post('/conversations/:id/messages', authenticate, (req: AuthenticatedRequest, res: Response) => {
  if (!req.user) return res.status(401).json({ error: 'Unauthorized' });
  const { id } = req.params;
  const { content, messageType, metadata } = req.body;

  updateUserPresence(req.user.id);

  if (!content || typeof content !== 'string' || !content.trim()) {
    return res.status(400).json({ error: 'Message content cannot be empty' });
  }

  // Rate Limiting check
  if (!checkRateLimit(req.user.id)) {
    return res.status(429).json({ error: 'Too many messages sent. Please slow down.' });
  }

  try {
    const conv = findOrResolveConversation(id, req.user, req.body.propertyId);

    if (!conv) {
      return res.status(404).json({ error: 'Conversation not found' });
    }

    if (!isAuthorizedParticipant(conv, req.user)) {
      return res.status(403).json({ error: 'Access denied: You cannot send messages in this conversation' });
    }

    const messageId = `msg-${crypto.randomUUID()}`;
    const cleanContent = content.trim();
    const autoReplyMessage: any = null;

    // Atomic SQLite transaction for real participant message persistence (zero fake auto-replies)
    const sendTx = db.transaction(() => {
      db.prepare(`
        INSERT INTO messages (id, conversation_id, sender_id, sender_role, message_type, content, metadata_json, is_read)
        VALUES (?, ?, ?, ?, ?, ?, ?, 0)
      `).run(
        messageId,
        conv.id,
        req.user!.id,
        req.user!.role,
        messageType || 'TEXT',
        cleanContent,
        metadata ? JSON.stringify(metadata) : null
      );

      db.prepare(`
        UPDATE conversations
        SET last_message_text = ?, last_message_at = datetime('now'), updated_at = datetime('now')
        WHERE id = ?
      `).run(cleanContent, conv.id);
    });
    sendTx();

    // Clear typing indicator for sender upon message dispatch
    const existingTyping = conversationTypingMap.get(conv.id) || conversationTypingMap.get(id);
    if (existingTyping && existingTyping.userId === req.user.id) {
      conversationTypingMap.delete(conv.id);
      conversationTypingMap.delete(id);
    }

    // Determine recipient & dispatch in-app notifications and real-time event immediately
    const recipientId = req.user.id === conv.student_id ? conv.provider_id : conv.student_id;
    const senderName = req.user.fullName || (req.user.role === 'STUDENT' ? 'Student' : 'Agent');

    const newMsgObj = {
      id: messageId,
      conversationId: conv.id,
      senderId: req.user.id,
      senderRole: req.user.role,
      messageType: messageType || 'TEXT',
      content: cleanContent,
      metadata: metadata || null,
      isRead: false,
      readAt: null,
      createdAt: new Date().toISOString()
    };

    // Instant real-time push to recipient's connected device(s)
    try {
      realtimeService.sendToUser(recipientId, 'message:new', {
        conversationId: conv.id,
        message: newMsgObj
      });
      if (conv.provider_email && conv.provider_email !== recipientId) {
        realtimeService.sendToUser(conv.provider_email, 'message:new', {
          conversationId: conv.id,
          message: newMsgObj
        });
      }
      if (conv.student_email && conv.student_email !== recipientId) {
        realtimeService.sendToUser(conv.student_email, 'message:new', {
          conversationId: conv.id,
          message: newMsgObj
        });
      }

      if (shouldGenerateAutoReply && autoReplyMessage) {
        realtimeService.sendToUser(req.user.id, 'message:new', {
          conversationId: conv.id,
          message: autoReplyMessage
        });
      }
    } catch (realtimeErr) {
      console.warn('Realtime message dispatch error:', realtimeErr);
    }

    // Synchronously create notification in database and emit real-time event immediately
    try {
      console.log(`[NOTIFICATION DEBUG] SENDING MESSAGE NOTIFICATION - sender: "${senderName}", recipientId: "${recipientId}", messageId: "${messageId}"`);
      sendNotification(
        recipientId,
        `New message from ${senderName}`,
        `"${cleanContent.substring(0, 60)}${cleanContent.length > 60 ? '...' : ''}"`,
        'NEW_MESSAGE',
        `/messages?conversationId=${conv.id}&propertyId=${conv.property_id || ''}`,
        conv.id,
        messageId,
        req.user.id
      );

      if (shouldGenerateAutoReply && autoReplyMessage) {
        sendNotification(
          req.user.id,
          'Hostel Ease Automated Assistant',
          autoReplyContent,
          'NEW_MESSAGE',
          `/messages?conversationId=${conv.id}&propertyId=${conv.property_id || ''}`,
          conv.id,
          autoReplyId,
          conv.provider_id
        );
      }
    } catch (notifErr) {
      console.warn('Sync notification dispatch warning:', notifErr);
    }

    return res.status(201).json({
      message: {
        id: messageId,
        conversationId: conv.id,
        senderId: req.user.id,
        senderRole: req.user.role,
        messageType: messageType || 'TEXT',
        content: cleanContent,
        metadata: metadata || null,
        isRead: false,
        createdAt: new Date().toISOString()
      },
      autoReply: autoReplyMessage
    });
  } catch (err: any) {
    console.error('Send message error:', err);
    return res.status(500).json({ error: 'Failed to send message' });
  }
});

// ----------------------------------------------------
// 4b. REAL-TIME TYPING INDICATOR ENDPOINTS
// ----------------------------------------------------
router.post('/conversations/:id/typing', authenticate, (req: AuthenticatedRequest, res: Response) => {
  if (!req.user) return res.status(401).json({ error: 'Unauthorized' });
  const { id } = req.params;
  const { isTyping } = req.body;

  const conv = findOrResolveConversation(id, req.user);
  if (conv) {
    const recipientId = req.user.id === conv.student_id ? conv.provider_id : conv.student_id;
    const typingPayload = {
      conversationId: conv.id,
      userId: req.user.id,
      userName: req.user.fullName || (req.user.role === 'STUDENT' ? 'Student' : 'Agent'),
      userRole: req.user.role,
      isTyping: Boolean(isTyping)
    };
    try {
      realtimeService.sendToUser(recipientId, 'typing', typingPayload);
      if (conv.provider_email && conv.provider_email !== recipientId) {
        realtimeService.sendToUser(conv.provider_email, 'typing', typingPayload);
      }
      if (conv.student_email && conv.student_email !== recipientId) {
        realtimeService.sendToUser(conv.student_email, 'typing', typingPayload);
      }
    } catch {}
  }

  if (isTyping) {
    conversationTypingMap.set(id, {
      userId: req.user.id,
      userName: req.user.fullName || (req.user.role === 'STUDENT' ? 'Student' : 'Agent'),
      expiresAt: Date.now() + 4500 // 4.5s TTL
    });
  } else {
    const existing = conversationTypingMap.get(id);
    if (existing && existing.userId === req.user.id) {
      conversationTypingMap.delete(id);
    }
  }

  return res.json({ success: true, conversationId: id, isTyping: Boolean(isTyping) });
});

router.get('/conversations/:id/typing', authenticate, (req: AuthenticatedRequest, res: Response) => {
  if (!req.user) return res.status(401).json({ error: 'Unauthorized' });
  const { id } = req.params;
  const typing = getTypingUser(id);
  if (typing && typing.userId !== req.user.id) {
    return res.json({ typing: true, isTyping: true, user: typing, typingUser: typing });
  }
  return res.json({ typing: false, isTyping: false, user: null, typingUser: null });
});

// ----------------------------------------------------
// 5. MARK CONVERSATION AS READ
// ----------------------------------------------------
const handleMarkConversationRead = (req: AuthenticatedRequest, res: Response) => {
  if (!req.user) return res.status(401).json({ error: 'Unauthorized' });
  const { id } = req.params;

  try {
    const conv = findOrResolveConversation(id, req.user);
    const markReadTx = db.transaction(() => {
      db.prepare(`
        UPDATE messages
        SET is_read = 1, read_at = datetime('now')
        WHERE conversation_id = ? AND sender_id != ? AND is_read = 0
      `).run(id, req.user.id);

      db.prepare(`
        UPDATE notifications
        SET is_read = 1, read_at = datetime('now')
        WHERE user_id = ? AND conversation_id = ? AND is_read = 0
      `).run(req.user.id, id);
    });
    markReadTx();

    if (conv) {
      const recipientId = req.user.id === conv.student_id ? conv.provider_id : conv.student_id;
      try {
        realtimeService.sendToUser(recipientId, 'message:read', {
          conversationId: conv.id,
          readBy: req.user.id,
          readAt: new Date().toISOString()
        });
      } catch {}
    }

    return res.json({ success: true, message: 'Conversation marked as read' });
  } catch (err: any) {
    console.error('Mark read error:', err);
    return res.status(500).json({ error: 'Failed to mark messages as read' });
  }
};

router.patch('/conversations/:id/read', authenticate, handleMarkConversationRead);
router.put('/conversations/:id/read', authenticate, handleMarkConversationRead);
router.post('/conversations/:id/read', authenticate, handleMarkConversationRead);

// ----------------------------------------------------
// 5c. TOGGLE MESSAGE REACTION (WhatsApp-Style reactions: ❤️ 👍 😂 😮 😢 🙏)
// ----------------------------------------------------
router.post('/conversations/:id/messages/:messageId/reactions', authenticate, (req: AuthenticatedRequest, res: Response) => {
  if (!req.user) return res.status(401).json({ error: 'Unauthorized' });
  const { id, messageId } = req.params;
  const { emoji } = req.body;

  if (!emoji || typeof emoji !== 'string') {
    return res.status(400).json({ error: 'Emoji is required' });
  }

  try {
    const conv = findOrResolveConversation(id, req.user);
    if (!conv) {
      return res.status(404).json({ error: 'Conversation not found' });
    }

    if (!isAuthorizedParticipant(conv, req.user)) {
      return res.status(403).json({ error: 'Access denied: You cannot react to messages in this conversation' });
    }

    const msg = db.prepare('SELECT id, metadata_json FROM messages WHERE id = ? AND conversation_id = ?').get(messageId, conv.id) as any;
    if (!msg) {
      return res.status(404).json({ error: 'Message not found' });
    }

    let meta: any = {};
    if (msg.metadata_json) {
      try {
        meta = JSON.parse(msg.metadata_json);
      } catch {}
    }

    if (!meta.reactions || typeof meta.reactions !== 'object') {
      meta.reactions = {};
    }

    const userId = req.user.id;
    const currentReactions: Record<string, string[]> = meta.reactions;

    // Check if user already reacted with THIS emoji
    const existingList = currentReactions[emoji] || [];
    const hasThisEmoji = existingList.includes(userId);

    // Remove user from all emojis first (WhatsApp-style single active reaction)
    for (const em of Object.keys(currentReactions)) {
      currentReactions[em] = (currentReactions[em] || []).filter(u => u !== userId);
      if (currentReactions[em].length === 0) {
        delete currentReactions[em];
      }
    }

    // If user didn't already have this emoji, add it
    if (!hasThisEmoji) {
      if (!currentReactions[emoji]) {
        currentReactions[emoji] = [];
      }
      currentReactions[emoji].push(userId);
    }

    meta.reactions = currentReactions;

    db.prepare('UPDATE messages SET metadata_json = ? WHERE id = ?')
      .run(JSON.stringify(meta), messageId);

    // Broadcast reaction update to participants in real time
    const reactionPayload = {
      conversationId: conv.id,
      messageId,
      reactions: meta.reactions,
      userId,
      emoji: hasThisEmoji ? null : emoji
    };

    realtimeService.sendToConversation(conv.student_id, conv.provider_id, 'message:reaction', reactionPayload);
    if (conv.provider_email) realtimeService.sendToUser(conv.provider_email, 'message:reaction', reactionPayload);
    if (conv.student_email) realtimeService.sendToUser(conv.student_email, 'message:reaction', reactionPayload);

    return res.json({
      success: true,
      messageId,
      reactions: meta.reactions
    });
  } catch (err: any) {
    console.error('Toggle reaction error:', err);
    return res.status(500).json({ error: 'Failed to toggle reaction' });
  }
});

// 5b. MARK ALL CONVERSATIONS AS READ
const handleMarkAllConversationsRead = (req: AuthenticatedRequest, res: Response) => {
  if (!req.user) return res.status(401).json({ error: 'Unauthorized' });

  try {
    const markAllTx = db.transaction(() => {
      db.prepare(`
        UPDATE messages
        SET is_read = 1, read_at = datetime('now')
        WHERE sender_id != ? AND is_read = 0 AND conversation_id IN (
          SELECT id FROM conversations WHERE student_id = ? OR provider_id = ?
        )
      `).run(req.user.id, req.user.id, req.user.id);

      db.prepare(`
        UPDATE notifications
        SET is_read = 1, read_at = datetime('now')
        WHERE user_id = ? AND is_read = 0
      `).run(req.user.id);
    });
    markAllTx();

    return res.json({ success: true, unreadCount: 0, message: 'All conversations marked as read' });
  } catch (err: any) {
    console.error('Mark all read error:', err);
    return res.status(500).json({ error: 'Failed to mark all as read' });
  }
};

router.post('/conversations/read-all', authenticate, handleMarkAllConversationsRead);
router.patch('/conversations/read-all', authenticate, handleMarkAllConversationsRead);
router.put('/conversations/read-all', authenticate, handleMarkAllConversationsRead);

// ----------------------------------------------------
// 6. GLOBAL UNREAD MESSAGES COUNT
// ----------------------------------------------------
router.get('/unread-count', authenticate, (req: AuthenticatedRequest, res: Response) => {
  if (!req.user) return res.status(401).json({ error: 'Unauthorized' });

  try {
    const userRole = (req.user.role || '').toUpperCase();
    const isStudent = userRole === 'STUDENT';
    const isProvider = userRole === 'PROVIDER' || userRole === 'LANDLORD' || userRole === 'AGENT';

    let sql = '';
    const params: any[] = [];
    if (isStudent) {
      sql = `
        SELECT COUNT(*) as unread_count
        FROM messages m
        JOIN conversations c ON m.conversation_id = c.id
        WHERE (c.student_id = ? OR c.student_id IN (SELECT id FROM users WHERE LOWER(email) = LOWER(?)))
          AND m.sender_id != ? AND m.is_read = 0
          AND m.message_type != 'AUTOMATED_ACKNOWLEDGEMENT'
          AND (m.metadata_json IS NULL OR m.metadata_json NOT LIKE '%"isAutoReply":true%')
      `;
      params.push(req.user.id, req.user.email || '', req.user.id);
    } else if (isProvider) {
      sql = `
        SELECT COUNT(*) as unread_count
        FROM messages m
        JOIN conversations c ON m.conversation_id = c.id
        WHERE (c.provider_id = ? OR c.provider_id IN (SELECT id FROM users WHERE LOWER(email) = LOWER(?)))
          AND m.sender_id != ? AND m.is_read = 0
          AND m.message_type != 'AUTOMATED_ACKNOWLEDGEMENT'
          AND (m.metadata_json IS NULL OR m.metadata_json NOT LIKE '%"isAutoReply":true%')
      `;
      params.push(req.user.id, req.user.email || '', req.user.id);
    } else {
      return res.json({ unreadCount: 0 });
    }

    const row = db.prepare(sql).get(...params) as any;
    return res.json({ unreadCount: row?.unread_count || 0 });
  } catch (err: any) {
    console.error('Unread count error:', err);
    return res.status(500).json({ error: 'Failed to fetch unread count' });
  }
});

// ----------------------------------------------------
// 7. REPORT USER / CONVERSATION
// ----------------------------------------------------
router.post('/report', authenticate, (req: AuthenticatedRequest, res: Response) => {
  if (!req.user) return res.status(401).json({ error: 'Unauthorized' });
  const { reportedUserId, conversationId, reason, description } = req.body;

  if (!reportedUserId || !reason || !description) {
    return res.status(400).json({ error: 'reportedUserId, reason, and description are required' });
  }

  const validReasons = ['SCAM', 'HARASSMENT', 'SUSPICIOUS_BEHAVIOR', 'INAPPROPRIATE_CONTENT', 'OTHER'];
  if (!validReasons.includes(reason)) {
    return res.status(400).json({ error: 'Invalid report reason' });
  }

  try {
    const reportId = `report-${crypto.randomUUID()}`;
    db.prepare(`
      INSERT INTO communication_reports (id, reporter_id, reported_user_id, conversation_id, reason, description, status)
      VALUES (?, ?, ?, ?, ?, ?, 'OPEN')
    `).run(reportId, req.user.id, reportedUserId, conversationId || null, reason, description);

    return res.status(201).json({
      message: 'Report submitted successfully. Our safety moderation team will investigate.'
    });
  } catch (err: any) {
    console.error('Report user error:', err);
    return res.status(500).json({ error: 'Failed to submit report' });
  }
});

// ----------------------------------------------------
// 8. DELETE SINGLE MESSAGE (WhatsApp-style delete)
// ----------------------------------------------------
router.delete('/conversations/:conversationId/messages/:messageId', authenticate, (req: AuthenticatedRequest, res: Response) => {
  if (!req.user) return res.status(401).json({ error: 'Unauthorized' });
  const { conversationId, messageId } = req.params;

  try {
    const conv = db.prepare('SELECT * FROM conversations WHERE id = ?').get(conversationId) as any;
    if (!conv) {
      return res.status(404).json({ error: 'Conversation not found' });
    }

    // Verify user is student or provider in this conversation
    if (conv.student_id !== req.user.id && conv.provider_id !== req.user.id && req.user.role !== 'ADMIN') {
      return res.status(403).json({ error: 'Forbidden' });
    }

    db.prepare('DELETE FROM messages WHERE id = ? AND conversation_id = ?').run(messageId, conversationId);

    // Update last message in conversation if necessary
    const latest = db.prepare('SELECT content, created_at FROM messages WHERE conversation_id = ? ORDER BY created_at DESC, rowid DESC LIMIT 1').get(conversationId) as any;
    if (latest) {
      db.prepare('UPDATE conversations SET last_message_text = ?, last_message_at = ? WHERE id = ?')
        .run(latest.content, latest.created_at, conversationId);
    } else {
      db.prepare('UPDATE conversations SET last_message_text = ? WHERE id = ?')
        .run('No messages', conversationId);
    }

    return res.json({ success: true, message: 'Message deleted successfully' });
  } catch (err: any) {
    console.error('Delete message error:', err);
    return res.status(500).json({ error: 'Failed to delete message' });
  }
});

// ----------------------------------------------------
// 9. CLEAR CHAT (Delete all messages in conversation)
// ----------------------------------------------------
router.delete('/conversations/:conversationId/messages', authenticate, (req: AuthenticatedRequest, res: Response) => {
  if (!req.user) return res.status(401).json({ error: 'Unauthorized' });
  const { conversationId } = req.params;

  try {
    const conv = db.prepare('SELECT * FROM conversations WHERE id = ?').get(conversationId) as any;
    if (!conv) {
      return res.status(404).json({ error: 'Conversation not found' });
    }

    if (conv.student_id !== req.user.id && conv.provider_id !== req.user.id && req.user.role !== 'ADMIN') {
      return res.status(403).json({ error: 'Forbidden' });
    }

    db.prepare('DELETE FROM messages WHERE conversation_id = ?').run(conversationId);
    db.prepare('UPDATE conversations SET last_message_text = ?, unread_count = 0 WHERE id = ?')
      .run('Chat cleared', conversationId);

    return res.json({ success: true, message: 'Chat cleared successfully' });
  } catch (err: any) {
    console.error('Clear chat error:', err);
    return res.status(500).json({ error: 'Failed to clear chat' });
  }
});

// ----------------------------------------------------
// 10. DELETE CONVERSATION (WhatsApp-style delete chat thread)
// ----------------------------------------------------
router.delete('/conversations/:conversationId', authenticate, (req: AuthenticatedRequest, res: Response) => {
  if (!req.user) return res.status(401).json({ error: 'Unauthorized' });
  const { conversationId } = req.params;

  try {
    const conv = db.prepare('SELECT * FROM conversations WHERE id = ?').get(conversationId) as any;
    if (!conv) {
      return res.status(404).json({ error: 'Conversation not found' });
    }

    if (conv.student_id !== req.user.id && conv.provider_id !== req.user.id && req.user.role !== 'ADMIN') {
      return res.status(403).json({ error: 'Forbidden' });
    }

    db.prepare('DELETE FROM messages WHERE conversation_id = ?').run(conversationId);
    db.prepare('DELETE FROM conversations WHERE id = ?').run(conversationId);

    return res.json({ success: true, message: 'Conversation deleted successfully' });
  } catch (err: any) {
    console.error('Delete conversation error:', err);
    return res.status(500).json({ error: 'Failed to delete conversation' });
  }
});

// ----------------------------------------------------
// 11. REAL-TIME WEBRTC VOICE & VIDEO CALL SIGNALING (Student <-> Real Agent)
// ----------------------------------------------------
interface LocalCallSession {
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

const localCallSessions = new Map<string, LocalCallSession>();

function pruneStaleLocalCalls() {
  const now = Date.now();
  for (const [id, c] of localCallSessions.entries()) {
    const createdMs = Date.parse(c.createdAt || '');
    if (!isNaN(createdMs) && now - createdMs > 2 * 60 * 60 * 1000) {
      localCallSessions.delete(id);
      continue;
    }
    if (c.status === 'RINGING' && !isNaN(createdMs) && now - createdMs > 65_000) {
      c.status = 'MISSED';
      c.endedAt = new Date(now).toISOString();
    }
  }
}

router.post('/calls/initiate', authenticate, (req: AuthenticatedRequest, res: Response) => {
  if (!req.user) return res.status(401).json({ error: 'Unauthorized' });
  pruneStaleLocalCalls();
  updateUserPresence(req.user.id);

  const conversationId = String(req.body?.conversationId || '').trim();
  const callType: 'VOICE' | 'VIDEO' = req.body?.callType === 'VIDEO' ? 'VIDEO' : 'VOICE';
  const offer = req.body?.offer || null;

  if (!conversationId || !offer) {
    return res.status(400).json({ error: 'conversationId and WebRTC offer are required' });
  }

  const conv = findOrResolveConversation(conversationId, req.user);
  if (!conv) {
    return res.status(404).json({ error: 'Conversation not found' });
  }
  if (!isAuthorizedParticipant(conv, req.user)) {
    return res.status(403).json({ error: 'Access denied: You are not a participant of this conversation' });
  }

  const isCallerProvider = conv.provider_id === req.user.id;
  const calleeId = isCallerProvider ? conv.student_id : conv.provider_id;
  if (!calleeId || calleeId === req.user.id) {
    return res.status(400).json({ error: 'Cannot place a call to yourself' });
  }

  const callerRow = db.prepare('SELECT id, full_name, role, avatar_url FROM users WHERE id = ?').get(req.user.id) as any;
  const calleeRow = db.prepare('SELECT id, full_name, role, avatar_url, phone FROM users WHERE id = ?').get(calleeId) as any;

  const nowIso = new Date().toISOString();
  for (const existing of localCallSessions.values()) {
    if (existing.conversationId === conversationId && existing.status === 'RINGING') {
      existing.status = 'ENDED';
      existing.endedAt = nowIso;
      existing.endedBy = req.user.id;
    }
  }

  const newCall: LocalCallSession = {
    id: `call-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`,
    conversationId: conv.id,
    propertyId: conv.property_id,
    propertyTitle: conv.property_title || 'Hostel Accommodation',
    callerId: req.user.id,
    callerName: callerRow?.full_name || req.user.fullName || 'Hostel Ease User',
    callerRole: callerRow?.role || req.user.role,
    callerAvatar: callerRow?.avatar_url || null,
    calleeId,
    calleeName: calleeRow?.full_name || (isCallerProvider ? conv.student_name : conv.provider_name) || 'Verified Agent',
    calleeRole: calleeRow?.role || (isCallerProvider ? 'STUDENT' : 'PROVIDER'),
    calleeAvatar: calleeRow?.avatar_url || (!isCallerProvider ? conv.property_cover : null) || null,
    calleePhone: calleeRow?.phone || null,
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

  localCallSessions.set(newCall.id, newCall);
  return res.status(201).json({ call: newCall });
});

router.get('/calls/incoming', authenticate, (req: AuthenticatedRequest, res: Response) => {
  if (!req.user) return res.status(401).json({ error: 'Unauthorized' });
  pruneStaleLocalCalls();
  updateUserPresence(req.user.id);

  const incoming = Array.from(localCallSessions.values())
    .filter((c) => c.calleeId === req.user!.id && c.status === 'RINGING')
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))[0] || null;

  return res.json({ call: incoming });
});

router.get('/calls/:callId', authenticate, (req: AuthenticatedRequest, res: Response) => {
  if (!req.user) return res.status(401).json({ error: 'Unauthorized' });
  pruneStaleLocalCalls();
  const call = localCallSessions.get(req.params.callId);
  if (!call) return res.status(404).json({ error: 'Call session not found' });
  if (call.callerId !== req.user.id && call.calleeId !== req.user.id) {
    return res.status(403).json({ error: 'Access denied to this call session' });
  }
  return res.json({ call });
});

router.post('/calls/:callId/answer', authenticate, (req: AuthenticatedRequest, res: Response) => {
  if (!req.user) return res.status(401).json({ error: 'Unauthorized' });
  pruneStaleLocalCalls();
  const call = localCallSessions.get(req.params.callId);
  if (!call) return res.status(404).json({ error: 'Call session not found' });
  if (call.calleeId !== req.user.id) {
    return res.status(403).json({ error: 'Only the called participant can answer this call' });
  }
  if (call.status !== 'RINGING') {
    return res.status(409).json({ error: `Call is no longer ringing (${call.status})`, call });
  }
  if (!req.body?.answer) {
    return res.status(400).json({ error: 'WebRTC SDP answer is required' });
  }
  call.status = 'ACTIVE';
  call.answer = req.body.answer;
  call.answeredAt = new Date().toISOString();
  return res.json({ call });
});

router.post('/calls/:callId/ice', authenticate, (req: AuthenticatedRequest, res: Response) => {
  if (!req.user) return res.status(401).json({ error: 'Unauthorized' });
  const call = localCallSessions.get(req.params.callId);
  if (!call) return res.status(404).json({ error: 'Call session not found' });
  if (call.callerId !== req.user.id && call.calleeId !== req.user.id) {
    return res.status(403).json({ error: 'Access denied to this call session' });
  }
  const candidates = Array.isArray(req.body?.candidates)
    ? req.body.candidates
    : req.body?.candidate
      ? [req.body.candidate]
      : [];
  if (candidates.length > 0) {
    if (call.callerId === req.user.id) {
      call.callerIceCandidates.push(...candidates.slice(0, 25));
    } else {
      call.calleeIceCandidates.push(...candidates.slice(0, 25));
    }
  }
  return res.json({ success: true });
});

router.post('/calls/:callId/end', authenticate, (req: AuthenticatedRequest, res: Response) => {
  if (!req.user) return res.status(401).json({ error: 'Unauthorized' });
  const call = localCallSessions.get(req.params.callId);
  if (!call) return res.status(404).json({ error: 'Call session not found' });
  if (call.callerId !== req.user.id && call.calleeId !== req.user.id) {
    return res.status(403).json({ error: 'Access denied to this call session' });
  }
  const reason = String(req.body?.reason || '').toUpperCase();
  if (call.status === 'RINGING' || call.status === 'ACTIVE') {
    call.status =
      reason === 'DECLINED'
        ? 'DECLINED'
        : reason === 'MISSED'
          ? 'MISSED'
          : 'ENDED';
    call.endedAt = new Date().toISOString();
    call.endedBy = req.user.id;
  }
  return res.json({ call });
});

function sendNotification(
  userId: string,
  title: string,
  message: string,
  type: string,
  linkUrl?: string,
  conversationId?: string,
  messageId?: string,
  senderId?: string
) {
  try {
    notificationService.createNotification({
      userId,
      title,
      message,
      type,
      linkUrl: linkUrl || null,
      conversationId: conversationId || null,
      messageId: messageId || null,
      senderId: senderId || null,
      relatedEntityId: messageId || null,
      relatedEntityType: 'MESSAGE'
    });
  } catch (err) {
    console.error('Failed to send notification via notificationService:', err);
  }
}

export default router;
