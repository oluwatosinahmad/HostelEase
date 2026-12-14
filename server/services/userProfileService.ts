import crypto from 'crypto';
import db from '../db';

export type CanonicalDirectoryRole = 'STUDENT' | 'PROVIDER' | 'ADMIN';

export interface ProfileInitDetails {
  fullName?: string;
  department?: string | null;
  level?: string | null;
  matricNo?: string | null;
  gender?: string | null;
  businessName?: string | null;
  address?: string | null;
  idType?: string | null;
}

export interface DirectoryQueryOptions {
  search?: string;
  role?: string;
  status?: string;
  page?: number;
  limit?: number;
}

export function normalizeCanonicalRole(rawRole?: string | null): CanonicalDirectoryRole {
  const upper = String(rawRole || '').trim().toUpperCase();
  if (upper === 'ADMIN' || upper === 'SUPER_ADMIN' || upper === 'OWNER') {
    return 'ADMIN';
  }
  if (upper === 'PROVIDER' || upper === 'AGENT' || upper === 'LANDLORD') {
    return 'PROVIDER';
  }
  return 'STUDENT';
}

export function normalizeRegistrationRole(rawRole?: string | null): 'STUDENT' | 'PROVIDER' | 'FORBIDDEN_ADMIN' | 'INVALID' {
  const upper = String(rawRole || '').trim().toUpperCase();
  if (upper === 'ADMIN' || upper === 'SUPER_ADMIN' || upper === 'OWNER') {
    return 'FORBIDDEN_ADMIN';
  }
  if (upper === 'PROVIDER' || upper === 'AGENT' || upper === 'LANDLORD') {
    return 'PROVIDER';
  }
  if (upper === 'STUDENT') {
    return 'STUDENT';
  }
  return 'INVALID';
}

/**
 * Idempotently guarantees a role-specific profile row exists for the given user.
 * Never duplicates an existing profile or user record; safe to retry after partial failures.
 */
export function ensureUserProfile(
  userId: string,
  role: string,
  details?: ProfileInitDetails
): { created: boolean; profile: any } {
  const canonical = normalizeCanonicalRole(role);

  if (canonical === 'STUDENT') {
    const existing = db.prepare('SELECT * FROM student_profiles WHERE user_id = ? LIMIT 1').get(userId) as any;
    if (existing) {
      return { created: false, profile: existing };
    }

    const rawGender = details?.gender ? String(details.gender).trim().toUpperCase() : '';
    const safeGender = ['MALE', 'FEMALE', 'OTHER'].includes(rawGender) ? rawGender : null;

    const profileId = `profile-${crypto.randomUUID()}`;
    const defaultUni = db.prepare('SELECT id FROM universities LIMIT 1').get() as any;
    db.prepare(`
      INSERT INTO student_profiles (id, user_id, university_id, matric_no, department, level, gender, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, datetime('now'), datetime('now'))
    `).run(
      profileId,
      userId,
      defaultUni?.id || 'uni-lautech-ogbomoso',
      details?.matricNo?.trim() || null,
      details?.department?.trim() || null,
      details?.level?.trim() || null,
      safeGender
    );

    const createdProfile = db.prepare('SELECT * FROM student_profiles WHERE id = ?').get(profileId);
    return { created: true, profile: createdProfile };
  }

  if (canonical === 'PROVIDER') {
    const existing = db.prepare('SELECT * FROM provider_profiles WHERE user_id = ? LIMIT 1').get(userId) as any;
    if (existing) {
      return { created: false, profile: existing };
    }

    const userRow = db.prepare('SELECT full_name FROM users WHERE id = ?').get(userId) as any;
    const fallbackName = (details?.fullName || userRow?.full_name || 'Hostel Agent').trim();
    const profileId = `profile-${crypto.randomUUID()}`;
    const businessName = details?.businessName?.trim() || `${fallbackName} Accommodations`;

    db.prepare(`
      INSERT INTO provider_profiles (id, user_id, business_name, address, id_type, verification_status, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, 'PENDING', datetime('now'), datetime('now'))
    `).run(
      profileId,
      userId,
      businessName,
      details?.address?.trim() || null,
      details?.idType || 'NIN'
    );

    const createdProfile = db.prepare('SELECT * FROM provider_profiles WHERE id = ?').get(profileId);
    return { created: true, profile: createdProfile };
  }

  return { created: false, profile: null };
}

/**
 * Safe, non-destructive startup reconciliation that backfills missing student_profiles
 * or provider_profiles for existing users without mutating or duplicating any user rows.
 */
export function reconcileMissingProfiles(): { studentsRepaired: number; providersRepaired: number } {
  let studentsRepaired = 0;
  let providersRepaired = 0;

  try {
    const missingStudents = db.prepare(`
      SELECT u.id, u.full_name, u.department, u.level, u.matric_no, u.gender
      FROM users u
      LEFT JOIN student_profiles sp ON sp.user_id = u.id
      WHERE UPPER(u.role) = 'STUDENT' AND sp.id IS NULL
    `).all() as any[];

    const missingProviders = db.prepare(`
      SELECT u.id, u.full_name
      FROM users u
      LEFT JOIN provider_profiles pp ON pp.user_id = u.id
      WHERE UPPER(u.role) IN ('PROVIDER', 'AGENT', 'LANDLORD') AND pp.id IS NULL
    `).all() as any[];

    if (missingStudents.length > 0 || missingProviders.length > 0) {
      db.transaction(() => {
        for (const s of missingStudents) {
          const res = ensureUserProfile(s.id, 'STUDENT', {
            fullName: s.full_name,
            department: s.department,
            level: s.level,
            matricNo: s.matric_no,
            gender: s.gender
          });
          if (res.created) studentsRepaired++;
        }
        for (const p of missingProviders) {
          const res = ensureUserProfile(p.id, 'PROVIDER', {
            fullName: p.full_name
          });
          if (res.created) providersRepaired++;
        }
      })();
    }
  } catch (err) {
    console.warn('[UserProfileService] Profile reconciliation warning:', err);
  }

  return { studentsRepaired, providersRepaired };
}

/**
 * Authoritative Admin User Directory query over SQLite users + role profiles.
 * Never selects or returns password_hash or private credentials.
 */
export function getSanitizedDirectoryUsers(options: DirectoryQueryOptions = {}) {
  const search = String(options.search || '').trim();
  const rawRole = String(options.role || 'all').trim().toUpperCase();
  const rawStatus = String(options.status || 'all').trim().toUpperCase();
  const page = Math.max(1, Number(options.page) || 1);
  const limit = Math.min(1000, Math.max(1, Number(options.limit) || 1000));
  const offset = (page - 1) * limit;

  // Global role counts (independent of active role filter so Admin filter badges remain accurate)
  const roleCountRows = db.prepare(`
    SELECT
      CASE
        WHEN UPPER(role) IN ('PROVIDER', 'AGENT', 'LANDLORD') THEN 'PROVIDER'
        WHEN UPPER(role) IN ('ADMIN', 'SUPER_ADMIN', 'OWNER') THEN 'ADMIN'
        ELSE 'STUDENT'
      END AS canonical_role,
      COUNT(*) AS cnt
    FROM users
    GROUP BY canonical_role
  `).all() as Array<{ canonical_role: string; cnt: number }>;

  const roleCounts = {
    all: 0,
    STUDENT: 0,
    PROVIDER: 0,
    ADMIN: 0
  };
  for (const row of roleCountRows) {
    const count = Number(row.cnt) || 0;
    roleCounts.all += count;
    if (row.canonical_role === 'STUDENT') roleCounts.STUDENT = count;
    else if (row.canonical_role === 'PROVIDER') roleCounts.PROVIDER = count;
    else if (row.canonical_role === 'ADMIN') roleCounts.ADMIN = count;
  }

  const whereClauses: string[] = ['1=1'];
  const params: any[] = [];

  if (rawRole && rawRole !== 'ALL') {
    if (rawRole === 'PROVIDER' || rawRole === 'AGENT' || rawRole === 'LANDLORD') {
      whereClauses.push("UPPER(u.role) IN ('PROVIDER', 'AGENT', 'LANDLORD')");
    } else if (rawRole === 'ADMIN' || rawRole === 'SUPER_ADMIN' || rawRole === 'OWNER') {
      whereClauses.push("UPPER(u.role) IN ('ADMIN', 'SUPER_ADMIN', 'OWNER')");
    } else {
      whereClauses.push('UPPER(u.role) = ?');
      params.push(rawRole);
    }
  }

  if (rawStatus && rawStatus !== 'ALL') {
    whereClauses.push("UPPER(COALESCE(u.account_status, CASE WHEN u.is_active = 1 THEN 'ACTIVE' ELSE 'SUSPENDED' END)) = ?");
    params.push(rawStatus);
  }

  if (search) {
    const like = `%${search}%`;
    whereClauses.push(`(
      u.full_name LIKE ? OR
      u.email LIKE ? OR
      COALESCE(u.phone, '') LIKE ? OR
      u.id LIKE ? OR
      COALESCE(u.matric_no, sp.matric_no, '') LIKE ? OR
      COALESCE(u.department, sp.department, '') LIKE ? OR
      COALESCE(pp.business_name, '') LIKE ?
    )`);
    params.push(like, like, like, like, like, like, like);
  }

  const whereSql = whereClauses.join(' AND ');

  const totalRow = db.prepare(`
    SELECT COUNT(DISTINCT u.id) as total
    FROM users u
    LEFT JOIN student_profiles sp ON sp.id = (SELECT id FROM student_profiles WHERE user_id = u.id ORDER BY created_at ASC LIMIT 1)
    LEFT JOIN provider_profiles pp ON pp.id = (SELECT id FROM provider_profiles WHERE user_id = u.id ORDER BY created_at ASC LIMIT 1)
    WHERE ${whereSql}
  `).get(...params) as { total: number };

  const total = Number(totalRow?.total) || 0;
  const totalPages = Math.max(1, Math.ceil(total / limit));

  const rows = db.prepare(`
    SELECT
      u.id,
      u.full_name,
      u.email,
      u.phone,
      u.role,
      u.avatar_url,
      u.is_active,
      u.email_verified,
      u.account_status,
      u.status_reason,
      u.created_at,
      u.updated_at,
      COALESCE(NULLIF(u.department, ''), sp.department, '') AS department,
      COALESCE(NULLIF(u.level, ''), sp.level, '') AS level,
      COALESCE(NULLIF(u.matric_no, ''), sp.matric_no, '') AS matric_no,
      pp.business_name AS business_name,
      pp.verification_status AS provider_verification_status,
      (SELECT COUNT(*) FROM bookings WHERE student_id = u.id) AS student_bookings_count,
      (SELECT COUNT(*) FROM inspection_requests WHERE student_id = u.id) AS student_inspections_count,
      (SELECT COUNT(*) FROM properties WHERE provider_id = u.id) AS provider_hostels_count
    FROM users u
    LEFT JOIN student_profiles sp ON sp.id = (SELECT id FROM student_profiles WHERE user_id = u.id ORDER BY created_at ASC LIMIT 1)
    LEFT JOIN provider_profiles pp ON pp.id = (SELECT id FROM provider_profiles WHERE user_id = u.id ORDER BY created_at ASC LIMIT 1)
    WHERE ${whereSql}
    ORDER BY datetime(u.created_at) DESC, u.rowid DESC
    LIMIT ? OFFSET ?
  `).all(...params, limit, offset) as any[];

  const seenKeys = new Set<string>();
  const users = [];
  for (const u of rows) {
    const dedupeKey = (u.email || u.id || '').toLowerCase().trim();
    if (seenKeys.has(dedupeKey)) continue;
    seenKeys.add(dedupeKey);

    const canonicalRole = normalizeCanonicalRole(u.role);
    const verificationStatus = canonicalRole === 'PROVIDER'
      ? (u.provider_verification_status || 'PENDING')
      : canonicalRole === 'ADMIN'
        ? 'VERIFIED'
        : (u.email_verified ? 'VERIFIED' : 'PENDING');

    const rawAvatar = String(u.avatar_url || '');
    const compactAvatar = rawAvatar.startsWith('data:') && rawAvatar.length > 4096 ? undefined : (rawAvatar || undefined);

    users.push({
      id: u.id,
      fullName: u.full_name || 'Registered User',
      email: u.email,
      phone: u.phone || '',
      role: canonicalRole,
      avatarUrl: compactAvatar,
      isActive: Boolean(u.is_active),
      isVerified: verificationStatus === 'VERIFIED' || Boolean(u.email_verified),
      accountStatus: (u.account_status || (u.is_active ? 'ACTIVE' : 'SUSPENDED')).toUpperCase(),
      statusReason: u.status_reason || undefined,
      department: u.department || undefined,
      level: u.level || undefined,
      matricNo: u.matric_no || undefined,
      matricNumber: u.matric_no || undefined,
      businessName: u.business_name || undefined,
      verificationStatus,
      studentBookingsCount: Number(u.student_bookings_count) || 0,
      studentInspectionsCount: Number(u.student_inspections_count) || 0,
      providerHostelsCount: Number(u.provider_hostels_count) || 0,
      createdAt: u.created_at || new Date().toISOString()
    });
  }

  return {
    users,
    total,
    page,
    limit,
    totalPages,
    roleCounts
  };
}
