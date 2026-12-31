// =========================================================================
// HOSTELEASE — PER-AGENT INDEXEDDB DRAFT & LOCAL MEDIA STORAGE ENGINE
// =========================================================================
// Guarantees:
// 1. Strict per-agent isolation (every record requires authenticated agentId).
// 2. Zero empty/default/auto-generated drafts — only saves genuine user edits.
// 3. Stable unique draftId per unfinished listing (no duplicates on refresh/sync).
// 4. Local photo/video File/Blob preservation in IndexedDB with quota checks
//    and honest status tracking (UPLOADED | PRESERVED_LOCAL | UPLOADING | UNRECOVERABLE).
// =========================================================================

import { safeStorage } from './safeStorage';

export type DraftSyncStatus = 'LOCAL_ONLY' | 'PENDING_SYNC' | 'SYNCED' | 'SYNC_ERROR';
export type DraftMediaUploadStatus = 'UPLOADED' | 'PRESERVED_LOCAL' | 'UPLOADING' | 'UNRECOVERABLE';

export interface StoredDraftMediaItem {
  id: string;
  url: string;
  filename: string;
  originalName: string;
  mediaType: 'IMAGE' | 'VIDEO';
  category: string;
  caption: string;
  isCover: boolean;
  uploadStatus: DraftMediaUploadStatus;
  localMediaId?: string;
  fileSize?: number;
  mimeType?: string;
  isDefaultPlaceholder?: boolean;
  warning?: string;
}

export interface StoredDraftVideoItem {
  id?: string;
  videoUrl: string;
  thumbnailUrl?: string;
  width?: number;
  height?: number;
  resolution?: string;
  fileSize?: number;
  duration?: number;
  caption?: string;
  status?: 'PENDING' | 'VERIFIED' | 'REJECTED' | 'PENDING_AUDIT';
  rejectionReason?: string;
  uploadedAt?: string;
  uploadStatus?: DraftMediaUploadStatus;
  localMediaId?: string;
  mimeType?: string;
  originalName?: string;
  warning?: string;
}

export interface StoredHostelDraft {
  storageKey: string; // `${agentId}::${draftId}`
  draftId: string;
  agentId: string;
  serverPropertyId: string | null;
  syncStatus: DraftSyncStatus;
  lastSyncError?: string | null;
  hasUserEdits: boolean;
  currentStep: number;
  title: string;
  propertyType: string;
  description: string;
  genderPreference: string;
  areaId: string;
  isCustomArea: boolean;
  customLocationName: string;
  closestStandingArea: string;
  address: string;
  nearbyLandmark: string;
  distanceFromCampusKm: number;
  walkingMinutes: number;
  selectedGate: string;
  latitude: number;
  longitude: number;
  roomsList: any[];
  amenityKeys: string[];
  pricing: {
    rentAmount: string;
    serviceCharge: string;
    agencyFee: string;
    cautionFee: string;
    otherMandatoryCharges: string;
    notes: string;
  };
  rentAmount: string;
  mediaItems: StoredDraftMediaItem[];
  fourKVideo: StoredDraftVideoItem | null;
  completenessScore: number;
  createdAt: string;
  updatedAt: string;
  savedAt: string;
}

export interface StoredMediaBlobRecord {
  mediaKey: string; // `${agentId}::${draftId}::${mediaId}`
  draftKey: string; // `${agentId}::${draftId}`
  agentId: string;
  draftId: string;
  mediaId: string;
  kind: 'IMAGE' | 'VIDEO';
  fileName: string;
  mimeType: string;
  fileSize: number;
  blob: Blob;
  thumbnailDataUrl?: string;
  savedAt: string;
}

const DB_NAME = 'hostel_ease_drafts_db_v1';
const DB_VERSION = 1;
const STORE_DRAFTS = 'drafts';
const STORE_MEDIA = 'media';

// Safe per-file storage ceilings so IndexedDB never exhausts mobile browser quota
const MAX_LOCAL_IMAGE_BYTES = 15 * 1024 * 1024; // 15 MB
const MAX_LOCAL_VIDEO_BYTES = 100 * 1024 * 1024; // 100 MB
const MIN_QUOTA_HEADROOM_BYTES = 20 * 1024 * 1024; // Leave 20 MB free

const DEFAULT_PLACEHOLDER_URLS = new Set([
  'https://images.unsplash.com/photo-1555854877-bab0e564b8d5?auto=format&fit=crop&w=1200&q=80',
  'https://images.unsplash.com/photo-1522771739844-6a9f6d5f14af?auto=format&fit=crop&w=1200&q=80'
]);

const DEFAULT_PRICING = {
  rentAmount: '180000',
  serviceCharge: '15000',
  agencyFee: '15000',
  cautionFee: '10000',
  otherMandatoryCharges: '5000',
  notes: ''
};

let dbPromise: Promise<IDBDatabase | null> | null = null;

function isValidAgentId(agentId?: string | null): agentId is string {
  if (!agentId || typeof agentId !== 'string') return false;
  const trimmed = agentId.trim();
  if (!trimmed) return false;
  const lower = trimmed.toLowerCase();
  if (lower === 'guest' || lower === 'anon' || lower === 'anonymous' || lower === 'undefined' || lower === 'null') {
    return false;
  }
  return true;
}

export function createDraftId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `draft-${crypto.randomUUID()}`;
  }
  return `draft-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export function makeDraftStorageKey(agentId: string, draftId: string): string {
  return `${agentId}::${draftId}`;
}

export function makeMediaKey(agentId: string, draftId: string, mediaId: string): string {
  return `${agentId}::${draftId}::${mediaId}`;
}

function getFallbackStorageKey(agentId: string): string {
  return `hostel_ease_idb_drafts_${agentId}`;
}

function openDraftsDb(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || typeof indexedDB === 'undefined') {
    return Promise.resolve(null);
  }
  if (dbPromise) return dbPromise;

  dbPromise = new Promise<IDBDatabase | null>((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);

      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_DRAFTS)) {
          const draftStore = db.createObjectStore(STORE_DRAFTS, { keyPath: 'storageKey' });
          draftStore.createIndex('agentId', 'agentId', { unique: false });
          draftStore.createIndex('updatedAt', 'updatedAt', { unique: false });
        }
        if (!db.objectStoreNames.contains(STORE_MEDIA)) {
          const mediaStore = db.createObjectStore(STORE_MEDIA, { keyPath: 'mediaKey' });
          mediaStore.createIndex('draftKey', 'draftKey', { unique: false });
          mediaStore.createIndex('agentId', 'agentId', { unique: false });
        }
      };

      req.onsuccess = () => {
        const db = req.result;
        db.onversionchange = () => {
          db.close();
          dbPromise = null;
        };
        resolve(db);
      };

      req.onerror = () => {
        console.warn('[draftStorage] IndexedDB unavailable, falling back to safeStorage:', req.error);
        dbPromise = null;
        resolve(null);
      };

      req.onblocked = () => {
        console.warn('[draftStorage] IndexedDB upgrade blocked, falling back to safeStorage.');
        dbPromise = null;
        resolve(null);
      };
    } catch (err) {
      console.warn('[draftStorage] IndexedDB open exception:', err);
      dbPromise = null;
      resolve(null);
    }
  });

  return dbPromise;
}

export function isDefaultPlaceholderPhoto(item: Partial<StoredDraftMediaItem>): boolean {
  if (item.isDefaultPlaceholder) return true;
  if (item.id === 'default-ext' || item.id === 'default-bed') return true;
  if (item.url && DEFAULT_PLACEHOLDER_URLS.has(item.url)) return true;
  return false;
}

/**
 * Strictly determines whether a draft snapshot contains genuine user-entered
 * hostel listing work. Prevents empty forms, default prefilled values, or
 * simply clicking Next without typing from ever creating a draft.
 */
export function hasGenuineDraftContent(draft: Partial<StoredHostelDraft> | null | undefined): boolean {
  if (!draft || typeof draft !== 'object') return false;

  const hasText =
    Boolean(draft.title && draft.title.trim().length > 0) ||
    Boolean(draft.description && draft.description.trim().length > 0) ||
    Boolean(draft.address && draft.address.trim().length > 0) ||
    Boolean(draft.customLocationName && draft.customLocationName.trim().length > 0) ||
    Boolean(draft.closestStandingArea && draft.closestStandingArea.trim().length > 0) ||
    Boolean(draft.nearbyLandmark && draft.nearbyLandmark.trim().length > 0) ||
    Boolean(draft.pricing?.notes && draft.pricing.notes.trim().length > 0);

  if (hasText) return true;

  // Check if the user added at least one real photo (not the built-in Unsplash defaults)
  const hasRealPhotos =
    Array.isArray(draft.mediaItems) &&
    draft.mediaItems.some((m) => m && !isDefaultPlaceholderPhoto(m) && (Boolean(m.url) || Boolean(m.localMediaId)));
  if (hasRealPhotos) return true;

  // Check if the user attached a 4K video (uploaded or preserved locally)
  if (draft.fourKVideo && (Boolean(draft.fourKVideo.videoUrl) || Boolean(draft.fourKVideo.localMediaId))) {
    return true;
  }

  // Only count pricing/rooms/map edits when the wizard explicitly marked hasUserEdits
  if (draft.hasUserEdits) {
    const p = draft.pricing;
    const pricingChanged =
      Boolean(p) &&
      ((p!.rentAmount !== undefined && String(p!.rentAmount) !== DEFAULT_PRICING.rentAmount) ||
        (p!.serviceCharge !== undefined && String(p!.serviceCharge) !== DEFAULT_PRICING.serviceCharge) ||
        (p!.agencyFee !== undefined && String(p!.agencyFee) !== DEFAULT_PRICING.agencyFee) ||
        (p!.cautionFee !== undefined && String(p!.cautionFee) !== DEFAULT_PRICING.cautionFee) ||
        (p!.otherMandatoryCharges !== undefined && String(p!.otherMandatoryCharges) !== DEFAULT_PRICING.otherMandatoryCharges));
    if (pricingChanged) return true;

    const hasCustomRooms =
      Array.isArray(draft.roomsList) &&
      (draft.roomsList.length > 1 ||
        (draft.roomsList.length === 1 &&
          (draft.roomsList[0]?.name !== 'Standard Self-Contain' ||
            String(draft.roomsList[0]?.total) !== '10' ||
            String(draft.roomsList[0]?.available) !== '10')));
    if (hasCustomRooms) return true;

    const latChanged = typeof draft.latitude === 'number' && Math.abs(draft.latitude - 8.1485) > 0.0005;
    const lngChanged = typeof draft.longitude === 'number' && Math.abs(draft.longitude - 4.2625) > 0.0005;
    if (latChanged || lngChanged) return true;
  }

  return false;
}

export function getDraftSyncMessage(syncStatus: DraftSyncStatus, isOnline: boolean): string {
  if (!isOnline || syncStatus === 'LOCAL_ONLY') {
    return "You're offline. Your changes are saved on this device.";
  }
  if (syncStatus === 'SYNCED') {
    return 'Draft saved.';
  }
  return 'Your draft is saved locally and waiting to sync.';
}

function readFallbackDrafts(agentId: string): StoredHostelDraft[] {
  const raw = safeStorage.getJSON<StoredHostelDraft[]>(getFallbackStorageKey(agentId), []);
  if (!Array.isArray(raw)) return [];
  return raw.filter((d) => d && d.agentId === agentId && hasGenuineDraftContent(d));
}

function writeFallbackDrafts(agentId: string, drafts: StoredHostelDraft[]): void {
  const clean = drafts.filter((d) => d && d.agentId === agentId && hasGenuineDraftContent(d));
  if (clean.length === 0) {
    safeStorage.removeItem(getFallbackStorageKey(agentId));
  } else {
    safeStorage.setJSON(getFallbackStorageKey(agentId), clean);
  }
}

function notifyDraftsChanged(agentId: string, draftId?: string): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(
    new CustomEvent('hostel_ease_wizard_draft_updated', {
      detail: { agentId, draftId }
    })
  );
}

/**
 * List all genuine unfinished drafts strictly belonging to `agentId`.
 * Never returns empty drafts, guest drafts, or another agent's drafts.
 */
export async function listAgentDrafts(agentId?: string | null): Promise<StoredHostelDraft[]> {
  if (!isValidAgentId(agentId)) return [];

  const db = await openDraftsDb();
  if (!db) {
    return readFallbackDrafts(agentId).sort(
      (a, b) => Date.parse(b.updatedAt || b.savedAt || '0') - Date.parse(a.updatedAt || a.savedAt || '0')
    );
  }

  return new Promise<StoredHostelDraft[]>((resolve) => {
    try {
      const tx = db.transaction(STORE_DRAFTS, 'readonly');
      const store = tx.objectStore(STORE_DRAFTS);
      const idx = store.index('agentId');
      const req = idx.getAll(agentId);

      req.onsuccess = () => {
        const rows = Array.isArray(req.result) ? (req.result as StoredHostelDraft[]) : [];
        const valid = rows
          .filter((d) => d && d.agentId === agentId && hasGenuineDraftContent(d))
          .sort((a, b) => Date.parse(b.updatedAt || b.savedAt || '0') - Date.parse(a.updatedAt || a.savedAt || '0'));
        resolve(valid);
      };

      req.onerror = () => {
        resolve(readFallbackDrafts(agentId));
      };
    } catch {
      resolve(readFallbackDrafts(agentId));
    }
  });
}

export async function getAgentDraft(
  agentId?: string | null,
  draftId?: string | null
): Promise<StoredHostelDraft | null> {
  if (!isValidAgentId(agentId) || !draftId) return null;
  const key = makeDraftStorageKey(agentId, draftId);

  const db = await openDraftsDb();
  if (!db) {
    return readFallbackDrafts(agentId).find((d) => d.draftId === draftId) || null;
  }

  return new Promise<StoredHostelDraft | null>((resolve) => {
    try {
      const tx = db.transaction(STORE_DRAFTS, 'readonly');
      const req = tx.objectStore(STORE_DRAFTS).get(key);
      req.onsuccess = () => {
        const rec = req.result as StoredHostelDraft | undefined;
        if (rec && rec.agentId === agentId && hasGenuineDraftContent(rec)) {
          resolve(rec);
        } else {
          resolve(null);
        }
      };
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

/**
 * Safely saves or updates a genuine unfinished draft for `agentId`.
 * Refuses to write empty drafts or overwrite an existing populated draft with empty values.
 */
export async function saveAgentDraft(
  agentId: string | null | undefined,
  draft: Omit<StoredHostelDraft, 'storageKey' | 'agentId'>
): Promise<StoredHostelDraft | null> {
  if (!isValidAgentId(agentId)) return null;
  if (!draft.draftId) return null;

  const candidate: StoredHostelDraft = {
    ...draft,
    agentId,
    storageKey: makeDraftStorageKey(agentId, draft.draftId),
    hasUserEdits: true,
    updatedAt: draft.updatedAt || new Date().toISOString(),
    savedAt: draft.savedAt || new Date().toISOString(),
    createdAt: draft.createdAt || new Date().toISOString()
  };

  // Never save meaningless/empty drafts or overwrite populated drafts with empty fields
  if (!hasGenuineDraftContent(candidate)) {
    return null;
  }

  // Strip ephemeral blob: URLs from persisted JSON (real Blobs live in STORE_MEDIA by localMediaId)
  candidate.mediaItems = (candidate.mediaItems || []).map((m) => ({
    ...m,
    url: String(m.url || '').startsWith('blob:') ? '' : m.url
  }));
  if (candidate.fourKVideo && String(candidate.fourKVideo.videoUrl || '').startsWith('blob:')) {
    candidate.fourKVideo = {
      ...candidate.fourKVideo,
      videoUrl: ''
    };
  }

  const db = await openDraftsDb();
  if (!db) {
    const existing = readFallbackDrafts(agentId);
    const idx = existing.findIndex((d) => d.draftId === candidate.draftId);
    if (idx >= 0) {
      existing[idx] = { ...existing[idx], ...candidate, createdAt: existing[idx].createdAt || candidate.createdAt };
    } else {
      existing.unshift(candidate);
    }
    writeFallbackDrafts(agentId, existing);
    notifyDraftsChanged(agentId, candidate.draftId);
    return candidate;
  }

  return new Promise<StoredHostelDraft | null>((resolve) => {
    try {
      const tx = db.transaction(STORE_DRAFTS, 'readwrite');
      const store = tx.objectStore(STORE_DRAFTS);
      const getReq = store.get(candidate.storageKey);

      getReq.onsuccess = () => {
        const prev = getReq.result as StoredHostelDraft | undefined;
        const recordToPut: StoredHostelDraft = prev
          ? {
              ...candidate,
              createdAt: prev.createdAt || candidate.createdAt,
              serverPropertyId: candidate.serverPropertyId ?? prev.serverPropertyId ?? null
            }
          : candidate;

        const putReq = store.put(recordToPut);
        putReq.onsuccess = () => {
          notifyDraftsChanged(agentId, candidate.draftId);
          resolve(recordToPut);
        };
        putReq.onerror = () => {
          console.warn('[draftStorage] Failed to save draft in IndexedDB:', putReq.error);
          resolve(null);
        };
      };

      getReq.onerror = () => {
        const putReq = store.put(candidate);
        putReq.onsuccess = () => {
          notifyDraftsChanged(agentId, candidate.draftId);
          resolve(candidate);
        };
        putReq.onerror = () => resolve(null);
      };
    } catch (err) {
      console.warn('[draftStorage] Exception saving draft:', err);
      resolve(null);
    }
  });
}

/**
 * Permanently deletes a single draft AND all its preserved local media blobs for `agentId`.
 */
export async function deleteAgentDraft(agentId?: string | null, draftId?: string | null): Promise<void> {
  if (!isValidAgentId(agentId) || !draftId) return;

  const storageKey = makeDraftStorageKey(agentId, draftId);

  // Clean fallback store
  const fallbackList = readFallbackDrafts(agentId).filter((d) => d.draftId !== draftId);
  writeFallbackDrafts(agentId, fallbackList);

  // Clean legacy localStorage autosave key if present
  safeStorage.removeItem(`hostel_ease_wizard_autosave_${agentId}`);
  safeStorage.removeItem('hostel_ease_wizard_autosave_guest');

  const db = await openDraftsDb();
  if (!db) {
    notifyDraftsChanged(agentId, draftId);
    return;
  }

  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction([STORE_DRAFTS, STORE_MEDIA], 'readwrite');
      tx.objectStore(STORE_DRAFTS).delete(storageKey);

      const mediaStore = tx.objectStore(STORE_MEDIA);
      const idx = mediaStore.index('draftKey');
      const cursorReq = idx.openCursor(IDBKeyRange.only(storageKey));
      cursorReq.onsuccess = () => {
        const cursor = cursorReq.result;
        if (cursor) {
          cursor.delete();
          cursor.continue();
        }
      };

      tx.oncomplete = () => {
        notifyDraftsChanged(agentId, draftId);
        resolve();
      };
      tx.onerror = () => {
        notifyDraftsChanged(agentId, draftId);
        resolve();
      };
    } catch {
      notifyDraftsChanged(agentId, draftId);
      resolve();
    }
  });
}

/**
 * Deletes any local draft linked to a specific `serverPropertyId` (e.g. after confirmed submission).
 */
export async function deleteAgentDraftByServerPropertyId(
  agentId?: string | null,
  serverPropertyId?: string | null
): Promise<void> {
  if (!isValidAgentId(agentId) || !serverPropertyId) return;
  const drafts = await listAgentDrafts(agentId);
  const matches = drafts.filter((d) => d.serverPropertyId === serverPropertyId);
  for (const m of matches) {
    await deleteAgentDraft(agentId, m.draftId);
  }
}

/**
 * Checks browser storage quota and preserves a local photo or video File/Blob
 * inside IndexedDB for offline recovery and automatic upload resumption.
 */
export async function saveLocalDraftMedia(
  agentId: string | null | undefined,
  draftId: string,
  mediaId: string,
  blob: Blob,
  meta: { kind: 'IMAGE' | 'VIDEO'; fileName: string; mimeType?: string; thumbnailDataUrl?: string }
): Promise<{ preserved: boolean; reason?: string }> {
  if (!isValidAgentId(agentId) || !draftId || !mediaId || !blob) {
    return { preserved: false, reason: 'Missing agent or file reference.' };
  }

  const maxBytes = meta.kind === 'VIDEO' ? MAX_LOCAL_VIDEO_BYTES : MAX_LOCAL_IMAGE_BYTES;
  if (blob.size > maxBytes) {
    const mb = Math.round(maxBytes / (1024 * 1024));
    return {
      preserved: false,
      reason: `File is too large (${(blob.size / (1024 * 1024)).toFixed(1)} MB) to store offline (limit ${mb} MB). Keep this page open or re-select it once internet returns.`
    };
  }

  // Estimate remaining browser storage quota before writing large blobs
  try {
    if (typeof navigator !== 'undefined' && navigator.storage && typeof navigator.storage.estimate === 'function') {
      const est = await navigator.storage.estimate();
      if (typeof est.quota === 'number' && typeof est.usage === 'number') {
        const remaining = est.quota - est.usage;
        if (remaining < blob.size + MIN_QUOTA_HEADROOM_BYTES) {
          return {
            preserved: false,
            reason: 'Browser storage space is low and cannot preserve this media file offline. Re-select it once internet returns.'
          };
        }
      }
    }
  } catch {}

  const db = await openDraftsDb();
  if (!db) {
    return {
      preserved: false,
      reason: 'Local file storage (IndexedDB) is unavailable in this browser mode. Re-select this media file once online.'
    };
  }

  const record: StoredMediaBlobRecord = {
    mediaKey: makeMediaKey(agentId, draftId, mediaId),
    draftKey: makeDraftStorageKey(agentId, draftId),
    agentId,
    draftId,
    mediaId,
    kind: meta.kind,
    fileName: meta.fileName || `${mediaId}.bin`,
    mimeType: meta.mimeType || blob.type || (meta.kind === 'VIDEO' ? 'video/mp4' : 'image/webp'),
    fileSize: blob.size,
    blob,
    thumbnailDataUrl: meta.thumbnailDataUrl,
    savedAt: new Date().toISOString()
  };

  return new Promise<{ preserved: boolean; reason?: string }>((resolve) => {
    try {
      const tx = db.transaction(STORE_MEDIA, 'readwrite');
      const req = tx.objectStore(STORE_MEDIA).put(record);
      req.onsuccess = () => resolve({ preserved: true });
      req.onerror = () => {
        resolve({
          preserved: false,
          reason: 'Browser storage limit prevented saving this file offline. Please re-select it once internet returns.'
        });
      };
    } catch {
      resolve({
        preserved: false,
        reason: 'Could not preserve this media file locally. Please re-select it once internet returns.'
      });
    }
  });
}

export async function getLocalDraftMedia(
  agentId: string | null | undefined,
  draftId: string,
  mediaId: string
): Promise<StoredMediaBlobRecord | null> {
  if (!isValidAgentId(agentId) || !draftId || !mediaId) return null;
  const db = await openDraftsDb();
  if (!db) return null;

  return new Promise<StoredMediaBlobRecord | null>((resolve) => {
    try {
      const tx = db.transaction(STORE_MEDIA, 'readonly');
      const req = tx.objectStore(STORE_MEDIA).get(makeMediaKey(agentId, draftId, mediaId));
      req.onsuccess = () => {
        const rec = req.result as StoredMediaBlobRecord | undefined;
        if (rec && rec.agentId === agentId && rec.blob) {
          resolve(rec);
        } else {
          resolve(null);
        }
      };
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function listLocalDraftMedia(
  agentId: string | null | undefined,
  draftId: string
): Promise<StoredMediaBlobRecord[]> {
  if (!isValidAgentId(agentId) || !draftId) return [];
  const db = await openDraftsDb();
  if (!db) return [];

  const draftKey = makeDraftStorageKey(agentId, draftId);
  return new Promise<StoredMediaBlobRecord[]>((resolve) => {
    try {
      const tx = db.transaction(STORE_MEDIA, 'readonly');
      const idx = tx.objectStore(STORE_MEDIA).index('draftKey');
      const req = idx.getAll(draftKey);
      req.onsuccess = () => {
        const rows = Array.isArray(req.result) ? (req.result as StoredMediaBlobRecord[]) : [];
        resolve(rows.filter((r) => r && r.agentId === agentId && r.blob));
      };
      req.onerror = () => resolve([]);
    } catch {
      resolve([]);
    }
  });
}

export async function deleteLocalDraftMedia(
  agentId: string | null | undefined,
  draftId: string,
  mediaId: string
): Promise<void> {
  if (!isValidAgentId(agentId) || !draftId || !mediaId) return;
  const db = await openDraftsDb();
  if (!db) return;

  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_MEDIA, 'readwrite');
      tx.objectStore(STORE_MEDIA).delete(makeMediaKey(agentId, draftId, mediaId));
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

/**
 * One-time clean migration of any genuine legacy `hostel_ease_wizard_autosave_${agentId}`
 * record into IndexedDB, while discarding meaningless empty/step-only or guest records.
 */
export async function migrateLegacyAutosaveIfGenuine(agentId?: string | null): Promise<void> {
  // Always scrub legacy shared guest key so no user ever inherits it
  safeStorage.removeItem('hostel_ease_wizard_autosave_guest');

  if (!isValidAgentId(agentId)) return;
  const legacyKey = `hostel_ease_wizard_autosave_${agentId}`;
  const raw = safeStorage.getJSON<any>(legacyKey, null);
  if (!raw) return;

  // Remove legacy key right away so it doesn't linger
  safeStorage.removeItem(legacyKey);

  // Only migrate if it actually contains genuine user-entered fields (NOT empty step>1 drafts!)
  const candidate: Omit<StoredHostelDraft, 'storageKey' | 'agentId'> = {
    draftId: raw.draftId || createDraftId(),
    serverPropertyId: raw.editingPropertyId || null,
    syncStatus: typeof navigator !== 'undefined' && navigator.onLine ? 'PENDING_SYNC' : 'LOCAL_ONLY',
    hasUserEdits: true,
    currentStep: Number(raw.currentStep) >= 1 && Number(raw.currentStep) <= 9 ? Number(raw.currentStep) : 1,
    title: String(raw.title || ''),
    propertyType: String(raw.propertyType || 'SELF_CONTAIN'),
    description: String(raw.description || ''),
    genderPreference: String(raw.genderPreference || 'ANY'),
    areaId: String(raw.areaId || 'area-under-g'),
    isCustomArea: Boolean(raw.isCustomArea),
    customLocationName: String(raw.customLocationName || ''),
    closestStandingArea: String(raw.closestStandingArea || ''),
    address: String(raw.address || ''),
    nearbyLandmark: String(raw.nearbyLandmark || ''),
    distanceFromCampusKm: Number(raw.distanceFromCampusKm) || 0.8,
    walkingMinutes: Number(raw.walkingMinutes) || 4,
    selectedGate: String(raw.selectedGate || 'Under-G Gate'),
    latitude: Number(raw.latitude) || 8.1485,
    longitude: Number(raw.longitude) || 4.2625,
    roomsList: Array.isArray(raw.roomsList) ? raw.roomsList : [],
    amenityKeys: Array.isArray(raw.amenityKeys) ? raw.amenityKeys : [],
    pricing: {
      rentAmount: String(raw.pricing?.rentAmount ?? raw.rentAmount ?? DEFAULT_PRICING.rentAmount),
      serviceCharge: String(raw.pricing?.serviceCharge ?? DEFAULT_PRICING.serviceCharge),
      agencyFee: String(raw.pricing?.agencyFee ?? DEFAULT_PRICING.agencyFee),
      cautionFee: String(raw.pricing?.cautionFee ?? DEFAULT_PRICING.cautionFee),
      otherMandatoryCharges: String(raw.pricing?.otherMandatoryCharges ?? DEFAULT_PRICING.otherMandatoryCharges),
      notes: String(raw.pricing?.notes || '')
    },
    rentAmount: String(raw.pricing?.rentAmount ?? raw.rentAmount ?? DEFAULT_PRICING.rentAmount),
    mediaItems: Array.isArray(raw.mediaItems || raw.mediaList)
      ? (raw.mediaItems || raw.mediaList).map((m: any) => ({
          ...m,
          uploadStatus: isDefaultPlaceholderPhoto(m) ? 'UPLOADED' : (m.url ? 'UPLOADED' : 'UNRECOVERABLE'),
          isDefaultPlaceholder: isDefaultPlaceholderPhoto(m)
        }))
      : [],
    fourKVideo: raw.fourKVideo?.videoUrl
      ? { ...raw.fourKVideo, uploadStatus: 'UPLOADED' }
      : null,
    completenessScore: Number(raw.completenessScore) || 20,
    createdAt: raw.savedAt || new Date().toISOString(),
    updatedAt: raw.savedAt || new Date().toISOString(),
    savedAt: raw.savedAt || new Date().toISOString()
  };

  if (hasGenuineDraftContent(candidate)) {
    await saveAgentDraft(agentId, candidate);
  }
}
