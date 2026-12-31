// =========================================================================
// HOSTELEASE — RELIABLE DRAFT & LOCAL MEDIA SYNCHRONIZATION SERVICE
// =========================================================================
// Uploads any locally preserved IndexedDB photos/videos and synchronizes
// genuine unfinished drafts to the backend safely and idempotently.
// =========================================================================

import { api } from '../services/api';
import {
  StoredHostelDraft,
  StoredDraftMediaItem,
  StoredDraftVideoItem,
  getLocalDraftMedia,
  deleteLocalDraftMedia,
  saveAgentDraft,
  listAgentDrafts,
  hasGenuineDraftContent
} from './draftStorage';

export interface DraftSyncResult {
  synced: boolean;
  draft: StoredHostelDraft;
  uploadedMediaCount: number;
  failedMediaCount: number;
  error?: string;
}

// Per-draft in-flight lock to prevent duplicate concurrent sync calls
const inFlightDraftSyncs = new Map<string, Promise<DraftSyncResult>>();

export async function uploadPendingDraftMedia(
  agentId: string,
  draft: StoredHostelDraft
): Promise<{
  mediaItems: StoredDraftMediaItem[];
  fourKVideo: StoredDraftVideoItem | null;
  uploadedCount: number;
  failedCount: number;
}> {
  let uploadedCount = 0;
  let failedCount = 0;

  const updatedMediaItems: StoredDraftMediaItem[] = [];
  for (const item of draft.mediaItems || []) {
    if (item.uploadStatus === 'PRESERVED_LOCAL' && item.localMediaId) {
      try {
        const blobRec = await getLocalDraftMedia(agentId, draft.draftId, item.localMediaId);
        if (!blobRec || !blobRec.blob) {
          failedCount += 1;
          updatedMediaItems.push({
            ...item,
            uploadStatus: 'UNRECOVERABLE',
            warning: 'Browser no longer has access to this local photo. Please re-select it before submitting.'
          });
          continue;
        }
        const file = new File([blobRec.blob], blobRec.fileName || item.filename || 'photo.webp', {
          type: blobRec.mimeType || blobRec.blob.type || 'image/webp'
        });
        const res = await api.upload.multiple([file]);
        const serverFile = res?.files?.[0];
        if (serverFile?.url) {
          uploadedCount += 1;
          await deleteLocalDraftMedia(agentId, draft.draftId, item.localMediaId).catch(() => {});
          updatedMediaItems.push({
            ...item,
            url: serverFile.url,
            filename: serverFile.filename || item.filename,
            uploadStatus: 'UPLOADED',
            localMediaId: undefined,
            warning: undefined
          });
        } else {
          failedCount += 1;
          updatedMediaItems.push(item);
        }
      } catch {
        failedCount += 1;
        updatedMediaItems.push(item);
      }
    } else {
      updatedMediaItems.push(item);
    }
  }

  let updatedVideo: StoredDraftVideoItem | null = draft.fourKVideo || null;
  if (updatedVideo && updatedVideo.uploadStatus === 'PRESERVED_LOCAL' && updatedVideo.localMediaId) {
    try {
      const blobRec = await getLocalDraftMedia(agentId, draft.draftId, updatedVideo.localMediaId);
      if (!blobRec || !blobRec.blob) {
        failedCount += 1;
        updatedVideo = {
          ...updatedVideo,
          uploadStatus: 'UNRECOVERABLE',
          warning: 'Browser no longer has access to this local video file. Please re-select it.'
        };
      } else {
        const file = new File([blobRec.blob], blobRec.fileName || updatedVideo.originalName || 'tour.mp4', {
          type: blobRec.mimeType || blobRec.blob.type || 'video/mp4'
        });
        const uploaded = await api.upload.chunkedVideo(
          file,
          undefined,
          blobRec.thumbnailDataUrl || updatedVideo.thumbnailUrl
        );
        if (uploaded?.url) {
          uploadedCount += 1;
          await deleteLocalDraftMedia(agentId, draft.draftId, updatedVideo.localMediaId).catch(() => {});
          updatedVideo = {
            ...updatedVideo,
            videoUrl: uploaded.url,
            thumbnailUrl: uploaded.thumbnailUrl || updatedVideo.thumbnailUrl,
            uploadStatus: 'UPLOADED',
            localMediaId: undefined,
            warning: undefined
          };
        } else {
          failedCount += 1;
        }
      }
    } catch {
      failedCount += 1;
    }
  }

  return {
    mediaItems: updatedMediaItems,
    fourKVideo: updatedVideo,
    uploadedCount,
    failedCount
  };
}

export function buildDraftApiPayload(draft: StoredHostelDraft, isDraft: boolean) {
  const finalAddress =
    draft.isCustomArea && draft.customLocationName?.trim()
      ? `${draft.customLocationName.trim()}${draft.address?.trim() ? `, ${draft.address.trim()}` : ''}`
      : (draft.address || '').trim();

  const sanitizedRoomsList = (draft.roomsList || []).map((r: any, i: number) => {
    const total = Math.max(1, parseInt(String(r.total), 10) || 1);
    const avail = Math.min(total, Math.max(0, parseInt(String(r.available), 10) || 0));
    const maxOcc = Math.max(1, parseInt(String(r.maxOccupants), 10) || 1);
    return {
      ...r,
      name: r.name || `Unit ${i + 1}`,
      type: r.type || draft.propertyType || 'SELF_CONTAIN',
      total,
      available: avail,
      maxOccupants: maxOcc
    };
  });

  const uploadedImages = (draft.mediaItems || []).filter(
    (m) => m.mediaType === 'IMAGE' && m.uploadStatus === 'UPLOADED' && m.url && !m.url.startsWith('blob:')
  );
  const uploadedVideo =
    draft.fourKVideo &&
    draft.fourKVideo.uploadStatus !== 'PRESERVED_LOCAL' &&
    draft.fourKVideo.uploadStatus !== 'UNRECOVERABLE' &&
    draft.fourKVideo.videoUrl &&
    !draft.fourKVideo.videoUrl.startsWith('blob:')
      ? draft.fourKVideo
      : null;

  return {
    clientDraftId: draft.draftId,
    title: draft.title?.trim() || (isDraft ? 'Untitled Hostel Draft' : ''),
    areaId: draft.isCustomArea || draft.areaId === 'custom' || !draft.areaId ? 'area-under-g' : draft.areaId,
    areaName: draft.closestStandingArea?.trim() || draft.customLocationName?.trim() || 'Under G',
    customLocationName: draft.isCustomArea ? draft.customLocationName?.trim() : undefined,
    closestStandingArea: draft.closestStandingArea?.trim() || undefined,
    description: (draft.description || '').trim(),
    address: finalAddress,
    nearbyLandmark: draft.nearbyLandmark?.trim() || draft.closestStandingArea?.trim() || undefined,
    latitude: draft.latitude,
    longitude: draft.longitude,
    distanceFromCampusKm: draft.distanceFromCampusKm,
    selectedGate: draft.selectedGate,
    walkingMinutes: draft.walkingMinutes,
    has4KVideo: Boolean(uploadedVideo?.videoUrl),
    videoTourUrl: uploadedVideo?.videoUrl || undefined,
    videoVerificationStatus: uploadedVideo?.status || (uploadedVideo?.videoUrl ? 'PENDING_AUDIT' : 'NONE'),
    fourKVideo: uploadedVideo
      ? {
          id: uploadedVideo.id,
          videoUrl: uploadedVideo.videoUrl,
          thumbnailUrl: uploadedVideo.thumbnailUrl,
          width: uploadedVideo.width || 3840,
          height: uploadedVideo.height || 2160,
          resolution: uploadedVideo.resolution || '3840x2160 (4K UHD)',
          fileSize: uploadedVideo.fileSize || 0,
          duration: uploadedVideo.duration || 0,
          caption: uploadedVideo.caption,
          status: uploadedVideo.status || 'PENDING'
        }
      : undefined,
    propertyType: draft.propertyType || 'SELF_CONTAIN',
    genderPreference: draft.genderPreference || 'ANY',
    totalRooms: sanitizedRoomsList.reduce((acc, r) => acc + r.total, 0) || 1,
    isDraft,
    submitForReview: !isDraft,
    completenessScore: draft.completenessScore,
    pricing: {
      period: 'YEARLY',
      rentAmount: parseFloat(draft.pricing?.rentAmount || draft.rentAmount || '0') || 0,
      serviceCharge: parseFloat(draft.pricing?.serviceCharge || '0') || 0,
      agencyFee: parseFloat(draft.pricing?.agencyFee || '0') || 0,
      cautionFee: parseFloat(draft.pricing?.cautionFee || '0') || 0,
      otherMandatoryCharges: parseFloat(draft.pricing?.otherMandatoryCharges || '0') || 0,
      notes: draft.pricing?.notes?.trim() || undefined
    },
    amenityKeys: draft.amenityKeys || [],
    mediaItems: [
      ...uploadedImages.map((m) => ({
        type: 'IMAGE',
        mediaType: 'IMAGE',
        category: m.category,
        cat: m.category,
        url: m.url,
        caption: m.caption,
        isCover: m.isCover
      })),
      ...(uploadedVideo?.videoUrl
        ? [
            {
              type: 'VIDEO',
              mediaType: 'VIDEO',
              category: 'VIDEO_WALKTHROUGH',
              cat: 'VIDEO_WALKTHROUGH',
              url: uploadedVideo.videoUrl,
              thumbnailUrl: uploadedVideo.thumbnailUrl,
              caption: uploadedVideo.caption || `${draft.title?.trim() || 'Hostel'} 4K Walkthrough Tour`,
              isCover: false
            }
          ]
        : [])
    ],
    roomsList: sanitizedRoomsList
  };
}

/**
 * Synchronizes a single local draft to the backend (idempotently via clientDraftId).
 */
export async function syncLocalDraftToServer(
  agentId: string,
  draft: StoredHostelDraft
): Promise<DraftSyncResult> {
  if (!hasGenuineDraftContent(draft)) {
    return { synced: false, draft, uploadedMediaCount: 0, failedMediaCount: 0, error: 'Draft is empty' };
  }
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return {
      synced: false,
      draft: { ...draft, syncStatus: 'LOCAL_ONLY' },
      uploadedMediaCount: 0,
      failedMediaCount: 0,
      error: 'Offline'
    };
  }

  const lockKey = `${agentId}::${draft.draftId}`;
  const existingPromise = inFlightDraftSyncs.get(lockKey);
  if (existingPromise) return existingPromise;

  const runner = (async (): Promise<DraftSyncResult> => {
    try {
      const mediaRes = await uploadPendingDraftMedia(agentId, draft);
      const workingDraft: StoredHostelDraft = {
        ...draft,
        mediaItems: mediaRes.mediaItems,
        fourKVideo: mediaRes.fourKVideo
      };

      const payload = buildDraftApiPayload(workingDraft, true);

      let serverPropertyId = workingDraft.serverPropertyId || null;
      if (serverPropertyId) {
        await api.provider.updateListing(serverPropertyId, payload);
      } else {
        const res = await api.provider.createListing(payload);
        serverPropertyId = res?.propertyId || null;
      }

      const nowIso = new Date().toISOString();
      const finalStatus = mediaRes.failedCount > 0 ? 'PENDING_SYNC' : 'SYNCED';
      const updated = await saveAgentDraft(agentId, {
        ...workingDraft,
        serverPropertyId,
        syncStatus: finalStatus,
        lastSyncError: mediaRes.failedCount > 0 ? `${mediaRes.failedCount} media file(s) still waiting to upload.` : null,
        updatedAt: nowIso,
        savedAt: nowIso
      });

      return {
        synced: finalStatus === 'SYNCED',
        draft: updated || { ...workingDraft, serverPropertyId, syncStatus: finalStatus },
        uploadedMediaCount: mediaRes.uploadedCount,
        failedMediaCount: mediaRes.failedCount
      };
    } catch (err: any) {
      const isOfflineNow = typeof navigator !== 'undefined' && !navigator.onLine;
      const nextStatus = isOfflineNow ? 'LOCAL_ONLY' : 'PENDING_SYNC';
      const updated = await saveAgentDraft(agentId, {
        ...draft,
        syncStatus: nextStatus,
        lastSyncError: err?.message || 'Unable to sync right now'
      });
      return {
        synced: false,
        draft: updated || { ...draft, syncStatus: nextStatus },
        uploadedMediaCount: 0,
        failedMediaCount: 0,
        error: err?.message || 'Unable to sync right now'
      };
    } finally {
      inFlightDraftSyncs.delete(lockKey);
    }
  })();

  inFlightDraftSyncs.set(lockKey, runner);
  return runner;
}

/**
 * Background-syncs all pending/local drafts belonging to `agentId` once online.
 */
export async function syncAllPendingAgentDrafts(agentId: string): Promise<{
  attempted: number;
  syncedCount: number;
}> {
  if (!agentId || (typeof navigator !== 'undefined' && !navigator.onLine)) {
    return { attempted: 0, syncedCount: 0 };
  }
  const drafts = await listAgentDrafts(agentId);
  const pending = drafts.filter(
    (d) =>
      d.syncStatus === 'LOCAL_ONLY' ||
      d.syncStatus === 'PENDING_SYNC' ||
      d.syncStatus === 'SYNC_ERROR' ||
      (d.mediaItems || []).some((m) => m.uploadStatus === 'PRESERVED_LOCAL') ||
      d.fourKVideo?.uploadStatus === 'PRESERVED_LOCAL'
  );
  let syncedCount = 0;
  for (const d of pending) {
    const res = await syncLocalDraftToServer(agentId, d);
    if (res.synced) syncedCount += 1;
  }
  return { attempted: pending.length, syncedCount };
}
