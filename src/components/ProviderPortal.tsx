import React, { useState, useEffect, useRef } from 'react';
import { 
  Building2, 
  GraduationCap,
  PlusCircle, 
  Calendar as CalendarIcon, 
  CheckCircle2, 
  AlertCircle, 
  Clock, 
  MapPin, 
  Eye, 
  DollarSign, 
  ShieldCheck, 
  Camera, 
  X, 
  Phone, 
  Mail,
  Zap,
  Droplets,
  Wifi,
  Shield,
  Utensils,
  Sun,
  Upload,
  Video,
  Play,
  XCircle,
  Image as ImageIcon,
  Trash2,
  Star,
  FileText,
  AlertTriangle,
  History,
  Lock,
  Layers,
  Edit3,
  Receipt,
  Users,
  ChevronDown,
  Sparkles,
  Send,
  Check,
  CheckCheck,
  TrendingUp,
  Activity,
  UserCheck,
  Flag,
  ArrowRight,
  KeyRound,
  MessageSquare,
  Search,
  ChevronLeft,
  Smile,
  Reply,
  Copy,
  Heart,
  ThumbsUp,
  MoreVertical,
  Wrench,
  ChevronRight,
  Cloud,
  CloudOff,
  RefreshCw,
  WifiOff
} from 'lucide-react';
import { Area, Property, VerificationDocument, PriceHistoryItem, ConversationItem, ConversationDetail, MessageItem } from '../types/hostelEase';
import { DEFAULT_PROPERTIES } from '../services/offlineFallback';
import { api, getMediaUrl } from '../services/api';
import { realtimeClient } from '../services/realtime';
import { useAuth } from '../context/AuthContext';
import { HostelCreationWizard } from './HostelCreationWizard';
import { ProviderInspectionDashboard } from './ProviderInspectionDashboard';
import { ProviderBookingDashboard } from './ProviderBookingDashboard';
import { ProviderFinancialDashboard } from './ProviderFinancialDashboard';
import { ProviderOnboardingModal } from './ProviderOnboardingModal';
import { ProviderMoveInManager } from './ProviderMoveInManager';
import { ListingQualityCard } from './ListingQualityCard';
import { AIAgentAssistantModal } from './AILandlordAssistantModal';
import { formatNaira, formatDistance, getAvailabilityBadgeInfo, getPropertyTypeLabel, calculateHostelTravelTime } from '../utils/formatters';
import { ScrollReveal } from './ScrollReveal';
import { formatPresence } from '../utils/presence';
import { safeStorage } from '../utils/safeStorage';
import { ChatImageModal } from './ChatImageModal';
import { playMessageNotificationSound } from '../utils/sound';
import {
  StoredHostelDraft,
  listAgentDrafts,
  getAgentDraft,
  deleteAgentDraft,
  deleteAgentDraftByServerPropertyId,
  migrateLegacyAutosaveIfGenuine,
  getDraftSyncMessage
} from '../utils/draftStorage';
import { syncLocalDraftToServer, syncAllPendingAgentDrafts } from '../utils/draftSync';

interface ProviderPortalProps {
  areas: Area[];
  onOpenConversation?: (propertyId: string, studentId?: string) => void;
  onShowToast: (message: string, type?: 'success' | 'info' | 'error') => void;
}

export const ProviderPortal: React.FC<ProviderPortalProps> = ({
  areas = [],
  onOpenConversation,
  onShowToast
}) => {
  const { user, loginDemo } = useAuth();
  const docInputRef = useRef<HTMLInputElement>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const agentPhotoInputRef = useRef<HTMLInputElement>(null);
  const landlordPhotoInputRef = agentPhotoInputRef;

  const handleAgentPhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.size > 8 * 1024 * 1024) {
      onShowToast('Photo file is too large (max 8MB)', 'error');
      return;
    }

    try {
      onShowToast('Uploading agent profile picture...', 'info');
      const uploadRes = await api.upload.single(file);
      const rawUrl = uploadRes?.file?.url;
      if (!rawUrl) {
        throw new Error('Could not upload photo');
      }

      const finalUrl = rawUrl.includes('?') ? `${rawUrl}&v=${Date.now()}` : `${rawUrl}?v=${Date.now()}`;

      if (user) {
        const updatedUser = { ...user, avatarUrl: finalUrl };
        localStorage.setItem('hostel_ease_user', JSON.stringify(updatedUser));
        
        try {
          const registeredUsers = JSON.parse(localStorage.getItem('hostel_ease_registered_users') || '[]');
          const idx = registeredUsers.findIndex((u: any) => u.email?.toLowerCase() === user.email?.toLowerCase());
          if (idx !== -1) {
            registeredUsers[idx] = { ...registeredUsers[idx], avatarUrl: finalUrl };
            localStorage.setItem('hostel_ease_registered_users', JSON.stringify(registeredUsers));
          }
        } catch (e) {}

        await api.auth.updateProfile({ fullName: user.fullName, avatarUrl: finalUrl }).catch(() => {});

        window.dispatchEvent(new CustomEvent('hostel_ease_user_updated', { detail: updatedUser }));
        window.dispatchEvent(new CustomEvent('hostel_ease_user_profile_updated', { detail: updatedUser }));
        onShowToast('Agent profile photo updated & synchronized! 📸', 'success');
      }
    } catch (err: any) {
      console.error('Agent photo upload failed:', err);
      onShowToast(err.message || 'Failed to upload photo', 'error');
    }
  };

  // Active Tab (Only starts on dashboard unless explicit URL ?tab= is provided; genuine mid-edit wizard resume happens asynchronously after verifying IndexedDB draft)
  const [activeTab, setActiveTab] = useState<
    'dashboard' | 'listings' | 'drafts' | 'videos' | 'rooms' | 'availability' | 'bookings' | 'move_ins' | 'inspections' | 'financials' | 'messages' | 'performance' | 'profile_team' | 'wizard' | 'maintenance'
  >(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const tabParam = params.get('tab');
      if (tabParam === 'inspections') return 'inspections';
      if (tabParam === 'bookings') return 'bookings';
      if (tabParam === 'messages') return 'messages';
      if (tabParam === 'financials') return 'financials';
      if (tabParam === 'listings') return 'listings';
      if (tabParam === 'drafts') return 'drafts';
      if (tabParam === 'maintenance') return 'maintenance';
      if (tabParam === 'wizard') return 'wizard';
    }
    return 'dashboard';
  });

  const [targetInspectionId, setTargetInspectionId] = useState<string | null>(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      return params.get('inspectionId') || null;
    }
    return null;
  });

  const [targetMaintenanceTicketId, setTargetMaintenanceTicketId] = useState<string | null>(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      return params.get('ticketId') || null;
    }
    return null;
  });
  
  // Property Switcher: 'all' or propertyId
  const [selectedPropertyId, setSelectedPropertyId] = useState<string>('all');
  const loadedTabs = useRef<Set<string>>(new Set());

  const DEFAULT_PROVIDER_DASHBOARD = {
    stats: {
      totalHostels: 0,
      activeHostels: 0,
      pendingApproval: 0,
      drafts: 0,
      totalCapacity: 0,
      availableSpaces: 0,
      occupiedSpaces: 0,
      reservedSpaces: 0,
      pendingBookings: 0,
      confirmedBookings: 0,
      upcomingInspections: 0,
      pendingInspections: 0,
      totalRevenue: 0,
      verificationStatus: 'PENDING',
      unreadMessages: 0
    },
    properties: [],
    actionRequired: [],
    qualityAlerts: [],
    onboarding: { completed: false, step: 1 }
  };

  const DEFAULT_PROVIDER_PERFORMANCE = {
    funnel: {
      views: 0,
      saves: 0,
      inspections: 0,
      bookingRequests: 0,
      confirmedBookings: 0
    },
    reviews: {
      averageRating: '0.0',
      count: 0,
      items: []
    }
  };

  // Data States
  const [dashboardData, setDashboardData] = useState<any>(DEFAULT_PROVIDER_DASHBOARD);
  const [properties, setProperties] = useState<any[]>([]);
  const [inspections, setInspections] = useState<any[]>([]);
  const [documents, setDocuments] = useState<VerificationDocument[]>([]);
  const [calendarEvents, setCalendarEvents] = useState<any[]>([]);
  const [inspectionSchedules, setInspectionSchedules] = useState<any[]>([]);
  const [quickReplies, setQuickReplies] = useState<any[]>([]);
  const [performanceData, setPerformanceData] = useState<any>(DEFAULT_PROVIDER_PERFORMANCE);
  const [teamMembers, setTeamMembers] = useState<any[]>([]);
  const [auditLogs, setAuditLogs] = useState<any[]>([]);
  const [loading, setLoading] = useState<boolean>(true);

  // Live Student Inquiries & Direct Messages State
  const [conversations, setConversations] = useState<ConversationItem[]>([]);
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [activeDetail, setActiveDetail] = useState<ConversationDetail | null>(null);
  const [messageReplyText, setMessageReplyText] = useState<string>('');
  const [messagesLoading, setMessagesLoading] = useState<boolean>(false);
  const [sendingReply, setSendingReply] = useState<boolean>(false);
  const [conversationSearch, setConversationSearch] = useState<string>('');
  const [replyingToMessage, setReplyingToMessage] = useState<MessageItem | null>(null);
  const [activeReactionPickerMessageId, setActiveReactionPickerMessageId] = useState<string | null>(null);
  const [showEmojiPicker, setShowEmojiPicker] = useState<boolean>(false);
  const [studentTyping, setStudentTyping] = useState<{ conversationId: string; isTyping: boolean; userName?: string } | null>(null);
  const [swipingMessageId, setSwipingMessageId] = useState<string | null>(null);
  const [swipeOffset, setSwipeOffset] = useState<number>(0);
  const touchStartXRef = useRef<number>(0);
  const typingDebounceRef = useRef<any>(null);

  const [fullScreenImage, setFullScreenImage] = useState<{
    imageUrl: string;
    title: string;
    subtitle?: string;
    isOnline?: boolean;
    presenceText?: string;
  } | null>(null);

  // Maintenance & Issue Reporting State (Agent Portal)
  const [agentMaintenanceTickets, setAgentMaintenanceTickets] = useState<any[]>([]);
  const [loadingAgentTickets, setLoadingAgentTickets] = useState<boolean>(false);
  const [selectedAgentTicket, setSelectedAgentTicket] = useState<any | null>(null);
  const [agentTicketUpdates, setAgentTicketUpdates] = useState<any[]>([]);
  const [agentNewNote, setAgentNewNote] = useState<string>('');
  const [agentTicketFilter, setAgentTicketFilter] = useState<'ALL' | 'SUBMITTED' | 'RECEIVED' | 'IN_PROGRESS' | 'RESOLVED' | 'CLOSED'>('ALL');
  const [agentTicketSearch, setAgentTicketSearch] = useState<string>('');
  const [submittingAgentNote, setSubmittingAgentNote] = useState<boolean>(false);
  const [updatingAgentStatus, setUpdatingAgentStatus] = useState<boolean>(false);

  const fetchAgentMaintenanceTickets = async () => {
    setLoadingAgentTickets(true);
    try {
      const res = await api.maintenance.getTickets();
      const list = Array.isArray(res?.tickets) ? res.tickets : [];
      setAgentMaintenanceTickets(list);
      if (targetMaintenanceTicketId) {
        const found = list.find((t: any) => t.id === targetMaintenanceTicketId || t.ticket_code === targetMaintenanceTicketId);
        if (found) {
          fetchAgentTicketDetail(found.id);
        }
      }
    } catch (err: any) {
      console.error('Error fetching maintenance tickets for agent:', err);
      setAgentMaintenanceTickets([]);
    } finally {
      setLoadingAgentTickets(false);
    }
  };

  const fetchAgentTicketDetail = async (ticketId: string) => {
    try {
      const res = await api.maintenance.getTicket(ticketId);
      if (res?.ticket) {
        setSelectedAgentTicket(res.ticket);
        setAgentTicketUpdates(res.updates || []);
      }
    } catch (err: any) {
      console.error('Error fetching ticket details:', err);
      onShowToast(err.message || 'Failed to fetch ticket timeline', 'error');
    }
  };

  const handleAgentStatusUpdate = async (ticketId: string, newStatus: string) => {
    setUpdatingAgentStatus(true);
    try {
      await api.maintenance.updateStatus(ticketId, newStatus);
      onShowToast(`Ticket status updated to ${newStatus}`, 'success');
      await fetchAgentMaintenanceTickets();
      if (selectedAgentTicket && selectedAgentTicket.id === ticketId) {
        await fetchAgentTicketDetail(ticketId);
      }
    } catch (err: any) {
      console.error('Error updating ticket status:', err);
      onShowToast(err.message || 'Failed to update ticket status', 'error');
    } finally {
      setUpdatingAgentStatus(false);
    }
  };

  const handleAgentAddNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedAgentTicket || !agentNewNote.trim()) return;
    setSubmittingAgentNote(true);
    try {
      await api.maintenance.addUpdate(selectedAgentTicket.id, agentNewNote.trim());
      onShowToast('Timeline update note posted to tenant', 'success');
      setAgentNewNote('');
      await fetchAgentTicketDetail(selectedAgentTicket.id);
      await fetchAgentMaintenanceTickets();
    } catch (err: any) {
      console.error('Error adding ticket note:', err);
      onShowToast(err.message || 'Failed to post timeline note', 'error');
    } finally {
      setSubmittingAgentNote(false);
    }
  };

  // Active presence heartbeat while agent is on provider portal
  useEffect(() => {
    if (!user) return;
    api.presence.heartbeat().catch(() => {});

    const interval = setInterval(() => {
      if (document.visibilityState === 'visible') {
        api.presence.heartbeat().catch(() => {});
      }
    }, 20000);

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        api.presence.heartbeat().catch(() => {});
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      clearInterval(interval);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [user]);

  // Modals & Sub-states
  const [onboardingOpen, setOnboardingOpen] = useState(false);
  const [editingProperty, setEditingProperty] = useState<any | null>(null);
  const [editingDraft, setEditingDraft] = useState<StoredHostelDraft | null>(null);
  const [isPortalOnline, setIsPortalOnline] = useState<boolean>(() => (typeof navigator !== 'undefined' ? navigator.onLine : true));
  const [syncingDraftId, setSyncingDraftId] = useState<string | null>(null);
  const [hostelToDelete, setHostelToDelete] = useState<any | null>(null);
  const [deletingHostel, setDeletingHostel] = useState<boolean>(false);
  const [videoToDelete, setVideoToDelete] = useState<any | null>(null);
  const [deletingVideo, setDeletingVideo] = useState<boolean>(false);
  const [hostelToView, setHostelToView] = useState<any | null>(null);
  const [selectedPropertyPriceHistory, setSelectedPropertyPriceHistory] = useState<PriceHistoryItem[] | null>(null);
  const [historyPropertyTitle, setHistoryPropertyTitle] = useState('');
  
  // Room Management State
  const [selectedRoomPropertyId, setSelectedRoomPropertyId] = useState<string>('');
  const [propertyRooms, setPropertyRooms] = useState<any[]>([]);
  const [addRoomModalOpen, setAddRoomModalOpen] = useState(false);
  const [newRoomData, setNewRoomData] = useState({
    roomName: '',
    roomType: 'SINGLE_ROOM',
    maxOccupants: 1,
    quantityTotal: 1,
    isEnsuite: true,
    isFurnished: false
  });

  // AI Assistant State
  const [aiDrawerOpen, setAiDrawerOpen] = useState(false);
  const [aiPrompt, setAiPrompt] = useState('');
  const [aiMessages, setAiMessages] = useState<Array<{ sender: 'USER' | 'AI'; text: string; structuredData?: any }>>([
    { sender: 'AI', text: 'Hello! I am your Hostel Ease Agent Assistant. Ask me about your room availability, pending bookings, upcoming inspections, or ask me to optimize your hostel descriptions.' }
  ]);
  const [aiLoading, setAiLoading] = useState(false);

  // Quick Reply creation modal
  const [newQuickReplyModal, setNewQuickReplyModal] = useState(false);
  const [newQRTitle, setNewQRTitle] = useState('');
  const [newQRText, setNewQRText] = useState('');
  const [newQRCategory, setNewQRCategory] = useState('GENERAL');

  // Team Member Add Modal
  const [addTeamModal, setAddTeamModal] = useState(false);
  const [teamEmail, setTeamEmail] = useState('');
  const [teamRole, setTeamRole] = useState('MANAGER');

  // Report Review Modal
  const [reportReviewModal, setReportReviewModal] = useState<any | null>(null);
  const [reportReason, setReportReason] = useState('INAPPROPRIATE_REVIEW');
  const [reportDescription, setReportDescription] = useState('');

  // Document Upload
  const [selectedDocType, setSelectedDocType] = useState('NIN_CARD');
  const [isUploadingDoc, setIsUploadingDoc] = useState(false);

  // 4K Video Tours State
  const [providerVideos, setProviderVideos] = useState<any[]>([]);
  const [videoStats, setVideoStats] = useState<{ total: number; pending: number; verified: number; rejected: number }>({
    total: 0, pending: 0, verified: 0, rejected: 0
  });
  const [loadingVideos, setLoadingVideos] = useState<boolean>(false);
  const [upload4KModalOpen, setUpload4KModalOpen] = useState<boolean>(false);
  const [selectedUploadPropertyId, setSelectedUploadPropertyId] = useState<string>('');
  const [uploadVideoFile, setUploadVideoFile] = useState<File | null>(null);
  const [videoDimensions, setVideoDimensions] = useState<{ width: number; height: number; duration: number } | null>(null);
  const [videoDimensionError, setVideoDimensionError] = useState<string | null>(null);
  const [videoUploadProgress, setVideoUploadProgress] = useState<number | null>(null);
  const [isSubmittingVideo, setIsSubmittingVideo] = useState<boolean>(false);
  const [previewThumbnailUrl, setPreviewThumbnailUrl] = useState<string | null>(null);
  const [agentVideoFilter, setAgentVideoFilter] = useState<'all' | 'PENDING' | 'VERIFIED' | 'REJECTED'>('all');
  const [playingVideoUrl, setPlayingVideoUrl] = useState<string | null>(null);
  const [uploadVideoCaption, setUploadVideoCaption] = useState<string>('');
  const videoInputRef = useRef<HTMLInputElement>(null);

  const fetchProviderVideos = async () => {
    setLoadingVideos(true);
    try {
      const res = await api.videos.getMyVideos();
      setProviderVideos(res?.videos || []);
      setVideoStats(res?.counts || { total: 0, pending: 0, verified: 0, rejected: 0 });
    } catch (e) {
      console.warn('Failed to load agent 4K videos:', e);
    } finally {
      setLoadingVideos(false);
    }
  };

  const handleSelectVideoFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploadVideoFile(file);
    setVideoDimensionError(null);
    setVideoDimensions(null);
    setPreviewThumbnailUrl(null);

    const videoUrl = URL.createObjectURL(file);
    const tempVideo = document.createElement('video');
    tempVideo.preload = 'metadata';
    tempVideo.src = videoUrl;

    tempVideo.onloadedmetadata = () => {
      const w = tempVideo.videoWidth;
      const h = tempVideo.videoHeight;
      const dur = tempVideo.duration;

      setVideoDimensions({ width: w, height: h, duration: dur });

      // Valid 4K standard check: min 3840x2160 UHD or 2160x3840 vertical 4K or 3840x1600 ultrawide
      const is4K = (w >= 3840 && h >= 2160) || (w >= 2160 && h >= 3840) || (w >= 3840 && h >= 1600) || (w >= 2160 && h >= 2160);
      if (!is4K) {
        setVideoDimensionError(`Video resolution ${w}×${h} is below the required 4K UHD standard (min 3840×2160 or 2160×3840 for vertical tours). Please upload a true 4K recording.`);
      }

      tempVideo.currentTime = Math.min(1.5, Math.max(0.5, dur / 4));
    };

    tempVideo.onseeked = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = Math.min(640, tempVideo.videoWidth || 640);
        canvas.height = Math.min(360, tempVideo.videoHeight || 360);
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.drawImage(tempVideo, 0, 0, canvas.width, canvas.height);
          const thumbUrl = canvas.toDataURL('image/jpeg', 0.8);
          setPreviewThumbnailUrl(thumbUrl);
        }
      } catch (e) {
        console.warn('Could not generate video thumbnail:', e);
      }
    };

    tempVideo.onerror = () => {
      setVideoDimensionError('Could not read video metadata. Please select a valid MP4 or WebM video file.');
    };
  };

  const handleUpload4KVideoSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!uploadVideoFile || !selectedUploadPropertyId) {
      onShowToast('Please select a property and choose a 4K video file', 'error');
      return;
    }

    if (!videoDimensions) {
      onShowToast('Reading video metadata, please wait a moment...', 'info');
      return;
    }

    const { width, height, duration } = videoDimensions;
    const is4K = (width >= 3840 && height >= 2160) || (width >= 2160 && height >= 3840) || (width >= 3840 && height >= 1600) || (width >= 2160 && height >= 2160);
    if (!is4K) {
      onShowToast(`Selected video is ${width}x${height}, which is below the 4K UHD standard.`, 'error');
      return;
    }

    setIsSubmittingVideo(true);
    setVideoUploadProgress(5);

    try {
      const uploaded = await api.upload.chunkedVideo(
        uploadVideoFile,
        (progress) => setVideoUploadProgress(Math.max(5, Math.min(95, progress))),
        previewThumbnailUrl || undefined
      );

      if (!uploaded || !uploaded.url) {
        throw new Error('Failed to upload video file to server.');
      }

      setVideoUploadProgress(98);

      await api.videos.upload4K({
        propertyId: selectedUploadPropertyId,
        videoUrl: uploaded.url,
        thumbnailUrl: uploaded.thumbnailUrl || previewThumbnailUrl || undefined,
        width,
        height,
        fileSize: uploadVideoFile.size,
        duration: Math.round(duration),
        caption: uploadVideoCaption.trim() || undefined
      });

      onShowToast('4K video tour uploaded successfully and queued for admin verification! 🎬', 'success');
      setUpload4KModalOpen(false);
      setUploadVideoFile(null);
      setVideoDimensions(null);
      setVideoDimensionError(null);
      setPreviewThumbnailUrl(null);
      setUploadVideoCaption('');

      await fetchProviderVideos();
      fetchAllProviderData(selectedPropertyId);
    } catch (err: any) {
      console.error('Error uploading 4K video:', err);
      onShowToast(err.message || 'Failed to complete 4K video tour upload', 'error');
    } finally {
      setIsSubmittingVideo(false);
      setVideoUploadProgress(null);
      if (videoInputRef.current) videoInputRef.current.value = '';
    }
  };

  // Strict per-agent conversation isolation: NEVER show another agent's or user's conversations!
  const filterOwnAgentConversations = (rawList: ConversationItem[]): ConversationItem[] => {
    if (!user?.id) return [];
    const myId = String(user.id).trim();
    return (rawList || []).filter((c) => c && String(c.providerId || '').trim() === myId);
  };

  const fetchConversations = async (targetId?: string) => {
    if (!user?.id) {
      setConversations([]);
      return;
    }
    try {
      const res = await api.messages.getConversations({ scope: 'provider' });
      const list = filterOwnAgentConversations(res.conversations || []);
      setConversations(list);
      
      const toSelect = targetId || activeConversationId || (list.length > 0 ? list[0].id : null);
      if (toSelect && list.some(c => c.id === toSelect)) {
        const item = list.find(c => c.id === toSelect);
        selectAndLoadConversation(toSelect, item);
      } else if (list.length === 0) {
        setActiveConversationId(null);
        setActiveDetail(null);
      }
    } catch (err) {
      console.error('Error fetching conversations:', err);
    }
  };

  const selectAndLoadConversation = async (id: string, itemHint?: ConversationItem) => {
    setActiveConversationId(id);

    // Optimistically seed activeDetail from itemHint immediately (0ms blank screen)
    if (itemHint) {
      setActiveDetail(prev => {
        if (prev && prev.conversation?.id === id && prev.messages.length > 0) return prev;
        return {
          conversation: {
            id: itemHint.id,
            property: {
              id: itemHint.propertyId,
              title: itemHint.propertyTitle || 'Accommodation',
              address: itemHint.propertyAddress || '',
              areaName: itemHint.areaName || 'Under G',
              propertyType: 'SELF_CONTAIN' as const,
              distanceFromCampusKm: 0.5,
              rentAmount: (itemHint as any).rentAmount || 0,
              totalMandatoryCost: (itemHint as any).totalMandatoryCost || 0,
              coverImage: itemHint.propertyCoverImage || itemHint.avatarUrl || 'https://images.unsplash.com/photo-1555854877-bab0e564b8d5?w=600'
            },
            student: {
              id: itemHint.studentId,
              name: itemHint.studentName || 'Student',
              avatarUrl: itemHint.avatarUrl,
              isOnline: itemHint.isOnline ?? false,
              lastSeenAt: itemHint.lastSeenAt ?? null
            },
            provider: {
              id: user?.id || 'agent',
              name: user?.fullName || 'Agent',
              avatarUrl: user?.avatarUrl,
              isOnline: true
            },
            status: itemHint.status || 'ACTIVE',
            createdAt: itemHint.createdAt || itemHint.lastMessageAt || new Date().toISOString()
          },
          messages: []
        };
      });
    }

    setMessagesLoading(true);
    try {
      const res = await api.messages.getConversation(id);
      setActiveDetail(res);
      await api.messages.markAsRead(id);
      setConversations(prev => prev.map(c => c.id === id ? { ...c, unreadCount: 0 } : c));
      window.dispatchEvent(new CustomEvent('hostel_ease_notification_updated'));
      window.dispatchEvent(new CustomEvent('hostel_ease_conversations_updated'));
    } catch (err) {
      console.error('Failed to load conversation detail:', err);
    } finally {
      setMessagesLoading(false);
    }
  };

  const loadConversationDetail = async (id: string) => {
    const item = conversations.find(c => c.id === id);
    return selectAndLoadConversation(id, item);
  };

  const handleTypingInputChange = (val: string) => {
    setMessageReplyText(val);
    if (!activeConversationId) return;

    if (typingDebounceRef.current) clearTimeout(typingDebounceRef.current);
    realtimeClient.sendTyping(activeConversationId, val.length > 0).catch(() => {});

    if (val.length > 0) {
      typingDebounceRef.current = setTimeout(() => {
        realtimeClient.sendTyping(activeConversationId, false).catch(() => {});
      }, 4000);
    }
  };

  const handleToggleReaction = async (messageId: string, emoji: string) => {
    if (!activeConversationId) return;

    setActiveDetail(prev => {
      if (!prev) return null;
      return {
        ...prev,
        messages: prev.messages.map(m => {
          if (m.id !== messageId) return m;
          const meta = m.metadata ? { ...m.metadata } : {};
          const currentReactions: Record<string, string[]> = { ...(meta.reactions || {}) };
          const myId = user?.id || 'agent';

          const existingList = currentReactions[emoji] || [];
          const hasThisEmoji = existingList.includes(myId);

          for (const em of Object.keys(currentReactions)) {
            currentReactions[em] = (currentReactions[em] || []).filter((u: string) => u !== myId);
            if (currentReactions[em].length === 0) delete currentReactions[em];
          }

          if (!hasThisEmoji) {
            if (!currentReactions[emoji]) currentReactions[emoji] = [];
            currentReactions[emoji].push(myId);
          }

          return { ...m, metadata: { ...meta, reactions: currentReactions } };
        })
      };
    });

    try {
      const res = await api.messages.toggleReaction(activeConversationId, messageId, emoji);
      if (res && res.reactions) {
        setActiveDetail(prev => {
          if (!prev) return null;
          return {
            ...prev,
            messages: prev.messages.map(m => m.id === messageId ? {
              ...m,
              metadata: { ...(m.metadata || {}), reactions: res.reactions }
            } : m)
          };
        });
      }
    } catch (err) {
      console.warn('Failed to toggle reaction on server:', err);
    }
  };

  const handleTouchStart = (e: React.TouchEvent, msg: MessageItem) => {
    touchStartXRef.current = e.touches[0].clientX;
    setSwipingMessageId(msg.id);
  };

  const handleTouchMove = (e: React.TouchEvent, msg: MessageItem) => {
    if (swipingMessageId !== msg.id) return;
    const diff = e.touches[0].clientX - touchStartXRef.current;
    if (diff > 0 && diff < 120) {
      setSwipeOffset(diff);
    }
  };

  const handleTouchEnd = (e: React.TouchEvent, msg: MessageItem) => {
    if (swipingMessageId === msg.id) {
      if (swipeOffset > 40) {
        setReplyingToMessage(msg);
        if ('vibrate' in navigator) {
          try { navigator.vibrate(20); } catch {}
        }
      }
      setSwipingMessageId(null);
      setSwipeOffset(0);
    }
  };

  const handleSendReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!messageReplyText.trim() || !activeConversationId) return;

    setSendingReply(true);
    const content = messageReplyText.trim();
    const meta: any = {};
    if (replyingToMessage) {
      meta.replyToMessageId = replyingToMessage.id;
      meta.replyToText = replyingToMessage.content;
      meta.replyToSender = replyingToMessage.senderRole;
    }

    // Optimistic local bubble insert for 0ms instant display!
    const tempId = `temp-${Date.now()}`;
    const tempMsg: MessageItem = {
      id: tempId,
      conversationId: activeConversationId,
      senderId: user?.id || 'agent',
      senderRole: 'PROVIDER',
      messageType: 'TEXT',
      content,
      metadata: Object.keys(meta).length > 0 ? meta : null,
      isRead: false,
      createdAt: new Date().toISOString()
    };

    setActiveDetail(prev => prev ? ({
      ...prev,
      messages: [...prev.messages, tempMsg]
    }) : null);

    setMessageReplyText('');
    setReplyingToMessage(null);
    setShowEmojiPicker(false);
    realtimeClient.sendTyping(activeConversationId, false).catch(() => {});

    try {
      const res = await api.messages.sendMessage(activeConversationId, content, meta);
      if (res && res.message) {
        setActiveDetail(prev => prev ? ({
          ...prev,
          messages: prev.messages.map(m => m.id === tempId ? res.message : m)
        }) : null);
      }
      onShowToast('Reply sent to student successfully!', 'success');
      // Update inquiry list
      setConversations(prev => {
        const idx = prev.findIndex(c => c.id === activeConversationId);
        if (idx === -1) return prev;
        const updated = [...prev];
        updated[idx] = {
          ...updated[idx],
          lastMessageText: content,
          lastMessageAt: new Date().toISOString()
        };
        const [moved] = updated.splice(idx, 1);
        return [moved, ...updated];
      });
      window.dispatchEvent(new CustomEvent('hostel_ease_notification_updated'));
      window.dispatchEvent(new CustomEvent('hostel_ease_conversations_updated'));
    } catch (err: any) {
      onShowToast(err.message || 'Failed to send message', 'error');
    } finally {
      setSendingReply(false);
    }
  };

  // Real-time Student Inquiries Listener (WhatsApp-Style instant push)
  useEffect(() => {
    if (!user) return;

    const handleRealtimeMsg = (e: any) => {
      const { conversationId, message } = e.detail || {};
      if (!conversationId || !message) return;

      if (activeConversationId === conversationId) {
        setActiveDetail(prev => {
          if (!prev) return null;
          if (prev.messages.some(m => m.id === message.id)) return prev;
          return {
            ...prev,
            messages: [...prev.messages, message]
          };
        });
        api.messages.markAsRead(conversationId).catch(() => {});
      }

      setConversations(prev => {
        const idx = prev.findIndex(c => c.id === conversationId);
        if (idx === -1) {
          api.messages.getConversations({ scope: 'provider' }).then(res => setConversations(filterOwnAgentConversations(res.conversations || [])));
          return prev;
        }
        const updated = [...prev];
        const existing = updated[idx];
        const isCurrent = activeConversationId === conversationId;
        const newUnread = isCurrent ? 0 : (existing.unreadCount || 0) + 1;

        const updatedItem = {
          ...existing,
          lastMessageText: message.content,
          lastMessageAt: message.createdAt || new Date().toISOString(),
          unreadCount: newUnread
        };

        updated.splice(idx, 1);
        return [updatedItem, ...updated];
      });
    };

    const handleMessageRead = (e: any) => {
      const { conversationId } = e.detail || {};
      if (conversationId && conversationId === activeConversationId) {
        setActiveDetail(prev => {
          if (!prev) return null;
          return {
            ...prev,
            messages: prev.messages.map(m => ({ ...m, isRead: true }))
          };
        });
      }
    };

    const handleMessageReaction = (e: any) => {
      const { conversationId, messageId, reactions } = e.detail || {};
      if (conversationId && conversationId === activeConversationId && reactions) {
        setActiveDetail(prev => {
          if (!prev) return null;
          return {
            ...prev,
            messages: prev.messages.map(m => m.id === messageId ? {
              ...m,
              metadata: { ...(m.metadata || {}), reactions }
            } : m)
          };
        });
      }
    };

    const handleTypingEvent = (e: any) => {
      const { conversationId, userId, userName, isTyping } = e.detail || {};
      if (conversationId === activeConversationId && userId !== user.id) {
        setStudentTyping(isTyping ? { conversationId, isTyping, userName } : null);
      }
    };

    window.addEventListener('hostel_ease_realtime_message', handleRealtimeMsg);
    window.addEventListener('hostel_ease_message_read', handleMessageRead);
    window.addEventListener('hostel_ease_message_reaction', handleMessageReaction);
    window.addEventListener('hostel_ease_typing', handleTypingEvent);

    return () => {
      window.removeEventListener('hostel_ease_realtime_message', handleRealtimeMsg);
      window.removeEventListener('hostel_ease_message_read', handleMessageRead);
      window.removeEventListener('hostel_ease_message_reaction', handleMessageReaction);
      window.removeEventListener('hostel_ease_typing', handleTypingEvent);
    };
  }, [user, activeConversationId]);

  const fetchAllProviderData = (propId: string = selectedPropertyId) => {
    // Only set blocking loading if we don't have dashboard data yet
    if (!dashboardData || dashboardData.stats.totalHostels === 0) {
      setLoading(true);
    }

    // PRIMARY PHASE (High Priority): Load dashboard overview stats & listings first
    Promise.all([
      api.provider.getDashboard(propId).catch(err => {
        console.warn('api.provider.getDashboard fallback:', err);
        return DEFAULT_PROVIDER_DASHBOARD;
      }),
      api.provider.getMyListings().catch(err => {
        console.warn('api.provider.getMyListings fallback:', err);
        return { properties: [] };
      })
    ]).then(([dashRes, propsRes]) => {
      const fetchedProps: Property[] = (propsRes && Array.isArray(propsRes.properties)) ? propsRes.properties : [];

      const resolvedDashboard = dashRes ? { ...dashRes } : { ...DEFAULT_PROVIDER_DASHBOARD };
      if (fetchedProps.length === 0) {
        resolvedDashboard.stats = {
          ...resolvedDashboard.stats,
          totalHostels: 0,
          activeHostels: 0,
          pendingApproval: 0,
          drafts: 0,
          totalCapacity: 0,
          availableSpaces: 0,
          occupiedSpaces: 0,
          reservedSpaces: 0,
          pendingBookings: 0,
          confirmedBookings: 0,
          upcomingInspections: 0,
          pendingInspections: 0,
          totalRevenue: 0
        };
        resolvedDashboard.properties = [];
      }

      setDashboardData(resolvedDashboard);
      setProperties(fetchedProps);
      if (fetchedProps.length > 0 && !selectedRoomPropertyId) {
        setSelectedRoomPropertyId(fetchedProps[0].id);
      }
      // Instantly unblock UI so landlord sees dashboard and listings in 0ms!
      setLoading(false);

      // Check if onboarding needs to be shown for new providers
      if (resolvedDashboard?.onboarding && !resolvedDashboard.onboarding.completed && fetchedProps.length === 0) {
        setOnboardingOpen(true);
      }
    }).catch(err => {
      console.error('Error loading primary provider data', err);
      setDashboardData(DEFAULT_PROVIDER_DASHBOARD);
      setProperties([]);
      setPerformanceData(DEFAULT_PROVIDER_PERFORMANCE);
      setLoading(false);
    });
  };

  const publishedHostels = properties.filter(p => p?.verificationStatus !== 'DRAFT');
  const serverDraftHostels = properties.filter(p => p?.verificationStatus === 'DRAFT');

  // Per-agent IndexedDB drafts (strictly isolated to authenticated user.id; never empty/demo/shared)
  const [localDrafts, setLocalDrafts] = useState<StoredHostelDraft[]>([]);

  const refreshLocalDrafts = async (targetUserId?: string) => {
    const uid = targetUserId || user?.id;
    if (!uid) {
      setLocalDrafts([]);
      return;
    }
    try {
      await migrateLegacyAutosaveIfGenuine(uid);
      const list = await listAgentDrafts(uid);
      setLocalDrafts(list);
    } catch {
      setLocalDrafts([]);
    }
  };

  // Track online/offline transitions and auto-sync pending local drafts when connectivity returns
  useEffect(() => {
    const handleOnline = () => {
      setIsPortalOnline(true);
      if (user?.id) {
        syncAllPendingAgentDrafts(user.id).then(({ syncedCount }) => {
          refreshLocalDrafts(user.id);
          if (syncedCount > 0) {
            fetchAllProviderData(selectedPropertyId);
            onShowToast(`Connection restored — ${syncedCount} hostel draft${syncedCount > 1 ? 's' : ''} synchronized.`, 'success');
          }
        }).catch(() => {});
      }
    };
    const handleOffline = () => {
      setIsPortalOnline(false);
    };
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [user?.id, selectedPropertyId]);

  // Load IndexedDB drafts for authenticated Agent and resume mid-edit wizard ONLY if a genuine draft exists
  useEffect(() => {
    if (!user?.id) {
      setLocalDrafts([]);
      return;
    }
    let cancelled = false;
    (async () => {
      await migrateLegacyAutosaveIfGenuine(user.id);
      const list = await listAgentDrafts(user.id);
      if (cancelled) return;
      setLocalDrafts(list);

      // Only auto-reopen wizard after refresh if a genuine draftId was actively open for this exact Agent
      const openDraftId = safeStorage.getItem(`hostel_ease_wizard_open_${user.id}`);
      if (openDraftId && activeTab === 'dashboard') {
        const match = await getAgentDraft(user.id, openDraftId);
        if (!cancelled && match) {
          setEditingDraft(match);
          setEditingProperty(null);
          setActiveTab('wizard');
        } else {
          safeStorage.removeItem(`hostel_ease_wizard_open_${user.id}`);
        }
      }

      // Auto-sync any pending local drafts in the background when online
      if (navigator.onLine && list.some(d => d.syncStatus !== 'SYNCED')) {
        syncAllPendingAgentDrafts(user.id).then(({ syncedCount }) => {
          if (!cancelled) {
            refreshLocalDrafts(user.id);
            if (syncedCount > 0) fetchAllProviderData(selectedPropertyId);
          }
        }).catch(() => {});
      }
    })();

    const onDraftChanged = (e: any) => {
      const changedAgentId = e?.detail?.agentId;
      if (!changedAgentId || changedAgentId === user.id) {
        refreshLocalDrafts(user.id);
      }
    };
    window.addEventListener('hostel_ease_wizard_draft_updated', onDraftChanged);
    return () => {
      cancelled = true;
      window.removeEventListener('hostel_ease_wizard_draft_updated', onDraftChanged);
    };
  }, [user?.id]);

  // Prune any local IndexedDB draft whose serverPropertyId has already been submitted & moved to publishedHostels
  useEffect(() => {
    if (!user?.id || publishedHostels.length === 0 || localDrafts.length === 0) return;
    const submittedIds = new Set(publishedHostels.map(p => p.id));
    const submittedClientDraftIds = new Set(
      publishedHostels.map((p: any) => p.clientDraftId).filter(Boolean)
    );
    const stale = localDrafts.filter(
      d => (d.serverPropertyId && submittedIds.has(d.serverPropertyId)) || submittedClientDraftIds.has(d.draftId)
    );
    if (stale.length > 0) {
      Promise.all(stale.map(d => deleteAgentDraft(user.id, d.draftId)))
        .then(() => refreshLocalDrafts(user.id))
        .catch(() => {});
    }
  }, [user?.id, properties.length, localDrafts.length]);

  // Merge and deduplicate per-agent IndexedDB drafts + server DRAFT records (never duplicates!)
  const draftHostels = (() => {
    const merged: any[] = [];
    const matchedServerIds = new Set<string>();
    const submittedIds = new Set(publishedHostels.map(p => p.id));
    const submittedClientDraftIds = new Set(
      publishedHostels.map((p: any) => p.clientDraftId).filter(Boolean)
    );

    for (const ld of localDrafts) {
      if ((ld.serverPropertyId && submittedIds.has(ld.serverPropertyId)) || submittedClientDraftIds.has(ld.draftId)) {
        continue;
      }
      const matchingServer = serverDraftHostels.find(
        (s: any) =>
          (ld.serverPropertyId && s.id === ld.serverPropertyId) ||
          (s.clientDraftId && s.clientDraftId === ld.draftId)
      );
      if (matchingServer) {
        matchedServerIds.add(matchingServer.id);
      }
      const pendingMediaCount =
        (ld.mediaItems || []).filter(m => m.uploadStatus === 'PRESERVED_LOCAL').length +
        (ld.fourKVideo?.uploadStatus === 'PRESERVED_LOCAL' ? 1 : 0);
      const unrecoverableMediaCount =
        (ld.mediaItems || []).filter(m => m.uploadStatus === 'UNRECOVERABLE').length +
        (ld.fourKVideo?.uploadStatus === 'UNRECOVERABLE' ? 1 : 0);
      const coverUrl =
        ld.mediaItems?.find(m => m.isCover && m.url)?.url ||
        ld.mediaItems?.find(m => m.url)?.url ||
        matchingServer?.coverImage ||
        'https://images.unsplash.com/photo-1555854877-bab0e564b8d5?auto=format&fit=crop&w=600&q=80';

      merged.push({
        id: matchingServer?.id || ld.serverPropertyId || ld.draftId,
        draftId: ld.draftId,
        serverPropertyId: matchingServer?.id || ld.serverPropertyId || null,
        isLocalIndexedDraft: true,
        syncStatus: matchingServer && ld.syncStatus === 'SYNCED' ? 'SYNCED' : ld.syncStatus,
        pendingMediaCount,
        unrecoverableMediaCount,
        title: ld.title?.trim() || matchingServer?.title || 'Untitled Hostel Draft',
        address: ld.address || ld.customLocationName || ld.closestStandingArea || matchingServer?.address || 'Location in progress',
        verificationStatus: 'DRAFT',
        completenessScore: ld.completenessScore ?? matchingServer?.completenessScore ?? 25,
        coverImage: coverUrl,
        rentAmount: Number(ld.pricing?.rentAmount || ld.rentAmount || matchingServer?.rentAmount || 0),
        priceSummary: { rentAmount: Number(ld.pricing?.rentAmount || ld.rentAmount || matchingServer?.rentAmount || 0) },
        createdAt: ld.updatedAt || ld.savedAt || matchingServer?.createdAt || new Date().toISOString(),
        savedStep: ld.currentStep || 1,
        localDraftRecord: ld,
        serverRecord: matchingServer || null
      });
    }

    for (const sd of serverDraftHostels) {
      if (matchedServerIds.has(sd.id)) continue;
      merged.push({
        ...sd,
        isLocalIndexedDraft: false,
        syncStatus: 'SYNCED',
        pendingMediaCount: 0,
        unrecoverableMediaCount: 0
      });
    }

    return merged;
  })();

  const handleManualSyncDraft = async (draftItem: any) => {
    if (!user?.id || !draftItem?.localDraftRecord) return;
    if (!navigator.onLine) {
      onShowToast("You're offline. Your changes are saved on this device.", 'info');
      return;
    }
    setSyncingDraftId(draftItem.draftId || draftItem.id);
    try {
      const res = await syncLocalDraftToServer(user.id, draftItem.localDraftRecord);
      await refreshLocalDrafts(user.id);
      if (res.synced) {
        fetchAllProviderData(selectedPropertyId);
        onShowToast('Draft saved.', 'success');
      } else {
        onShowToast('Your draft is saved locally and waiting to sync.', 'info');
      }
    } finally {
      setSyncingDraftId(null);
    }
  };

  const handleConfirmDeleteHostel = async () => {
    if (!hostelToDelete) return;
    setDeletingHostel(true);
    try {
      const localDraftId = (hostelToDelete as any).draftId;
      const serverPropId = (hostelToDelete as any).serverPropertyId || (!(hostelToDelete as any).isLocalIndexedDraft ? hostelToDelete.id : null);

      if (localDraftId && user?.id) {
        await deleteAgentDraft(user.id, localDraftId);
        safeStorage.removeItem(`hostel_ease_wizard_open_${user.id}`);
      }
      if (serverPropId) {
        try {
          await api.provider.deleteListing(serverPropId);
        } catch (err: any) {
          // If it only existed locally or was already removed on server, ignore 404
          if (err?.status !== 404 && !(hostelToDelete as any).isLocalIndexedDraft) {
            throw err;
          }
        }
        if (user?.id) {
          await deleteAgentDraftByServerPropertyId(user.id, serverPropId);
        }
      }
      onShowToast(hostelToDelete.verificationStatus === 'DRAFT' ? 'Hostel draft permanently deleted' : 'Hostel listing permanently deleted', 'success');
      setHostelToDelete(null);
      await refreshLocalDrafts(user?.id);
      fetchAllProviderData(selectedPropertyId);
    } catch (err: any) {
      console.error('Failed to delete hostel:', err);
      onShowToast(err.message || 'Failed to delete hostel listing', 'error');
    } finally {
      setDeletingHostel(false);
    }
  };

  const handleConfirmDeleteVideo = async () => {
    if (!videoToDelete) return;
    setDeletingVideo(true);
    try {
      await api.videos.delete(videoToDelete.id);
      onShowToast('4K video tour permanently deleted', 'success');
      setVideoToDelete(null);
      await fetchProviderVideos();
      fetchAllProviderData(selectedPropertyId);
    } catch (err: any) {
      console.error('Failed to delete 4K video:', err);
      onShowToast(err.message || 'Failed to delete video', 'error');
    } finally {
      setDeletingVideo(false);
    }
  };

  const resetProviderInMemoryState = () => {
    loadedTabs.current.clear();
    setDashboardData(DEFAULT_PROVIDER_DASHBOARD);
    setProperties([]);
    setInspections([]);
    setAgentMaintenanceTickets([]);
    setSelectedAgentTicket(null);
    setAgentTicketUpdates([]);
    setProviderVideos([]);
    setVideoStats({ total: 0, pending: 0, verified: 0, rejected: 0 });
    setConversations([]);
    setActiveConversationId(null);
    setActiveDetail(null);
    setPerformanceData(DEFAULT_PROVIDER_PERFORMANCE);
    setDocuments([]);
    setCalendarEvents([]);
    setTeamMembers([]);
    setAuditLogs([]);
    setSelectedRoomPropertyId('');
    setLocalDrafts([]);
    setEditingDraft(null);
    setEditingProperty(null);
  };

  useEffect(() => {
    resetProviderInMemoryState();
    if (!user?.id && !user?.email) return;
    fetchAllProviderData(selectedPropertyId);
    fetchProviderVideos();
    fetchAgentMaintenanceTickets();
    fetchConversations();
  }, [selectedPropertyId, user?.id, user?.email]);

  useEffect(() => {
    const handleLogout = () => {
      resetProviderInMemoryState();
      setSelectedPropertyId('all');
    };
    window.addEventListener('hostel_ease_user_logged_out', handleLogout);
    return () => window.removeEventListener('hostel_ease_user_logged_out', handleLogout);
  }, []);

  // Progressive On-Demand Lazy Tab Loading: Only fetch data for active tab when opened
  useEffect(() => {
    if (activeTab === 'maintenance' && !loadedTabs.current.has('maintenance')) {
      loadedTabs.current.add('maintenance');
      fetchAgentMaintenanceTickets();
    } else if (activeTab === 'performance' && !loadedTabs.current.has(`perf_${selectedPropertyId}`)) {
      loadedTabs.current.add(`perf_${selectedPropertyId}`);
      api.provider.getPerformance(selectedPropertyId).then(res => {
        setPerformanceData(res || DEFAULT_PROVIDER_PERFORMANCE);
      }).catch(() => {});
    } else if (activeTab === 'availability' && !loadedTabs.current.has(`avail_${selectedPropertyId}`)) {
      loadedTabs.current.add(`avail_${selectedPropertyId}`);
      api.provider.getCalendar(selectedPropertyId).then(res => {
        setCalendarEvents(res?.events || []);
      }).catch(() => {});
      api.provider.getInspectionSchedules().then(res => {
        setInspectionSchedules(res?.schedules || []);
      }).catch(() => {});
    } else if (activeTab === 'messages' && !loadedTabs.current.has('messages')) {
      loadedTabs.current.add('messages');
      api.messages.getConversations({ scope: 'provider' }).then(res => {
        const convList = filterOwnAgentConversations(res?.conversations || []);
        setConversations(convList);
        if (convList.length > 0 && !activeConversationId) {
          setActiveConversationId(convList[0].id);
          loadConversationDetail(convList[0].id);
        }
      }).catch(() => {});
    } else if (activeTab === 'profile_team' && !loadedTabs.current.has('profile_team')) {
      loadedTabs.current.add('profile_team');
      Promise.allSettled([
        api.provider.getTeam().then(res => setTeamMembers(res?.team || [])),
        api.provider.getAuditLogs().then(res => setAuditLogs(res?.logs || [])),
        api.provider.getQuickReplies().then(res => setQuickReplies(res?.quickReplies || [])),
        api.verification.getMyDocuments().then(res => setDocuments(res?.documents || []))
      ]);
    }
  }, [activeTab, selectedPropertyId]);

  // Real-time listener & cross-device polling for incoming student messages, bookings, inspections & notifications
  useEffect(() => {
    const handleNotificationUpdate = () => {
      if (!user?.id) return;
      api.messages.getConversations({ scope: 'provider' }).then(res => {
        const list = filterOwnAgentConversations(res?.conversations || []);
        setConversations(list);
        list.forEach(c => {
          if (c.unreadCount > 0 && c.lastMessageText && c.studentId !== user?.id) {
            playMessageNotificationSound(`conv-agent-notif-${c.id}-${c.lastMessageAt}`, c.studentId, user?.id, c.lastMessageAt);
          }
        });
      }).catch(() => {});

      if (activeConversationId) {
        api.messages.getConversation(activeConversationId).then(res => {
          if (res) {
            setActiveDetail(prev => {
              if (!prev) return res;
              const prevMsgs = prev.messages || [];
              const newMsgs = res.messages || [];
              const msgsChanged = prevMsgs.length !== newMsgs.length ||
                (newMsgs.length > 0 && prevMsgs.length > 0 && newMsgs[newMsgs.length - 1].id !== prevMsgs[prevMsgs.length - 1].id) ||
                newMsgs.some((m, i) => m.isRead !== prevMsgs[i]?.isRead);
              const presenceChanged = prev.conversation.student?.isOnline !== res.conversation.student?.isOnline;

              if (newMsgs.length > prevMsgs.length) {
                const newestMsg = newMsgs[newMsgs.length - 1];
                if (newestMsg && newestMsg.senderId !== user?.id) {
                  playMessageNotificationSound(newestMsg.id, newestMsg.senderId, user?.id, newestMsg.createdAt);
                }
              }

              if (msgsChanged || presenceChanged) {
                return res;
              }
              return prev;
            });

            const hasUnreadFromStudent = res.messages?.some((m: MessageItem) => !m.isRead && m.senderRole === 'STUDENT');
            if (hasUnreadFromStudent) {
              api.messages.markAsRead(activeConversationId).then(() => {
                window.dispatchEvent(new CustomEvent('hostel_ease_notification_updated'));
                window.dispatchEvent(new CustomEvent('hostel_ease_conversations_updated'));
              }).catch(() => {});
            }
          }
        }).catch(() => {});
      }
    };

    const handlePropsUpdate = () => {
      fetchAllProviderData(selectedPropertyId);
    };

    const handleTabChange = (e: any) => {
      if (e.detail) {
        let tab = typeof e.detail === 'string' ? e.detail : e.detail.tab;
        const convId = typeof e.detail === 'object' ? e.detail.conversationId : undefined;
        const inspId = typeof e.detail === 'object' ? (e.detail.inspectionId || null) : null;
        const ticketId = typeof e.detail === 'object' ? (e.detail.ticketId || null) : null;
        if (inspId) {
          setTargetInspectionId(inspId);
        }
        if (ticketId) {
          setTargetMaintenanceTicketId(ticketId);
        }
        if (tab === 'movein') tab = 'move_ins';
        if (tab === 'finance') tab = 'financials';
        if (tab === 'documents') tab = 'profile_team';
        if (tab === 'maintenance') tab = 'maintenance';
        if (tab === 'wizard') setEditingProperty(null);
        setActiveTab(tab);
        if (tab === 'messages') {
          fetchConversations(convId);
        }
        if (tab === 'maintenance') {
          fetchAgentMaintenanceTickets();
        }
      }
    };

    // Cross-device synchronization interval (every 3 seconds when document is visible)
    const pollTimer = setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
        handleNotificationUpdate();
      }
    }, 3000);

    window.addEventListener('hostel_ease_notification_updated', handleNotificationUpdate);
    window.addEventListener('hostel_ease_conversations_updated', handleNotificationUpdate);
    window.addEventListener('hostel_ease_refresh_messages', handleNotificationUpdate);
    window.addEventListener('hostel_ease_bookings_updated', handlePropsUpdate);
    window.addEventListener('hostel_ease_inspections_updated', handlePropsUpdate);
    window.addEventListener('hostel_ease_properties_updated', handlePropsUpdate);
    window.addEventListener('hostel_ease_maintenance_updated', fetchAgentMaintenanceTickets);
    window.addEventListener('hostel_ease_provider_tab', handleTabChange);
    return () => {
      clearInterval(pollTimer);
      window.removeEventListener('hostel_ease_notification_updated', handleNotificationUpdate);
      window.removeEventListener('hostel_ease_conversations_updated', handleNotificationUpdate);
      window.removeEventListener('hostel_ease_refresh_messages', handleNotificationUpdate);
      window.removeEventListener('hostel_ease_bookings_updated', handlePropsUpdate);
      window.removeEventListener('hostel_ease_inspections_updated', handlePropsUpdate);
      window.removeEventListener('hostel_ease_properties_updated', handlePropsUpdate);
      window.removeEventListener('hostel_ease_maintenance_updated', fetchAgentMaintenanceTickets);
      window.removeEventListener('hostel_ease_provider_tab', handleTabChange);
    };
  }, [activeConversationId, selectedPropertyId]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [activeDetail?.messages]);

  // Fetch rooms when room property changes
  useEffect(() => {
    if (selectedRoomPropertyId) {
      api.provider.getRooms(selectedRoomPropertyId)
        .then(res => setPropertyRooms(res.rooms || []))
        .catch(err => console.error('Failed to load rooms', err));
    }
  }, [selectedRoomPropertyId]);

  // Handle Availability Toggle
  const handleUpdateAvailability = async (propertyId: string, newStatus: string) => {
    try {
      await api.provider.updateAvailability(propertyId, newStatus);
      setProperties(prev => prev.map(p => p.id === propertyId ? { ...p, availabilityStatus: newStatus } : p));
      onShowToast(`Availability status updated to ${newStatus}`, 'success');
      fetchAllProviderData(selectedPropertyId);
    } catch (err: any) {
      onShowToast(err.message || 'Failed to update availability', 'error');
    }
  };

  // Bedspace Toggle
  const handleToggleBedspace = async (roomId: string, bedId: string, currentStatus: string) => {
    const nextStatus = currentStatus === 'AVAILABLE' ? 'OCCUPIED' : 'AVAILABLE';
    try {
      await api.provider.updateBedspace(roomId, bedId, nextStatus, nextStatus === 'OCCUPIED');
      onShowToast(`Bedspace marked as ${nextStatus}`, 'success');
      // Refresh room list
      const res = await api.provider.getRooms(selectedRoomPropertyId);
      setPropertyRooms(res.rooms || []);
      fetchAllProviderData(selectedPropertyId);
    } catch (err: any) {
      onShowToast(err.message || 'Failed to update bedspace', 'error');
    }
  };

  // Add Room Submit
  const handleAddRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedRoomPropertyId) return;

    try {
      await api.provider.addRoom(selectedRoomPropertyId, newRoomData);
      onShowToast('Room and bedspaces added successfully!', 'success');
      setAddRoomModalOpen(false);
      setNewRoomData({
        roomName: '',
        roomType: 'SINGLE_ROOM',
        maxOccupants: 1,
        quantityTotal: 1,
        isEnsuite: true,
        isFurnished: false
      });
      const res = await api.provider.getRooms(selectedRoomPropertyId);
      setPropertyRooms(res.rooms || []);
      fetchAllProviderData(selectedPropertyId);
    } catch (err: any) {
      onShowToast(err.message || 'Failed to add room', 'error');
    }
  };

  // Delete Room
  const handleDeleteRoom = async (roomId: string) => {
    if (!confirm('Are you sure you want to delete this room? This cannot be undone.')) return;
    try {
      await api.provider.deleteRoom(roomId);
      onShowToast('Room deleted', 'info');
      const res = await api.provider.getRooms(selectedRoomPropertyId);
      setPropertyRooms(res.rooms || []);
      fetchAllProviderData(selectedPropertyId);
    } catch (err: any) {
      onShowToast(err.message || 'Failed to delete room', 'error');
    }
  };

  // Price History Modal
  const handleViewPriceHistory = async (prop: any) => {
    try {
      setHistoryPropertyTitle(prop.title);
      const res = await api.provider.getPriceHistory(prop.id);
      setSelectedPropertyPriceHistory(res.priceHistory || []);
    } catch (err: any) {
      onShowToast(err.message || 'Failed to load price history', 'error');
    }
  };

  // Inspection Schedule Toggle
  const handleToggleScheduleDay = async (dayOfWeek: string, currentAvail: boolean) => {
    const updated = inspectionSchedules.map(s => s.dayOfWeek === dayOfWeek ? { ...s, isAvailable: !currentAvail } : s);
    setInspectionSchedules(updated);
    try {
      await api.provider.updateInspectionSchedules(updated);
      onShowToast('Inspection schedule updated', 'success');
    } catch (err: any) {
      onShowToast(err.message || 'Failed to save schedule', 'error');
    }
  };

  // Create Quick Reply
  const handleCreateQuickReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newQRTitle || !newQRText) return;

    try {
      await api.provider.createQuickReply({ title: newQRTitle, messageText: newQRText, category: newQRCategory });
      onShowToast('Quick reply template created!', 'success');
      setNewQuickReplyModal(false);
      setNewQRTitle('');
      setNewQRText('');
      const res = await api.provider.getQuickReplies();
      setQuickReplies(res.quickReplies || []);
    } catch (err: any) {
      onShowToast(err.message || 'Failed to create quick reply', 'error');
    }
  };

  // Delete Quick Reply
  const handleDeleteQuickReply = async (id: string) => {
    try {
      await api.provider.deleteQuickReply(id);
      setQuickReplies(prev => prev.filter(q => q.id !== id));
      onShowToast('Quick reply deleted', 'info');
    } catch (err: any) {
      onShowToast(err.message || 'Failed to delete quick reply', 'error');
    }
  };

  // Add Team Member
  const handleAddTeamMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!teamEmail) return;

    try {
      await api.provider.addTeamMember({ email: teamEmail, role: teamRole });
      onShowToast('Team member added successfully!', 'success');
      setAddTeamModal(false);
      setTeamEmail('');
      const res = await api.provider.getTeam();
      setTeamMembers(res.team || []);
    } catch (err: any) {
      onShowToast(err.message || 'Failed to add team member', 'error');
    }
  };

  // Remove Team Member
  const handleRemoveTeamMember = async (id: string) => {
    if (!confirm('Remove this team member from your accommodation management?')) return;
    try {
      await api.provider.removeTeamMember(id);
      setTeamMembers(prev => prev.filter(t => t.id !== id));
      onShowToast('Team member removed', 'info');
    } catch (err: any) {
      onShowToast(err.message || 'Failed to remove team member', 'error');
    }
  };

  // Document Upload
  const handleDocumentUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setIsUploadingDoc(true);
    try {
      const formData = new FormData();
      formData.append('document', file);
      formData.append('documentType', selectedDocType);

      await api.verification.uploadDocument(formData);
      onShowToast('Verification document uploaded securely for admin review!', 'success');
      fetchAllProviderData(selectedPropertyId);
    } catch (err: any) {
      onShowToast(err.message || 'Failed to upload document', 'error');
    } finally {
      setIsUploadingDoc(false);
      if (docInputRef.current) docInputRef.current.value = '';
    }
  };

  // Report Review Submit
  const handleReportReviewSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reportReviewModal) return;

    try {
      await api.provider.reportReview(reportReviewModal.id, { reason: reportReason, description: reportDescription });
      onShowToast('Review reported to admin moderation team', 'success');
      setReportReviewModal(null);
      setReportDescription('');
    } catch (err: any) {
      onShowToast(err.message || 'Failed to report review', 'error');
    }
  };

  // AI Assistant Ask
  const handleAskAI = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!aiPrompt.trim()) return;

    const userText = aiPrompt.trim();
    setAiMessages(prev => [...prev, { sender: 'USER', text: userText }]);
    setAiPrompt('');
    setAiLoading(true);

    try {
      const res = await api.provider.askAI(userText, selectedPropertyId !== 'all' ? selectedPropertyId : undefined);
      setAiMessages(prev => [...prev, { sender: 'AI', text: res.response, structuredData: res.structuredData }]);
    } catch (err: any) {
      setAiMessages(prev => [...prev, { sender: 'AI', text: `Sorry, I could not process your request: ${err.message}` }]);
    } finally {
      setAiLoading(false);
    }
  };

  const stats = {
    totalCapacity: properties.reduce((sum, p) => sum + (Number(p?.totalRooms) || (p?.rooms?.length || 1)), 0),
    availableSpaces: properties.reduce((sum, p) => sum + (Number(p?.availableRooms ?? p?.totalRooms) || 1), 0),
    occupiedSpaces: Math.max(0, properties.reduce((sum, p) => sum + (Number(p?.totalRooms) || 1), 0) - properties.reduce((sum, p) => sum + (Number(p?.availableRooms ?? p?.totalRooms) || 1), 0)),
    reservedSpaces: dashboardData?.stats?.reservedSpaces || 0,
    pendingBookings: dashboardData?.stats?.pendingBookings || 0,
    confirmedBookings: dashboardData?.stats?.confirmedBookings || 0,
    upcomingInspections: dashboardData?.stats?.upcomingInspections || 0,
    pendingInspections: dashboardData?.stats?.pendingInspections || 0,
    totalRevenue: properties.reduce((sum, p) => sum + (p?.priceSummary?.rentAmount || p?.pricing?.rentAmount || p?.rentAmount || 0), 0),
    verificationStatus: (user as any)?.accountStatus === 'ACTIVE' ? 'APPROVED' : (dashboardData?.stats?.verificationStatus || 'APPROVED'),
    unreadMessages: conversations.reduce((sum, c) => sum + (c.unreadCount || 0), 0) || (dashboardData?.stats?.unreadMessages || 0),
    ...dashboardData?.stats
  };

  return (
    <div className="min-h-screen bg-white pb-20">
      
      {/* 1. TOP COMMAND BAR & PROPERTY SWITCHER */}
      <header className="bg-white dark:bg-slate-900 border-b border-gray-200 dark:border-slate-800 static sm:sticky sm:top-16 z-30 shadow-xs">
        {/* Mobile Command Bar (< sm) */}
        <div className="sm:hidden px-3.5 py-2.5 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <div className="p-2 bg-emerald-800 text-white rounded-xl shadow-xs shrink-0">
                <Building2 className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="text-xs font-black text-gray-900 dark:text-white leading-none truncate">Agent Workspace</span>
                  <span className={`text-[9px] font-bold px-1.5 py-0.5 rounded-full border shrink-0 ${
                    stats?.verificationStatus === 'APPROVED' 
                      ? 'bg-emerald-100 text-emerald-800 border-emerald-200 dark:bg-emerald-950 dark:text-emerald-300' 
                      : 'bg-amber-100 text-amber-800 border-amber-200 dark:bg-amber-950 dark:text-amber-300'
                  }`}>
                    {stats?.verificationStatus === 'APPROVED' ? 'Verified' : 'Pending'}
                  </span>
                </div>
              </div>
            </div>

            {/* Quick Actions Header Bar (Mobile) */}
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                onClick={() => {
                  setEditingProperty(null);
                  setEditingDraft(null);
                  setActiveTab('wizard');
                }}
                className="px-2.5 py-1.5 bg-emerald-700 hover:bg-emerald-800 text-white text-[11px] font-bold rounded-xl shadow-xs flex items-center gap-1 transition-all cursor-pointer"
              >
                <PlusCircle className="w-3.5 h-3.5" />
                <span>+ Add</span>
              </button>

              <button
                onClick={() => setActiveTab('rooms')}
                className={`p-1.5 rounded-xl border transition-all cursor-pointer ${
                  activeTab === 'rooms'
                    ? 'bg-emerald-100 text-emerald-800 border-emerald-300 dark:bg-emerald-950 dark:text-emerald-300'
                    : 'bg-gray-100 hover:bg-gray-200 dark:bg-slate-800 text-gray-700 dark:text-slate-300 border-transparent'
                }`}
                title="Spaces & Rooms"
              >
                <Layers className="w-4 h-4" />
              </button>

              <button
                onClick={() => setActiveTab('messages')}
                className={`p-1.5 rounded-xl border transition-all relative cursor-pointer ${
                  activeTab === 'messages'
                    ? 'bg-emerald-100 text-emerald-800 border-emerald-300 dark:bg-emerald-950 dark:text-emerald-300'
                    : 'bg-gray-100 hover:bg-gray-200 dark:bg-slate-800 text-gray-700 dark:text-slate-300 border-transparent'
                }`}
                title="Student Inquiries"
              >
                <MessageSquare className="w-4 h-4" />
                {conversations.some(c => (c.unreadCount || 0) > 0) && (
                  <span className="absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full bg-rose-500 animate-pulse" />
                )}
              </button>

              <button
                onClick={() => setAiDrawerOpen(true)}
                className="p-1.5 bg-gradient-to-r from-emerald-600 to-teal-700 hover:from-emerald-700 hover:to-teal-800 text-white rounded-xl shadow-xs transition-all cursor-pointer"
                title="Ask Agent AI"
              >
                <Sparkles className="w-4 h-4 text-amber-300 animate-spin-slow" />
              </button>
            </div>
          </div>

          {/* Full-width Property Switcher Bar on mobile */}
          <div className="flex items-center gap-2 bg-slate-50 dark:bg-slate-800/80 px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700">
            <span className="text-[11px] font-bold text-gray-500 dark:text-slate-400 shrink-0">Property:</span>
            <select
              value={selectedPropertyId}
              onChange={e => setSelectedPropertyId(e.target.value)}
              className="w-full text-xs font-bold text-emerald-950 dark:text-emerald-300 bg-transparent border-none focus:outline-none cursor-pointer truncate"
            >
              <option value="all">🏢 All Registered Hostels ({properties.length})</option>
              {properties.map(p => (
                <option key={p.id} value={p.id}>
                  📍 {p.title} ({p.availabilityStatus})
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Desktop Command Bar (sm+) */}
        <div className="hidden sm:flex max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-3 flex-wrap items-center justify-between gap-4">
          
          {/* Brand & Property Switcher */}
          <div className="flex items-center gap-3 min-w-0 max-w-full">
            <div className="p-2.5 bg-emerald-800 text-white rounded-xl shadow-xs shrink-0">
              <Building2 className="w-6 h-6" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-base sm:text-lg font-black text-gray-900 dark:text-white leading-tight whitespace-nowrap shrink-0">
                  Hostel <span className="text-emerald-700">Ease</span>
                </span>
                <span className="text-[10px] sm:text-[11px] font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 border border-slate-200 shrink-0">
                  Agent Portal
                </span>
                <span className="text-[10px] sm:text-[11px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200 shrink-0">
                  {stats?.verificationStatus === 'APPROVED' ? 'Verified Agent' : 'Verification Pending'}
                </span>
              </div>

              {/* Property Switcher Dropdown */}
              <div className="flex items-center gap-1.5 mt-0.5 min-w-0">
                <span className="text-xs font-semibold text-gray-500 shrink-0">Property:</span>
                <select
                  value={selectedPropertyId}
                  onChange={e => setSelectedPropertyId(e.target.value)}
                  className="text-xs font-bold text-emerald-900 bg-emerald-50 border border-emerald-200 rounded-lg px-2.5 py-1 focus:ring-2 focus:ring-emerald-500 cursor-pointer max-w-[180px] sm:max-w-xs truncate"
                >
                  <option value="all">🏢 All Registered Hostels ({properties.length})</option>
                  {properties.map(p => (
                    <option key={p.id} value={p.id}>
                      📍 {p.title} ({p.availabilityStatus})
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          {/* Quick Actions Header Bar (Desktop & Mobile) */}
          <div className="flex items-center gap-2 max-w-full overflow-x-auto scrollbar-none py-1">
            <button
              onClick={() => {
                setEditingProperty(null);
                setEditingDraft(null);
                setActiveTab('wizard');
              }}
              className="shrink-0 whitespace-nowrap px-3.5 py-2 bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold rounded-xl shadow-sm transition-all flex items-center gap-1.5 cursor-pointer"
            >
              <PlusCircle className="w-4 h-4" />
              + Add Hostel
            </button>

            <button
              onClick={() => setActiveTab('rooms')}
              className="shrink-0 whitespace-nowrap px-3 py-2 bg-gray-100 hover:bg-gray-200 text-gray-700 text-xs font-semibold rounded-xl transition-all flex items-center gap-1.5 cursor-pointer"
            >
              <Layers className="w-4 h-4 text-gray-500" />
              Spaces & Rooms
            </button>

            <button
              onClick={() => setActiveTab('messages')}
              className="shrink-0 whitespace-nowrap px-3 py-2 bg-gray-100 hover:bg-gray-200 text-gray-700 text-xs font-semibold rounded-xl transition-all relative flex items-center gap-1.5 cursor-pointer"
            >
              <MessageSquare className="w-4 h-4 text-gray-500" />
              <span>Inquiries</span>
              {conversations.some(c => (c.unreadCount || 0) > 0) && (
                <span className="w-2 h-2 rounded-full bg-rose-500 animate-pulse" />
              )}
            </button>

            <button
              onClick={() => setAiDrawerOpen(true)}
              className="shrink-0 whitespace-nowrap px-3.5 py-2 bg-gradient-to-r from-emerald-600 to-teal-700 hover:from-emerald-700 hover:to-teal-800 text-white text-xs font-bold rounded-xl shadow-sm transition-all flex items-center gap-1.5 cursor-pointer"
            >
              <Sparkles className="w-4 h-4 text-amber-300 animate-spin-slow" />
              AI Assistant
            </button>
          </div>

        </div>
      </header>

      {/* MOBILE AGENT HORIZONTAL SUB-NAV BAR (Instant access to all features on phones) */}
      <div className="lg:hidden bg-white/95 dark:bg-slate-900/95 backdrop-blur border-b border-gray-200 dark:border-slate-800 px-3 py-2 overflow-x-auto scrollbar-none shadow-xs flex items-center gap-1.5">
        {[
          { id: 'dashboard', label: 'Overview', icon: Building2 },
          { id: 'listings', label: `My Hostels (${publishedHostels.length})`, icon: Building2 },
          ...(draftHostels.length > 0 || activeTab === 'drafts'
            ? [{ id: 'drafts', label: `My Hostel Drafts (${draftHostels.length})`, icon: FileText }]
            : []),
          { id: 'videos', label: `4K Videos (${videoStats.total})`, icon: Video },
          { id: 'wizard', label: '+ Add Hostel', icon: PlusCircle, highlight: true },
          { id: 'ai', label: 'Ask AI Bot', icon: Sparkles, highlight: true },
          { id: 'rooms', label: 'Rooms & Bedspaces', icon: Layers },
          { id: 'availability', label: 'Availability', icon: CalendarIcon },
          { id: 'bookings', label: 'Bookings', icon: Receipt },
          { id: 'inspections', label: 'Inspections', icon: Clock },
          { id: 'move_ins', label: 'Move-In', icon: KeyRound },
          { id: 'maintenance', label: `Maintenance (${agentMaintenanceTickets.filter(t => t.status !== 'RESOLVED' && t.status !== 'CLOSED').length})`, icon: Wrench },
          { id: 'messages', label: 'Chat', icon: MessageSquare },
          { id: 'financials', label: 'Payouts', icon: DollarSign },
          { id: 'performance', label: 'Performance', icon: TrendingUp },
          { id: 'profile_team', label: 'Verification & Team', icon: ShieldCheck }
        ].map(tab => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => {
                if (tab.id === 'ai') {
                  setAiDrawerOpen(true);
                  return;
                }
                if (tab.id === 'wizard') {
                  setEditingProperty(null);
                  setEditingDraft(null);
                }
                setActiveTab(tab.id as any);
              }}
              className={`shrink-0 px-3 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                tab.highlight
                  ? 'bg-emerald-600 text-white shadow-xs'
                  : isActive
                  ? 'bg-emerald-800 text-white shadow-xs'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-emerald-50 border border-slate-200 dark:border-slate-700'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* MAIN CONTAINER WITH LEFT-HAND SIDEBAR */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 flex flex-col lg:flex-row gap-6 items-start">
        
        {/* LEFT-HAND SIDEBAR NAVIGATION (Desktop Only - Clean & Uncluttered) */}
        <aside className="hidden lg:block lg:w-64 shrink-0 bg-white border border-gray-200 rounded-3xl p-4 shadow-xs lg:sticky lg:top-36 space-y-5">
          
          {/* Group 1: Operations & Listings */}
          <div>
            <p className="px-3 text-[10px] font-black tracking-wider text-gray-400 uppercase mb-2">
              Hostel Operations
            </p>
            <button
              onClick={() => setAiDrawerOpen(true)}
              className="w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-xs font-bold transition-all bg-emerald-50 text-emerald-800 hover:bg-emerald-100 border border-emerald-200/60 mb-2 cursor-pointer group"
            >
              <div className="flex items-center gap-2.5">
                <Sparkles className="w-4 h-4 text-emerald-600 group-hover:scale-110 transition-transform" />
                <span>Ask Agent AI</span>
              </div>
              <span className="text-[10px] bg-emerald-600 text-white px-1.5 py-0.2 rounded-full font-black">
                PRO
              </span>
            </button>
            <div className="space-y-1">
              {[
                { id: 'dashboard', label: 'Overview', icon: Building2 },
                { id: 'messages', label: 'Student Inquiries', count: conversations.reduce((sum, c) => sum + (c.unreadCount || 0), 0) || stats?.unreadMessages || 0, badgeColor: 'bg-rose-600 text-white', icon: Send },
                { id: 'listings', label: 'My Hostels', count: publishedHostels.length, icon: Building2 },
                ...(draftHostels.length > 0 || activeTab === 'drafts'
                  ? [{ id: 'drafts', label: 'My Hostel Drafts', count: draftHostels.length, badgeColor: 'bg-amber-500 text-white', icon: FileText }]
                  : []),
                { id: 'videos', label: '4K Videos', count: videoStats.total, badgeColor: videoStats.pending > 0 ? 'bg-amber-500 text-white' : undefined, icon: Video },
                { id: 'rooms', label: 'Rooms & Bedspaces', count: stats?.totalCapacity, icon: Layers },
                { id: 'availability', label: 'Availability & Calendar', icon: CalendarIcon }
              ].map(tab => {
                const Icon = tab.icon;
                const isActive = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    onClick={() => setActiveTab(tab.id as any)}
                    className={`w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-xs font-bold transition-all ${
                      isActive
                        ? 'bg-emerald-800 text-white shadow-sm'
                        : 'text-gray-600 hover:text-gray-900 hover:bg-gray-100'
                    }`}
                  >
                    <div className="flex items-center gap-2.5">
                      <Icon className={`w-4 h-4 ${isActive ? 'text-white' : 'text-gray-400'}`} />
                      <span>{tab.label}</span>
                    </div>
                    {tab.count !== undefined && tab.count > 0 && (
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-black ${
                        isActive ? 'bg-white/20 text-white' : (tab as any).badgeColor || 'bg-gray-100 text-gray-700'
                      }`}>
                        {tab.count}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Group 2: Tenants & Move-In */}
          <div className="border-t border-gray-100 pt-4">
            <p className="px-3 text-[10px] font-black tracking-wider text-gray-400 uppercase mb-2">
              Tenants & Move-In
            </p>
            <div className="space-y-1">
              {[
                { id: 'bookings', label: 'Bookings', count: stats?.pendingBookings, badgeColor: 'bg-red-500 text-white', icon: FileText },
                { id: 'move_ins', label: 'Move-In & Key Delivery', count: 0, badgeColor: 'bg-amber-500 text-white', icon: KeyRound },
                { id: 'maintenance', label: 'Maintenance Issues', count: agentMaintenanceTickets.filter(t => t.status !== 'RESOLVED' && t.status !== 'CLOSED').length, badgeColor: 'bg-rose-500 text-white', icon: Wrench },
                { id: 'inspections', label: 'Inspections & Slots', count: stats?.pendingInspections, badgeColor: 'bg-blue-500 text-white', icon: Clock }
              ].map(tab => {
                const Icon = tab.icon;
                const isActive = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    onClick={() => setActiveTab(tab.id as any)}
                    className={`w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-xs font-bold transition-all ${
                      isActive
                        ? 'bg-emerald-800 text-white shadow-sm'
                        : 'text-gray-600 hover:text-gray-900 hover:bg-gray-100'
                    }`}
                  >
                    <div className="flex items-center gap-2.5">
                      <Icon className={`w-4 h-4 ${isActive ? 'text-white' : 'text-gray-400'}`} />
                      <span>{tab.label}</span>
                    </div>
                    {tab.count !== undefined && tab.count > 0 && (
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-black ${
                        isActive ? 'bg-white/20 text-white' : tab.badgeColor || 'bg-gray-100 text-gray-700'
                      }`}>
                        {tab.count}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Group 3: Financials & Growth */}
          <div className="border-t border-gray-100 pt-4">
            <p className="px-3 text-[10px] font-black tracking-wider text-gray-400 uppercase mb-2">
              Financials & Growth
            </p>
            <div className="space-y-1">
              {[
                { id: 'financials', label: 'Revenue & Payments', icon: DollarSign },
                { id: 'performance', label: 'Performance & Funnel', icon: TrendingUp },
                { id: 'profile_team', label: 'Profile & Team Access', icon: Users }
              ].map(tab => {
                const Icon = tab.icon;
                const isActive = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    onClick={() => setActiveTab(tab.id as any)}
                    className={`w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-xs font-bold transition-all ${
                      isActive
                        ? 'bg-emerald-800 text-white shadow-sm'
                        : 'text-gray-600 hover:text-gray-900 hover:bg-gray-100'
                    }`}
                  >
                    <div className="flex items-center gap-2.5">
                      <Icon className={`w-4 h-4 ${isActive ? 'text-white' : 'text-gray-400'}`} />
                      <span>{tab.label}</span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Quick Perspective Switcher Widget */}
          <div className="border-t border-gray-100 pt-4">
            <p className="px-3 text-[10px] font-black tracking-wider text-gray-400 uppercase mb-2 flex items-center justify-between">
              <span>Switch Perspective</span>
              <span className="text-[9px] bg-amber-100 text-amber-900 font-bold px-1.5 py-0.2 rounded">Demo</span>
            </p>
            <div className="grid grid-cols-2 gap-1.5 px-1">
              <button
                onClick={() => loginDemo('STUDENT')}
                className="p-2 text-center rounded-xl bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-900 text-[11px] font-black transition-colors flex items-center justify-center gap-1.5"
              >
                <GraduationCap className="w-3.5 h-3.5 text-emerald-700" />
                <span>Student</span>
              </button>
              <button
                onClick={() => loginDemo('ADMIN')}
                className="p-2 text-center rounded-xl bg-purple-50 hover:bg-purple-100 border border-purple-200 text-purple-900 text-[11px] font-black transition-colors flex items-center justify-center gap-1.5"
              >
                <ShieldCheck className="w-3.5 h-3.5 text-purple-700" />
                <span>Admin</span>
              </button>
            </div>
          </div>

        </aside>

        {/* RIGHT-HAND MAIN CONTENT */}
        <main className="flex-1 min-w-0 w-full">

        {/* TAB 1: OVERVIEW DASHBOARD */}
        {activeTab === 'dashboard' && (
          <div className="space-y-6">
            
            {/* KPI Metrics Cards Grid */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 sm:gap-4">
              <ScrollReveal animation="fade-up" staggerIndex={0} staggerIntervalMs={60} className="h-full">
                <div className="bg-white dark:bg-slate-800 p-3.5 sm:p-5 rounded-2xl border border-gray-200 dark:border-slate-700 shadow-xs h-full">
                  <div className="flex items-center justify-between text-gray-500 dark:text-slate-400 mb-1.5 sm:mb-2">
                    <span className="text-[10px] sm:text-xs font-bold uppercase tracking-wider truncate">Available Spaces</span>
                    <div className="p-1.5 sm:p-2 bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-400 rounded-xl shrink-0">
                      <Layers className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                    </div>
                  </div>
                  <div className="text-xl sm:text-2xl font-black text-emerald-800 dark:text-emerald-300">
                    {stats?.availableSpaces || 0}
                    <span className="text-[10px] sm:text-xs font-semibold text-gray-400 dark:text-slate-500 ml-1">
                      / {stats?.totalCapacity || 0}
                    </span>
                  </div>
                  <p className="text-[10px] sm:text-[11px] text-gray-500 dark:text-slate-400 mt-1 leading-tight">
                    {stats?.occupiedSpaces || 0} occupied • {stats?.reservedSpaces || 0} reserved
                  </p>
                </div>
              </ScrollReveal>

              <ScrollReveal animation="fade-up" staggerIndex={1} staggerIntervalMs={60} className="h-full">
                <div className="bg-white dark:bg-slate-800 p-3.5 sm:p-5 rounded-2xl border border-gray-200 dark:border-slate-700 shadow-xs h-full">
                  <div className="flex items-center justify-between text-gray-500 dark:text-slate-400 mb-1.5 sm:mb-2">
                    <span className="text-[10px] sm:text-xs font-bold uppercase tracking-wider truncate">Bookings</span>
                    <div className="p-1.5 sm:p-2 bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-400 rounded-xl shrink-0">
                      <FileText className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                    </div>
                  </div>
                  <div className="text-xl sm:text-2xl font-black text-amber-700 dark:text-amber-400">
                    {stats?.pendingBookings || 0}
                  </div>
                  <p className="text-[10px] sm:text-[11px] text-gray-500 dark:text-slate-400 mt-1 leading-tight">
                    {stats?.confirmedBookings || 0} confirmed
                  </p>
                </div>
              </ScrollReveal>

              <ScrollReveal animation="fade-up" staggerIndex={2} staggerIntervalMs={60} className="h-full">
                <div className="bg-white dark:bg-slate-800 p-3.5 sm:p-5 rounded-2xl border border-gray-200 dark:border-slate-700 shadow-xs h-full">
                  <div className="flex items-center justify-between text-gray-500 dark:text-slate-400 mb-1.5 sm:mb-2">
                    <span className="text-[10px] sm:text-xs font-bold uppercase tracking-wider truncate">Inspections</span>
                    <div className="p-1.5 sm:p-2 bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-400 rounded-xl shrink-0">
                      <Clock className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                    </div>
                  </div>
                  <div className="text-xl sm:text-2xl font-black text-blue-800 dark:text-blue-400">
                    {stats?.upcomingInspections || 0}
                  </div>
                  <p className="text-[10px] sm:text-[11px] text-gray-500 dark:text-slate-400 mt-1 leading-tight">
                    {stats?.pendingInspections || 0} pending response
                  </p>
                </div>
              </ScrollReveal>

              <ScrollReveal animation="fade-up" staggerIndex={3} staggerIntervalMs={60} className="h-full">
                <div className="bg-white dark:bg-slate-800 p-3.5 sm:p-5 rounded-2xl border border-gray-200 dark:border-slate-700 shadow-xs h-full">
                  <div className="flex items-center justify-between text-gray-500 dark:text-slate-400 mb-1.5 sm:mb-2">
                    <span className="text-[10px] sm:text-xs font-bold uppercase tracking-wider truncate">Revenue</span>
                    <div className="p-1.5 sm:p-2 bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-400 rounded-xl shrink-0">
                      <DollarSign className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                    </div>
                  </div>
                  <div className="text-xl sm:text-2xl font-black text-gray-900 dark:text-white truncate">
                    {formatNaira(stats?.totalRevenue || 0)}
                  </div>
                  <p className="text-[10px] sm:text-[11px] text-emerald-600 dark:text-emerald-400 font-semibold mt-1 leading-tight">
                    Verified payouts
                  </p>
                </div>
              </ScrollReveal>

            </div>

            {/* Urgent Action Required Queue */}
            {dashboardData?.actionRequired && dashboardData.actionRequired.length > 0 && (
              <div className="space-y-3">
                <h3 className="text-xs font-bold text-gray-500 uppercase tracking-wider">Action Required</h3>
                <div className="grid sm:grid-cols-2 gap-3">
                  {dashboardData.actionRequired.map((action: any, idx: number) => (
                    <div key={idx} className="bg-gradient-to-r from-amber-50 to-orange-50 border border-amber-200 p-4 rounded-2xl flex items-start justify-between gap-4">
                      <div className="flex items-start gap-3">
                        <AlertCircle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
                        <div>
                          <h4 className="text-sm font-bold text-gray-900">{action.title}</h4>
                          <p className="text-xs text-gray-600 mt-0.5">{action.description}</p>
                        </div>
                      </div>
                      <button
                        onClick={() => setActiveTab(action.ctaTab as any)}
                        className="px-3.5 py-1.5 bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold rounded-xl shadow-xs shrink-0 whitespace-nowrap transition-colors"
                      >
                        {action.ctaLabel}
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Quality Alerts */}
            {dashboardData?.qualityAlerts && dashboardData.qualityAlerts.length > 0 && (
              <div className="space-y-2">
                {dashboardData.qualityAlerts.map((alert: any, idx: number) => (
                  <div key={idx} className="bg-blue-50 border border-blue-200 p-3.5 rounded-xl flex items-center justify-between gap-3 text-xs text-blue-900">
                    <div className="flex items-center gap-2.5">
                      <Sparkles className="w-4 h-4 text-blue-600 shrink-0" />
                      <span>{alert.message}</span>
                    </div>
                    <button
                      onClick={() => setActiveTab('listings')}
                      className="text-xs font-bold text-blue-700 hover:underline shrink-0"
                    >
                      Complete Listing →
                    </button>
                  </div>
                ))}
              </div>
            )}

            {/* Unfinished Hostel Drafts Recovery Notice (ONLY shown when genuine unfinished drafts exist) */}
            {draftHostels.length > 0 && (
              <div className="bg-amber-50 border border-amber-200 p-4 rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xs">
                <div className="flex items-start gap-3">
                  <div className="p-2 bg-amber-100 text-amber-700 rounded-xl shrink-0">
                    {!isPortalOnline ? <WifiOff className="w-4 h-4" /> : <FileText className="w-4 h-4" />}
                  </div>
                  <div className="text-xs space-y-0.5">
                    <h4 className="font-bold text-amber-950">
                      My Hostel Draft{draftHostels.length > 1 ? `s (${draftHostels.length})` : ''} — Unfinished Listing Ready to Resume
                    </h4>
                    <p className="text-amber-800">
                      {getDraftSyncMessage(draftHostels[0]?.syncStatus || 'LOCAL_ONLY', isPortalOnline)}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    onClick={() => {
                      const d = draftHostels[0];
                      if (d?.localDraftRecord) {
                        setEditingDraft(d.localDraftRecord);
                        setEditingProperty(d.serverRecord || null);
                      } else {
                        setEditingDraft(null);
                        setEditingProperty(d);
                      }
                      setActiveTab('wizard');
                    }}
                    className="px-3.5 py-2 bg-emerald-800 hover:bg-emerald-900 text-white text-xs font-bold rounded-xl shadow-xs cursor-pointer transition-colors"
                  >
                    Resume Draft
                  </button>
                  <button
                    onClick={() => setActiveTab('drafts')}
                    className="px-3 py-2 bg-white hover:bg-amber-100 text-amber-900 border border-amber-300 text-xs font-bold rounded-xl cursor-pointer transition-colors"
                  >
                    View All ({draftHostels.length})
                  </button>
                </div>
              </div>
            )}

            {/* Quick Properties Overview & Bedspace Grid */}
            <div className="bg-white rounded-2xl border border-gray-200 p-6 shadow-xs">
              <div className="flex items-center justify-between mb-4">
                <div>
                  <h3 className="text-base font-bold text-gray-900">Accommodations Summary</h3>
                  <p className="text-xs text-gray-500">Overview of active listings and real-time room capacity</p>
                </div>
                <button
                  onClick={() => setActiveTab('listings')}
                  className="text-xs font-bold text-emerald-800 hover:underline flex items-center gap-1"
                >
                  Manage All Hostels <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>

              {properties.length === 0 ? (
                <div className="text-center py-10">
                  <Building2 className="w-12 h-12 text-gray-300 mx-auto mb-3" />
                  <h4 className="text-sm font-bold text-gray-700">No Hostels Registered Yet</h4>
                  <p className="text-xs text-gray-500 max-w-sm mx-auto mt-1">
                    Add your first hostel listing to start receiving student inspection requests and bookings.
                  </p>
                  <button
                    onClick={() => {
                      setEditingProperty(null);
                      setEditingDraft(null);
                      setActiveTab('wizard');
                    }}
                    className="mt-4 px-4 py-2 bg-emerald-800 hover:bg-emerald-900 text-white text-xs font-bold rounded-xl shadow-xs"
                  >
                    + Add Your Hostel
                  </button>
                </div>
              ) : (
                <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  {properties.slice(0, 6).map((prop, idx) => (
                    <div key={prop?.id || `dash-prop-${idx}`} className="border border-gray-200 rounded-xl p-4 hover:border-emerald-300 transition-all">
                      <div className="flex items-start justify-between gap-2">
                        <h4 className="text-sm font-bold text-gray-900 truncate">{prop?.title || 'Hostel'}</h4>
                        <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                          (prop?.availabilityStatus || 'AVAILABLE') === 'AVAILABLE' ? 'bg-emerald-100 text-emerald-800' : 'bg-red-100 text-red-800'
                        }`}>
                          {prop?.availabilityStatus || 'AVAILABLE'}
                        </span>
                      </div>
                      <p className="text-xs text-gray-500 mt-1">{prop?.address || 'LAUTECH Off-Campus'}</p>
                      
                      <div className="flex items-center justify-between text-xs mt-3 pt-3 border-t border-gray-100">
                        <span className="font-bold text-gray-900">{formatNaira(prop?.priceSummary?.rentAmount || prop?.pricing?.rentAmount || prop?.rentAmount || 0)} / yr</span>
                        <span className="text-gray-500 font-semibold">{prop?.totalRooms || 1} Rooms</span>
                      </div>

                      {/* Completeness Bar */}
                      <div className="mt-2.5">
                        <div className="flex items-center justify-between text-[10px] font-semibold text-gray-500 mb-1">
                          <span>Listing Completeness</span>
                          <span className={(prop?.completenessScore ?? 80) >= 80 ? 'text-emerald-700' : 'text-amber-700'}>
                            {prop?.completenessScore ?? 80}%
                          </span>
                        </div>
                        <div className="h-1.5 w-full bg-gray-100 rounded-full overflow-hidden">
                          <div
                            className={`h-full rounded-full ${(prop?.completenessScore ?? 80) >= 80 ? 'bg-emerald-600' : 'bg-amber-500'}`}
                            style={{ width: `${prop?.completenessScore ?? 80}%` }}
                          />
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Live Student Inquiries & Direct Messages Section */}
            <div className="bg-white p-6 rounded-2xl border border-gray-200 shadow-xs space-y-4">
              <div className="flex items-center justify-between border-b border-gray-100 pb-3">
                <div className="flex items-center gap-2.5">
                  <div className="p-2 bg-emerald-50 text-emerald-800 rounded-xl">
                    <Send className="w-4 h-4" />
                  </div>
                  <div>
                    <h3 className="text-base font-bold text-gray-900">Student Inquiries & Live Messages</h3>
                    <p className="text-xs text-gray-500">Incoming room questions and inspection inquiries from prospective students</p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  {conversations.some(c => (c.unreadCount || 0) > 0) && (
                    <span className="px-2.5 py-1 bg-rose-500 text-white text-[10px] font-black rounded-full animate-pulse">
                      {conversations.reduce((sum, c) => sum + (c.unreadCount || 0), 0)} New Inquiry
                    </span>
                  )}
                  <button
                    onClick={() => {
                      setActiveTab('messages');
                      fetchConversations();
                    }}
                    className="px-3.5 py-1.5 bg-emerald-800 hover:bg-emerald-900 text-white text-xs font-bold rounded-xl shadow-xs transition-colors cursor-pointer"
                  >
                    Open Messages Inbox →
                  </button>
                </div>
              </div>

              {conversations.length === 0 ? (
                <div className="text-center py-8 space-y-2">
                  <MessageSquare className="w-8 h-8 text-gray-300 mx-auto" />
                  <p className="text-xs font-semibold text-gray-500">No student messages received yet.</p>
                  <p className="text-[11px] text-gray-400 max-w-sm mx-auto">When students click "Chat Agent" on your verified hostel listings, inquiries will instantly appear here with live notifications.</p>
                </div>
              ) : (
                <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {conversations.slice(0, 3).map((conv) => (
                    <div
                      key={conv.id}
                      className={`p-4 rounded-xl border transition-all flex flex-col justify-between ${
                        (conv.unreadCount || 0) > 0
                          ? 'bg-emerald-50/60 border-emerald-300 shadow-xs'
                          : 'bg-gray-50 border-gray-200'
                      }`}
                    >
                      <div className="space-y-2">
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-2">
                            <div className="w-7 h-7 rounded-full bg-emerald-800 text-white font-black text-xs flex items-center justify-center">
                              {conv.studentName?.charAt(0) || 'S'}
                            </div>
                            <div>
                              <h5 className="text-xs font-bold text-gray-900">{conv.studentName || 'Student'}</h5>
                              <p className="text-[10px] text-emerald-800 font-semibold">{conv.propertyTitle}</p>
                            </div>
                          </div>
                          {(conv.unreadCount || 0) > 0 && (
                            <span className="px-2 py-0.5 bg-rose-500 text-white text-[10px] font-black rounded-full">
                              New
                            </span>
                          )}
                        </div>

                        <p className="text-xs text-gray-600 line-clamp-2 leading-relaxed italic">
                          "{conv.lastMessageText || 'Hello, I would like to inquire about this hostel...'}"
                        </p>
                      </div>

                      <div className="pt-3 mt-2 border-t border-gray-200/60 flex items-center justify-between text-[11px]">
                        <span className="text-gray-400">
                          {conv.lastMessageAt ? new Date(conv.lastMessageAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : 'Recently'}
                        </span>
                        <button
                          onClick={() => {
                            setActiveTab('messages');
                            selectAndLoadConversation(conv.id, conv);
                          }}
                          className="font-bold text-emerald-800 hover:text-emerald-950 flex items-center gap-1 cursor-pointer"
                        >
                          <span>Reply to Student</span>
                          <ArrowRight className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

          </div>
        )}

        {/* TAB 2: MY HOSTELS LISTINGS */}
        {activeTab === 'listings' && (() => {
          const verifiedCount = publishedHostels.filter(p => p?.verificationStatus === 'APPROVED').length;
          const pendingCount = publishedHostels.filter(p => p?.verificationStatus !== 'APPROVED' && p?.verificationStatus !== 'REJECTED').length;
          const rejectedCount = publishedHostels.filter(p => p?.verificationStatus === 'REJECTED').length;

          return (
          <div className="space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h2 className="text-lg font-bold text-gray-900">My Registered Hostels</h2>
                <p className="text-xs text-gray-500">Manage listing details, verification status, and physical audit approvals</p>
              </div>
              <button
                onClick={() => {
                  setEditingProperty(null);
                  setEditingDraft(null);
                  setActiveTab('wizard');
                }}
                className="px-4 py-2 bg-emerald-800 hover:bg-emerald-900 text-white text-xs font-bold rounded-xl shadow-xs flex items-center gap-1.5 cursor-pointer transition-colors shrink-0"
              >
                <PlusCircle className="w-4 h-4" />
                Add New Hostel
              </button>
            </div>

            {/* Verification Notice Banner */}
            <div className="bg-gradient-to-r from-emerald-50 via-teal-50 to-blue-50 border border-emerald-200 p-4 rounded-2xl flex items-start gap-3 shadow-xs">
              <ShieldCheck className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" />
              <div className="text-xs space-y-1">
                <h4 className="font-bold text-emerald-950">Hostel Ease Verification Standard for LAUTECH Agents</h4>
                <p className="text-gray-600 leading-relaxed">
                  Every new hostel submission is audited by the Hostel Ease admin team to verify borehole water, electricity sub-meters, gate security, and genuine room photos before going live on public student search.
                </p>
              </div>
            </div>

            {/* Verification Filter Tabs */}
            <div className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-none">
              <span className="text-xs font-bold text-gray-500">Filter:</span>
              <span className="px-3 py-1.5 rounded-xl text-xs font-bold bg-emerald-800 text-white shadow-xs">
                All Hostels ({publishedHostels.length})
              </span>
              <span className="px-3 py-1.5 rounded-xl text-xs font-bold bg-white text-emerald-800 border border-emerald-200 inline-flex items-center gap-1">
                <Check className="w-3.5 h-3.5 text-emerald-600" />
                <span>Verified ({verifiedCount})</span>
              </span>
              <span className="px-3 py-1.5 rounded-xl text-xs font-bold bg-white text-amber-800 border border-amber-200 inline-flex items-center gap-1">
                <Clock className="w-3.5 h-3.5 text-amber-600" />
                <span>Pending Verification ({pendingCount})</span>
              </span>
              {rejectedCount > 0 && (
                <span className="px-3 py-1.5 rounded-xl text-xs font-bold bg-white text-rose-800 border border-rose-200 inline-flex items-center gap-1">
                  <XCircle className="w-3.5 h-3.5 text-rose-600" />
                  <span>Needs Action ({rejectedCount})</span>
                </span>
              )}
            </div>

            {(!publishedHostels || publishedHostels.length === 0) ? (
              <div className="bg-white rounded-3xl p-12 border border-gray-200 text-center space-y-4 shadow-xs">
                <div className="w-16 h-16 bg-emerald-50 text-emerald-800 rounded-3xl flex items-center justify-center mx-auto shadow-xs">
                  <Building2 className="w-8 h-8" />
                </div>
                <div className="space-y-1">
                  <h3 className="text-lg font-bold text-gray-900">No Hostels Registered Yet</h3>
                  <p className="text-xs text-gray-500 max-w-md mx-auto leading-relaxed">
                    You haven't listed any hostel accommodation yet. Register your property around LAUTECH to receive student inquiries, schedule inspection tours, and accept secure bookings.
                  </p>
                </div>
                <button
                  onClick={() => {
                    setEditingProperty(null);
                    setEditingDraft(null);
                    setActiveTab('wizard');
                  }}
                  className="px-5 py-2.5 bg-emerald-800 hover:bg-emerald-900 text-white text-xs font-bold rounded-xl shadow-xs inline-flex items-center gap-2 cursor-pointer transition-colors"
                >
                  <PlusCircle className="w-4 h-4" />
                  <span>+ List Your First Hostel</span>
                </button>
              </div>
            ) : (
              <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
                {publishedHostels.map((prop, idx) => {
                  const isVerified = prop?.verificationStatus === 'APPROVED';
                  const isRejected = prop?.verificationStatus === 'REJECTED';

                  return (
                  <div key={prop?.id || `prop-${idx}`} className={`bg-white rounded-2xl border overflow-hidden shadow-xs hover:shadow-md transition-all ${
                    isVerified ? 'border-emerald-200' : isRejected ? 'border-rose-300' : 'border-amber-200'
                  }`}>
                    <div className="h-44 relative bg-gray-100">
                      <img
                        src={prop?.coverImage || 'https://images.unsplash.com/photo-1555854877-bab0e564b8d5?auto=format&fit=crop&w=600&q=80'}
                        alt={prop?.title || 'Hostel'}
                        className="w-full h-full object-cover"
                        onError={(e) => {
                          (e.target as HTMLImageElement).src = 'https://images.unsplash.com/photo-1555854877-bab0e564b8d5?auto=format&fit=crop&w=600&q=80';
                        }}
                      />
                      
                      {/* Prominent Verification Badge */}
                      <span className={`absolute top-3 right-3 text-[10px] font-black px-2.5 py-1 rounded-full shadow-md flex items-center gap-1 ${
                        isVerified ? 'bg-emerald-600 text-white' :
                        isRejected ? 'bg-rose-600 text-white' :
                        'bg-amber-500 text-white animate-pulse'
                      }`}>
                        {isVerified ? (
                          <>
                            <ShieldCheck className="w-3 h-3" />
                            <span>✓ Verified by Admin</span>
                          </>
                        ) : isRejected ? (
                          <>
                            <AlertCircle className="w-3 h-3" />
                            <span>Action Required</span>
                          </>
                        ) : (
                          <>
                            <Clock className="w-3 h-3" />
                            <span>⏳ Pending Verification</span>
                          </>
                        )}
                      </span>
                    </div>

                    <div className="p-5 space-y-3">
                      <div>
                        <h3 className="text-base font-bold text-gray-900">{prop?.title || 'Hostel Accommodation'}</h3>
                        <p className="text-xs text-gray-500 flex items-center gap-1 mt-0.5 flex-wrap">
                          <MapPin className="w-3.5 h-3.5 text-gray-400 shrink-0" />
                          <span>{prop?.address || 'LAUTECH Area'}</span>
                          <span>•</span>
                          <span className="font-semibold text-emerald-800 bg-emerald-50 px-1.5 py-0.2 rounded border border-emerald-200">
                            {calculateHostelTravelTime(prop?.distanceFromCampusKm || 0.8).primaryText}
                          </span>
                        </p>
                      </div>

                      {/* 4K Video Tour Status Pill */}
                      <div className="flex items-center justify-between text-[11px] p-2.5 rounded-xl bg-slate-900 text-white">
                        <span className="flex items-center gap-1.5 font-bold">
                          <Video className="w-3.5 h-3.5 text-emerald-400" />
                          <span>4K Video Walkthrough:</span>
                        </span>
                        {(prop as any)?.videoVerificationStatus === 'APPROVED' ? (
                          <span className="px-2 py-0.5 bg-emerald-600 text-white rounded-lg text-[10px] font-black flex items-center gap-1">
                            <ShieldCheck className="w-3 h-3" />
                            <span>✓ Verified 4K Tour</span>
                          </span>
                        ) : (prop as any)?.has4KVideo || (prop as any)?.media?.some((m: any) => m.mediaType === 'VIDEO') ? (
                          <span className="px-2 py-0.5 bg-amber-500/30 text-amber-300 border border-amber-500/40 rounded-lg text-[10px] font-black animate-pulse">
                            ⏳ Pending Admin Audit
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              setEditingProperty(prop);
                              setActiveTab('wizard');
                            }}
                            className="px-2 py-0.5 bg-emerald-700 hover:bg-emerald-600 text-white rounded-lg text-[10px] font-bold cursor-pointer"
                          >
                            + Upload 4K Video
                          </button>
                        )}
                      </div>

                      {/* Verification Explanation Card */}
                      <div className={`p-2.5 rounded-xl text-[11px] font-medium leading-relaxed border ${
                        isVerified ? 'bg-emerald-50 text-emerald-900 border-emerald-200' :
                        isRejected ? 'bg-rose-50 text-rose-900 border-rose-200' :
                        'bg-amber-50 text-amber-900 border-amber-200'
                      }`}>
                        {isVerified ? (
                          <div className="flex items-center gap-1.5">
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                            <span><strong>Live & Verified:</strong> Students across LAUTECH can view, inspect, and book this hostel.</span>
                          </div>
                        ) : isRejected ? (
                          <div className="space-y-1">
                            <div className="flex items-center gap-1.5 font-bold text-rose-800">
                              <AlertCircle className="w-3.5 h-3.5 text-rose-600 shrink-0" />
                              <span>Rejection Note from Admin:</span>
                            </div>
                            <p className="text-rose-700 text-[10px]">
                              {prop?.rejectionReason || 'Please provide clearer room interior photos and confirm prepaid sub-meter installation.'}
                            </p>
                          </div>
                        ) : (
                          <div className="flex items-center gap-1.5">
                            <Clock className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                            <span><strong>Under Review:</strong> Admin team is auditing your hostel specs before activating public search.</span>
                          </div>
                        )}
                      </div>

                      <div className="p-3 bg-gray-50 rounded-xl space-y-1 text-xs">
                        <div className="flex justify-between">
                          <span className="text-gray-500">Annual Rent:</span>
                          <span className="font-bold text-gray-900">{formatNaira(prop?.priceSummary?.rentAmount || prop?.pricing?.rentAmount || prop?.rentAmount || 0)}</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-gray-500">Total Move-in:</span>
                          <span className="font-bold text-emerald-800">{formatNaira(prop?.priceSummary?.totalMandatoryCost || prop?.pricing?.totalFirstYearCost || prop?.totalCost || 0)}</span>
                        </div>
                      </div>

                      {/* Completeness Progress */}
                      <div>
                        <div className="flex items-center justify-between text-[11px] font-semibold text-gray-600 mb-1">
                          <span>Listing Score</span>
                          <span className="font-bold">{prop?.completenessScore ?? 80}%</span>
                        </div>
                        <div className="h-2 w-full bg-gray-100 rounded-full overflow-hidden">
                          <div
                            className={`h-full rounded-full ${(prop?.completenessScore ?? 80) >= 80 ? 'bg-emerald-600' : 'bg-amber-500'}`}
                            style={{ width: `${prop?.completenessScore ?? 80}%` }}
                          />
                        </div>
                      </div>

                      {/* Action Buttons: [View] [Edit] [Delete] */}
                      <div className="pt-2 flex items-center gap-2 border-t border-gray-100">
                        <button
                          onClick={() => setHostelToView(prop)}
                          className="flex-1 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold rounded-xl transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
                          title="View Hostel Details"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>View</span>
                        </button>

                        <button
                          onClick={() => {
                            setEditingProperty(prop);
                            setActiveTab('wizard');
                          }}
                          className="flex-1 py-2 bg-emerald-800 hover:bg-emerald-900 text-white text-xs font-bold rounded-xl transition-colors flex items-center justify-center gap-1.5 cursor-pointer shadow-xs"
                          title="Edit Details"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                          <span>Edit</span>
                        </button>

                        <button
                          onClick={() => setHostelToDelete(prop)}
                          className="p-2 border border-rose-200 hover:bg-rose-50 text-rose-600 rounded-xl transition-colors cursor-pointer"
                          title="Delete Hostel"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>

                        <button
                          onClick={() => handleViewPriceHistory(prop)}
                          className="p-2 border border-gray-200 hover:bg-gray-100 text-gray-600 rounded-xl cursor-pointer"
                          title="View Price History"
                        >
                          <History className="w-4 h-4" />
                        </button>

                        <button
                          onClick={() => handleUpdateAvailability(prop?.id, (prop?.availabilityStatus || 'AVAILABLE') === 'AVAILABLE' ? 'UNAVAILABLE' : 'AVAILABLE')}
                          className={`p-2 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                            (prop?.availabilityStatus || 'AVAILABLE') === 'AVAILABLE'
                              ? 'border-emerald-200 text-emerald-700 hover:bg-emerald-50'
                              : 'border-red-200 text-red-700 hover:bg-red-50'
                          }`}
                          title={(prop?.availabilityStatus || 'AVAILABLE') === 'AVAILABLE' ? 'Pause Listing' : 'Activate Listing'}
                        >
                          {(prop?.availabilityStatus || 'AVAILABLE') === 'AVAILABLE' ? 'Active' : 'Paused'}
                        </button>
                      </div>

                      {/* Listing Quality & Improvement Tips */}
                      {prop?.id && (
                        <div className="pt-2">
                          <ListingQualityCard propertyId={prop.id} />
                        </div>
                      )}
                    </div>
                  </div>
                );
                })}
              </div>
            )}
          </div>
          );
        })()}

        {/* TAB 2A: MY HOSTEL DRAFTS */}
        {activeTab === 'drafts' && (() => {
          return (
            <div className="space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2">
                    <FileText className="w-5 h-5 text-amber-600" />
                    <h2 className="text-lg font-bold text-gray-900">My Hostel Drafts</h2>
                    <span className="text-[10px] bg-amber-100 text-amber-800 font-bold px-2 py-0.5 rounded-full border border-amber-200">
                      Private & In-Progress
                    </span>
                  </div>
                  <p className="text-xs text-gray-500 mt-1">
                    Manage your saved drafts. Drafts are not visible to students and do not appear in public search until you submit them for admin review.
                  </p>
                </div>
                <button
                  onClick={() => {
                    setEditingProperty(null);
                    setEditingDraft(null);
                    setActiveTab('wizard');
                  }}
                  className="px-4 py-2 bg-emerald-800 hover:bg-emerald-900 text-white text-xs font-bold rounded-xl shadow-xs flex items-center gap-1.5 cursor-pointer transition-colors shrink-0"
                >
                  <PlusCircle className="w-4 h-4" />
                  Add New Hostel
                </button>
              </div>

              {/* Drafts Info Callout */}
              <div className="bg-amber-50/70 border border-amber-200 p-4 rounded-2xl flex items-start gap-3 shadow-xs">
                <AlertCircle className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
                <div className="text-xs space-y-1">
                  <h4 className="font-bold text-amber-950">How Hostel Ease Drafts Work</h4>
                  <p className="text-amber-900 leading-relaxed">
                    You can save any hostel registration as a draft to complete later. When you click <strong>Continue Editing</strong>, your existing record is updated without creating duplicate listings. Once you click <strong>Submit for Verification</strong>, the draft moves automatically to your active listings queue.
                  </p>
                </div>
              </div>

              {(!draftHostels || draftHostels.length === 0) ? (
                <div className="bg-white rounded-3xl p-12 border border-gray-200 text-center space-y-4 shadow-xs">
                  <div className="w-16 h-16 bg-amber-50 text-amber-700 rounded-3xl flex items-center justify-center mx-auto shadow-xs">
                    <FileText className="w-8 h-8" />
                  </div>
                  <div className="space-y-1">
                    <h3 className="text-lg font-bold text-gray-900">No Saved Hostel Drafts</h3>
                    <p className="text-xs text-gray-500 max-w-md mx-auto leading-relaxed">
                      You have no unfinished or saved drafts. All your hostel accommodations are either submitted for review or actively live on LAUTECH search.
                    </p>
                  </div>
                  <button
                    onClick={() => {
                      setEditingProperty(null);
                      setEditingDraft(null);
                      setActiveTab('wizard');
                    }}
                    className="px-5 py-2.5 bg-emerald-800 hover:bg-emerald-900 text-white text-xs font-bold rounded-xl shadow-xs inline-flex items-center gap-2 cursor-pointer transition-colors"
                  >
                    <PlusCircle className="w-4 h-4" />
                    <span>+ Add New Hostel</span>
                  </button>
                </div>
              ) : (
                <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
                  {draftHostels.map((draft, idx) => (
                    <div key={draft?.id || `draft-${idx}`} className="bg-white rounded-2xl border border-amber-200 overflow-hidden shadow-xs hover:shadow-md transition-all flex flex-col justify-between">
                      <div>
                        <div className="h-44 relative bg-gray-100">
                          <img
                            src={draft?.coverImage || 'https://images.unsplash.com/photo-1555854877-bab0e564b8d5?auto=format&fit=crop&w=600&q=80'}
                            alt={draft?.title || 'Draft Hostel'}
                            className="w-full h-full object-cover"
                            onError={(e) => {
                              (e.target as HTMLImageElement).src = 'https://images.unsplash.com/photo-1555854877-bab0e564b8d5?auto=format&fit=crop&w=600&q=80';
                            }}
                          />
                          <span className="absolute top-3 right-3 text-[10px] font-black px-2.5 py-1 rounded-full shadow-md bg-amber-500 text-white flex items-center gap-1">
                            <Clock className="w-3 h-3" />
                            <span>DRAFT</span>
                          </span>
                        </div>

                        <div className="p-5 space-y-3">
                          <div>
                            <h3 className="text-base font-bold text-gray-900">{draft?.title || 'Untitled Hostel Draft'}</h3>
                            <p className="text-xs text-gray-500 flex items-center gap-1 mt-0.5 truncate">
                              <MapPin className="w-3.5 h-3.5 text-gray-400 shrink-0" />
                              <span>{draft?.address || 'Address not set'}</span>
                            </p>
                          </div>

                          <div className="p-3 bg-gray-50 rounded-xl space-y-1.5 text-xs">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-gray-500">Status:</span>
                              <span
                                className={`text-[10px] font-bold px-2 py-0.5 rounded-full inline-flex items-center gap-1 ${
                                  draft?.syncStatus === 'SYNCED'
                                    ? 'bg-emerald-100 text-emerald-800'
                                    : !isPortalOnline || draft?.syncStatus === 'LOCAL_ONLY'
                                    ? 'bg-amber-100 text-amber-800'
                                    : 'bg-blue-100 text-blue-800'
                                }`}
                              >
                                {draft?.syncStatus === 'SYNCED' ? (
                                  <Cloud className="w-3 h-3" />
                                ) : (
                                  <CloudOff className="w-3 h-3" />
                                )}
                                <span>
                                  {draft?.syncStatus === 'SYNCED'
                                    ? 'Draft saved.'
                                    : !isPortalOnline || draft?.syncStatus === 'LOCAL_ONLY'
                                    ? 'Saved on this device'
                                    : 'Waiting to sync'}
                                </span>
                              </span>
                            </div>
                            <p className="text-[10px] text-gray-500 leading-tight">
                              {getDraftSyncMessage(draft?.syncStatus || 'LOCAL_ONLY', isPortalOnline)}
                            </p>
                            {Number(draft?.pendingMediaCount || 0) > 0 && (
                              <p className="text-[10px] font-semibold text-amber-700">
                                📎 {draft.pendingMediaCount} local media file{draft.pendingMediaCount > 1 ? 's' : ''} preserved on device (pending upload)
                              </p>
                            )}
                            {Number(draft?.unrecoverableMediaCount || 0) > 0 && (
                              <p className="text-[10px] font-semibold text-rose-600">
                                ⚠️ {draft.unrecoverableMediaCount} media file{draft.unrecoverableMediaCount > 1 ? 's' : ''} need re-selection before submission
                              </p>
                            )}
                            <div className="flex justify-between pt-1 border-t border-gray-200/60">
                              <span className="text-gray-500">Rent:</span>
                              <span className="font-bold text-gray-900">{formatNaira(draft?.priceSummary?.rentAmount || draft?.rentAmount || 0)}</span>
                            </div>
                            <div className="flex justify-between">
                              <span className="text-gray-500">Saved:</span>
                              <span className="text-gray-700 font-medium">
                                {draft?.createdAt ? new Date(draft.createdAt).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : 'Recently'}
                              </span>
                            </div>
                          </div>

                          <div>
                            <div className="flex items-center justify-between text-[11px] font-semibold text-gray-600 mb-1">
                              <span>Draft Completeness</span>
                              <span className="font-bold">{draft?.completenessScore ?? 40}%</span>
                            </div>
                            <div className="h-2 w-full bg-gray-100 rounded-full overflow-hidden">
                              <div
                                className="h-full rounded-full bg-amber-500"
                                style={{ width: `${draft?.completenessScore ?? 40}%` }}
                              />
                            </div>
                          </div>
                        </div>
                      </div>

                      <div className="p-4 pt-3 border-t border-gray-100 flex items-center gap-2">
                        <button
                          onClick={() => {
                            if (draft?.localDraftRecord) {
                              setEditingDraft(draft.localDraftRecord);
                              setEditingProperty(draft.serverRecord || null);
                            } else {
                              setEditingDraft(null);
                              setEditingProperty(draft);
                            }
                            setActiveTab('wizard');
                          }}
                          className="flex-1 py-2 bg-emerald-800 hover:bg-emerald-900 text-white text-xs font-bold rounded-xl transition-colors flex items-center justify-center gap-1.5 cursor-pointer shadow-xs"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                          <span>
                            {draft?.savedStep && draft.savedStep > 1
                              ? `Resume Step ${draft.savedStep}`
                              : 'Continue Editing'}
                          </span>
                        </button>

                        {draft?.localDraftRecord && draft?.syncStatus !== 'SYNCED' && isPortalOnline && (
                          <button
                            onClick={() => handleManualSyncDraft(draft)}
                            disabled={syncingDraftId === (draft.draftId || draft.id)}
                            className="p-2 border border-amber-300 hover:bg-amber-50 text-amber-700 rounded-xl transition-colors cursor-pointer disabled:opacity-50"
                            title="Sync Draft to Server"
                          >
                            <RefreshCw className={`w-4 h-4 ${syncingDraftId === (draft.draftId || draft.id) ? 'animate-spin' : ''}`} />
                          </button>
                        )}

                        <button
                          onClick={() => setHostelToDelete(draft)}
                          className="p-2 border border-rose-200 hover:bg-rose-50 text-rose-600 rounded-xl transition-colors cursor-pointer"
                          title="Delete Draft"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          );
        })()}

        {/* TAB 2B: 4K VIDEO TOURS ("My 4K Videos") */}
        {activeTab === 'videos' && (() => {
          const filteredVideos = providerVideos.filter(v => {
            if (agentVideoFilter === 'PENDING') return v.status === 'PENDING';
            if (agentVideoFilter === 'VERIFIED') return v.status === 'VERIFIED';
            if (agentVideoFilter === 'REJECTED') return v.status === 'REJECTED';
            return true;
          });

          return (
            <div className="space-y-6">
              {/* Header */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2">
                    <Video className="w-5 h-5 text-indigo-600" />
                    <h2 className="text-lg font-bold text-gray-900">My 4K Video Tours</h2>
                    <span className="text-[10px] bg-indigo-100 text-indigo-800 font-bold px-2 py-0.5 rounded-full border border-indigo-200">
                      Ultra HD Walkthroughs
                    </span>
                  </div>
                  <p className="text-xs text-gray-500 mt-1">
                    Upload and manage uncut 4K video tours for your student accommodations. Once verified by HostelEase admin, properties receive the 4K Verified Tour badge.
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    onClick={fetchProviderVideos}
                    disabled={loadingVideos}
                    className="p-2 border border-gray-200 hover:bg-gray-100 text-gray-600 rounded-xl transition-colors cursor-pointer"
                    title="Refresh video list"
                  >
                    <History className={`w-4 h-4 ${loadingVideos ? 'animate-spin' : ''}`} />
                  </button>
                  <button
                    onClick={() => {
                      if (properties.length > 0 && !selectedUploadPropertyId) {
                        setSelectedUploadPropertyId(properties[0].id);
                      }
                      setUpload4KModalOpen(true);
                    }}
                    className="px-4 py-2 bg-emerald-800 hover:bg-emerald-900 text-white text-xs font-bold rounded-xl shadow-xs flex items-center gap-1.5 cursor-pointer transition-colors shrink-0"
                  >
                    <PlusCircle className="w-4 h-4" />
                    Upload 4K Video Tour
                  </button>
                </div>
              </div>

              {/* 4-Card Statistics Header */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                <div className="bg-white border border-gray-200 rounded-2xl p-4 space-y-1 shadow-xs">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold text-gray-500 uppercase tracking-wider">Total Uploads</span>
                    <Video className="w-4 h-4 text-indigo-600" />
                  </div>
                  <p className="text-2xl font-black text-gray-900">{videoStats.total}</p>
                  <p className="text-[10px] text-gray-400">All recorded 4K tours</p>
                </div>

                <div className="bg-amber-50/60 border border-amber-200 rounded-2xl p-4 space-y-1 shadow-xs">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold text-amber-800 uppercase tracking-wider">Pending Audit</span>
                    <Clock className="w-4 h-4 text-amber-600" />
                  </div>
                  <p className="text-2xl font-black text-amber-900">{videoStats.pending}</p>
                  <p className="text-[10px] text-amber-700">Awaiting admin review</p>
                </div>

                <div className="bg-emerald-50/60 border border-emerald-200 rounded-2xl p-4 space-y-1 shadow-xs">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold text-emerald-800 uppercase tracking-wider">Verified & Live</span>
                    <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                  </div>
                  <p className="text-2xl font-black text-emerald-900">{videoStats.verified}</p>
                  <p className="text-[10px] text-emerald-700">Live for student search</p>
                </div>

                <div className="bg-rose-50/60 border border-rose-200 rounded-2xl p-4 space-y-1 shadow-xs">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold text-rose-800 uppercase tracking-wider">Rejected</span>
                    <XCircle className="w-4 h-4 text-rose-600" />
                  </div>
                  <p className="text-2xl font-black text-rose-900">{videoStats.rejected}</p>
                  <p className="text-[10px] text-rose-700">Requires adjustment/retake</p>
                </div>
              </div>

              {/* Filter Pills */}
              <div className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-none">
                <span className="text-xs font-bold text-gray-500">Filter:</span>
                <button
                  onClick={() => setAgentVideoFilter('all')}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                    agentVideoFilter === 'all'
                      ? 'bg-slate-900 text-white shadow-xs'
                      : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
                  }`}
                >
                  All Videos ({videoStats.total})
                </button>
                <button
                  onClick={() => setAgentVideoFilter('PENDING')}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                    agentVideoFilter === 'PENDING'
                      ? 'bg-amber-600 text-white shadow-xs'
                      : 'bg-amber-50 text-amber-800 border border-amber-200 hover:bg-amber-100'
                  }`}
                >
                  ⏳ Pending Review ({videoStats.pending})
                </button>
                <button
                  onClick={() => setAgentVideoFilter('VERIFIED')}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                    agentVideoFilter === 'VERIFIED'
                      ? 'bg-emerald-600 text-white shadow-xs'
                      : 'bg-emerald-50 text-emerald-800 border border-emerald-200 hover:bg-emerald-100'
                  }`}
                >
                  <span className="inline-flex items-center gap-1">
                    <Check className="w-3.5 h-3.5" />
                    <span>Verified & Live ({videoStats.verified})</span>
                  </span>
                </button>
                {videoStats.rejected > 0 && (
                  <button
                    onClick={() => setAgentVideoFilter('REJECTED')}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                      agentVideoFilter === 'REJECTED'
                        ? 'bg-rose-600 text-white shadow-xs'
                        : 'bg-rose-50 text-rose-800 border border-rose-200 hover:bg-rose-100'
                    }`}
                  >
                    <span className="inline-flex items-center gap-1">
                      <XCircle className="w-3.5 h-3.5" />
                      <span>Needs Action ({videoStats.rejected})</span>
                    </span>
                  </button>
                )}
              </div>

              {/* Videos List / Grid */}
              {loadingVideos ? (
                <div className="text-center py-16 bg-white rounded-3xl border border-gray-200">
                  <div className="w-8 h-8 border-3 border-emerald-800 border-t-transparent rounded-full animate-spin mx-auto mb-3" />
                  <p className="text-xs font-bold text-gray-600">Loading 4K video tours...</p>
                </div>
              ) : filteredVideos.length === 0 ? (
                <div className="bg-white rounded-3xl p-12 border border-gray-200 text-center space-y-4 shadow-xs">
                  <div className="w-16 h-16 bg-indigo-50 text-indigo-700 rounded-3xl flex items-center justify-center mx-auto shadow-xs">
                    <Video className="w-8 h-8" />
                  </div>
                  <div className="space-y-1">
                    <h3 className="text-lg font-bold text-gray-900">
                      {agentVideoFilter === 'all'
                        ? 'No 4K Video Tours Uploaded Yet'
                        : `No ${agentVideoFilter.toLowerCase()} videos found`}
                    </h3>
                    <p className="text-xs text-gray-500 max-w-md mx-auto leading-relaxed">
                      {agentVideoFilter === 'all'
                        ? 'Upload an authentic 4K video walkthrough of your rooms, bathrooms, and compound to earn the verified 4K badge and boost student trust.'
                        : 'There are no video tours matching the selected status filter.'}
                    </p>
                  </div>
                  {agentVideoFilter === 'all' && (
                    <button
                      onClick={() => {
                        if (properties.length > 0 && !selectedUploadPropertyId) {
                          setSelectedUploadPropertyId(properties[0].id);
                        }
                        setUpload4KModalOpen(true);
                      }}
                      className="px-5 py-2.5 bg-emerald-800 hover:bg-emerald-900 text-white text-xs font-bold rounded-xl shadow-xs inline-flex items-center gap-2 cursor-pointer transition-colors"
                    >
                      <PlusCircle className="w-4 h-4" />
                      <span>Upload Your First 4K Tour</span>
                    </button>
                  )}
                </div>
              ) : (
                <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
                  {filteredVideos.map((v) => {
                    const isApproved = v.status === 'VERIFIED';
                    const isRejected = v.status === 'REJECTED';
                    const isPending = v.status === 'PENDING';

                    return (
                      <div
                        key={v.id}
                        className="bg-white border border-gray-200 rounded-2xl overflow-hidden shadow-xs hover:shadow-md transition-shadow flex flex-col justify-between"
                      >
                        <div>
                          {/* Video Thumbnail / Preview */}
                          <div className="h-44 bg-black relative group overflow-hidden">
                            {v.thumbnailUrl ? (
                              <img
                                src={v.thumbnailUrl}
                                alt={v.propertyTitle}
                                className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                              />
                            ) : (
                              <video
                                src={getMediaUrl(v.videoUrl || v.url)}
                                preload="metadata"
                                className="w-full h-full object-cover"
                              />
                            )}

                            {/* Play Overlay */}
                            <button
                              onClick={() => setPlayingVideoUrl(v.videoUrl || v.url)}
                              className="absolute inset-0 m-auto w-12 h-12 bg-black/60 hover:bg-black/80 text-white rounded-full flex items-center justify-center transition-transform hover:scale-110 cursor-pointer shadow-lg"
                              title="Play 4K Video Tour"
                            >
                              <Play className="w-5 h-5 fill-white ml-0.5" />
                            </button>

                            {/* Status Badge */}
                            <span
                              className={`absolute top-2.5 right-2.5 text-[10px] font-bold px-2.5 py-0.5 rounded-full shadow-md ${
                                isApproved
                                  ? 'bg-emerald-600 text-white'
                                  : isRejected
                                  ? 'bg-rose-600 text-white'
                                  : 'bg-amber-600 text-white animate-pulse'
                              }`}
                            >
                              {isApproved
                                ? '✓ 4K VERIFIED & LIVE'
                                : isRejected
                                ? '✗ REJECTED'
                                : '⏳ PENDING REVIEW'}
                            </span>

                            {/* 4K Resolution Badge */}
                            <span className="absolute bottom-2 left-2 text-[10px] font-black bg-black/80 text-indigo-300 border border-indigo-400/30 px-2 py-0.5 rounded-md flex items-center gap-1 backdrop-blur-xs">
                              <Sparkles className="w-3 h-3 text-indigo-400" />
                              {v.resolution || '3840×2160 (4K UHD)'}
                            </span>
                          </div>

                          {/* Card Content */}
                          <div className="p-4 space-y-3">
                            <div>
                              <h3 className="font-bold text-gray-900 text-sm leading-tight truncate">
                                {v.propertyTitle}
                              </h3>
                              <p className="text-xs text-gray-500 flex items-center gap-1 mt-0.5">
                                <MapPin className="w-3.5 h-3.5 text-gray-400 shrink-0" />
                                <span className="truncate">{v.propertyAddress || 'LAUTECH Area, Ogbomoso'}</span>
                              </p>
                            </div>

                            {/* Technical Specs */}
                            <div className="p-2.5 bg-gray-50 rounded-xl space-y-1 text-xs">
                              <div className="flex justify-between">
                                <span className="text-gray-500">Duration:</span>
                                <span className="font-bold text-gray-900">
                                  {v.duration ? `${Math.floor(v.duration / 60)}m ${Math.round(v.duration % 60)}s` : '1m 30s'}
                                </span>
                              </div>
                              <div className="flex justify-between">
                                <span className="text-gray-500">File Size:</span>
                                <span className="font-bold text-gray-900">
                                  {v.fileSize ? `${(v.fileSize / (1024 * 1024)).toFixed(1)} MB` : '32 MB'}
                                </span>
                              </div>
                              <div className="flex justify-between">
                                <span className="text-gray-500">Uploaded:</span>
                                <span className="text-gray-700 font-medium">
                                  {new Date(v.uploadedAt || v.createdAt).toLocaleDateString()}
                                </span>
                              </div>
                            </div>

                            {/* Status Callout / Rejection Notes */}
                            {isApproved && (
                              <div className="p-2.5 bg-emerald-50 border border-emerald-200 rounded-xl text-[11px] text-emerald-900 flex items-start gap-2">
                                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                                <span>
                                  <strong>Live & Published:</strong> Students viewing this hostel can watch your verified 4K walkthrough.
                                </span>
                              </div>
                            )}

                            {isPending && (
                              <div className="p-2.5 bg-amber-50 border border-amber-200 rounded-xl text-[11px] text-amber-900 flex items-start gap-2">
                                <Clock className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                                <span>
                                  <strong>Awaiting Admin Review:</strong> Your video is in the queue for 4K quality and authenticity check.
                                </span>
                              </div>
                            )}

                            {isRejected && (
                              <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-xs space-y-1.5">
                                <div className="flex items-center gap-1.5 font-bold text-rose-900">
                                  <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                                  <span>Admin Feedback / Reason:</span>
                                </div>
                                <p className="text-rose-800 text-[11px] italic bg-white/70 p-2 rounded-lg border border-rose-100">
                                  "{v.rejectionReason || v.verificationNotes || 'Video resolution or authenticity could not be verified. Please record an uncut tour showing room and amenities.'}"
                                </p>
                              </div>
                            )}
                          </div>
                        </div>

                        {/* Card Actions: [View Video] [Delete] */}
                        <div className="p-4 pt-0 space-y-2 border-t border-gray-100 pt-3">
                          <div className="flex items-center gap-2">
                            <button
                              onClick={() => setPlayingVideoUrl(v.videoUrl || v.url)}
                              className="flex-1 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold rounded-xl transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
                              title="Watch 4K Video Tour"
                            >
                              <Play className="w-3.5 h-3.5" />
                              <span>View Video</span>
                            </button>

                            <button
                              onClick={() => setVideoToDelete(v)}
                              className="p-2 border border-rose-200 hover:bg-rose-50 text-rose-600 rounded-xl transition-colors cursor-pointer"
                              title="Delete Video"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>

                          {isRejected && (
                            <button
                              onClick={() => {
                                setSelectedUploadPropertyId(v.propertyId);
                                setUpload4KModalOpen(true);
                              }}
                              className="w-full py-2 bg-emerald-800 hover:bg-emerald-900 text-white text-xs font-bold rounded-xl transition-colors flex items-center justify-center gap-1.5 cursor-pointer shadow-xs"
                            >
                              <Upload className="w-3.5 h-3.5" />
                              <span>Re-upload 4K Tour</span>
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })()}

        {/* TAB 3: ROOMS & BEDSPACES INVENTORY */}
        {activeTab === 'rooms' && (
          <div className="space-y-6">
            <div className="bg-white dark:bg-slate-800 p-4 sm:p-6 rounded-2xl border border-gray-200 dark:border-slate-700 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4">
              <div>
                <h2 className="text-base font-bold text-gray-900 dark:text-white">Room & Bedspace Manager</h2>
                <p className="text-xs text-gray-500 dark:text-slate-400">Track individual bedspace occupancy and room configurations</p>
              </div>

              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 sm:gap-3 w-full sm:w-auto">
                {properties.length > 0 ? (
                  <select
                    value={selectedRoomPropertyId}
                    onChange={e => setSelectedRoomPropertyId(e.target.value)}
                    className="w-full sm:w-auto max-w-full sm:max-w-xs text-xs font-bold text-gray-800 dark:text-slate-200 bg-gray-50 dark:bg-slate-900 border border-gray-300 dark:border-slate-600 rounded-xl px-3 py-2 cursor-pointer truncate"
                  >
                    {properties.map(p => (
                      <option key={p.id} value={p.id}>{p.title}</option>
                    ))}
                  </select>
                ) : (
                  <span className="text-xs text-gray-400">No registered hostels</span>
                )}

                <button
                  onClick={() => setAddRoomModalOpen(true)}
                  disabled={properties.length === 0}
                  className="w-full sm:w-auto justify-center px-4 py-2 bg-emerald-800 hover:bg-emerald-900 disabled:opacity-50 text-white text-xs font-bold rounded-xl shadow-xs flex items-center gap-1.5 cursor-pointer shrink-0"
                >
                  <PlusCircle className="w-4 h-4" />
                  + Add Room
                </button>
              </div>
            </div>

            {/* Room List with Bedspaces */}
            {(!propertyRooms || propertyRooms.length === 0) ? (
              <div className="bg-white dark:bg-slate-800 rounded-2xl p-8 sm:p-10 border border-gray-200 dark:border-slate-700 text-center space-y-3 shadow-xs">
                <Layers className="w-10 h-10 text-gray-300 dark:text-slate-600 mx-auto" />
                <h4 className="text-sm font-bold text-gray-700 dark:text-slate-200">No Rooms Configured Yet</h4>
                <p className="text-xs text-gray-500 dark:text-slate-400 max-w-sm mx-auto">
                  {properties.length === 0 
                    ? 'Register your hostel first to configure individual rooms and bedspaces.' 
                    : 'Click "+ Add Room" to configure single rooms, self-contains, or bedspaces for this hostel.'}
                </p>
                {properties.length === 0 && (
                  <button
                    onClick={() => {
                      setEditingProperty(null);
                      setActiveTab('wizard');
                    }}
                    className="px-4 py-2 bg-emerald-800 hover:bg-emerald-900 text-white text-xs font-bold rounded-xl shadow-xs cursor-pointer"
                  >
                    + Add Hostel First
                  </button>
                )}
              </div>
            ) : (
              <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5">
                {propertyRooms.map(room => (
                  <div key={room.id} className="bg-white dark:bg-slate-800 rounded-2xl border border-gray-200 dark:border-slate-700 p-4 sm:p-5 shadow-xs space-y-4">
                    <div className="flex items-start justify-between">
                      <div>
                        <h4 className="text-sm font-bold text-gray-900 dark:text-white">{room.roomName}</h4>
                        <p className="text-xs text-gray-500 dark:text-slate-400">{getPropertyTypeLabel(room.roomType)} • Max: {room.maxOccupants} Occupants</p>
                      </div>
                      <button
                        onClick={() => handleDeleteRoom(room.id)}
                        className="p-1.5 text-gray-400 hover:text-red-600 rounded-lg hover:bg-red-50 dark:hover:bg-slate-700 cursor-pointer"
                        title="Delete Room"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>

                    <div className="flex items-center gap-2 text-[11px] font-semibold text-gray-600 dark:text-slate-300 flex-wrap">
                      {room.isEnsuite && <span className="px-2 py-0.5 bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 rounded-md">En-suite Bathroom</span>}
                      {room.isFurnished && <span className="px-2 py-0.5 bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 rounded-md">Furnished</span>}
                    </div>

                    {/* Bedspaces Interactive Grid */}
                    <div className="border-t border-gray-100 dark:border-slate-700 pt-3">
                      <span className="text-[11px] font-bold text-gray-500 dark:text-slate-400 uppercase tracking-wider block mb-2">
                        Bedspaces ({room.quantityAvailable || 0} Available / {room.quantityTotal || 1} Total)
                      </span>
                      <div className="grid grid-cols-1 xs:grid-cols-2 gap-2">
                        {room.bedspaces?.map((bed: any) => (
                          <button
                            key={bed.id}
                            onClick={() => handleToggleBedspace(room.id, bed.id, bed.status)}
                            className={`p-2 rounded-xl text-left border text-xs transition-all cursor-pointer ${
                              bed.status === 'AVAILABLE'
                                ? 'border-emerald-300 bg-emerald-50 text-emerald-900 hover:bg-emerald-100'
                                : 'border-red-200 bg-red-50 text-red-800 hover:bg-red-100'
                            }`}
                          >
                            <div className="font-bold">{bed.bedspaceNumber}</div>
                            <div className="text-[10px] font-semibold opacity-80">{bed.status} (Click to toggle)</div>
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* TAB 4: AVAILABILITY & CALENDAR */}
        {activeTab === 'availability' && (
          <div className="space-y-6">
            <div className="grid lg:grid-cols-3 gap-6">
              
              {/* Calendar Feed View (2 Cols) */}
              <div className="lg:col-span-2 bg-white p-6 rounded-2xl border border-gray-200 shadow-xs space-y-4">
                <div className="flex items-center justify-between border-b border-gray-100 pb-4">
                  <div>
                    <h2 className="text-base font-bold text-gray-900">Move-in & Inspection Calendar</h2>
                    <p className="text-xs text-gray-500">Upcoming student check-ins, active tours, and reservation schedules</p>
                  </div>
                  <span className="text-xs font-semibold px-2.5 py-1 bg-emerald-50 text-emerald-800 rounded-lg border border-emerald-200">
                    {calendarEvents.length} Scheduled Events
                  </span>
                </div>

                <div className="space-y-3">
                  {calendarEvents.length === 0 ? (
                    <div className="text-center py-10 text-gray-500 text-xs">
                      No calendar events scheduled for this period.
                    </div>
                  ) : (
                    calendarEvents.map(evt => (
                      <div key={evt.id} className="p-4 rounded-xl border border-gray-200 bg-gray-50 flex items-start justify-between gap-4">
                        <div className="flex items-start gap-3">
                          <div className={`p-2.5 rounded-xl ${
                            evt.type === 'BOOKING_MOVE_IN' ? 'bg-emerald-100 text-emerald-800' : 'bg-blue-100 text-blue-800'
                          }`}>
                            {evt.type === 'BOOKING_MOVE_IN' ? <CheckCircle2 className="w-5 h-5" /> : <Clock className="w-5 h-5" />}
                          </div>
                          <div>
                            <h4 className="text-sm font-bold text-gray-900">{evt.title}</h4>
                            <p className="text-xs text-gray-500 mt-0.5">{evt.propertyTitle} • {evt.details}</p>
                            <div className="flex items-center gap-2 mt-2">
                              <span className="text-[11px] font-bold px-2 py-0.5 bg-white border border-gray-200 text-gray-700 rounded-md inline-flex items-center gap-1">
                                <CalendarIcon className="w-3.5 h-3.5 text-gray-500" />
                                <span>{evt.date} {evt.time ? `at ${evt.time}` : ''}</span>
                              </span>
                              <span className="text-[11px] font-bold text-emerald-700">
                                {evt.badgeLabel}
                              </span>
                            </div>
                          </div>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>

              {/* Inspection Weekly Availability Hours (1 Col) */}
              <div className="bg-white p-6 rounded-2xl border border-gray-200 shadow-xs space-y-4">
                <div>
                  <h3 className="text-base font-bold text-gray-900">Weekly Inspection Hours</h3>
                  <p className="text-xs text-gray-500">Configure days you accept physical & virtual student inspection tours</p>
                </div>

                <div className="space-y-2">
                  {inspectionSchedules.map(slot => (
                    <div key={slot.id} className="flex items-center justify-between p-3 border border-gray-200 rounded-xl bg-gray-50">
                      <div>
                        <span className="text-xs font-bold text-gray-900 block">{slot.dayOfWeek}</span>
                        <span className="text-[10px] text-gray-500">
                          {slot.isAvailable ? `${slot.startTime} – ${slot.endTime}` : 'Closed / Not Available'}
                        </span>
                      </div>
                      <button
                        onClick={() => handleToggleScheduleDay(slot.dayOfWeek, slot.isAvailable)}
                        className={`px-3 py-1 text-xs font-bold rounded-lg border transition-colors ${
                          slot.isAvailable
                            ? 'border-emerald-300 bg-emerald-100 text-emerald-900'
                            : 'border-gray-300 bg-white text-gray-500'
                        }`}
                      >
                        {slot.isAvailable ? 'Open' : 'Off'}
                      </button>
                    </div>
                  ))}
                </div>
              </div>

            </div>
          </div>
        )}

        {/* TAB 5: BOOKINGS */}
        {activeTab === 'bookings' && (
          <ProviderBookingDashboard onShowToast={onShowToast} />
        )}

        {/* TAB 5B: MOVE-IN & ISSUES */}
        {activeTab === 'move_ins' && (
          <ProviderMoveInManager onShowToast={onShowToast} onOpenConversation={onOpenConversation} />
        )}

        {/* TAB 5C: MAINTENANCE & ISSUE REPORTING */}
        {activeTab === 'maintenance' && (
          <div className="space-y-6 animate-fadeIn">
            {/* Top Banner & Quick Metrics */}
            <div className="bg-white dark:bg-slate-900 rounded-3xl p-6 border border-gray-200 dark:border-slate-800 shadow-xs space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-center gap-3.5">
                  <div className="w-12 h-12 rounded-2xl bg-gradient-to-tr from-rose-600 to-amber-500 text-white flex items-center justify-center shadow-md shadow-rose-500/20 shrink-0">
                    <Wrench className="w-6 h-6" />
                  </div>
                  <div>
                    <h3 className="text-xl font-black text-gray-900 dark:text-white">
                      Hostel Maintenance & Repair Requests
                    </h3>
                    <p className="text-xs text-gray-500 dark:text-gray-400">
                      Live issue tracker for lodged student repair tickets across your properties
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => fetchAgentMaintenanceTickets()}
                    disabled={loadingAgentTickets}
                    className="px-3.5 py-2 rounded-xl text-xs font-bold bg-gray-100 hover:bg-gray-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-gray-700 dark:text-gray-200 transition-colors flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <Clock className={`w-3.5 h-3.5 ${loadingAgentTickets ? 'animate-spin' : ''}`} />
                    <span>Refresh</span>
                  </button>
                </div>
              </div>

              {/* Summary Stats Grid */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2">
                <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
                  <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block">Total Tickets</span>
                  <span className="text-xl font-black text-slate-900 dark:text-white">{agentMaintenanceTickets.length}</span>
                </div>
                <div className="p-3.5 rounded-2xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/50">
                  <span className="text-[10px] font-bold text-amber-700 dark:text-amber-400 uppercase tracking-wider block">Action Needed</span>
                  <span className="text-xl font-black text-amber-900 dark:text-amber-200">
                    {agentMaintenanceTickets.filter(t => t.status === 'SUBMITTED').length}
                  </span>
                </div>
                <div className="p-3.5 rounded-2xl bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-800/50">
                  <span className="text-[10px] font-bold text-blue-700 dark:text-blue-400 uppercase tracking-wider block">In Progress</span>
                  <span className="text-xl font-black text-blue-900 dark:text-blue-200">
                    {agentMaintenanceTickets.filter(t => t.status === 'IN_PROGRESS' || t.status === 'RECEIVED').length}
                  </span>
                </div>
                <div className="p-3.5 rounded-2xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/50">
                  <span className="text-[10px] font-bold text-emerald-700 dark:text-emerald-400 uppercase tracking-wider block">Resolved & Closed</span>
                  <span className="text-xl font-black text-emerald-900 dark:text-emerald-200">
                    {agentMaintenanceTickets.filter(t => t.status === 'RESOLVED' || t.status === 'CLOSED').length}
                  </span>
                </div>
              </div>
            </div>

            {/* Filter Tabs & Search Controls */}
            <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between">
              {/* Status Filter Pills */}
              <div className="flex items-center gap-1.5 overflow-x-auto pb-1 sm:pb-0 scrollbar-none">
                {[
                  { id: 'ALL', label: 'All', count: agentMaintenanceTickets.length },
                  { id: 'SUBMITTED', label: 'New / Submitted', count: agentMaintenanceTickets.filter(t => t.status === 'SUBMITTED').length },
                  { id: 'RECEIVED', label: 'Acknowledged', count: agentMaintenanceTickets.filter(t => t.status === 'RECEIVED').length },
                  { id: 'IN_PROGRESS', label: 'In Progress', count: agentMaintenanceTickets.filter(t => t.status === 'IN_PROGRESS').length },
                  { id: 'RESOLVED', label: 'Resolved', count: agentMaintenanceTickets.filter(t => t.status === 'RESOLVED').length },
                  { id: 'CLOSED', label: 'Closed', count: agentMaintenanceTickets.filter(t => t.status === 'CLOSED').length }
                ].map(filterTab => (
                  <button
                    key={filterTab.id}
                    onClick={() => setAgentTicketFilter(filterTab.id as any)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap cursor-pointer transition-all flex items-center gap-1.5 ${
                      agentTicketFilter === filterTab.id
                        ? 'bg-emerald-800 text-white shadow-xs'
                        : 'bg-white dark:bg-slate-800 text-gray-600 dark:text-gray-300 hover:bg-gray-100 border border-gray-200 dark:border-slate-700'
                    }`}
                  >
                    <span>{filterTab.label}</span>
                    <span className={`px-1.5 py-0.2 rounded-full text-[10px] ${
                      agentTicketFilter === filterTab.id
                        ? 'bg-white/20 text-white'
                        : 'bg-gray-100 dark:bg-slate-700 text-gray-700 dark:text-gray-300'
                    }`}>
                      {filterTab.count}
                    </span>
                  </button>
                ))}
              </div>

              {/* Search Box */}
              <div className="relative min-w-[240px]">
                <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  placeholder="Search code, room, category, tenant..."
                  value={agentTicketSearch}
                  onChange={e => setAgentTicketSearch(e.target.value)}
                  className="w-full pl-9 pr-3 py-2 text-xs rounded-xl bg-white dark:bg-slate-800 border border-gray-200 dark:border-slate-700 text-gray-900 dark:text-white placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>
            </div>

            {/* Tickets Grid / Cards */}
            {loadingAgentTickets ? (
              <div className="p-12 text-center bg-white dark:bg-slate-900 rounded-3xl border border-gray-200 dark:border-slate-800">
                <Clock className="w-8 h-8 text-emerald-600 animate-spin mx-auto mb-2" />
                <p className="text-xs text-gray-500">Loading maintenance tickets...</p>
              </div>
            ) : agentMaintenanceTickets
                .filter(t => {
                  if (agentTicketFilter !== 'ALL' && t.status !== agentTicketFilter) return false;
                  if (!agentTicketSearch.trim()) return true;
                  const q = agentTicketSearch.toLowerCase();
                  return (
                    (t.ticket_code && t.ticket_code.toLowerCase().includes(q)) ||
                    (t.category && t.category.toLowerCase().includes(q)) ||
                    (t.custom_category && t.custom_category.toLowerCase().includes(q)) ||
                    (t.property_title && t.property_title.toLowerCase().includes(q)) ||
                    (t.student_name && t.student_name.toLowerCase().includes(q)) ||
                    (t.room_number && t.room_number.toLowerCase().includes(q)) ||
                    (t.description && t.description.toLowerCase().includes(q))
                  );
                }).length === 0 ? (
              <div className="p-12 text-center bg-white dark:bg-slate-900 rounded-3xl border border-gray-200 dark:border-slate-800 space-y-3">
                <div className="w-14 h-14 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center mx-auto">
                  <CheckCircle2 className="w-8 h-8" />
                </div>
                <h4 className="text-sm font-bold text-gray-900 dark:text-white">No Maintenance Tickets Found</h4>
                <p className="text-xs text-gray-500 max-w-sm mx-auto">
                  {agentTicketSearch
                    ? 'No tickets match your search criteria. Try a different query.'
                    : 'All maintenance requests for this filter have been handled! Great job keeping your properties in top shape.'}
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {agentMaintenanceTickets
                  .filter(t => {
                    if (agentTicketFilter !== 'ALL' && t.status !== agentTicketFilter) return false;
                    if (!agentTicketSearch.trim()) return true;
                    const q = agentTicketSearch.toLowerCase();
                    return (
                      (t.ticket_code && t.ticket_code.toLowerCase().includes(q)) ||
                      (t.category && t.category.toLowerCase().includes(q)) ||
                      (t.custom_category && t.custom_category.toLowerCase().includes(q)) ||
                      (t.property_title && t.property_title.toLowerCase().includes(q)) ||
                      (t.student_name && t.student_name.toLowerCase().includes(q)) ||
                      (t.room_number && t.room_number.toLowerCase().includes(q)) ||
                      (t.description && t.description.toLowerCase().includes(q))
                    );
                  })
                  .map(t => {
                    let attachments: any[] = [];
                    try {
                      attachments = typeof t.attachments_json === 'string'
                        ? JSON.parse(t.attachments_json)
                        : (t.attachments_json || []);
                    } catch (e) {
                      attachments = [];
                    }

                    return (
                      <div
                        key={t.id}
                        className="bg-white dark:bg-slate-900 rounded-3xl p-5 border border-gray-200 dark:border-slate-800 shadow-xs hover:border-emerald-400 transition-all space-y-4 flex flex-col justify-between"
                      >
                        <div className="space-y-3">
                          {/* Top Badges */}
                          <div className="flex items-start justify-between gap-2 flex-wrap">
                            <div className="flex items-center gap-2">
                              <span className="font-mono text-xs font-black text-blue-600 dark:text-blue-400 bg-blue-50 dark:bg-blue-950/60 px-2.5 py-1 rounded-xl border border-blue-200 dark:border-blue-800">
                                {t.ticket_code}
                              </span>
                              {t.priority === 'EMERGENCY' ? (
                                <span className="px-2 py-0.5 rounded-lg text-[10px] font-black bg-rose-600 text-white animate-pulse">EMERGENCY</span>
                              ) : t.priority === 'HIGH' ? (
                                <span className="px-2 py-0.5 rounded-lg text-[10px] font-black bg-rose-100 text-rose-700 border border-rose-200">HIGH</span>
                              ) : t.priority === 'MEDIUM' ? (
                                <span className="px-2 py-0.5 rounded-lg text-[10px] font-black bg-amber-100 text-amber-800 border border-amber-200">MEDIUM</span>
                              ) : (
                                <span className="px-2 py-0.5 rounded-lg text-[10px] font-bold bg-slate-100 text-slate-700">LOW</span>
                              )}
                            </div>

                            {/* Status Badge */}
                            <div>
                              {t.status === 'SUBMITTED' ? (
                                <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black bg-blue-100 dark:bg-blue-950 text-blue-700 dark:text-blue-300 border border-blue-200">SUBMITTED</span>
                              ) : t.status === 'RECEIVED' ? (
                                <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black bg-purple-100 dark:bg-purple-950 text-purple-700 dark:text-purple-300 border border-purple-200">ACKNOWLEDGED</span>
                              ) : t.status === 'IN_PROGRESS' ? (
                                <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black bg-amber-100 dark:bg-amber-950 text-amber-700 dark:text-amber-300 border border-amber-200 flex items-center gap-1">
                                  <Clock className="w-2.5 h-2.5 animate-spin" /> IN PROGRESS
                                </span>
                              ) : t.status === 'RESOLVED' ? (
                                <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 border border-emerald-200 flex items-center gap-1">
                                  <CheckCircle2 className="w-2.5 h-2.5" /> RESOLVED
                                </span>
                              ) : (
                                <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-300">CLOSED</span>
                              )}
                            </div>
                          </div>

                          {/* Property & Room */}
                          <div>
                            <h4 className="text-sm font-black text-gray-900 dark:text-white flex items-center gap-1.5">
                              <Building2 className="w-4 h-4 text-emerald-600 shrink-0" />
                              <span>{t.property_title}</span>
                              <span className="text-emerald-700 font-bold">• Room {t.room_number}</span>
                            </h4>
                            <div className="flex items-center gap-2 mt-1 text-xs text-gray-500">
                              <span>Category:</span>
                              <strong className="text-gray-800 dark:text-gray-200">
                                {t.custom_category ? `${t.custom_category} (Custom)` : t.category}
                              </strong>
                            </div>
                          </div>

                          {/* Tenant Info Card */}
                          <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs">
                            <div>
                              <span className="font-bold text-gray-900 dark:text-white block">{t.student_name || 'Lodged Tenant'}</span>
                              <span className="text-[11px] text-gray-500">{t.student_email}</span>
                            </div>
                            {t.student_phone && (
                              <a
                                href={`tel:${t.student_phone}`}
                                className="px-2.5 py-1 rounded-xl bg-white dark:bg-slate-700 border border-gray-200 dark:border-slate-600 text-gray-700 dark:text-gray-200 text-xs font-bold hover:text-emerald-600 flex items-center gap-1.5 transition-colors"
                              >
                                <Phone className="w-3 h-3 text-emerald-600" />
                                <span>{t.student_phone}</span>
                              </a>
                            )}
                          </div>

                          {/* Issue Description */}
                          <p className="text-xs text-gray-700 dark:text-gray-300 leading-relaxed bg-slate-50/50 dark:bg-slate-800/30 p-3 rounded-2xl border border-gray-100 dark:border-slate-800">
                            {t.description}
                          </p>

                          {/* Attachments Preview (Photos & 100MB Videos) */}
                          {attachments.length > 0 && (
                            <div className="space-y-1.5">
                              <span className="text-[11px] font-bold text-gray-500 uppercase tracking-wider block">
                                Media Attachments ({attachments.length})
                              </span>
                              <div className="grid grid-cols-2 gap-2">
                                {attachments.map((att, idx) => {
                                  const isVideo = att.type === 'video' || (typeof att.url === 'string' && (att.url.endsWith('.mp4') || att.url.endsWith('.webm') || att.url.endsWith('.mov')));
                                  return (
                                    <div key={idx} className="relative rounded-xl overflow-hidden border border-gray-200 dark:border-slate-700 bg-black">
                                      {isVideo ? (
                                        <video
                                          src={att.url}
                                          controls
                                          className="w-full max-h-36 object-contain bg-black"
                                          preload="metadata"
                                        />
                                      ) : (
                                        <a href={att.url} target="_blank" rel="noopener noreferrer">
                                          <img
                                            src={att.url}
                                            alt={att.name || `Attachment ${idx + 1}`}
                                            className="w-full h-28 object-cover hover:opacity-90 transition-opacity"
                                          />
                                        </a>
                                      )}
                                    </div>
                                  );
                                })}
                              </div>
                            </div>
                          )}
                        </div>

                        {/* Action Buttons */}
                        <div className="pt-3 border-t border-gray-100 dark:border-slate-800 space-y-2">
                          <div className="flex flex-wrap items-center gap-2">
                            {t.status === 'SUBMITTED' && (
                              <>
                                <button
                                  onClick={() => handleAgentStatusUpdate(t.id, 'RECEIVED')}
                                  disabled={updatingAgentStatus}
                                  className="flex-1 py-2 px-3 rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-xs font-bold transition-all shadow-xs cursor-pointer flex items-center justify-center gap-1.5 disabled:opacity-50"
                                >
                                  <Check className="w-3.5 h-3.5" />
                                  <span>Acknowledge</span>
                                </button>
                                <button
                                  onClick={() => handleAgentStatusUpdate(t.id, 'IN_PROGRESS')}
                                  disabled={updatingAgentStatus}
                                  className="flex-1 py-2 px-3 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold transition-all shadow-xs cursor-pointer flex items-center justify-center gap-1.5 disabled:opacity-50"
                                >
                                  <Clock className="w-3.5 h-3.5" />
                                  <span>In Progress</span>
                                </button>
                              </>
                            )}

                            {t.status === 'RECEIVED' && (
                              <>
                                <button
                                  onClick={() => handleAgentStatusUpdate(t.id, 'IN_PROGRESS')}
                                  disabled={updatingAgentStatus}
                                  className="flex-1 py-2 px-3 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold transition-all shadow-xs cursor-pointer flex items-center justify-center gap-1.5 disabled:opacity-50"
                                >
                                  <Clock className="w-3.5 h-3.5" />
                                  <span>Set In Progress</span>
                                </button>
                                <button
                                  onClick={() => handleAgentStatusUpdate(t.id, 'RESOLVED')}
                                  disabled={updatingAgentStatus}
                                  className="flex-1 py-2 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition-all shadow-xs cursor-pointer flex items-center justify-center gap-1.5 disabled:opacity-50"
                                >
                                  <CheckCircle2 className="w-3.5 h-3.5" />
                                  <span>Mark Resolved</span>
                                </button>
                              </>
                            )}

                            {t.status === 'IN_PROGRESS' && (
                              <button
                                onClick={() => handleAgentStatusUpdate(t.id, 'RESOLVED')}
                                disabled={updatingAgentStatus}
                                className="w-full py-2 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition-all shadow-xs cursor-pointer flex items-center justify-center gap-1.5 disabled:opacity-50"
                              >
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                <span>Mark Resolved</span>
                              </button>
                            )}

                            {t.status === 'RESOLVED' && (
                              <>
                                <button
                                  onClick={() => handleAgentStatusUpdate(t.id, 'CLOSED')}
                                  disabled={updatingAgentStatus}
                                  className="flex-1 py-2 px-3 rounded-xl bg-slate-700 hover:bg-slate-800 text-white text-xs font-bold transition-all shadow-xs cursor-pointer flex items-center justify-center gap-1.5 disabled:opacity-50"
                                >
                                  <CheckCheck className="w-3.5 h-3.5" />
                                  <span>Close Ticket</span>
                                </button>
                                <button
                                  onClick={() => handleAgentStatusUpdate(t.id, 'IN_PROGRESS')}
                                  disabled={updatingAgentStatus}
                                  className="flex-1 py-2 px-3 rounded-xl bg-gray-100 hover:bg-gray-200 text-gray-700 text-xs font-bold transition-all cursor-pointer flex items-center justify-center gap-1.5 disabled:opacity-50"
                                >
                                  <span>Reopen</span>
                                </button>
                              </>
                            )}

                            {t.status === 'CLOSED' && (
                              <button
                                onClick={() => handleAgentStatusUpdate(t.id, 'IN_PROGRESS')}
                                disabled={updatingAgentStatus}
                                className="w-full py-2 px-3 rounded-xl bg-gray-100 hover:bg-gray-200 text-gray-700 text-xs font-bold transition-all cursor-pointer flex items-center justify-center gap-1.5 disabled:opacity-50"
                              >
                                <span>Reopen Ticket</span>
                              </button>
                            )}
                          </div>

                          {/* Timeline & Notes CTA */}
                          <button
                            onClick={() => {
                              setSelectedAgentTicket(t);
                              fetchAgentTicketDetail(t.id);
                            }}
                            className="w-full py-2 px-3 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer"
                          >
                            <MessageSquare className="w-3.5 h-3.5 text-blue-600" />
                            <span>View Timeline & Send Note ({t.ticket_code})</span>
                            <ChevronRight className="w-3 h-3 text-gray-400" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
              </div>
            )}

            {/* Ticket Timeline Modal */}
            {selectedAgentTicket && (
              <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-900/80 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6 animate-fadeIn">
                <div className="bg-white dark:bg-slate-900 rounded-3xl max-w-2xl w-full max-h-[90vh] overflow-y-auto shadow-2xl border border-slate-200 dark:border-slate-800 flex flex-col">
                  {/* Modal Header */}
                  <div className="p-5 border-b border-gray-100 dark:border-slate-800 flex items-center justify-between sticky top-0 bg-white/95 dark:bg-slate-900/95 backdrop-blur z-10">
                    <div className="flex items-center gap-3">
                      <div className="p-2 rounded-xl bg-blue-100 dark:bg-blue-900/50 text-blue-600">
                        <Wrench className="w-5 h-5" />
                      </div>
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-xs font-black text-blue-600 dark:text-blue-400">
                            {selectedAgentTicket.ticket_code}
                          </span>
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                            {selectedAgentTicket.status}
                          </span>
                        </div>
                        <h4 className="text-sm font-bold text-gray-900 dark:text-white mt-0.5">
                          {selectedAgentTicket.property_title} • Room {selectedAgentTicket.room_number}
                        </h4>
                      </div>
                    </div>
                    <button
                      onClick={() => setSelectedAgentTicket(null)}
                      className="p-2 text-gray-400 hover:text-gray-600 rounded-full hover:bg-gray-100 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      <X className="w-5 h-5" />
                    </button>
                  </div>

                  {/* Modal Body: Updates Timeline */}
                  <div className="p-5 sm:p-6 space-y-5 flex-1">
                    {/* Tenant & Issue Summary */}
                    <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 space-y-2">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-gray-500">Reported by:</span>
                        <strong className="text-gray-900 dark:text-white">{selectedAgentTicket.student_name} ({selectedAgentTicket.student_phone || 'No phone'})</strong>
                      </div>
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-gray-500">Category:</span>
                        <strong className="text-gray-900 dark:text-white">{selectedAgentTicket.custom_category || selectedAgentTicket.category}</strong>
                      </div>
                      <p className="text-xs text-gray-700 dark:text-gray-300 pt-2 border-t border-slate-200 dark:border-slate-700">
                        {selectedAgentTicket.description}
                      </p>
                    </div>

                    {/* Timeline List */}
                    <div className="space-y-3">
                      <h5 className="text-xs font-bold text-gray-500 uppercase tracking-wider">
                        Progress History & Communications ({agentTicketUpdates.length})
                      </h5>

                      {agentTicketUpdates.length === 0 ? (
                        <p className="text-xs text-gray-400 italic text-center py-4">No progress notes yet.</p>
                      ) : (
                        <div className="space-y-3 relative before:absolute before:inset-0 before:left-3 before:w-0.5 before:bg-slate-200 dark:before:bg-slate-700">
                          {agentTicketUpdates.map(u => (
                            <div key={u.id} className="relative flex items-start gap-3 pl-1">
                              <div className="w-5 h-5 rounded-full bg-blue-600 text-white flex items-center justify-center shrink-0 shadow-xs z-10 text-[9px] font-black">
                                {u.sender_role === 'STUDENT' ? 'S' : 'A'}
                              </div>
                              <div className="flex-1 p-3 rounded-2xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 space-y-1">
                                <div className="flex items-center justify-between text-[11px]">
                                  <span className="font-bold text-slate-800 dark:text-slate-200">
                                    {u.sender_role === 'STUDENT' ? 'Student' : u.sender_role === 'PROVIDER' ? 'Agent (You)' : 'HostelEase Admin'}
                                  </span>
                                  <span className="text-slate-400">
                                    {new Date(u.created_at).toLocaleString([], { dateStyle: 'short', timeStyle: 'short' })}
                                  </span>
                                </div>
                                <p className="text-xs text-slate-700 dark:text-slate-300">{u.message}</p>
                                {u.status_change && (
                                  <span className="inline-block mt-1 text-[10px] font-bold px-2 py-0.5 rounded bg-blue-100 dark:bg-blue-900 text-blue-800 dark:text-blue-200">
                                    Status updated: {u.status_change}
                                  </span>
                                )}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* Post Update Note Form */}
                    <form onSubmit={handleAgentAddNote} className="space-y-3 pt-4 border-t border-gray-100 dark:border-slate-800">
                      <label className="block text-xs font-bold text-gray-700 dark:text-gray-300">
                        Post Timeline Note to Student
                      </label>
                      <textarea
                        rows={3}
                        value={agentNewNote}
                        onChange={e => setAgentNewNote(e.target.value)}
                        placeholder="e.g. Electrician scheduled for 2:00 PM today. Please ensure room is accessible..."
                        className="w-full p-3 rounded-2xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-gray-900 dark:text-white placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-emerald-500 resize-none"
                      />
                      <div className="flex items-center justify-end gap-2">
                        <button
                          type="submit"
                          disabled={submittingAgentNote || !agentNewNote.trim()}
                          className="px-4 py-2 rounded-xl bg-emerald-800 hover:bg-emerald-900 text-white text-xs font-bold transition-all shadow-xs flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                        >
                          <Send className="w-3.5 h-3.5" />
                          <span>{submittingAgentNote ? 'Sending...' : 'Send Note to Student'}</span>
                        </button>
                      </div>
                    </form>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* TAB 6: INSPECTIONS */}
        {activeTab === 'inspections' && (
          <ProviderInspectionDashboard
            targetInspectionId={targetInspectionId}
            onShowToast={onShowToast}
            onOpenConversation={onOpenConversation || (() => {})}
          />
        )}

        {/* TAB 7: FINANCIALS & REVENUE */}
        {activeTab === 'financials' && (
          <ProviderFinancialDashboard onShowToast={onShowToast} />
        )}

        {/* TAB 8: MESSAGES & STUDENT INQUIRIES */}
        {activeTab === 'messages' && (
          <div className="space-y-6">
            
            {/* Top Quick Actions & Template Bar */}
            <div className="bg-white p-5 rounded-2xl border border-gray-200 shadow-xs space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-base font-bold text-gray-900">Student Inquiries & Direct Messaging</h3>
                  <p className="text-xs text-gray-500">Live chat with prospective students inquiring about your hostels</p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => fetchConversations()}
                    className="px-3 py-1.5 bg-gray-100 hover:bg-gray-200 text-gray-700 text-xs font-bold rounded-xl transition-colors cursor-pointer"
                  >
                    Refresh Chats
                  </button>
                  <button
                    onClick={() => setNewQuickReplyModal(true)}
                    className="px-3 py-1.5 bg-emerald-800 hover:bg-emerald-900 text-white text-xs font-bold rounded-xl shadow-xs transition-colors flex items-center gap-1 cursor-pointer"
                  >
                    + Add Quick Reply Template
                  </button>
                </div>
              </div>

              {/* Quick Reply Badges */}
              {quickReplies.length > 0 && (
                <div className="pt-2 border-t border-gray-100 flex items-center gap-2 overflow-x-auto pb-1">
                  <span className="text-[11px] font-bold text-gray-400 shrink-0">Templates:</span>
                  {quickReplies.map(qr => (
                    <button
                      key={qr.id}
                      onClick={() => setMessageReplyText(qr.messageText)}
                      className="px-2.5 py-1 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-900 rounded-lg text-xs font-medium shrink-0 transition-colors flex items-center gap-1.5 cursor-pointer"
                      title={qr.messageText}
                    >
                      <span>{qr.title}</span>
                      <span className="text-[10px] text-emerald-600">↳ Insert</span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Two-Pane Messaging Interface */}
            <div className="bg-white border border-gray-200 rounded-2xl shadow-xs overflow-hidden grid lg:grid-cols-12 min-h-[620px]">
              
              {/* Left Column: Student Conversations List */}
              <div className={`lg:col-span-4 border-r border-gray-200 flex flex-col bg-gray-50/50 ${activeConversationId ? 'hidden lg:flex' : 'flex'}`}>
                
                {/* Search Bar */}
                <div className="p-3.5 border-b border-gray-200 bg-white">
                  <div className="relative">
                    <Search className="w-4 h-4 text-gray-400 absolute left-3 top-2.5" />
                    <input
                      type="text"
                      placeholder="Search student or hostel..."
                      value={conversationSearch}
                      onChange={e => setConversationSearch(e.target.value)}
                      className="w-full pl-9 pr-3 py-1.5 text-xs bg-gray-50 border border-gray-200 rounded-xl focus:ring-2 focus:ring-emerald-500 focus:outline-none"
                    />
                  </div>
                </div>

                {/* Conversations Scrollable List */}
                <div className="flex-1 overflow-y-auto divide-y divide-gray-100 max-h-[560px]">
                  {conversations.length === 0 ? (
                    <div className="text-center py-16 px-4 space-y-2">
                      <MessageSquare className="w-8 h-8 text-gray-300 mx-auto" />
                      <p className="text-xs font-bold text-gray-500">No active student inquiries</p>
                      <p className="text-[11px] text-gray-400">When students ask questions about your rooms, they will show here.</p>
                    </div>
                  ) : (
                    conversations
                      .filter(c => {
                        if (!conversationSearch.trim()) return true;
                        const q = conversationSearch.toLowerCase();
                        return (
                          (c.studentName && c.studentName.toLowerCase().includes(q)) ||
                          (c.propertyTitle && c.propertyTitle.toLowerCase().includes(q)) ||
                          (c.lastMessageText && c.lastMessageText.toLowerCase().includes(q))
                        );
                      })
                      .map(conv => {
                        const isSelected = activeConversationId === conv.id;
                        const hasUnread = (conv.unreadCount || 0) > 0;
                        return (
                          <div
                            key={conv.id}
                            onClick={() => {
                              selectAndLoadConversation(conv.id, conv);
                            }}
                            className={`p-3.5 cursor-pointer transition-all flex items-start gap-3 ${
                              isSelected
                                ? 'bg-emerald-50/90 border-l-4 border-emerald-800'
                                : hasUnread
                                ? 'bg-amber-50/60 hover:bg-amber-100/60'
                                : 'hover:bg-gray-100/70'
                            }`}
                          >
                            <button
                              type="button"
                              onClick={(e) => {
                                if (conv.avatarUrl) {
                                  e.stopPropagation();
                                  setFullScreenImage({
                                    imageUrl: getMediaUrl(conv.avatarUrl),
                                    title: conv.studentName || 'Student',
                                    subtitle: conv.propertyTitle,
                                    isOnline: conv.isOnline,
                                    presenceText: formatPresence(conv.isOnline, conv.lastSeenAt)
                                  });
                                }
                              }}
                              className={`relative shrink-0 rounded-full group ${conv.avatarUrl ? 'cursor-pointer hover:scale-105 transition-transform' : ''}`}
                              title={conv.avatarUrl ? `View ${conv.studentName}'s photo` : conv.studentName}
                            >
                              {conv.avatarUrl ? (
                                <img
                                  src={getMediaUrl(conv.avatarUrl)}
                                  alt={conv.studentName}
                                  className="w-9 h-9 rounded-full object-cover shadow-xs border border-gray-200"
                                  onError={(e) => {
                                    (e.currentTarget as HTMLElement).style.display = 'none';
                                    (e.currentTarget.parentElement?.querySelector('.provider-list-fallback') as HTMLElement)?.style.setProperty('display', 'flex');
                                  }}
                                />
                              ) : null}
                              <div className={`provider-list-fallback w-9 h-9 rounded-full bg-emerald-800 text-white font-bold text-xs items-center justify-center shrink-0 shadow-xs ${conv.avatarUrl ? 'hidden' : 'flex'}`}>
                                {conv.studentName?.charAt(0) || 'S'}
                              </div>
                              <span 
                                className={`absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full border-2 border-white ${
                                  conv.isOnline ? 'bg-emerald-500 animate-pulse' : 'bg-gray-400'
                                }`}
                                title={conv.isOnline ? 'Online now' : formatPresence(conv.isOnline, conv.lastSeenAt)}
                              />
                            </button>
                            <div className="flex-1 min-w-0">
                              <div className="flex items-center justify-between mb-0.5">
                                <h5 className="text-xs font-bold text-gray-900 truncate">
                                  {conv.studentName || 'Student'}
                                </h5>
                                <span className="text-[10px] text-gray-400 shrink-0 ml-1">
                                  {conv.lastMessageAt ? new Date(conv.lastMessageAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : ''}
                                </span>
                              </div>
                              <p className="text-[11px] font-semibold text-emerald-800 truncate mb-1">
                                {conv.propertyTitle}
                              </p>
                              <div className="flex items-center justify-between">
                                <p className="text-[11px] text-gray-500 truncate flex-1 pr-2">
                                  {conv.lastMessageText || 'No message yet'}
                                </p>
                                {hasUnread && (
                                  <span className="px-1.5 py-0.5 bg-rose-600 text-white text-[9px] font-black rounded-full">
                                    New
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>
                        );
                      })
                  )}
                </div>

              </div>

              {/* Right Column: Active Conversation & Reply Thread */}
              <div className={`lg:col-span-8 flex flex-col bg-white ${!activeConversationId ? 'hidden lg:flex' : 'flex'}`}>
                {activeDetail ? (
                  <>
                    {/* Conversation Header */}
                    {(() => {
                      const student = activeDetail.conversation.student;
                      const studentName = student?.name || 'Student';
                      const studentAvatar = student?.avatarUrl || activeDetail.conversation.property?.coverImage;
                      const isOnline = student?.isOnline ?? false;
                      const lastSeenAt = student?.lastSeenAt ?? null;
                      const presenceText = formatPresence(isOnline, lastSeenAt);

                      return (
                        <div className="p-4 border-b border-gray-200 bg-white flex items-center justify-between gap-4">
                          <div className="flex items-center gap-3">
                            {/* Mobile Back Button */}
                            <button
                              type="button"
                              onClick={() => {
                                setActiveConversationId(null);
                                setActiveDetail(null);
                              }}
                              className="lg:hidden p-2 text-gray-500 hover:text-gray-700 bg-gray-100 hover:bg-gray-200 rounded-xl cursor-pointer shrink-0"
                              aria-label="Back to inquiries"
                            >
                              <ChevronLeft className="w-5 h-5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                if (studentAvatar) {
                                  setFullScreenImage({
                                    imageUrl: getMediaUrl(studentAvatar),
                                    title: studentName,
                                    subtitle: `Inquiring for ${activeDetail.conversation.property?.title}`,
                                    isOnline,
                                    presenceText
                                  });
                                }
                              }}
                              className={`relative shrink-0 rounded-full group ${studentAvatar ? 'cursor-pointer hover:scale-105 transition-transform' : ''}`}
                              title={studentAvatar ? `View ${studentName}'s photo` : studentName}
                            >
                              {studentAvatar ? (
                                <img
                                  src={getMediaUrl(studentAvatar)}
                                  alt={studentName}
                                  className="w-10 h-10 rounded-full object-cover shadow-xs border border-gray-200"
                                  onError={(e) => {
                                    (e.currentTarget as HTMLElement).style.display = 'none';
                                    (e.currentTarget.parentElement?.querySelector('.provider-header-fallback') as HTMLElement)?.style.setProperty('display', 'flex');
                                  }}
                                />
                              ) : null}
                              <div className={`provider-header-fallback w-10 h-10 rounded-full bg-emerald-800 text-white font-black text-sm items-center justify-center shadow-xs ${studentAvatar ? 'hidden' : 'flex'}`}>
                                {studentName.charAt(0)}
                              </div>
                              <span
                                className={`absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full border-2 border-white ${
                                  isOnline ? 'bg-emerald-500 animate-pulse' : 'bg-gray-400'
                                }`}
                                title={isOnline ? 'Online now' : presenceText}
                              />
                            </button>
                            <div>
                              <div className="flex items-center gap-2">
                                <h4 className="text-sm font-bold text-gray-900">
                                  {studentName}
                                </h4>
                                <span className="px-2 py-0.5 bg-emerald-100 text-emerald-800 text-[10px] font-bold rounded-full">
                                  Prospective Tenant
                                </span>
                              </div>
                              <p className="text-xs text-gray-500 flex items-center gap-1.5 mt-0.5">
                                <span className={`w-1.5 h-1.5 rounded-full ${isOnline ? 'bg-emerald-500 animate-pulse' : 'bg-gray-400'}`} />
                                <span className={isOnline ? 'text-emerald-700 font-semibold' : 'text-gray-500'}>
                                  {presenceText}
                                </span>
                                <span>•</span>
                                <span>Inquiring: <strong className="text-emerald-800">{activeDetail.conversation.property?.title}</strong></span>
                              </p>
                            </div>
                          </div>

                          {/* Property badge */}
                          <div className="text-right hidden sm:block">
                            <span className="text-xs font-black text-gray-900">
                              {formatNaira(activeDetail.conversation.property?.rentAmount || 0)}/yr
                            </span>
                            <p className="text-[10px] text-gray-400">Total: {formatNaira(activeDetail.conversation.property?.totalMandatoryCost || 0)}</p>
                          </div>
                        </div>
                      );
                    })()}

                    {/* Messages Feed */}
                    <div className="flex-1 p-5 overflow-y-auto space-y-4 bg-gray-50/40 max-h-[460px]">
                      {messagesLoading && (!activeDetail.messages || activeDetail.messages.length === 0) ? (
                        <div className="text-center py-16">
                          <div className="w-6 h-6 border-2 border-emerald-800 border-t-transparent rounded-full animate-spin mx-auto mb-2" />
                          <p className="text-xs text-gray-500">Loading conversation history...</p>
                        </div>
                      ) : activeDetail.messages.length === 0 ? (
                        <div className="text-center py-16 text-gray-400 text-xs">
                          No messages in this inquiry thread yet.
                        </div>
                      ) : (
                        activeDetail.messages.map((msg: MessageItem) => {
                          const isAutoReply = Boolean(msg.metadata?.isAutoReply || (msg as any).isAutoReply || msg.metadata?.automated);
                          const isMe = !isAutoReply && (Boolean(user?.id && msg.senderId === user.id) || Boolean(user?.email && (msg as any).senderEmail && (msg as any).senderEmail.toLowerCase() === user.email.toLowerCase()));
                          const senderLabel = isAutoReply
                            ? '🤖 Hostel Ease Automated Assistant'
                            : isMe
                            ? 'You (Agent)'
                            : activeDetail.conversation.student?.name || 'Student';

                          const replyToText = msg.metadata?.replyToText;
                          const replyToSender = msg.metadata?.replyToSender;
                          const reactions: Record<string, string[]> = msg.metadata?.reactions || {};
                          const reactionEntries = Object.entries(reactions);
                          const isSwiping = swipingMessageId === msg.id;
                          const showPicker = activeReactionPickerMessageId === msg.id;

                          return (
                            <div
                              key={msg.id}
                              className={`group relative flex flex-col ${isMe ? 'items-end' : 'items-start'} my-1`}
                              onTouchStart={!isMe ? (e) => handleTouchStart(e, msg) : undefined}
                              onTouchMove={!isMe ? (e) => handleTouchMove(e, msg) : undefined}
                              onTouchEnd={!isMe ? (e) => handleTouchEnd(e, msg) : undefined}
                              style={{
                                transform: isSwiping ? `translateX(${swipeOffset}px)` : undefined,
                                transition: isSwiping ? 'none' : 'transform 0.2s ease-out'
                              }}
                            >
                              {/* Mobile Swipe to reply visual cue */}
                              {isSwiping && swipeOffset > 20 && (
                                <div className="absolute left-[-32px] top-1/2 -translate-y-1/2 p-1.5 bg-emerald-100 text-emerald-800 rounded-full shadow-xs">
                                  <Reply className="w-3.5 h-3.5" />
                                </div>
                              )}

                              {/* Sender Header */}
                              <div className="flex items-center gap-1.5 mb-1 px-1">
                                <span className="text-[10px] font-bold text-gray-500">
                                  {senderLabel}
                                </span>
                                <span className="text-[9px] text-gray-400">
                                  {new Date(msg.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                                </span>
                              </div>

                              <div className="relative max-w-[85%] sm:max-w-md">
                                {/* Desktop Hover Action Bar */}
                                <div className={`hidden sm:flex items-center gap-1 absolute -top-3.5 ${isMe ? 'left-0 -translate-x-full pr-1.5' : 'right-0 translate-x-full pl-1.5'} opacity-0 group-hover:opacity-100 transition-opacity z-10 bg-white/95 backdrop-blur dark:bg-slate-800 border border-gray-200 dark:border-slate-700 shadow-sm rounded-full px-1.5 py-0.5`}>
                                  <button
                                    type="button"
                                    onClick={() => setReplyingToMessage(msg)}
                                    className="p-1 hover:bg-gray-100 dark:hover:bg-slate-700 rounded-full text-gray-500 hover:text-emerald-700 transition-colors"
                                    title="Reply"
                                  >
                                    <Reply className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setActiveReactionPickerMessageId(showPicker ? null : msg.id)}
                                    className="p-1 hover:bg-gray-100 dark:hover:bg-slate-700 rounded-full text-gray-500 hover:text-amber-500 transition-colors"
                                    title="React"
                                  >
                                    <Smile className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      navigator.clipboard?.writeText(msg.content);
                                      onShowToast('Copied to clipboard', 'info');
                                    }}
                                    className="p-1 hover:bg-gray-100 dark:hover:bg-slate-700 rounded-full text-gray-500 hover:text-gray-800 transition-colors"
                                    title="Copy Text"
                                  >
                                    <Copy className="w-3.5 h-3.5" />
                                  </button>
                                </div>

                                {/* Reaction Picker Popover */}
                                {showPicker && (
                                  <div className={`absolute z-20 -top-11 ${isMe ? 'right-0' : 'left-0'} flex items-center gap-1.5 bg-white dark:bg-slate-800 border border-gray-200 dark:border-slate-700 rounded-full px-2.5 py-1 shadow-lg animate-in fade-in zoom-in-95 duration-100`}>
                                    {['❤️', '👍', '😂', '😮', '😢', '🙏'].map(emoji => (
                                      <button
                                        key={emoji}
                                        type="button"
                                        onClick={() => {
                                          handleToggleReaction(msg.id, emoji);
                                          setActiveReactionPickerMessageId(null);
                                        }}
                                        className="hover:scale-125 active:scale-95 transition-transform text-base p-0.5"
                                      >
                                        {emoji}
                                      </button>
                                    ))}
                                  </div>
                                )}

                                {/* Bubble Body */}
                                <div
                                  className={`p-3.5 rounded-2xl text-xs leading-relaxed shadow-xs ${
                                    isAutoReply
                                      ? 'bg-emerald-50/80 border border-emerald-300 text-slate-800 rounded-tl-none'
                                      : isMe
                                      ? 'bg-emerald-800 text-white rounded-tr-none'
                                      : 'bg-white border border-gray-200 text-gray-800 rounded-tl-none'
                                  }`}
                                >
                                  {isAutoReply && (
                                    <div className="flex items-center gap-1.5 pb-1 text-[10px] font-bold text-emerald-800 border-b border-emerald-500/20 mb-1">
                                      <Sparkles className="w-3 h-3 text-emerald-600" />
                                      <span>Automated Acknowledgement</span>
                                    </div>
                                  )}

                                  {/* Quoted Reply Preview */}
                                  {replyToText && (
                                    <div className={`mb-2 p-2 rounded-lg border-l-4 text-[11px] ${
                                      isMe 
                                        ? 'bg-emerald-900/60 border-emerald-400 text-emerald-100'
                                        : 'bg-gray-100 border-emerald-600 text-gray-700'
                                    }`}>
                                      <div className="font-bold text-[10px] text-emerald-300 mb-0.5">
                                        {replyToSender === 'PROVIDER' ? 'Agent (You)' : (activeDetail.conversation.student?.name || 'Student')}
                                      </div>
                                      <p className="line-clamp-2 truncate">{replyToText}</p>
                                    </div>
                                  )}

                                  <p className="whitespace-pre-wrap">{msg.content}</p>

                                  {isMe && (
                                    <div className="flex items-center justify-end gap-1 mt-1 text-[9px] text-emerald-200">
                                      <span>{new Date(msg.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                                      {msg.isRead ? (
                                        <span title="Read by student"><CheckCheck className="w-3.5 h-3.5 text-cyan-300" /></span>
                                      ) : (
                                        <span title="Delivered to student"><Check className="w-3.5 h-3.5 text-emerald-200" /></span>
                                      )}
                                    </div>
                                  )}
                                </div>

                                {/* Reaction Badges Below Bubble */}
                                {reactionEntries.length > 0 && (
                                  <div className={`flex flex-wrap items-center gap-1 mt-1 ${isMe ? 'justify-end' : 'justify-start'}`}>
                                    {reactionEntries.map(([emoji, users]) => {
                                      if (!users || users.length === 0) return null;
                                      const hasReacted = users.includes(user?.id || 'agent');
                                      return (
                                        <button
                                          key={emoji}
                                          type="button"
                                          onClick={() => handleToggleReaction(msg.id, emoji)}
                                          className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[11px] border transition-transform active:scale-95 ${
                                            hasReacted
                                              ? 'bg-emerald-50 border-emerald-300 text-emerald-800 font-bold shadow-xs'
                                              : 'bg-white border-gray-200 text-gray-600 hover:bg-gray-50'
                                          }`}
                                          title={`${users.length} ${users.length === 1 ? 'reaction' : 'reactions'}`}
                                        >
                                          <span>{emoji}</span>
                                          {users.length > 1 && <span className="text-[9px]">{users.length}</span>}
                                        </button>
                                      );
                                    })}
                                  </div>
                                )}
                              </div>
                            </div>
                          );
                        })
                      )}
                      <div ref={messagesEndRef} />
                    </div>

                    {/* Student Typing Indicator */}
                    {studentTyping?.isTyping && (
                      <div className="px-4 py-1.5 text-xs text-emerald-700 font-medium flex items-center gap-2 bg-emerald-50/70 border-t border-emerald-100 animate-pulse">
                        <div className="flex items-center gap-1">
                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-600 animate-bounce" />
                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-600 animate-bounce [animation-delay:0.2s]" />
                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-600 animate-bounce [animation-delay:0.4s]" />
                        </div>
                        <span>{studentTyping.userName || activeDetail.conversation.student?.name || 'Student'} is typing...</span>
                      </div>
                    )}

                    {/* Reply Preview Bar */}
                    {replyingToMessage && (
                      <div className="px-4 py-2 bg-slate-50 border-t border-gray-200 flex items-center justify-between gap-3">
                        <div className="flex items-center gap-2 min-w-0">
                          <div className="w-1 h-8 bg-emerald-600 rounded-full shrink-0" />
                          <div className="min-w-0">
                            <p className="text-[11px] font-bold text-emerald-800">
                              Replying to {replyingToMessage.senderRole === 'PROVIDER' ? 'yourself' : (activeDetail.conversation.student?.name || 'Student')}
                            </p>
                            <p className="text-[11px] text-gray-600 truncate">{replyingToMessage.content}</p>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => setReplyingToMessage(null)}
                          className="p-1 text-gray-400 hover:text-gray-600 rounded-full hover:bg-gray-200"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                    )}

                    {/* Emoji Quick Picker Toolbar */}
                    {showEmojiPicker && (
                      <div className="p-2 border-t border-gray-100 bg-gray-50 flex items-center gap-2 overflow-x-auto">
                        <span className="text-[10px] font-bold text-gray-400 shrink-0">Quick Insert:</span>
                        {['👍', '👋', '🏢', '🔑', '✅', '🙏', '😊', '📞', '📍', '💰'].map(em => (
                          <button
                            key={em}
                            type="button"
                            onClick={() => setMessageReplyText(prev => prev + em)}
                            className="text-base p-1 hover:bg-white rounded-lg transition-transform hover:scale-125"
                          >
                            {em}
                          </button>
                        ))}
                      </div>
                    )}

                    {/* Reply Input Form */}
                    <div className="p-4 border-t border-gray-200 bg-white space-y-2">
                      <form onSubmit={handleSendReply} className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setShowEmojiPicker(!showEmojiPicker)}
                          className={`p-2.5 rounded-xl border transition-colors ${
                            showEmojiPicker
                              ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
                              : 'bg-gray-50 text-gray-500 border-gray-300 hover:bg-gray-100'
                          }`}
                          title="Insert emoji"
                        >
                          <Smile className="w-4 h-4" />
                        </button>
                        <input
                          type="text"
                          value={messageReplyText}
                          onChange={e => handleTypingInputChange(e.target.value)}
                          placeholder="Type your response to this student..."
                          className="flex-1 px-4 py-2.5 text-xs bg-gray-50 border border-gray-300 rounded-xl focus:ring-2 focus:ring-emerald-500 focus:outline-none"
                          disabled={sendingReply}
                        />
                        <button
                          type="submit"
                          disabled={!messageReplyText.trim() || sendingReply}
                          className="px-5 py-2.5 bg-emerald-800 hover:bg-emerald-900 disabled:opacity-50 text-white text-xs font-bold rounded-xl shadow-xs transition-colors flex items-center gap-1.5 cursor-pointer shrink-0"
                        >
                          <Send className="w-4 h-4" />
                          <span>{sendingReply ? 'Sending...' : 'Send'}</span>
                        </button>
                      </form>
                      <div className="flex items-center justify-between text-[11px] text-gray-400 px-1">
                        <span>💬 Instant WhatsApp-style delivery • End-to-end synchronized</span>
                      </div>
                    </div>
                  </>
                ) : messagesLoading ? (
                  <div className="flex-1 flex flex-col items-center justify-center p-8 text-center text-gray-400 space-y-3 min-h-[400px]">
                    <div className="w-8 h-8 border-3 border-emerald-800 border-t-transparent rounded-full animate-spin mx-auto mb-2" />
                    <h4 className="text-sm font-bold text-gray-700">Opening conversation...</h4>
                    <p className="text-xs max-w-sm">Fetching student inquiry history...</p>
                  </div>
                ) : (
                  <div className="flex-1 flex flex-col items-center justify-center p-8 text-center text-gray-400 space-y-3 min-h-[400px]">
                    <MessageSquare className="w-12 h-12 text-gray-300" />
                    <h4 className="text-sm font-bold text-gray-700">Select a student conversation</h4>
                    <p className="text-xs max-w-sm">Choose an inquiry from the left pane to view message history and send immediate replies.</p>
                  </div>
                )}
              </div>

            </div>

          </div>
        )}

        {/* TAB 9: PERFORMANCE & FUNNEL */}
        {activeTab === 'performance' && (
          <div className="space-y-6">
            
            {/* Conversion Funnel */}
            <div className="bg-white p-6 rounded-2xl border border-gray-200 shadow-xs space-y-6">
              <div>
                <h2 className="text-base font-bold text-gray-900">Student Accommodation Conversion Funnel</h2>
                <p className="text-xs text-gray-500">Track how student interest converts into confirmed paid bookings</p>
              </div>

              <div className="grid grid-cols-5 gap-2 text-center">
                {[
                  { label: 'Views', value: performanceData?.funnel?.views || 0, color: 'bg-gray-100 text-gray-900' },
                  { label: 'Shortlist Saves', value: performanceData?.funnel?.saves || 0, color: 'bg-blue-50 text-blue-900' },
                  { label: 'Inspections', value: performanceData?.funnel?.inspections || 0, color: 'bg-indigo-50 text-indigo-900' },
                  { label: 'Booking Requests', value: performanceData?.funnel?.bookingRequests || 0, color: 'bg-amber-50 text-amber-900' },
                  { label: 'Confirmed / Paid', value: performanceData?.funnel?.confirmedBookings || 0, color: 'bg-emerald-100 text-emerald-950' }
                ].map((stage, idx) => (
                  <div key={idx} className={`p-4 rounded-xl border border-gray-200 ${stage.color}`}>
                    <span className="text-xs font-bold uppercase tracking-wider opacity-75">{stage.label}</span>
                    <div className="text-2xl font-black mt-1">{stage.value}</div>
                  </div>
                ))}
              </div>
            </div>

            {/* Student Reviews & Feedback */}
            <div className="bg-white p-6 rounded-2xl border border-gray-200 shadow-xs space-y-4">
              <div className="flex items-center justify-between border-b border-gray-100 pb-4">
                <div>
                  <h3 className="text-base font-bold text-gray-900">Student Reviews & Ratings</h3>
                  <p className="text-xs text-gray-500">Verified feedback from students who inspected or stayed in your hostel</p>
                </div>
                <div className="flex items-center gap-1.5 px-3 py-1.5 bg-amber-50 border border-amber-200 rounded-xl text-amber-900 font-bold text-sm">
                  <Star className="w-4 h-4 fill-amber-400 text-amber-500" />
                  {performanceData?.reviews?.averageRating || '5.0'} / 5.0
                </div>
              </div>

              <div className="space-y-3">
                {(!performanceData?.reviews?.items || performanceData.reviews.items.length === 0) ? (
                  <p className="text-xs text-gray-500 py-6 text-center">No student reviews recorded yet.</p>
                ) : (
                  performanceData.reviews.items.map((rev: any) => (
                    <div key={rev.id} className="p-4 border border-gray-200 rounded-xl bg-gray-50 flex items-start justify-between gap-4">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-bold text-gray-900">{rev.student_name}</span>
                          <span className="text-[10px] text-gray-500">({rev.property_title})</span>
                          <span className="text-amber-500 text-xs font-bold inline-flex items-center gap-1">
                            <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
                            <span>{rev.rating}/5</span>
                          </span>
                        </div>
                        <p className="text-xs text-gray-700 mt-1">{rev.comment}</p>
                      </div>
                      <button
                        onClick={() => setReportReviewModal(rev)}
                        className="text-xs text-gray-400 hover:text-red-600 flex items-center gap-1 shrink-0"
                        title="Report review"
                      >
                        <Flag className="w-3.5 h-3.5" />
                        Report
                      </button>
                    </div>
                  ))
                )}
              </div>
            </div>

          </div>
        )}

        {/* TAB 10: PROFILE & TEAM ACCESS */}
        {activeTab === 'profile_team' && (
          <div className="space-y-6">
            <div className="grid lg:grid-cols-2 gap-6">
              
              {/* Business Profile & Documents */}
              <div className="bg-white p-6 rounded-2xl border border-gray-200 shadow-xs space-y-5">
                <div>
                  <h3 className="text-base font-bold text-gray-900">Agent Profile & Verification</h3>
                  <p className="text-xs text-gray-500">Upload official identity documents and profile photo for your verified badge</p>
                </div>

                {/* Agent Profile Photo Box */}
                <div className="flex items-center gap-4 p-4 bg-emerald-50/60 rounded-xl border border-emerald-100">
                  <div className="relative flex-shrink-0">
                    <img
                      src={user?.avatarUrl || 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&w=300&q=80'}
                      alt="Agent Profile"
                      className="w-14 h-14 rounded-full object-cover ring-2 ring-emerald-600 shadow-md"
                    />
                    <button
                      type="button"
                      onClick={() => agentPhotoInputRef.current?.click()}
                      className="absolute -bottom-1 -right-1 p-1 bg-emerald-700 hover:bg-emerald-800 text-white rounded-full shadow-md transition-transform hover:scale-110 cursor-pointer"
                      title="Upload Agent Photo"
                    >
                      <Camera className="w-3 h-3" />
                    </button>
                  </div>

                  <div className="space-y-1 flex-1 min-w-0">
                    <h4 className="text-xs font-bold text-gray-900">Agent Display Picture</h4>
                    <p className="text-[11px] text-gray-500">Visible to students across hostel cards, direct chats & vouchers</p>
                    
                    <input
                      ref={agentPhotoInputRef}
                      type="file"
                      accept="image/*"
                      onChange={handleAgentPhotoUpload}
                      className="hidden"
                    />

                    <button
                      type="button"
                      onClick={() => agentPhotoInputRef.current?.click()}
                      className="px-3 py-1.5 bg-emerald-800 hover:bg-emerald-900 text-white text-xs font-bold rounded-lg transition-all flex items-center gap-1.5 cursor-pointer hover:scale-105"
                    >
                      <Upload className="w-3 h-3" />
                      <span>Upload Picture from Device</span>
                    </button>
                  </div>
                </div>

                <div className="p-4 bg-gray-50 rounded-xl space-y-2 text-xs">
                  <div className="flex justify-between">
                    <span className="text-gray-500">Agent Name:</span>
                    <span className="font-bold text-gray-900">{user?.fullName}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-gray-500">Account Email:</span>
                    <span className="font-bold text-gray-900">{user?.email}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-gray-500">Verification Status:</span>
                    <span className="font-bold text-emerald-800">{stats?.verificationStatus || 'PENDING'}</span>
                  </div>
                </div>

                {/* Upload Verification Document */}
                <div className="border border-dashed border-gray-300 rounded-2xl p-5 text-center space-y-3">
                  <Upload className="w-8 h-8 text-emerald-700 mx-auto" />
                  <div>
                    <h5 className="text-xs font-bold text-gray-900">Upload ID Document (NIN / Driver License)</h5>
                    <p className="text-[11px] text-gray-500">Encrypted & visible only to Hostel Ease compliance admins</p>
                  </div>

                  <div className="flex items-center justify-center gap-2">
                    <select
                      value={selectedDocType}
                      onChange={e => setSelectedDocType(e.target.value)}
                      className="text-xs font-medium border border-gray-300 rounded-lg px-2.5 py-1.5"
                    >
                      <option value="NIN_CARD">NIN Slip / Card</option>
                      <option value="DRIVERS_LICENSE">Driver's License</option>
                      <option value="VOTERS_CARD">Voter's Card</option>
                      <option value="INTERNATIONAL_PASSPORT">Passport</option>
                    </select>

                    <input
                      ref={docInputRef}
                      type="file"
                      accept="image/*,.pdf"
                      onChange={handleDocumentUpload}
                      className="hidden"
                      id="provider-doc-upload"
                    />
                    <label
                      htmlFor="provider-doc-upload"
                      className="px-3.5 py-1.5 bg-emerald-800 hover:bg-emerald-900 text-white text-xs font-bold rounded-lg cursor-pointer transition-colors"
                    >
                      {isUploadingDoc ? 'Uploading...' : 'Choose File'}
                    </label>
                  </div>
                </div>

                {/* Uploaded Documents List */}
                {documents.length > 0 && (
                  <div className="space-y-2">
                    <h5 className="text-xs font-bold text-gray-700">Uploaded Verification Files</h5>
                    {documents.map(doc => (
                      <div key={doc.id} className="p-3 border border-gray-200 rounded-xl bg-gray-50 flex items-center justify-between text-xs">
                        <span className="font-semibold text-gray-900">{doc.documentType}</span>
                        <span className="px-2 py-0.5 bg-amber-100 text-amber-800 rounded-full font-bold text-[10px]">
                          {doc.status}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Team Roles & Permissions */}
              <div className="bg-white p-6 rounded-2xl border border-gray-200 shadow-xs space-y-4">
                <div className="flex items-center justify-between border-b border-gray-100 pb-4">
                  <div>
                    <h3 className="text-base font-bold text-gray-900">Accommodation Team & Roles</h3>
                    <p className="text-xs text-gray-500">Grant caretakers or managers operational access</p>
                  </div>
                  <button
                    onClick={() => setAddTeamModal(true)}
                    className="px-3 py-1.5 bg-emerald-800 hover:bg-emerald-900 text-white text-xs font-bold rounded-xl shadow-xs"
                  >
                    + Add Member
                  </button>
                </div>

                <div className="space-y-3">
                  {teamMembers.length === 0 ? (
                    <p className="text-xs text-gray-500 py-6 text-center">No team members added yet.</p>
                  ) : (
                    teamMembers.map(member => (
                      <div key={member.id} className="p-3.5 border border-gray-200 rounded-xl bg-gray-50 flex items-center justify-between">
                        <div>
                          <h5 className="text-xs font-bold text-gray-900">{member.fullName}</h5>
                          <p className="text-[11px] text-gray-500">{member.email} • Role: <strong>{member.role}</strong></p>
                        </div>
                        <button
                          onClick={() => handleRemoveTeamMember(member.id)}
                          className="text-gray-400 hover:text-red-600 text-xs"
                        >
                          Remove
                        </button>
                      </div>
                    ))
                  )}
                </div>
              </div>

            </div>

            {/* Provider Activity Audit Logs */}
            <div className="bg-white p-6 rounded-2xl border border-gray-200 shadow-xs space-y-4">
              <h3 className="text-base font-bold text-gray-900">Activity Audit Trail</h3>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-gray-50 text-gray-500 uppercase font-semibold">
                    <tr>
                      <th className="p-3">Action</th>
                      <th className="p-3">Entity</th>
                      <th className="p-3">Timestamp</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {auditLogs.slice(0, 10).map(log => (
                      <tr key={log.id}>
                        <td className="p-3 font-bold text-gray-900">{log.action}</td>
                        <td className="p-3 text-gray-600">{log.entity_type}</td>
                        <td className="p-3 text-gray-400">{new Date(log.created_at).toLocaleString()}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

          </div>
        )}

        {/* TAB: WIZARD */}
        {activeTab === 'wizard' && (
          <HostelCreationWizard
            key={`wizard-${editingDraft?.draftId || editingProperty?.id || 'fresh'}`}
            areas={areas}
            editingProperty={editingProperty}
            editingDraft={editingDraft}
            onComplete={(wasDraft?: boolean) => {
              if (user?.id) {
                safeStorage.removeItem(`hostel_ease_wizard_open_${user.id}`);
              }
              setSelectedPropertyId('all');
              setEditingProperty(null);
              setEditingDraft(null);
              setActiveTab(wasDraft ? 'drafts' : 'listings');
              fetchAllProviderData('all');
              fetchProviderVideos();
              refreshLocalDrafts(user?.id);
              window.dispatchEvent(new CustomEvent('hostel_ease_properties_updated'));
            }}
            onCancel={() => {
              if (user?.id) {
                safeStorage.removeItem(`hostel_ease_wizard_open_${user.id}`);
              }
              setEditingProperty(null);
              setEditingDraft(null);
              refreshLocalDrafts(user?.id);
              setActiveTab('dashboard');
            }}
            onShowToast={onShowToast}
          />
        )}

      </main>
      </div>

      {/* 2. ONBOARDING MODAL */}
      <ProviderOnboardingModal
        isOpen={onboardingOpen}
        onClose={() => setOnboardingOpen(false)}
        onComplete={() => fetchAllProviderData(selectedPropertyId)}
        onShowToast={onShowToast}
      />

      {/* 3. ADD ROOM MODAL */}
      {addRoomModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <div className="bg-white rounded-2xl shadow-2xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-gray-100 pb-3">
              <h3 className="text-base font-bold text-gray-900">Add Room & Bedspaces</h3>
              <button onClick={() => setAddRoomModalOpen(false)} className="text-gray-400 hover:text-gray-600">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleAddRoom} className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-gray-700 mb-1">Room Name / Number *</label>
                <input
                  type="text"
                  required
                  value={newRoomData.roomName}
                  onChange={e => setNewRoomData({ ...newRoomData, roomName: e.target.value })}
                  placeholder="e.g. Room 101, Block A"
                  className="w-full p-2.5 border border-gray-300 rounded-xl"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-gray-700 mb-1">Room Layout</label>
                  <select
                    value={newRoomData.roomType}
                    onChange={e => setNewRoomData({ ...newRoomData, roomType: e.target.value })}
                    className="w-full p-2.5 border border-gray-300 rounded-xl"
                  >
                    <option value="SELF_CONTAIN">Self Contain</option>
                    <option value="SINGLE_ROOM">Single Room</option>
                    <option value="SHARED_BEDSPACE">Shared Bedspace</option>
                    <option value="FLAT">Flat</option>
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-gray-700 mb-1">Bedspaces / Capacity</label>
                  <input
                    type="number"
                    min="1"
                    max="10"
                    value={newRoomData.maxOccupants}
                    onChange={e => setNewRoomData({ ...newRoomData, maxOccupants: parseInt(e.target.value, 10) || 1, quantityTotal: parseInt(e.target.value, 10) || 1 })}
                    className="w-full p-2.5 border border-gray-300 rounded-xl"
                  />
                </div>
              </div>

              <div className="flex items-center gap-4 pt-2">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={newRoomData.isEnsuite}
                    onChange={e => setNewRoomData({ ...newRoomData, isEnsuite: e.target.checked })}
                    className="rounded text-emerald-700"
                  />
                  <span>En-suite Bathroom</span>
                </label>

                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={newRoomData.isFurnished}
                    onChange={e => setNewRoomData({ ...newRoomData, isFurnished: e.target.checked })}
                    className="rounded text-emerald-700"
                  />
                  <span>Furnished</span>
                </label>
              </div>

              <div className="pt-3 flex justify-end gap-2 border-t border-gray-100">
                <button
                  type="button"
                  onClick={() => setAddRoomModalOpen(false)}
                  className="px-4 py-2 border border-gray-300 rounded-xl font-semibold text-gray-600"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-emerald-800 hover:bg-emerald-900 text-white font-bold rounded-xl shadow-xs"
                >
                  Create Room
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 4. AI AGENT ASSISTANT MODAL (Full parity with Student AI modal) */}
      <AIAgentAssistantModal
        isOpen={aiDrawerOpen}
        onClose={() => setAiDrawerOpen(false)}
        selectedPropertyId={selectedPropertyId}
        onNavigateTab={(tab: string) => {
          setActiveTab(tab as any);
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
        onShowToast={onShowToast}
      />

      {/* 5. ADD QUICK REPLY MODAL */}
      {newQuickReplyModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <div className="bg-white rounded-2xl shadow-2xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-gray-100 pb-3">
              <h3 className="text-base font-bold text-gray-900">Create Quick Reply Template</h3>
              <button onClick={() => setNewQuickReplyModal(false)} className="text-gray-400 hover:text-gray-600">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateQuickReply} className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-gray-700 mb-1">Template Title *</label>
                <input
                  type="text"
                  required
                  value={newQRTitle}
                  onChange={e => setNewQRTitle(e.target.value)}
                  placeholder="e.g. Generator Schedule Policy"
                  className="w-full p-2.5 border border-gray-300 rounded-xl"
                />
              </div>

              <div>
                <label className="block font-semibold text-gray-700 mb-1">Message Content *</label>
                <textarea
                  required
                  rows={3}
                  value={newQRText}
                  onChange={e => setNewQRText(e.target.value)}
                  placeholder="Type the response message you frequently send..."
                  className="w-full p-2.5 border border-gray-300 rounded-xl"
                />
              </div>

              <div className="pt-3 flex justify-end gap-2 border-t border-gray-100">
                <button
                  type="button"
                  onClick={() => setNewQuickReplyModal(false)}
                  className="px-4 py-2 border border-gray-300 rounded-xl font-semibold text-gray-600"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-emerald-800 hover:bg-emerald-900 text-white font-bold rounded-xl shadow-xs"
                >
                  Save Template
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 6. ADD TEAM MEMBER MODAL */}
      {addTeamModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <div className="bg-white rounded-2xl shadow-2xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-gray-100 pb-3">
              <h3 className="text-base font-bold text-gray-900">Add Team Member</h3>
              <button onClick={() => setAddTeamModal(false)} className="text-gray-400 hover:text-gray-600">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleAddTeamMember} className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-gray-700 mb-1">User Account Email *</label>
                <input
                  type="email"
                  required
                  value={teamEmail}
                  onChange={e => setTeamEmail(e.target.value)}
                  placeholder="e.g. manager@hostelease.ng"
                  className="w-full p-2.5 border border-gray-300 rounded-xl"
                />
              </div>

              <div>
                <label className="block font-semibold text-gray-700 mb-1">Access Role</label>
                <select
                  value={teamRole}
                  onChange={e => setTeamRole(e.target.value)}
                  className="w-full p-2.5 border border-gray-300 rounded-xl"
                >
                  <option value="MANAGER">MANAGER (Listings, Bookings, Inspections, Messages)</option>
                  <option value="STAFF">STAFF (Inspections & Operations only)</option>
                </select>
              </div>

              <div className="pt-3 flex justify-end gap-2 border-t border-gray-100">
                <button
                  type="button"
                  onClick={() => setAddTeamModal(false)}
                  className="px-4 py-2 border border-gray-300 rounded-xl font-semibold text-gray-600"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-emerald-800 hover:bg-emerald-900 text-white font-bold rounded-xl shadow-xs"
                >
                  Add Member
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 7. REPORT REVIEW MODAL */}
      {reportReviewModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <div className="bg-white rounded-2xl shadow-2xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-gray-100 pb-3">
              <h3 className="text-base font-bold text-gray-900">Report Review to Moderation</h3>
              <button onClick={() => setReportReviewModal(null)} className="text-gray-400 hover:text-gray-600">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleReportReviewSubmit} className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-gray-700 mb-1">Report Reason</label>
                <select
                  value={reportReason}
                  onChange={e => setReportReason(e.target.value)}
                  className="w-full p-2.5 border border-gray-300 rounded-xl"
                >
                  <option value="INAPPROPRIATE_REVIEW">Abusive or Vulgar Language</option>
                  <option value="FRAUDULENT_REVIEW">False / Fabricated Claim</option>
                  <option value="SPAM">Spam / Competitor Attack</option>
                </select>
              </div>

              <div>
                <label className="block font-semibold text-gray-700 mb-1">Explanation for Admin *</label>
                <textarea
                  required
                  rows={3}
                  value={reportDescription}
                  onChange={e => setReportDescription(e.target.value)}
                  placeholder="Explain why this review should be investigated..."
                  className="w-full p-2.5 border border-gray-300 rounded-xl"
                />
              </div>

              <div className="pt-3 flex justify-end gap-2 border-t border-gray-100">
                <button
                  type="button"
                  onClick={() => setReportReviewModal(null)}
                  className="px-4 py-2 border border-gray-300 rounded-xl font-semibold text-gray-600"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-red-600 hover:bg-red-700 text-white font-bold rounded-xl shadow-xs"
                >
                  Submit Report
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 8. PRICE HISTORY MODAL */}
      {selectedPropertyPriceHistory && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <div className="bg-white rounded-2xl shadow-2xl max-w-lg w-full p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-gray-100 pb-3">
              <div>
                <h3 className="text-base font-bold text-gray-900">Price Change History</h3>
                <p className="text-xs text-gray-500">{historyPropertyTitle}</p>
              </div>
              <button onClick={() => setSelectedPropertyPriceHistory(null)} className="text-gray-400 hover:text-gray-600">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3 max-h-80 overflow-y-auto">
              {selectedPropertyPriceHistory.length === 0 ? (
                <p className="text-xs text-gray-500 text-center py-6">No historical price changes recorded for this hostel.</p>
              ) : (
                selectedPropertyPriceHistory.map((item, idx) => (
                  <div key={idx} className="p-3.5 border border-gray-200 rounded-xl bg-gray-50 space-y-1 text-xs">
                    <div className="flex justify-between font-bold">
                      <span className="text-gray-500 line-through">{formatNaira(item.previousRent)}</span>
                      <span className="text-emerald-800 font-extrabold">{formatNaira(item.newRent)}</span>
                    </div>
                    <p className="text-gray-600 text-[11px]">{item.changeReason}</p>
                    <span className="text-[10px] text-gray-400 block pt-1">{new Date(item.createdAt).toLocaleDateString('en-GB')}</span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* 9. UPLOAD 4K VIDEO TOUR MODAL */}
      {upload4KModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-4">
          <div className="bg-white rounded-3xl shadow-2xl max-w-xl w-full p-6 space-y-5 animate-in fade-in zoom-in-95 duration-200 max-h-[90vh] overflow-y-auto">
            {/* Modal Header */}
            <div className="flex items-center justify-between border-b border-gray-100 pb-3">
              <div className="flex items-center gap-2">
                <div className="p-2 bg-indigo-50 text-indigo-700 rounded-xl">
                  <Video className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-gray-900">Upload 4K Video Tour</h3>
                  <p className="text-xs text-gray-500">Ultra-High-Definition Walkthrough for Admin Audit</p>
                </div>
              </div>
              <button
                onClick={() => {
                  if (!isSubmittingVideo) {
                    setUpload4KModalOpen(false);
                    setUploadVideoFile(null);
                    setVideoDimensions(null);
                    setVideoDimensionError(null);
                    setPreviewThumbnailUrl(null);
                  }
                }}
                disabled={isSubmittingVideo}
                className="text-gray-400 hover:text-gray-600 p-1 rounded-lg cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Quality Standard Notice */}
            <div className="bg-indigo-50/70 border border-indigo-200 p-3.5 rounded-2xl flex items-start gap-2.5 text-xs">
              <Sparkles className="w-4 h-4 text-indigo-600 shrink-0 mt-0.5" />
              <div className="space-y-1 text-indigo-950">
                <p className="font-bold">4K UHD Quality Standard</p>
                <p className="text-indigo-800 text-[11px] leading-relaxed">
                  Video must be true 4K (min 3840×2160 or 2160×3840 for vertical smartphone tours). Videos at 1080p or 720p will be rejected. Show uncut entry, bedroom, bathroom, water tap, and prepaid electricity sub-meter.
                </p>
              </div>
            </div>

            <form onSubmit={handleUpload4KVideoSubmit} className="space-y-4 text-xs">
              {/* Select Hostel */}
              <div>
                <label className="block font-bold text-gray-800 mb-1.5">Select Hostel / Property *</label>
                <select
                  required
                  value={selectedUploadPropertyId}
                  onChange={e => setSelectedUploadPropertyId(e.target.value)}
                  disabled={isSubmittingVideo}
                  className="w-full p-2.5 bg-gray-50 border border-gray-300 rounded-xl font-medium focus:ring-2 focus:ring-emerald-500 focus:bg-white text-xs cursor-pointer"
                >
                  <option value="">-- Choose from your registered hostels --</option>
                  {properties.map(p => (
                    <option key={p.id} value={p.id}>
                      {p.title} ({p.address || 'LAUTECH Area'})
                    </option>
                  ))}
                </select>
              </div>

              {/* Video File Picker */}
              <div>
                <label className="block font-bold text-gray-800 mb-1.5">Choose 4K Video File (MP4, WebM, MOV) *</label>
                <input
                  ref={videoInputRef}
                  type="file"
                  accept="video/mp4,video/webm,video/quicktime"
                  onChange={handleSelectVideoFile}
                  disabled={isSubmittingVideo}
                  className="w-full text-xs file:mr-3 file:py-2 file:px-4 file:rounded-xl file:border-0 file:text-xs file:font-bold file:bg-indigo-50 file:text-indigo-800 hover:file:bg-indigo-100 p-2 border border-gray-300 rounded-xl bg-gray-50 cursor-pointer"
                />
              </div>

              {/* Video Dimension Verification Feedback */}
              {videoDimensions && (
                <div className={`p-3 rounded-xl border space-y-1.5 ${
                  videoDimensionError
                    ? 'bg-rose-50 border-rose-200 text-rose-900'
                    : 'bg-emerald-50 border-emerald-200 text-emerald-950'
                }`}>
                  <div className="flex items-center justify-between font-bold">
                    <span className="flex items-center gap-1.5">
                      {videoDimensionError ? (
                        <XCircle className="w-4 h-4 text-rose-600" />
                      ) : (
                        <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                      )}
                      <span>
                        {videoDimensionError ? 'Resolution Below 4K Standard' : 'Verified 4K UHD Resolution!'}
                      </span>
                    </span>
                    <span className="font-mono text-[11px]">
                      {videoDimensions.width} × {videoDimensions.height} px
                    </span>
                  </div>

                  {videoDimensionError ? (
                    <p className="text-[11px] text-rose-700 leading-relaxed">
                      {videoDimensionError}
                    </p>
                  ) : (
                    <p className="text-[11px] text-emerald-800">
                      ✓ This video meets the HostelEase 4K standard ({videoDimensions.width}×{videoDimensions.height}, {Math.round(videoDimensions.duration)}s duration).
                    </p>
                  )}
                </div>
              )}

              {/* Thumbnail Frame Preview */}
              {previewThumbnailUrl && !videoDimensionError && (
                <div className="space-y-1">
                  <span className="block font-semibold text-gray-700 text-[11px]">Auto-Captured Cover Thumbnail:</span>
                  <div className="h-32 bg-black rounded-xl overflow-hidden relative border border-gray-200">
                    <img src={previewThumbnailUrl} alt="Thumbnail preview" className="w-full h-full object-cover" />
                    <span className="absolute bottom-2 left-2 text-[10px] font-bold bg-black/80 text-white px-2 py-0.5 rounded-md">
                      Frame 1.5s
                    </span>
                  </div>
                </div>
              )}

              {/* Optional Caption */}
              <div>
                <label className="block font-bold text-gray-800 mb-1.5">Video Tour Caption (Optional)</label>
                <input
                  type="text"
                  value={uploadVideoCaption}
                  onChange={e => setUploadVideoCaption(e.target.value)}
                  placeholder="e.g. Full lodge compound, self-contain room, borehole running water"
                  disabled={isSubmittingVideo}
                  className="w-full p-2.5 border border-gray-300 rounded-xl focus:ring-2 focus:ring-emerald-500 text-xs"
                />
              </div>

              {/* Upload Progress Bar */}
              {videoUploadProgress !== null && (
                <div className="space-y-2 p-3 bg-gray-50 rounded-xl border border-gray-200">
                  <div className="flex justify-between font-bold text-[11px]">
                    <span className="text-gray-700">Uploading 4K chunks...</span>
                    <span className="text-emerald-800">{videoUploadProgress}%</span>
                  </div>
                  <div className="h-2 w-full bg-gray-200 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-emerald-600 rounded-full transition-all duration-300"
                      style={{ width: `${videoUploadProgress}%` }}
                    />
                  </div>
                  <p className="text-[10px] text-gray-500 text-center">
                    Please do not close this window while chunks are being transferred.
                  </p>
                </div>
              )}

              {/* Modal Actions */}
              <div className="pt-3 flex justify-end gap-2.5 border-t border-gray-100">
                <button
                  type="button"
                  onClick={() => {
                    setUpload4KModalOpen(false);
                    setUploadVideoFile(null);
                    setVideoDimensions(null);
                    setVideoDimensionError(null);
                  }}
                  disabled={isSubmittingVideo}
                  className="px-4 py-2.5 border border-gray-300 rounded-xl font-bold text-gray-600 hover:bg-gray-50 cursor-pointer disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmittingVideo || !uploadVideoFile || !!videoDimensionError || !videoDimensions}
                  className="px-5 py-2.5 bg-emerald-800 hover:bg-emerald-900 text-white font-bold rounded-xl shadow-xs transition-colors flex items-center gap-1.5 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {isSubmittingVideo ? (
                    <>
                      <div className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                      <span>Uploading 4K Video...</span>
                    </>
                  ) : (
                    <>
                      <Upload className="w-4 h-4" />
                      <span>Submit for 4K Audit</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 10. INTERACTIVE 4K VIDEO PLAYER MODAL */}
      {playingVideoUrl && (
        <div 
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 p-4 backdrop-blur-md"
          onClick={() => setPlayingVideoUrl(null)}
        >
          <div 
            className="w-full max-w-4xl bg-black rounded-3xl overflow-hidden shadow-2xl relative border border-slate-800"
            onClick={e => e.stopPropagation()}
          >
            <div className="p-3 bg-slate-950 flex items-center justify-between border-b border-slate-800 text-white">
              <div className="flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-indigo-400" />
                <span className="text-xs font-bold">4K UHD Video Tour Preview</span>
              </div>
              <button
                onClick={() => setPlayingVideoUrl(null)}
                className="p-1 rounded-full hover:bg-slate-800 text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="aspect-video bg-black flex items-center justify-center">
              <video
                src={getMediaUrl(playingVideoUrl)}
                controls
                autoPlay
                playsInline
                className="w-full h-full object-contain"
              />
            </div>
          </div>
        </div>
      )}

      {/* 11. CONFIRMATION MODAL: DELETE HOSTEL */}
      {hostelToDelete && (
        <div 
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs animate-in fade-in duration-200"
          onClick={() => !deletingHostel && setHostelToDelete(null)}
        >
          <div 
            className="bg-white rounded-3xl p-6 max-w-md w-full shadow-2xl border border-gray-200 space-y-4"
            onClick={e => e.stopPropagation()}
          >
            <div className="w-12 h-12 rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center shadow-xs">
              <Trash2 className="w-6 h-6" />
            </div>

            <div className="space-y-1.5">
              <h3 className="text-base font-bold text-gray-900">
                {hostelToDelete.verificationStatus === 'DRAFT' ? 'Delete Hostel Draft?' : 'Delete Hostel Listing?'}
              </h3>
              <p className="text-xs text-gray-600 leading-relaxed">
                Are you sure you want to delete this hostel? This action will permanently remove the listing and all associated rooms and media.
              </p>
              <div className="p-3 bg-gray-50 rounded-xl border border-gray-100 text-xs">
                <span className="font-bold text-gray-800">{hostelToDelete.title || 'Untitled Hostel'}</span>
                <span className="text-gray-500 block mt-0.5">{hostelToDelete.address || 'LAUTECH Area'}</span>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-gray-100">
              <button
                type="button"
                disabled={deletingHostel}
                onClick={() => setHostelToDelete(null)}
                className="px-4 py-2 text-xs font-bold text-gray-600 hover:text-gray-900 hover:bg-gray-100 rounded-xl transition-colors cursor-pointer disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deletingHostel}
                onClick={handleConfirmDeleteHostel}
                className="px-4 py-2 text-xs font-bold text-white bg-rose-600 hover:bg-rose-700 rounded-xl transition-colors shadow-xs flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {deletingHostel ? (
                  <>
                    <div className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                    <span>Deleting...</span>
                  </>
                ) : (
                  <>
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Delete</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 12. CONFIRMATION MODAL: DELETE 4K VIDEO */}
      {videoToDelete && (
        <div 
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs animate-in fade-in duration-200"
          onClick={() => !deletingVideo && setVideoToDelete(null)}
        >
          <div 
            className="bg-white rounded-3xl p-6 max-w-md w-full shadow-2xl border border-gray-200 space-y-4"
            onClick={e => e.stopPropagation()}
          >
            <div className="w-12 h-12 rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center shadow-xs">
              <Video className="w-6 h-6" />
            </div>

            <div className="space-y-1.5">
              <h3 className="text-base font-bold text-gray-900">Delete 4K Video Tour?</h3>
              <p className="text-xs text-gray-600 leading-relaxed">
                Are you sure you want to delete this video?
              </p>
              <div className="p-3 bg-gray-50 rounded-xl border border-gray-100 text-xs">
                <span className="font-bold text-gray-800">{videoToDelete.propertyTitle || 'Property Video'}</span>
                <span className="text-gray-500 block mt-0.5">
                  Resolution: {videoToDelete.resolution || '3840×2160 UHD'} • Status: {videoToDelete.status}
                </span>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-gray-100">
              <button
                type="button"
                disabled={deletingVideo}
                onClick={() => setVideoToDelete(null)}
                className="px-4 py-2 text-xs font-bold text-gray-600 hover:text-gray-900 hover:bg-gray-100 rounded-xl transition-colors cursor-pointer disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deletingVideo}
                onClick={handleConfirmDeleteVideo}
                className="px-4 py-2 text-xs font-bold text-white bg-rose-600 hover:bg-rose-700 rounded-xl transition-colors shadow-xs flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {deletingVideo ? (
                  <>
                    <div className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                    <span>Deleting...</span>
                  </>
                ) : (
                  <>
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Delete</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 13. HOSTEL QUICK VIEW MODAL */}
      {hostelToView && (
        <div 
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs animate-in fade-in duration-200"
          onClick={() => setHostelToView(null)}
        >
          <div 
            className="bg-white rounded-3xl max-w-xl w-full max-h-[90vh] overflow-y-auto shadow-2xl border border-gray-200 overflow-hidden"
            onClick={e => e.stopPropagation()}
          >
            <div className="relative h-56 bg-gray-100">
              <img
                src={hostelToView?.coverImage || 'https://images.unsplash.com/photo-1555854877-bab0e564b8d5?auto=format&fit=crop&w=800&q=80'}
                alt={hostelToView?.title}
                className="w-full h-full object-cover"
              />
              <button
                onClick={() => setHostelToView(null)}
                className="absolute top-3 right-3 p-1.5 bg-black/60 hover:bg-black/80 text-white rounded-full transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
              <span className={`absolute bottom-3 left-3 text-[10px] font-black px-2.5 py-1 rounded-full shadow-md ${
                hostelToView?.verificationStatus === 'APPROVED' ? 'bg-emerald-600 text-white' :
                hostelToView?.verificationStatus === 'REJECTED' ? 'bg-rose-600 text-white' :
                hostelToView?.verificationStatus === 'DRAFT' ? 'bg-amber-600 text-white' :
                'bg-amber-500 text-white'
              }`}>
                {hostelToView?.verificationStatus === 'APPROVED' ? '✓ VERIFIED' :
                 hostelToView?.verificationStatus === 'REJECTED' ? '✗ ACTION REQUIRED' :
                 hostelToView?.verificationStatus === 'DRAFT' ? 'DRAFT' : '⏳ PENDING AUDIT'}
              </span>
            </div>

            <div className="p-6 space-y-4">
              <div>
                <h3 className="text-xl font-bold text-gray-900">{hostelToView?.title}</h3>
                <p className="text-xs text-gray-500 flex items-center gap-1 mt-1">
                  <MapPin className="w-4 h-4 text-gray-400 shrink-0" />
                  <span>{hostelToView?.address || 'LAUTECH Area, Ogbomoso'}</span>
                  <span>•</span>
                  <span>{calculateHostelTravelTime(hostelToView?.distanceFromCampusKm || 0.8).primaryText}</span>
                </p>
              </div>

              {hostelToView?.description && (
                <div className="text-xs text-gray-600 leading-relaxed bg-gray-50 p-3 rounded-xl border border-gray-100">
                  {hostelToView?.description}
                </div>
              )}

              <div className="grid grid-cols-2 gap-3 text-xs">
                <div className="p-3 bg-gray-50 rounded-xl">
                  <span className="text-gray-400 block mb-0.5">Annual Rent</span>
                  <span className="text-base font-bold text-gray-900">{formatNaira(hostelToView?.priceSummary?.rentAmount || hostelToView?.rentAmount || 0)}</span>
                </div>
                <div className="p-3 bg-gray-50 rounded-xl">
                  <span className="text-gray-400 block mb-0.5">Total Move-in Cost</span>
                  <span className="text-base font-bold text-emerald-800">{formatNaira(hostelToView?.priceSummary?.totalMandatoryCost || hostelToView?.totalCost || 0)}</span>
                </div>
              </div>

              <div className="flex items-center justify-between text-xs p-3 bg-slate-900 text-white rounded-xl">
                <span className="flex items-center gap-2">
                  <Video className="w-4 h-4 text-emerald-400" />
                  <span>4K Video Tour Status:</span>
                </span>
                <span className="font-bold text-emerald-300">
                  {hostelToView?.has4KVideo || hostelToView?.videoVerificationStatus === 'APPROVED' ? '✓ Verified 4K Tour' :
                   hostelToView?.videoTourUrl ? '⏳ Under Review' : 'No Video'}
                </span>
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-gray-100">
                <button
                  onClick={() => setHostelToView(null)}
                  className="px-4 py-2 text-xs font-bold text-gray-600 hover:bg-gray-100 rounded-xl transition-colors cursor-pointer"
                >
                  Close
                </button>
                <button
                  onClick={() => {
                    const toEdit = hostelToView;
                    setHostelToView(null);
                    setEditingProperty(toEdit);
                    setActiveTab('wizard');
                  }}
                  className="px-4 py-2 text-xs font-bold text-white bg-emerald-800 hover:bg-emerald-900 rounded-xl transition-colors cursor-pointer shadow-xs flex items-center gap-1.5"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                  <span>Edit Hostel</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Fullscreen Student Profile / Hostel Photo Preview */}
      <ChatImageModal
        isOpen={!!fullScreenImage}
        imageUrl={fullScreenImage?.imageUrl || ''}
        title={fullScreenImage?.title || 'Profile'}
        subtitle={fullScreenImage?.subtitle}
        isOnline={fullScreenImage?.isOnline}
        presenceText={fullScreenImage?.presenceText}
        onClose={() => setFullScreenImage(null)}
      />

    </div>
  );
};
