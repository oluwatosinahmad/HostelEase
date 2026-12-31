import crypto from 'crypto';
import snapshotData from '../../src/data/initialDataSnapshot.json';
import type { BlobStoreAdapter, DurableUserRecord } from './user-directory';
import type { TrustedPropertyInfo } from './messagingHandler';

export const PROPERTIES_KEY = 'properties-v1';
export const VIDEOS_KEY = 'videos-v1';
export const MEDIA_BLOB_PREFIX = 'uploaded-media-';
const DEFAULT_COVER_IMAGE =
  'https://images.unsplash.com/photo-1555854877-bab0e564b8d5?auto=format&fit=crop&w=1200&q=85';

export interface DurablePropertyRecord {
  id: string;
  clientDraftId?: string;
  slug: string;
  title: string;
  description: string;
  propertyType: string;
  genderPreference: string;
  address: string;
  areaId: string;
  areaName: string;
  customLocationName?: string;
  closestStandingArea?: string;
  nearbyLandmark: string;
  distanceFromCampusKm: number;
  walkingMinutes: number;
  selectedGate?: string;
  latitude: number;
  longitude: number;
  totalRooms: number;
  availableSpaces: number;
  verificationStatus: 'DRAFT' | 'PENDING_REVIEW' | 'APPROVED' | 'REJECTED' | 'MORE_INFO_REQUIRED' | 'SUSPENDED';
  availabilityStatus: string;
  completenessScore: number;
  coverImage: string;
  rentAmount: number;
  serviceCharge: number;
  agencyFee: number;
  cautionFee: number;
  otherMandatoryCharges: number;
  totalMandatoryCost: number;
  pricingNotes?: string;
  amenityKeys: string[];
  media: any[];
  rooms: any[];
  has4KVideo: boolean;
  videoTourUrl?: string | null;
  videoThumbnailUrl?: string | null;
  videoVerificationStatus: 'NONE' | 'PENDING_AUDIT' | 'APPROVED' | 'REJECTED';
  videoVerificationNotes?: string | null;
  verificationNotes?: string | null;
  verificationChecklist?: Record<string, any> | null;
  providerId: string;
  providerName: string;
  providerPhone: string;
  providerEmail: string;
  providerAvatar?: string | null;
  submittedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface DurableVideoRecord {
  id: string;
  propertyId: string;
  propertyTitle: string;
  propertyAddress: string;
  areaName: string;
  providerId: string;
  providerName: string;
  providerEmail: string;
  providerPhone: string;
  url: string;
  videoUrl: string;
  thumbnailUrl: string;
  caption: string;
  width: number;
  height: number;
  resolution: string;
  fileSize: number;
  duration: number;
  status: 'PENDING' | 'VERIFIED' | 'REJECTED';
  isVerified: number;
  verificationNotes: string | null;
  rejectionReason: string | null;
  submittedAt?: string;
  createdAt: string;
  uploadedAt: string;
  updatedAt: string;
}

function safeTimestampMs(value?: string | null): number {
  if (!value || typeof value !== 'string') return 0;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

export interface PropertyHandlerDeps {
  store: BlobStoreAdapter;
  authenticateRequest: (
    req: Request,
    store: BlobStoreAdapter
  ) => Promise<{ user: DurableUserRecord; claims: any } | null>;
  loadUsers: (store: BlobStoreAdapter) => Promise<DurableUserRecord[]>;
  jsonResponse: (data: unknown, status?: number) => Response;
}

function isAgentOrProviderRole(role?: string | null): boolean {
  const r = String(role || '').toUpperCase();
  return r === 'PROVIDER' || r === 'AGENT' || r === 'LANDLORD';
}

function isAdminRole(role?: string | null): boolean {
  const r = String(role || '').toUpperCase();
  return r === 'ADMIN' || r === 'OWNER' || r === 'SUPER_ADMIN';
}

export async function loadDurableProperties(store: BlobStoreAdapter): Promise<DurablePropertyRecord[]> {
  try {
    const data = await store.getJSON<DurablePropertyRecord[]>(PROPERTIES_KEY);
    return Array.isArray(data) ? data : [];
  } catch {
    return [];
  }
}

export async function saveDurableProperties(
  store: BlobStoreAdapter,
  props: DurablePropertyRecord[]
): Promise<void> {
  await store.setJSON(PROPERTIES_KEY, props);
}

export async function loadDurableVideos(store: BlobStoreAdapter): Promise<DurableVideoRecord[]> {
  try {
    const data = await store.getJSON<DurableVideoRecord[]>(VIDEOS_KEY);
    return Array.isArray(data) ? data : [];
  } catch {
    return [];
  }
}

export async function saveDurableVideos(
  store: BlobStoreAdapter,
  videos: DurableVideoRecord[]
): Promise<void> {
  await store.setJSON(VIDEOS_KEY, videos);
}

export async function resolveDurablePropertyForMessaging(
  store: BlobStoreAdapter,
  propertyIdOrSlug: string
): Promise<TrustedPropertyInfo | null> {
  const clean = String(propertyIdOrSlug || '').trim();
  if (!clean) return null;
  const props = await loadDurableProperties(store);
  const match = props.find((p) => p.id === clean || p.slug === clean);
  if (!match || !match.providerId) return null;
  return {
    id: match.id,
    slug: match.slug,
    title: match.title,
    address: match.address,
    areaName: match.areaName,
    propertyType: match.propertyType,
    distanceFromCampusKm: match.distanceFromCampusKm,
    rentAmount: match.rentAmount,
    totalMandatoryCost: match.totalMandatoryCost,
    coverImage: match.coverImage || DEFAULT_COVER_IMAGE,
    providerId: match.providerId
  };
}

function toFrontendProperty(p: DurablePropertyRecord): any {
  return {
    id: p.id,
    clientDraftId: p.clientDraftId,
    slug: p.slug,
    title: p.title,
    description: p.description,
    propertyType: p.propertyType,
    genderPreference: p.genderPreference,
    address: p.address,
    areaId: p.areaId,
    areaName: p.areaName,
    customLocationName: p.customLocationName,
    closestStandingArea: p.closestStandingArea,
    area: {
      id: p.areaId,
      name: p.areaName,
      slug: p.areaName.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
      landmark: p.nearbyLandmark || p.closestStandingArea || `${p.areaName} Area`
    },
    nearbyLandmark: p.nearbyLandmark,
    distanceFromCampusKm: p.distanceFromCampusKm,
    walkingMinutes: p.walkingMinutes,
    selectedGate: p.selectedGate,
    latitude: p.latitude,
    longitude: p.longitude,
    totalRooms: p.totalRooms,
    availableSpaces: p.availableSpaces,
    availabilityStatus: p.availabilityStatus,
    verificationStatus: p.verificationStatus,
    completenessScore: p.completenessScore,
    coverImage: p.coverImage || DEFAULT_COVER_IMAGE,
    rentAmount: p.rentAmount,
    totalMandatoryCost: p.totalMandatoryCost,
    priceSummary: {
      rentAmount: p.rentAmount,
      serviceCharge: p.serviceCharge,
      agencyFee: p.agencyFee,
      cautionFee: p.cautionFee,
      otherMandatoryCharges: p.otherMandatoryCharges,
      totalMandatoryCost: p.totalMandatoryCost,
      period: 'YEARLY'
    },
    pricing: {
      period: 'YEARLY',
      rentAmount: p.rentAmount,
      serviceCharge: p.serviceCharge,
      agencyFee: p.agencyFee,
      cautionFee: p.cautionFee,
      otherMandatoryCharges: p.otherMandatoryCharges,
      notes: p.pricingNotes
    },
    amenityKeys: p.amenityKeys || [],
    amenities: (p.amenityKeys || []).map((k) => ({ key: k, name: k })),
    media: p.media || [],
    mediaItems: p.media || [],
    rooms: p.rooms || [],
    roomsList: p.rooms || [],
    has4KVideo: Boolean(p.has4KVideo),
    videoTourUrl: p.videoTourUrl || undefined,
    videoThumbnailUrl: p.videoThumbnailUrl || undefined,
    videoVerificationStatus: p.videoVerificationStatus || 'NONE',
    videoVerificationNotes: p.videoVerificationNotes || undefined,
    verificationNotes: p.verificationNotes || undefined,
    providerId: p.providerId,
    provider: {
      id: p.providerId,
      name: p.providerName,
      phone: p.providerPhone,
      email: p.providerEmail,
      avatarUrl: p.providerAvatar || null,
      isVerified: p.verificationStatus === 'APPROVED'
    },
    createdAt: p.createdAt,
    updatedAt: p.updatedAt
  };
}

function toAdminHostelItem(p: DurablePropertyRecord): any {
  return {
    id: p.id,
    title: p.title,
    slug: p.slug,
    address: p.address,
    nearbyLandmark: p.nearbyLandmark || p.closestStandingArea || '',
    distanceFromCampusKm: p.distanceFromCampusKm,
    walkingMinutes: p.walkingMinutes,
    propertyType: p.propertyType,
    genderPreference: p.genderPreference,
    totalRooms: p.totalRooms,
    verificationStatus: p.verificationStatus,
    availabilityStatus: p.availabilityStatus,
    completenessScore: p.completenessScore,
    coverImage: p.coverImage || DEFAULT_COVER_IMAGE,
    rentAmount: p.rentAmount,
    totalMandatoryCost: p.totalMandatoryCost,
    areaId: p.areaId,
    areaName: p.areaName,
    has4KVideo: Boolean(p.has4KVideo),
    videoTourUrl: p.videoTourUrl || null,
    videoVerificationStatus: p.videoVerificationStatus || 'NONE',
    media: p.media || [],
    provider: {
      id: p.providerId,
      name: p.providerName,
      phone: p.providerPhone || 'Not provided',
      email: p.providerEmail || ''
    },
    submittedAt: p.submittedAt || p.createdAt,
    createdAt: p.createdAt,
    updatedAt: p.updatedAt
  };
}

function normalizeSnapshotProperties(usersById: Map<string, DurableUserRecord>): DurablePropertyRecord[] {
  const rawProps: any[] = Array.isArray((snapshotData as any)?.properties)
    ? (snapshotData as any).properties
    : [];
  return rawProps.map((raw) => {
    const pid = String(raw.provider_id || raw.providerId || raw.provider?.id || '');
    const u = usersById.get(pid);
    const rent = Number(raw.priceSummary?.rentAmount ?? raw.rent_amount ?? raw.rentAmount ?? 180000);
    const total = Number(raw.priceSummary?.totalMandatoryCost ?? raw.total_mandatory_cost ?? raw.totalMandatoryCost ?? rent);
    const dist = Number(raw.distanceFromCampusKm ?? raw.distance_from_campus_km ?? 0.8);
    const cover = String(raw.coverImage || raw.cover_image || DEFAULT_COVER_IMAGE);
    const areaName = String(raw.area?.name || raw.areaName || raw.area_name || 'Under G');
    const vUrl = raw.videoTourUrl || raw.video_tour_url || null;

    return {
      id: String(raw.id),
      slug: String(raw.slug || raw.id),
      title: String(raw.title || 'Hostel Accommodation'),
      description: String(raw.description || ''),
      propertyType: String(raw.propertyType || raw.property_type || 'SELF_CONTAIN'),
      genderPreference: String(raw.genderPreference || raw.gender_preference || 'ANY'),
      address: String(raw.address || `${areaName}, Ogbomoso`),
      areaId: String(raw.area_id || raw.areaId || raw.area?.id || 'area-under-g'),
      areaName,
      nearbyLandmark: String(raw.nearbyLandmark || raw.nearby_landmark || ''),
      distanceFromCampusKm: dist,
      walkingMinutes: Math.max(2, Math.round(dist * 12)),
      latitude: Number(raw.latitude ?? 8.1485),
      longitude: Number(raw.longitude ?? 4.2625),
      totalRooms: Number(raw.totalRooms ?? raw.total_rooms ?? 10),
      availableSpaces: Number(raw.availableSpaces ?? raw.available_spaces ?? 4),
      verificationStatus: (String(raw.verificationStatus || raw.verification_status || 'APPROVED').toUpperCase() as any),
      availabilityStatus: String(raw.availabilityStatus || raw.availability_status || 'AVAILABLE'),
      completenessScore: Number(raw.completenessScore ?? raw.completeness_score ?? 92),
      coverImage: cover,
      rentAmount: rent,
      serviceCharge: Number(raw.priceSummary?.serviceCharge ?? raw.service_charge ?? 0),
      agencyFee: Number(raw.priceSummary?.agencyFee ?? raw.agency_fee ?? 0),
      cautionFee: Number(raw.priceSummary?.cautionFee ?? raw.caution_fee ?? 0),
      otherMandatoryCharges: Number(raw.priceSummary?.otherMandatoryCharges ?? raw.other_mandatory_charges ?? 0),
      totalMandatoryCost: total,
      amenityKeys: Array.isArray(raw.amenityKeys) ? raw.amenityKeys : [],
      media: Array.isArray(raw.media) ? raw.media : [{ url: cover, mediaType: 'IMAGE', isCover: true }],
      rooms: Array.isArray(raw.rooms) ? raw.rooms : [],
      has4KVideo: Boolean(raw.has4KVideo || raw.has_4k_video || vUrl),
      videoTourUrl: vUrl,
      videoThumbnailUrl: cover,
      videoVerificationStatus: vUrl ? 'APPROVED' : 'NONE',
      providerId: pid,
      providerName: u?.fullName || raw.provider?.name || raw.provider_name || 'Verified Agent',
      providerPhone: u?.phone || raw.provider?.phone || '',
      providerEmail: u?.email || raw.provider?.email || '',
      providerAvatar: u?.avatarUrl || null,
      createdAt: String(raw.createdAt || raw.created_at || '2026-01-01T00:00:00.000Z'),
      updatedAt: String(raw.updatedAt || raw.updated_at || '2026-01-01T00:00:00.000Z')
    };
  });
}

async function upsertVideoRecordForProperty(
  store: BlobStoreAdapter,
  prop: DurablePropertyRecord,
  fourKVideoInput?: any
): Promise<DurableVideoRecord | null> {
  const videoUrl = fourKVideoInput?.videoUrl || prop.videoTourUrl;
  if (!videoUrl) return null;

  const videos = await loadDurableVideos(store);
  const nowIso = new Date().toISOString();
  const existingIdx = videos.findIndex((v) => v.propertyId === prop.id);
  const width = Number(fourKVideoInput?.width || 3840);
  const height = Number(fourKVideoInput?.height || 2160);
  const resolution =
    fourKVideoInput?.resolution ||
    `${width}×${height} (${width >= 3840 || height >= 3840 ? '4K UHD' : 'HD'})`;

  const record: DurableVideoRecord = {
    id: existingIdx >= 0 ? videos[existingIdx].id : (fourKVideoInput?.id || `vid-4k-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`),
    propertyId: prop.id,
    propertyTitle: prop.title,
    propertyAddress: prop.address,
    areaName: prop.areaName,
    providerId: prop.providerId,
    providerName: prop.providerName,
    providerEmail: prop.providerEmail,
    providerPhone: prop.providerPhone,
    url: videoUrl,
    videoUrl,
    thumbnailUrl: fourKVideoInput?.thumbnailUrl || prop.videoThumbnailUrl || prop.coverImage || DEFAULT_COVER_IMAGE,
    caption: fourKVideoInput?.caption || `${prop.title} 4K Walkthrough Tour`,
    width,
    height,
    resolution,
    fileSize: Number(fourKVideoInput?.fileSize || 0),
    duration: Number(fourKVideoInput?.duration || 0),
    status: 'PENDING',
    isVerified: 0,
    verificationNotes: null,
    rejectionReason: null,
    submittedAt: nowIso,
    createdAt: existingIdx >= 0 ? videos[existingIdx].createdAt : nowIso,
    uploadedAt: nowIso,
    updatedAt: nowIso
  };

  if (existingIdx >= 0) {
    videos[existingIdx] = record;
  } else {
    videos.unshift(record);
  }
  await saveDurableVideos(store, videos);
  return record;
}

export async function handlePropertyAndVideoRequest(
  req: Request,
  pathname: string,
  deps: PropertyHandlerDeps
): Promise<Response | null> {
  const { store, authenticateRequest, loadUsers, jsonResponse } = deps;

  const isHandled =
    pathname.startsWith('/api/provider/properties') ||
    pathname === '/api/provider/dashboard' ||
    pathname.startsWith('/api/provider/videos') ||
    pathname.startsWith('/api/videos') ||
    pathname === '/api/admin/hostels' ||
    pathname.startsWith('/api/admin/verification/properties/') ||
    pathname.startsWith('/api/admin/videos') ||
    pathname === '/api/properties' ||
    pathname.startsWith('/api/properties/') ||
    pathname.startsWith('/api/upload') ||
    pathname.startsWith('/api/uploads/');

  if (!isHandled) return null;

  // =========================================================================
  // 0. SERVE UPLOADED MEDIA FROM NETLIFY BLOBS: GET /api/uploads/:mediaKey
  // =========================================================================
  const serveUploadMatch = pathname.match(/^\/api\/uploads\/([^/]+)$/);
  if (serveUploadMatch && req.method === 'GET') {
    const key = decodeURIComponent(serveUploadMatch[1]).replace(/[^a-zA-Z0-9._-]/g, '');
    const stored = await store.getJSON<{ mimeType: string; dataBase64: string }>(`${MEDIA_BLOB_PREFIX}${key}`);
    if (!stored || !stored.dataBase64) {
      return jsonResponse({ error: 'Media file not found' }, 404);
    }
    const bytes = Buffer.from(stored.dataBase64, 'base64');
    return new Response(bytes, {
      status: 200,
      headers: {
        'Content-Type': stored.mimeType || 'application/octet-stream',
        'Cache-Control': 'public, max-age=31536000, immutable',
        'Access-Control-Allow-Origin': '*'
      }
    });
  }

  // =========================================================================
  // 1. PUBLIC PROPERTIES FEED (Merged Approved Netlify Blobs + Snapshot)
  // =========================================================================
  if (pathname === '/api/properties' && req.method === 'GET') {
    const [durableProps, users] = await Promise.all([loadDurableProperties(store), loadUsers(store)]);
    const usersById = new Map(users.map((u) => [u.id, u]));
    const snapProps = normalizeSnapshotProperties(usersById);

    const propMap = new Map<string, DurablePropertyRecord>();
    for (const sp of snapProps) {
      propMap.set(sp.id, sp);
    }
    for (const dp of durableProps) {
      if (dp.verificationStatus === 'APPROVED') {
        propMap.set(dp.id, dp);
      } else {
        // If an admin rejected/suspended an existing snapshot property, hide it from public search
        if (propMap.has(dp.id)) propMap.delete(dp.id);
      }
    }

    const url = new URL(req.url);
    const search = (url.searchParams.get('search') || '').trim().toLowerCase();
    const areaId = (url.searchParams.get('areaId') || '').trim();
    const propertyType = (url.searchParams.get('propertyType') || '').trim();

    let list = Array.from(propMap.values());
    if (search) {
      list = list.filter(
        (p) =>
          p.title.toLowerCase().includes(search) ||
          p.areaName.toLowerCase().includes(search) ||
          p.address.toLowerCase().includes(search) ||
          p.nearbyLandmark.toLowerCase().includes(search)
      );
    }
    if (areaId && areaId !== 'all') {
      list = list.filter((p) => p.areaId === areaId || p.areaName.toLowerCase().includes(areaId.toLowerCase()));
    }
    if (propertyType && propertyType !== 'all') {
      list = list.filter((p) => p.propertyType === propertyType);
    }

    list.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));

    return jsonResponse(
      {
        properties: list.map(toFrontendProperty),
        total: list.length,
        pagination: { page: 1, limit: list.length, total: list.length, totalPages: 1 }
      },
      200
    );
  }

  const singlePropMatch = pathname.match(/^\/api\/properties\/([^/]+)$/);
  if (singlePropMatch && req.method === 'GET') {
    const idOrSlug = decodeURIComponent(singlePropMatch[1]);
    const [durableProps, users] = await Promise.all([loadDurableProperties(store), loadUsers(store)]);
    const usersById = new Map(users.map((u) => [u.id, u]));
    const durableMatch = durableProps.find((p) => p.id === idOrSlug || p.slug === idOrSlug);
    if (durableMatch) {
      return jsonResponse({ property: toFrontendProperty(durableMatch) }, 200);
    }
    const snapMatch = normalizeSnapshotProperties(usersById).find(
      (p) => p.id === idOrSlug || p.slug === idOrSlug
    );
    if (snapMatch) {
      return jsonResponse({ property: toFrontendProperty(snapMatch) }, 200);
    }
    return jsonResponse({ error: 'Property not found' }, 404);
  }

  // =========================================================================
  // ALL REMAINING ROUTES REQUIRE AUTHENTICATION
  // =========================================================================
  const auth = await authenticateRequest(req, store);
  if (!auth) {
    return jsonResponse({ error: 'Authentication required' }, 401);
  }
  const authUser = auth.user;

  // =========================================================================
  // 2. FAST MEDIA & VIDEO UPLOAD (Netlify Blobs direct storage — zero slow retries!)
  // =========================================================================
  if (
    (pathname === '/api/upload/single' || pathname === '/api/upload/multiple' || pathname === '/api/upload/video') &&
    req.method === 'POST'
  ) {
    try {
      const contentType = req.headers.get('content-type') || '';
      const uploadedFiles: any[] = [];

      if (contentType.includes('multipart/form-data')) {
        const formData = await req.formData();
        const entries: File[] = [];
        for (const [, val] of formData.entries()) {
          if (val && typeof val === 'object' && 'arrayBuffer' in val) {
            entries.push(val as File);
          }
        }
        for (const file of entries) {
          const buf = Buffer.from(await file.arrayBuffer());
          const ext = (file.name.split('.').pop() || 'bin').replace(/[^a-zA-Z0-9]/g, '');
          const key = `${Date.now()}-${crypto.randomBytes(4).toString('hex')}.${ext}`;
          const mime = file.type || (ext === 'mp4' || ext === 'webm' || ext === 'mov' ? 'video/mp4' : 'image/webp');
          const isVideo = mime.startsWith('video/');

          // Store safely inside Netlify Blobs (keep under 4.5MB binary limit for fast Lambda storage)
          if (buf.byteLength <= 4.5 * 1024 * 1024) {
            await store.setJSON(`${MEDIA_BLOB_PREFIX}${key}`, {
              mimeType: mime,
              dataBase64: buf.toString('base64')
            });
            uploadedFiles.push({
              url: `/api/uploads/${key}`,
              filename: key,
              originalName: file.name,
              mimeType: mime,
              mediaType: isVideo ? 'VIDEO' : 'IMAGE',
              size: buf.byteLength
            });
          } else {
            return jsonResponse(
              {
                error: 'File exceeds direct serverless upload size (4.5MB). Please trim video or attach a direct cloud link.',
                code: 'FILE_TOO_LARGE'
              },
              413
            );
          }
        }
      } else if (contentType.includes('application/json')) {
        const body: any = await req.json();
        const dataUrl = String(body.dataUrl || '');
        const match = dataUrl.match(/^data:([^;]+);base64,(.+)$/);
        if (!match) {
          return jsonResponse({ error: 'Invalid media data payload' }, 400);
        }
        const mime = match[1];
        const b64 = match[2];
        const ext = (mime.split('/')[1] || 'bin').replace(/[^a-zA-Z0-9]/g, '');
        const key = `${Date.now()}-${crypto.randomBytes(4).toString('hex')}.${ext}`;
        await store.setJSON(`${MEDIA_BLOB_PREFIX}${key}`, { mimeType: mime, dataBase64: b64 });
        uploadedFiles.push({
          url: `/api/uploads/${key}`,
          filename: key,
          originalName: String(body.fileName || key),
          mimeType: mime,
          mediaType: mime.startsWith('video/') ? 'VIDEO' : 'IMAGE',
          size: Math.round((b64.length * 3) / 4),
          thumbnailUrl: body.thumbnailDataUrl || null
        });
      }

      if (pathname === '/api/upload/multiple') {
        return jsonResponse({ message: 'Files uploaded successfully', files: uploadedFiles }, 200);
      }
      return jsonResponse({ message: 'File uploaded successfully', file: uploadedFiles[0] || null }, 200);
    } catch (err: any) {
      return jsonResponse({ error: err?.message || 'Upload failed' }, 500);
    }
  }

  // =========================================================================
  // 3. AGENT / PROVIDER PROPERTIES & DASHBOARD (Strict Per-Agent Isolation!)
  // =========================================================================
  if (pathname === '/api/provider/properties/check-duplicate' && req.method === 'POST') {
    let body: any = {};
    try {
      body = await req.json();
    } catch {}
    const title = String(body.title || '').trim().toLowerCase();
    const durableProps = await loadDurableProperties(store);
    const dup = durableProps.find(
      (p) => p.providerId === authUser.id && p.title.trim().toLowerCase() === title
    );
    return jsonResponse(
      {
        isDuplicate: Boolean(dup),
        message: dup ? `You already have a listing named "${dup.title}" in your account.` : undefined
      },
      200
    );
  }

  if (pathname === '/api/provider/properties' && req.method === 'GET') {
    const [durableProps, users] = await Promise.all([loadDurableProperties(store), loadUsers(store)]);
    const usersById = new Map(users.map((u) => [u.id, u]));
    // Never leak static snapshot test/DRAFT fixtures into any Agent's real portfolio
    const snapProps = normalizeSnapshotProperties(usersById).filter(
      (p) => p.providerId === authUser.id && p.verificationStatus !== 'DRAFT' && !p.id.startsWith('prop-test-')
    );
    const myDurable = durableProps.filter((p) => p.providerId === authUser.id);

    const map = new Map<string, DurablePropertyRecord>();
    for (const sp of snapProps) map.set(sp.id, sp);
    for (const dp of myDurable) map.set(dp.id, dp);

    const list = Array.from(map.values()).sort(
      (a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)
    );
    return jsonResponse({ properties: list.map(toFrontendProperty) }, 200);
  }

  if (pathname === '/api/provider/dashboard' && req.method === 'GET') {
    const [durableProps, users] = await Promise.all([loadDurableProperties(store), loadUsers(store)]);
    const usersById = new Map(users.map((u) => [u.id, u]));
    const snapProps = normalizeSnapshotProperties(usersById).filter(
      (p) => p.providerId === authUser.id && p.verificationStatus !== 'DRAFT' && !p.id.startsWith('prop-test-')
    );
    const myDurable = durableProps.filter((p) => p.providerId === authUser.id);

    const map = new Map<string, DurablePropertyRecord>();
    for (const sp of snapProps) map.set(sp.id, sp);
    for (const dp of myDurable) map.set(dp.id, dp);
    const myProps = Array.from(map.values());

    const activeHostels = myProps.filter((p) => p.verificationStatus === 'APPROVED').length;
    const pendingApproval = myProps.filter((p) => p.verificationStatus === 'PENDING_REVIEW').length;
    const drafts = myProps.filter((p) => p.verificationStatus === 'DRAFT').length;
    const totalCapacity = myProps.reduce((acc, p) => acc + (p.totalRooms || 0), 0);
    const availableSpaces = myProps.reduce((acc, p) => acc + (p.availableSpaces || 0), 0);

    return jsonResponse(
      {
        stats: {
          totalHostels: myProps.filter((p) => p.verificationStatus !== 'DRAFT').length,
          activeHostels,
          pendingApproval,
          drafts,
          totalCapacity,
          availableSpaces,
          occupiedSpaces: Math.max(0, totalCapacity - availableSpaces),
          reservedSpaces: 0,
          pendingBookings: 0,
          confirmedBookings: 0,
          upcomingInspections: 0,
          pendingInspections: 0,
          unreadMessages: 0,
          totalRevenue: 0
        },
        properties: myProps.map(toFrontendProperty),
        onboarding: { completed: myProps.length > 0 }
      },
      200
    );
  }

  if (pathname === '/api/provider/properties' && req.method === 'POST') {
    if (!isAgentOrProviderRole(authUser.role) && !isAdminRole(authUser.role)) {
      return jsonResponse({ error: 'Only registered Agents can create hostel listings' }, 403);
    }
    let body: any = {};
    try {
      body = await req.json();
    } catch {
      return jsonResponse({ error: 'Invalid JSON request body' }, 400);
    }

    const isDraft = Boolean(body.isDraft) && !Boolean(body.submitForReview);
    const rawTitle = String(body.title || '').trim();
    const hasMeaningfulDraftData =
      rawTitle.length > 0 ||
      String(body.description || '').trim().length > 0 ||
      String(body.address || '').trim().length > 0 ||
      String(body.customLocationName || '').trim().length > 0 ||
      String(body.closestStandingArea || '').trim().length > 0 ||
      String(body.nearbyLandmark || '').trim().length > 0;

    if (!isDraft && !rawTitle) {
      return jsonResponse({ error: 'Hostel name is required' }, 400);
    }
    if (isDraft && !hasMeaningfulDraftData) {
      return jsonResponse({ error: 'Cannot save an empty draft without listing details' }, 400);
    }

    const title = rawTitle || 'Untitled Hostel Draft';
    const clientDraftId = typeof body.clientDraftId === 'string' && body.clientDraftId.trim()
      ? body.clientDraftId.trim()
      : undefined;

    const durableProps = await loadDurableProperties(store);
    const nowIso = new Date().toISOString();

    // Idempotent upsert by clientDraftId strictly scoped to authenticated authUser.id
    const existingByDraftIdx = clientDraftId
      ? durableProps.findIndex((p) => p.providerId === authUser.id && p.clientDraftId === clientDraftId)
      : -1;

    const id = existingByDraftIdx >= 0
      ? durableProps[existingByDraftIdx].id
      : `prop-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
    const slug = existingByDraftIdx >= 0
      ? durableProps[existingByDraftIdx].slug
      : `${title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 48)}-${Date.now().toString(36)}`;

    const mediaItems = Array.isArray(body.mediaItems) ? body.mediaItems : Array.isArray(body.media) ? body.media : [];
    const coverImg =
      mediaItems.find((m: any) => m.isCover && m.mediaType !== 'VIDEO')?.url ||
      mediaItems.find((m: any) => m.mediaType !== 'VIDEO')?.url ||
      DEFAULT_COVER_IMAGE;

    const rent = Number(body.pricing?.rentAmount ?? body.rentAmount ?? 180000);
    const service = Number(body.pricing?.serviceCharge ?? 0);
    const agency = Number(body.pricing?.agencyFee ?? 0);
    const caution = Number(body.pricing?.cautionFee ?? 0);
    const other = Number(body.pricing?.otherMandatoryCharges ?? 0);
    const totalCost = rent + service + agency + other;

    const areaName =
      String(body.customLocationName || body.closestStandingArea || body.areaName || '').trim() ||
      'Under G';
    const areaId = String(body.areaId || `area-${areaName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`);
    const distKm = Number(body.distanceFromCampusKm ?? 0.8);
    const walkMins = Number(body.walkingMinutes ?? Math.max(2, Math.round(distKm * 12)));

    const videoMedia = mediaItems.find(
      (m: any) => m.mediaType === 'VIDEO' || m.type === 'VIDEO' || m.category === 'VIDEO_WALKTHROUGH'
    );
    const videoUrl = body.fourKVideo?.videoUrl || body.videoTourUrl || videoMedia?.url || null;
    const videoThumb = body.fourKVideo?.thumbnailUrl || videoMedia?.thumbnailUrl || coverImg;
    const has4KVideo = Boolean(videoUrl);

    const roomsList = Array.isArray(body.roomsList) ? body.roomsList : Array.isArray(body.rooms) ? body.rooms : [];
    const totalRooms = Number(body.totalRooms) || roomsList.reduce((acc: number, r: any) => acc + (Number(r.total) || 1), 0) || 1;
    const availableSpaces = roomsList.reduce((acc: number, r: any) => acc + (Number(r.available ?? r.total) || 1), 0) || totalRooms;

    const newProp: DurablePropertyRecord = {
      id,
      clientDraftId,
      slug,
      title,
      description: String(body.description || (isDraft ? '' : 'Verified student accommodation near LAUTECH.')),
      propertyType: String(body.propertyType || 'SELF_CONTAIN'),
      genderPreference: String(body.genderPreference || 'ANY'),
      address: String(body.address || (isDraft ? '' : `${areaName}, Ogbomoso`)),
      areaId,
      areaName,
      customLocationName: body.customLocationName ? String(body.customLocationName).trim() : undefined,
      closestStandingArea: body.closestStandingArea ? String(body.closestStandingArea).trim() : undefined,
      nearbyLandmark: String(body.nearbyLandmark || body.closestStandingArea || ''),
      distanceFromCampusKm: distKm,
      walkingMinutes: walkMins,
      selectedGate: body.selectedGate ? String(body.selectedGate) : 'Under-G Gate',
      latitude: Number(body.latitude ?? 8.1485),
      longitude: Number(body.longitude ?? 4.2625),
      totalRooms,
      availableSpaces,
      verificationStatus: isDraft ? 'DRAFT' : 'PENDING_REVIEW',
      availabilityStatus: 'AVAILABLE',
      completenessScore: Number(body.completenessScore ?? (has4KVideo ? 95 : 85)),
      coverImage: coverImg,
      rentAmount: rent,
      serviceCharge: service,
      agencyFee: agency,
      cautionFee: caution,
      otherMandatoryCharges: other,
      totalMandatoryCost: totalCost,
      pricingNotes: body.pricing?.notes ? String(body.pricing.notes) : undefined,
      amenityKeys: Array.isArray(body.amenityKeys) ? body.amenityKeys : [],
      media: mediaItems,
      rooms: roomsList,
      has4KVideo,
      videoTourUrl: videoUrl,
      videoThumbnailUrl: videoThumb,
      videoVerificationStatus: has4KVideo ? 'PENDING_AUDIT' : 'NONE',
      providerId: authUser.id,
      providerName: authUser.fullName || 'Verified Agent',
      providerPhone: authUser.phone || '',
      providerEmail: authUser.email,
      providerAvatar: authUser.avatarUrl || null,
      submittedAt: isDraft
        ? (existingByDraftIdx >= 0 ? durableProps[existingByDraftIdx].submittedAt : undefined)
        : (existingByDraftIdx >= 0 && durableProps[existingByDraftIdx].verificationStatus !== 'DRAFT'
            ? (durableProps[existingByDraftIdx].submittedAt || nowIso)
            : nowIso),
      createdAt: existingByDraftIdx >= 0 ? durableProps[existingByDraftIdx].createdAt : nowIso,
      updatedAt: nowIso
    };

    if (existingByDraftIdx >= 0) {
      durableProps[existingByDraftIdx] = newProp;
    } else {
      durableProps.unshift(newProp);
    }
    await saveDurableProperties(store, durableProps);

    // Immediately register any attached 4K video in Admin 4K Video Queue!
    let createdVideo: DurableVideoRecord | null = null;
    if (has4KVideo && !isDraft) {
      createdVideo = await upsertVideoRecordForProperty(store, newProp, body.fourKVideo);
    }

    return jsonResponse(
      {
        message: isDraft ? 'Hostel saved as Draft' : 'Hostel submitted for Admin Verification!',
        propertyId: newProp.id,
        slug: newProp.slug,
        property: toFrontendProperty(newProp),
        video: createdVideo
      },
      201
    );
  }

  const singleProviderPropMatch = pathname.match(/^\/api\/provider\/properties\/([^/]+)$/);
  if (singleProviderPropMatch) {
    const propId = decodeURIComponent(singleProviderPropMatch[1]);
    const durableProps = await loadDurableProperties(store);
    const idx = durableProps.findIndex((p) => p.id === propId);

    if (req.method === 'GET') {
      if (idx === -1) {
        return jsonResponse({ error: 'Property not found' }, 404);
      }
      if (durableProps[idx].providerId !== authUser.id && !isAdminRole(authUser.role)) {
        return jsonResponse({ error: 'Forbidden: You do not own this hostel listing' }, 403);
      }
      return jsonResponse({ property: toFrontendProperty(durableProps[idx]) }, 200);
    }

    if (req.method === 'DELETE') {
      if (idx === -1) {
        return jsonResponse({ error: 'Property not found' }, 404);
      }
      if (durableProps[idx].providerId !== authUser.id && !isAdminRole(authUser.role)) {
        return jsonResponse({ error: 'Forbidden: You do not own this hostel listing' }, 403);
      }
      durableProps.splice(idx, 1);
      await saveDurableProperties(store, durableProps);

      const videos = await loadDurableVideos(store);
      const remainingVids = videos.filter((v) => v.propertyId !== propId);
      if (remainingVids.length !== videos.length) {
        await saveDurableVideos(store, remainingVids);
      }
      return jsonResponse({ success: true, message: 'Hostel deleted successfully' }, 200);
    }

    if (req.method === 'PUT' || req.method === 'PATCH') {
      let body: any = {};
      try {
        body = await req.json();
      } catch {
        return jsonResponse({ error: 'Invalid JSON body' }, 400);
      }
      if (idx === -1) {
        return jsonResponse({ error: 'Property not found' }, 404);
      }
      const existing = durableProps[idx];
      if (existing.providerId !== authUser.id && !isAdminRole(authUser.role)) {
        return jsonResponse({ error: 'Forbidden: You do not own this hostel listing' }, 403);
      }

      const isDraft = body.submitForReview ? false : Boolean(body.isDraft);
      const mediaItems = Array.isArray(body.mediaItems) ? body.mediaItems : Array.isArray(body.media) ? body.media : existing.media;
      const coverImg =
        mediaItems.find((m: any) => m.isCover && m.mediaType !== 'VIDEO')?.url ||
        mediaItems.find((m: any) => m.mediaType !== 'VIDEO')?.url ||
        existing.coverImage;
      const videoUrl = body.fourKVideo?.videoUrl || body.videoTourUrl || existing.videoTourUrl || null;
      const has4KVideo = Boolean(videoUrl);

      const rent = Number(body.pricing?.rentAmount ?? body.rentAmount ?? existing.rentAmount);
      const service = Number(body.pricing?.serviceCharge ?? existing.serviceCharge);
      const agency = Number(body.pricing?.agencyFee ?? existing.agencyFee);
      const caution = Number(body.pricing?.cautionFee ?? existing.cautionFee);
      const other = Number(body.pricing?.otherMandatoryCharges ?? existing.otherMandatoryCharges);

      const updated: DurablePropertyRecord = {
        ...existing,
        title: body.title ? String(body.title).trim() : existing.title,
        description: body.description !== undefined ? String(body.description) : existing.description,
        propertyType: body.propertyType || existing.propertyType,
        genderPreference: body.genderPreference || existing.genderPreference,
        address: body.address !== undefined ? String(body.address) : existing.address,
        areaId: body.areaId || existing.areaId,
        areaName: String(body.customLocationName || body.closestStandingArea || body.areaName || existing.areaName).trim(),
        customLocationName: body.customLocationName ?? existing.customLocationName,
        closestStandingArea: body.closestStandingArea ?? existing.closestStandingArea,
        nearbyLandmark: body.nearbyLandmark !== undefined ? String(body.nearbyLandmark) : existing.nearbyLandmark,
        distanceFromCampusKm: body.distanceFromCampusKm !== undefined ? Number(body.distanceFromCampusKm) : existing.distanceFromCampusKm,
        walkingMinutes: body.walkingMinutes !== undefined ? Number(body.walkingMinutes) : existing.walkingMinutes,
        latitude: body.latitude !== undefined ? Number(body.latitude) : existing.latitude,
        longitude: body.longitude !== undefined ? Number(body.longitude) : existing.longitude,
        totalRooms: body.totalRooms !== undefined ? Number(body.totalRooms) : existing.totalRooms,
        rentAmount: rent,
        serviceCharge: service,
        agencyFee: agency,
        cautionFee: caution,
        otherMandatoryCharges: other,
        totalMandatoryCost: rent + service + agency + other,
        amenityKeys: Array.isArray(body.amenityKeys) ? body.amenityKeys : existing.amenityKeys,
        media: mediaItems,
        rooms: Array.isArray(body.roomsList) ? body.roomsList : existing.rooms,
        coverImage: coverImg,
        has4KVideo,
        videoTourUrl: videoUrl,
        videoThumbnailUrl: body.fourKVideo?.thumbnailUrl || existing.videoThumbnailUrl || coverImg,
        videoVerificationStatus: has4KVideo ? (existing.videoVerificationStatus === 'APPROVED' && videoUrl === existing.videoTourUrl ? 'APPROVED' : 'PENDING_AUDIT') : 'NONE',
        verificationStatus: isDraft ? 'DRAFT' : 'PENDING_REVIEW',
        submittedAt: !isDraft
          ? (existing.verificationStatus === 'DRAFT' ? new Date().toISOString() : (existing.submittedAt || existing.createdAt || new Date().toISOString()))
          : existing.submittedAt,
        updatedAt: new Date().toISOString()
      };

      durableProps[idx] = updated;
      await saveDurableProperties(store, durableProps);

      if (has4KVideo && !isDraft) {
        await upsertVideoRecordForProperty(store, updated, body.fourKVideo);
      }

      return jsonResponse({ message: isDraft ? 'Draft updated' : 'Hostel submitted for Admin Verification!', property: toFrontendProperty(updated) }, 200);
    }
  }

  // =========================================================================
  // 4. PROVIDER 4K VIDEOS (Strict Per-Agent Isolation + Immediate Admin Queue!)
  // =========================================================================
  if (pathname === '/api/provider/videos' && req.method === 'GET') {
    const videos = await loadDurableVideos(store);
    const mine = videos.filter((v) => v.providerId === authUser.id);
    return jsonResponse(
      {
        videos: mine,
        counts: {
          total: mine.length,
          pending: mine.filter((v) => v.status === 'PENDING').length,
          verified: mine.filter((v) => v.status === 'VERIFIED').length,
          rejected: mine.filter((v) => v.status === 'REJECTED').length
        }
      },
      200
    );
  }

  if (pathname === '/api/provider/videos' && req.method === 'POST') {
    let body: any = {};
    try {
      body = await req.json();
    } catch {
      return jsonResponse({ error: 'Invalid JSON body' }, 400);
    }
    const propertyId = String(body.propertyId || '').trim();
    const videoUrl = String(body.videoUrl || '').trim();
    if (!videoUrl) {
      return jsonResponse({ error: 'videoUrl is required' }, 400);
    }

    const durableProps = await loadDurableProperties(store);
    const prop = durableProps.find((p) => p.id === propertyId);

    const nowIso = new Date().toISOString();
    const width = Number(body.width || 3840);
    const height = Number(body.height || 2160);
    const resolution = `${width}×${height} (${width >= 3840 || height >= 3840 ? '4K UHD' : 'HD'})`;

    if (prop && (prop.providerId === authUser.id || isAdminRole(authUser.role))) {
      prop.has4KVideo = true;
      prop.videoTourUrl = videoUrl;
      prop.videoThumbnailUrl = body.thumbnailUrl || prop.coverImage;
      prop.videoVerificationStatus = 'PENDING_AUDIT';
      prop.updatedAt = nowIso;
      await saveDurableProperties(store, durableProps);
    }

    const videos = await loadDurableVideos(store);
    const newVid: DurableVideoRecord = {
      id: `vid-4k-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
      propertyId: propertyId || `prop-unlinked-${Date.now()}`,
      propertyTitle: prop?.title || String(body.propertyTitle || 'Hostel Accommodation'),
      propertyAddress: prop?.address || 'LAUTECH Area, Ogbomoso',
      areaName: prop?.areaName || 'Under G',
      providerId: authUser.id,
      providerName: authUser.fullName || 'Verified Agent',
      providerEmail: authUser.email,
      providerPhone: authUser.phone || '',
      url: videoUrl,
      videoUrl,
      thumbnailUrl: String(body.thumbnailUrl || prop?.coverImage || DEFAULT_COVER_IMAGE),
      caption: String(body.caption || `${prop?.title || 'Hostel'} 4K Walkthrough Tour`),
      width,
      height,
      resolution,
      fileSize: Number(body.fileSize || 0),
      duration: Number(body.duration || 0),
      status: 'PENDING',
      isVerified: 0,
      verificationNotes: null,
      rejectionReason: null,
      submittedAt: nowIso,
      createdAt: nowIso,
      uploadedAt: nowIso,
      updatedAt: nowIso
    };

    // Replace existing video for the same property if present
    const filtered = propertyId ? videos.filter((v) => v.propertyId !== propertyId) : videos;
    filtered.unshift(newVid);
    await saveDurableVideos(store, filtered);

    return jsonResponse(
      { message: '4K video submitted to Admin 4K Video Queue!', video: newVid },
      201
    );
  }

  const delVidMatch = pathname.match(/^\/api\/(?:provider\/)?videos\/([^/]+)$/);
  if (delVidMatch && req.method === 'DELETE') {
    const vidId = decodeURIComponent(delVidMatch[1]);
    const videos = await loadDurableVideos(store);
    const target = videos.find((v) => v.id === vidId);
    if (!target) return jsonResponse({ error: 'Video not found' }, 404);
    if (target.providerId !== authUser.id && !isAdminRole(authUser.role)) {
      return jsonResponse({ error: 'Forbidden' }, 403);
    }
    await saveDurableVideos(store, videos.filter((v) => v.id !== vidId));
    return jsonResponse({ success: true, message: 'Video deleted' }, 200);
  }

  // =========================================================================
  // 5. ADMIN HOSTEL PHYSICAL VERIFICATION QUEUE & 4K VIDEO QUEUE (ADMIN ONLY!)
  // =========================================================================
  if (pathname.startsWith('/api/admin/')) {
    if (!isAdminRole(authUser.role)) {
      return jsonResponse({ error: 'Admin authorization required' }, 403);
    }

    // 5a. GET /api/admin/hostels — Real Hostel Physical Verification Queue!
    if (pathname === '/api/admin/hostels' && req.method === 'GET') {
      const [durableProps, users] = await Promise.all([loadDurableProperties(store), loadUsers(store)]);
      const usersById = new Map(users.map((u) => [u.id, u]));
      const snapProps = normalizeSnapshotProperties(usersById);

      // Durable properties ALWAYS take priority over snapshot; DRAFT hostels are excluded from verification queue
      const mergedMap = new Map<string, DurablePropertyRecord>();
      for (const dp of durableProps) {
        if (dp.verificationStatus !== 'DRAFT') {
          mergedMap.set(dp.id, dp);
        }
      }
      for (const sp of snapProps) {
        if (sp.verificationStatus !== 'DRAFT' && !sp.id.startsWith('prop-test-') && !mergedMap.has(sp.id)) {
          mergedMap.set(sp.id, sp);
        }
      }

      const allEligible = Array.from(mergedMap.values());

      // Authoritative global queue counts (never corrupted by search or status filters)
      const counts = {
        total: allEligible.length,
        pending: allEligible.filter((p) => p.verificationStatus === 'PENDING_REVIEW').length,
        approved: allEligible.filter((p) => p.verificationStatus === 'APPROVED').length,
        rejected: allEligible.filter((p) => p.verificationStatus === 'REJECTED').length,
        moreInfo: allEligible.filter((p) => p.verificationStatus === 'MORE_INFO_REQUIRED').length
      };

      const url = new URL(req.url);
      const search = (url.searchParams.get('search') || '').trim().toLowerCase();
      const status = (url.searchParams.get('status') || '').trim().toUpperCase();
      const areaId = (url.searchParams.get('areaId') || '').trim();

      let list = [...allEligible];
      if (search) {
        list = list.filter((p) => {
          const statusReadable = String(p.verificationStatus || '').toLowerCase().replace(/_/g, ' ');
          return (
            String(p.title || '').toLowerCase().includes(search) ||
            String(p.areaName || '').toLowerCase().includes(search) ||
            String(p.providerName || '').toLowerCase().includes(search) ||
            String(p.providerEmail || '').toLowerCase().includes(search) ||
            String(p.providerPhone || '').toLowerCase().includes(search) ||
            String(p.address || '').toLowerCase().includes(search) ||
            String(p.nearbyLandmark || '').toLowerCase().includes(search) ||
            String(p.verificationStatus || '').toLowerCase().includes(search) ||
            statusReadable.includes(search)
          );
        });
      }
      if (status && status !== 'ALL') {
        list = list.filter((p) => p.verificationStatus === status);
      }
      if (areaId && areaId !== 'all') {
        list = list.filter((p) => p.areaId === areaId || p.areaName.toLowerCase().includes(areaId.toLowerCase()));
      }

      // Strict descending submission order using reliable server-generated timestamp (newest submitted first!)
      list.sort((a, b) => {
        const diff = safeTimestampMs(b.submittedAt || b.createdAt) - safeTimestampMs(a.submittedAt || a.createdAt);
        if (diff !== 0) return diff;
        return String(b.id).localeCompare(String(a.id));
      });

      return jsonResponse({ hostels: list.map(toAdminHostelItem), counts, totalFiltered: list.length }, 200);
    }

    // 5b. POST /api/admin/verification/properties/:id/review — Approve or Reject Hostel!
    const reviewMatch = pathname.match(/^\/api\/admin\/verification\/properties\/([^/]+)\/review$/);
    if (reviewMatch && req.method === 'POST') {
      const propId = decodeURIComponent(reviewMatch[1]);
      let body: any = {};
      try {
        body = await req.json();
      } catch {
        return jsonResponse({ error: 'Invalid JSON body' }, 400);
      }

      const decision = String(body.decision || 'APPROVED').toUpperCase() as DurablePropertyRecord['verificationStatus'];
      const notes = body.notes ? String(body.notes) : null;
      const checklist = body.checklist && typeof body.checklist === 'object' ? body.checklist : null;
      const nowIso = new Date().toISOString();

      const [durableProps, users] = await Promise.all([loadDurableProperties(store), loadUsers(store)]);
      let idx = durableProps.findIndex((p) => p.id === propId);

      if (idx === -1) {
        // Check if reviewing a snapshot property — promote it to durable store with updated status
        const usersById = new Map(users.map((u) => [u.id, u]));
        const snap = normalizeSnapshotProperties(usersById).find((p) => p.id === propId);
        if (!snap) {
          return jsonResponse({ error: 'Hostel listing not found' }, 404);
        }
        durableProps.unshift({
          ...snap,
          verificationStatus: decision,
          verificationNotes: notes,
          verificationChecklist: checklist,
          updatedAt: nowIso
        });
      } else {
        durableProps[idx] = {
          ...durableProps[idx],
          verificationStatus: decision,
          verificationNotes: notes,
          verificationChecklist: checklist,
          updatedAt: nowIso
        };
      }

      await saveDurableProperties(store, durableProps);
      return jsonResponse(
        {
          message: `Hostel verification decision "${decision}" saved successfully.`,
          reviewId: `rev-${Date.now()}`,
          verificationStatus: decision
        },
        200
      );
    }

    // 5c. GET /api/admin/videos — Real 4K Video Verification Queue!
    if (pathname === '/api/admin/videos' && req.method === 'GET') {
      const [videos, durableProps, users] = await Promise.all([
        loadDurableVideos(store),
        loadDurableProperties(store),
        loadUsers(store)
      ]);
      const usersById = new Map(users.map((u) => [u.id, u]));
      const snapProps = normalizeSnapshotProperties(usersById);

      // Deduplicate by propertyId (durable video records take highest priority, then durable properties, then snapshot properties)
      const byPropId = new Set<string>();
      const combined: DurableVideoRecord[] = [];

      for (const v of videos) {
        if (!v || !v.videoUrl) continue;
        if (v.propertyId && byPropId.has(v.propertyId)) continue;
        combined.push({
          ...v,
          submittedAt: v.submittedAt || v.uploadedAt || v.createdAt
        });
        if (v.propertyId) byPropId.add(v.propertyId);
      }

      for (const p of durableProps) {
        if (p.verificationStatus !== 'DRAFT' && p.has4KVideo && p.videoTourUrl && !byPropId.has(p.id)) {
          const isApproved = p.videoVerificationStatus === 'APPROVED';
          const isRejected = p.videoVerificationStatus === 'REJECTED';
          const subTs = p.submittedAt || p.createdAt;
          combined.push({
            id: `vid-${p.id}`,
            propertyId: p.id,
            propertyTitle: p.title,
            propertyAddress: p.address,
            areaName: p.areaName,
            providerId: p.providerId,
            providerName: p.providerName,
            providerEmail: p.providerEmail,
            providerPhone: p.providerPhone,
            url: p.videoTourUrl,
            videoUrl: p.videoTourUrl,
            thumbnailUrl: p.videoThumbnailUrl || p.coverImage || DEFAULT_COVER_IMAGE,
            caption: `${p.title} 4K Walkthrough Tour`,
            width: 3840,
            height: 2160,
            resolution: '3840×2160 (4K UHD)',
            fileSize: 0,
            duration: 0,
            status: isApproved ? 'VERIFIED' : isRejected ? 'REJECTED' : 'PENDING',
            isVerified: isApproved ? 1 : 0,
            verificationNotes: p.videoVerificationNotes || null,
            rejectionReason: isRejected ? (p.videoVerificationNotes || null) : null,
            submittedAt: subTs,
            createdAt: p.createdAt,
            uploadedAt: subTs,
            updatedAt: p.updatedAt
          });
          byPropId.add(p.id);
        }
      }

      for (const sp of snapProps) {
        if (sp.verificationStatus !== 'DRAFT' && !sp.id.startsWith('prop-test-') && sp.has4KVideo && sp.videoTourUrl && !byPropId.has(sp.id)) {
          const isApproved = sp.videoVerificationStatus === 'APPROVED';
          const isRejected = sp.videoVerificationStatus === 'REJECTED';
          combined.push({
            id: `vid-${sp.id}`,
            propertyId: sp.id,
            propertyTitle: sp.title,
            propertyAddress: sp.address,
            areaName: sp.areaName,
            providerId: sp.providerId,
            providerName: sp.providerName,
            providerEmail: sp.providerEmail,
            providerPhone: sp.providerPhone,
            url: sp.videoTourUrl,
            videoUrl: sp.videoTourUrl,
            thumbnailUrl: sp.videoThumbnailUrl || sp.coverImage || DEFAULT_COVER_IMAGE,
            caption: `${sp.title} 4K Walkthrough Tour`,
            width: 3840,
            height: 2160,
            resolution: '3840×2160 (4K UHD)',
            fileSize: 0,
            duration: 0,
            status: isApproved ? 'VERIFIED' : isRejected ? 'REJECTED' : 'PENDING',
            isVerified: isApproved ? 1 : 0,
            verificationNotes: null,
            rejectionReason: null,
            submittedAt: sp.createdAt,
            createdAt: sp.createdAt,
            uploadedAt: sp.createdAt,
            updatedAt: sp.updatedAt
          });
          byPropId.add(sp.id);
        }
      }

      // Global authoritative counts computed across ALL database video records (unaffected by search/status filters)
      const counts = {
        total: combined.length,
        pending: combined.filter((v) => v.status === 'PENDING').length,
        verified: combined.filter((v) => v.status === 'VERIFIED').length,
        rejected: combined.filter((v) => v.status === 'REJECTED').length
      };

      const url = new URL(req.url);
      const statusFilter = (url.searchParams.get('status') || '').trim().toUpperCase();
      const search = (url.searchParams.get('search') || '').trim().toLowerCase();

      let filtered = [...combined];
      if (statusFilter && statusFilter !== 'ALL') {
        if (statusFilter === 'APPROVED' || statusFilter === 'VERIFIED') {
          filtered = filtered.filter((v) => v.status === 'VERIFIED');
        } else {
          filtered = filtered.filter((v) => v.status === statusFilter);
        }
      }

      if (search) {
        filtered = filtered.filter((v) => {
          const statusLabel = v.status === 'VERIFIED' ? 'verified approved live' : v.status === 'REJECTED' ? 'rejected' : 'pending audit';
          return (
            String(v.caption || '').toLowerCase().includes(search) ||
            String(v.propertyTitle || '').toLowerCase().includes(search) ||
            String(v.propertyAddress || '').toLowerCase().includes(search) ||
            String(v.areaName || '').toLowerCase().includes(search) ||
            String(v.providerName || '').toLowerCase().includes(search) ||
            String(v.providerEmail || '').toLowerCase().includes(search) ||
            String(v.providerPhone || '').toLowerCase().includes(search) ||
            String(v.status || '').toLowerCase().includes(search) ||
            statusLabel.includes(search)
          );
        });
      }

      // Strict descending submission order using reliable server-generated submittedAt timestamp (newest first!)
      filtered.sort((a, b) => {
        const diff = safeTimestampMs(b.submittedAt || b.uploadedAt || b.createdAt) - safeTimestampMs(a.submittedAt || a.uploadedAt || a.createdAt);
        if (diff !== 0) return diff;
        return String(b.id).localeCompare(String(a.id));
      });

      return jsonResponse(
        {
          videos: filtered,
          counts,
          totalFiltered: filtered.length
        },
        200
      );
    }

    // 5d. POST /api/admin/videos/:id/verify OR /reject — Approve or Reject 4K Video!
    const verifyVidMatch = pathname.match(/^\/api\/admin\/videos\/([^/]+)\/(verify|reject)$/);
    if (verifyVidMatch && (req.method === 'POST' || req.method === 'PATCH')) {
      const vidId = decodeURIComponent(verifyVidMatch[1]);
      const action = verifyVidMatch[2];
      let body: any = {};
      try {
        body = await req.json();
      } catch {}
      const decision =
        action === 'reject' || String(body.status || 'APPROVED').toUpperCase() === 'REJECTED'
          ? 'REJECTED'
          : 'APPROVED';
      const notes = body.notes || body.rejectionReason ? String(body.notes || body.rejectionReason) : null;
      const nowIso = new Date().toISOString();

      const [videos, durableProps, users] = await Promise.all([
        loadDurableVideos(store),
        loadDurableProperties(store),
        loadUsers(store)
      ]);

      let targetPropId: string | null = null;
      const vIdx = videos.findIndex((v) => v.id === vidId || v.propertyId === vidId || `vid-${v.propertyId}` === vidId);
      if (vIdx >= 0) {
        videos[vIdx] = {
          ...videos[vIdx],
          status: decision === 'APPROVED' ? 'VERIFIED' : 'REJECTED',
          isVerified: decision === 'APPROVED' ? 1 : 0,
          verificationNotes: notes,
          rejectionReason: decision === 'REJECTED' ? notes : null,
          updatedAt: nowIso
        };
        targetPropId = videos[vIdx].propertyId;
        await saveDurableVideos(store, videos);
      } else {
        // Also support approving/rejecting a video backed by a durable or snapshot property (promote to durableVideos so status persists!)
        const usersById = new Map(users.map((u) => [u.id, u]));
        const propMatch =
          durableProps.find((p) => p.id === vidId || `vid-${p.id}` === vidId) ||
          normalizeSnapshotProperties(usersById).find((p) => p.id === vidId || `vid-${p.id}` === vidId);
        if (propMatch && propMatch.videoTourUrl) {
          targetPropId = propMatch.id;
          videos.unshift({
            id: `vid-${propMatch.id}`,
            propertyId: propMatch.id,
            propertyTitle: propMatch.title,
            propertyAddress: propMatch.address,
            areaName: propMatch.areaName,
            providerId: propMatch.providerId,
            providerName: propMatch.providerName,
            providerEmail: propMatch.providerEmail,
            providerPhone: propMatch.providerPhone,
            url: propMatch.videoTourUrl,
            videoUrl: propMatch.videoTourUrl,
            thumbnailUrl: propMatch.videoThumbnailUrl || propMatch.coverImage || DEFAULT_COVER_IMAGE,
            caption: `${propMatch.title} 4K Walkthrough Tour`,
            width: 3840,
            height: 2160,
            resolution: '3840×2160 (4K UHD)',
            fileSize: 0,
            duration: 0,
            status: decision === 'APPROVED' ? 'VERIFIED' : 'REJECTED',
            isVerified: decision === 'APPROVED' ? 1 : 0,
            verificationNotes: notes,
            rejectionReason: decision === 'REJECTED' ? notes : null,
            submittedAt: propMatch.submittedAt || propMatch.createdAt,
            createdAt: propMatch.createdAt,
            uploadedAt: propMatch.submittedAt || propMatch.createdAt,
            updatedAt: nowIso
          });
          await saveDurableVideos(store, videos);
        }
      }

      const pIdx = durableProps.findIndex(
        (p) => p.id === targetPropId || p.id === vidId || `vid-${p.id}` === vidId
      );
      if (pIdx >= 0) {
        durableProps[pIdx] = {
          ...durableProps[pIdx],
          videoVerificationStatus: decision === 'APPROVED' ? 'APPROVED' : 'REJECTED',
          videoVerificationNotes: notes,
          updatedAt: nowIso
        };
        await saveDurableProperties(store, durableProps);
      }

      return jsonResponse(
        {
          success: true,
          message:
            decision === 'APPROVED'
              ? 'Property 4K Video Tour approved and published!'
              : 'Video tour rejected with feedback sent to agent.',
          isVerified: decision === 'APPROVED' ? 1 : 0,
          rejectionReason: decision === 'REJECTED' ? notes : undefined
        },
        200
      );
    }
  }

  return null;
}
