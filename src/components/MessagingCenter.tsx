import React, { useState, useEffect, useRef } from 'react';
import { 
  MessageSquare, 
  Send, 
  Search, 
  MapPin, 
  ShieldCheck, 
  Calendar, 
  Flag, 
  Info, 
  ChevronLeft, 
  Sparkles, 
  Clock, 
  Check, 
  CheckCheck,
  AlertCircle,
  Eye,
  Phone,
  User,
  Building2,
  PlusCircle,
  HelpCircle,
  ExternalLink,
  ChevronRight,
  Smile,
  Zap,
  Droplets,
  CreditCard,
  X,
  MessageCircle,
  Camera,
  Image as ImageIcon,
  Mic,
  MicOff,
  Play,
  Pause,
  Volume2,
  Heart,
  ThumbsUp,
  Flame,
  Laugh,
  Key,
  Copy,
  Download,
  Share2,
  Paperclip,
  Trash2,
  MoreVertical,
  Video,
  PhoneCall,
  PhoneIncoming,
  PhoneMissed,
  Sun,
  Moon,
  Star,
  Pin,
  BellOff,
  FileText,
  Navigation,
  Forward,
  ChevronDown,
  Upload,
  Lock,
  Bot
} from 'lucide-react';
import { ConversationItem, ConversationDetail, MessageItem, Property } from '../types/hostelEase';
import { api, getMediaUrl } from '../services/api';
import { DEFAULT_PROPERTIES } from '../services/offlineFallback';
import { useAuth } from '../context/AuthContext';
import { formatNaira, formatDistance } from '../utils/formatters';
import { formatPresence } from '../utils/presence';
import { safeStorage } from '../utils/safeStorage';
import { ReportUserModal } from './ReportUserModal';
import { ChatImageModal } from './ChatImageModal';
import { ChatCallModal, ActiveCallSession } from './ChatCallModal';
import { ChatInfoDrawer, ChatWallpaperStyle } from './ChatInfoDrawer';
import { playMessageNotificationSound } from '../utils/sound';

interface MessagingCenterProps {
  initialPropertyId?: string | null;
  initialConversationId?: string | null;
  initialProperty?: Property | null;
  onSelectProperty?: (propertyId: string) => void;
  onRequestInspection?: (propertyId: string) => void;
  onShowToast: (message: string, type?: 'success' | 'info' | 'error') => void;
  onViewOnMap?: (address: string) => void;
}

// Preset photo snaps for instant room inspection sharing
const ROOM_PHOTO_PRESETS = [
  {
    title: 'Room Interior & Bedspace',
    url: 'https://images.unsplash.com/photo-1555854877-bab0e564b8d5?auto=format&fit=crop&w=1000&q=80',
    caption: 'Current live view of the room space, tiled floor, and ventilated window.'
  },
  {
    title: 'Private Ensuite Bathroom & Water',
    url: 'https://images.unsplash.com/photo-1584622650111-993a426fbf0a?auto=format&fit=crop&w=1000&q=80',
    caption: 'Ensuite toilet & shower with running borehole tap.'
  },
  {
    title: 'Prepaid Meter & Electricity Hub',
    url: 'https://images.unsplash.com/photo-1513694203232-719a280e022f?auto=format&fit=crop&w=1000&q=80',
    caption: 'Individual dedicated prepaid electrical meter.'
  },
  {
    title: 'Hostel Gate & Security Post',
    url: 'https://images.unsplash.com/photo-1564013799919-ab600027ffc6?auto=format&fit=crop&w=1000&q=80',
    caption: 'Gated perimeter with security guard post and solar floodlights.'
  }
];

const TAPBACK_EMOJIS = ['❤️', '👍', '🔥', '😂', '⚡', '🤝', '📍'];

const WHATSAPP_EMOJI_GROUPS: { label: string; emojis: string[] }[] = [
  { label: 'Popular', emojis: ['😊', '😂', '❤️', '👍', '🙏', '🔥', '🤝', '😍', '🙌', '💯', '👌', '😅'] },
  { label: 'Hostel', emojis: ['🏡', '🏢', '🔑', '🛏️', '💧', '⚡', '📍', '🗺️', '📅', '💰', '🛡️', '📸'] },
  { label: 'Reactions', emojis: ['✅', '🎉', '👏', '🤔', '😮', '😢', '🚀', '⭐', '📞', '🎥', '🧾', '🚶'] }
];

const CHAT_THEME_KEY = 'hostel_ease_chat_theme';
const CHAT_WALLPAPER_KEY = 'hostel_ease_chat_wallpaper';
const PINNED_CONVS_KEY = 'hostel_ease_pinned_conversations';
const MUTED_CONVS_KEY = 'hostel_ease_muted_conversations';
const STARRED_MSGS_KEY = 'hostel_ease_starred_messages';

function formatMessageDateDivider(isoDate: string): string {
  const d = new Date(isoDate);
  if (isNaN(d.getTime())) return '';
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startOfMsg = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const diffDays = Math.round((startOfToday - startOfMsg) / 86400000);
  if (diffDays === 0) return 'Today';
  if (diffDays === 1) return 'Yesterday';
  if (diffDays > 1 && diffDays < 7) {
    return d.toLocaleDateString([], { weekday: 'long' });
  }
  return d.toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' });
}

function getWallpaperStyle(theme: 'dark' | 'light', wallpaper: ChatWallpaperStyle): React.CSSProperties {
  const isDark = theme === 'dark';
  const stroke = isDark ? '%23ffffff' : '%23000000';
  const opacity = isDark ? '0.045' : '0.055';
  const doodleSvg = `url("data:image/svg+xml,%3Csvg width='120' height='120' viewBox='0 0 120 120' xmlns='http://www.w3.org/2000/svg'%3E%3Cg fill='none' stroke='${stroke}' stroke-opacity='${opacity}' stroke-width='1.4'%3E%3Cpath d='M18 32l12-10 12 10v14H18z'/%3E%3Ccircle cx='88' cy='28' r='8'/%3E%3Cpath d='M78 86h20l-4 10H82z'/%3E%3Cpath d='M22 88a10 10 0 0 1 18-4l-4 12-14-4z'/%3E%3Ccircle cx='58' cy='60' r='5'/%3E%3Cpath d='M52 20l6 6 6-6'/%3E%3C/g%3E%3C/svg%3E")`;

  if (wallpaper === 'minimal') {
    return { backgroundColor: isDark ? '#0b141a' : '#f4f1ea' };
  }
  if (wallpaper === 'emerald') {
    return {
      backgroundColor: isDark ? '#071a16' : '#e7f5ee',
      backgroundImage: isDark
        ? `radial-gradient(circle at 20% 20%, rgba(16,185,129,0.12), transparent 48%), radial-gradient(circle at 80% 80%, rgba(20,184,166,0.10), transparent 52%), ${doodleSvg}`
        : `radial-gradient(circle at 20% 20%, rgba(16,185,129,0.12), transparent 50%), ${doodleSvg}`
    };
  }
  if (wallpaper === 'midnight') {
    return {
      backgroundColor: isDark ? '#0f172a' : '#e8eef7',
      backgroundImage: isDark
        ? `linear-gradient(160deg, #0b141a 0%, #111c2d 50%, #0b141a 100%), ${doodleSvg}`
        : `linear-gradient(160deg, #eef2f9 0%, #e4ebf5 100%)`
    };
  }
  // Classic WhatsApp Doodle
  return {
    backgroundColor: isDark ? '#0b141a' : '#efeae2',
    backgroundImage: doodleSvg
  };
}

function loadJsonArray(key: string): string[] {
  try {
    const raw = safeStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x) => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

function loadStarredMap(): Record<string, string[]> {
  try {
    const raw = safeStorage.getItem(STARRED_MSGS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export const MessagingCenter: React.FC<MessagingCenterProps> = ({
  initialPropertyId,
  initialConversationId,
  initialProperty,
  onSelectProperty,
  onRequestInspection,
  onShowToast,
  onViewOnMap
}) => {
  const { user, isLoading, logout } = useAuth();
  const isStudent = user?.role === 'STUDENT';

  // Conversations and active state
  const [conversations, setConversations] = useState<ConversationItem[]>([]);
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [activeDetail, setActiveDetail] = useState<ConversationDetail | null>(null);
  const [resolvingPropertyId, setResolvingPropertyId] = useState<string | null>(initialPropertyId || null);
  const resolvingPropertyRef = useRef<string | null>(null);
  const prevUserIdRef = useRef<string | null>(user?.id || null);
  
  // UI states
  const [messageInput, setMessageInput] = useState<string>('');
  const [loading, setLoading] = useState<boolean>(true);
  const [messagesLoading, setMessagesLoading] = useState<boolean>(false);
  const [sending, setSending] = useState<boolean>(false);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [activeFilterTab, setActiveFilterTab] = useState<'all' | 'unread' | 'pinned' | 'starred'>('all');
  const [conversationsError, setConversationsError] = useState<boolean>(false);
  const [conversationsErrorMessage, setConversationsErrorMessage] = useState<string | null>(null);
  const [conversationsAuthError, setConversationsAuthError] = useState<boolean>(false);
  const [activeThreadError, setActiveThreadError] = useState<boolean>(false);
  const [activeThreadErrorMessage, setActiveThreadErrorMessage] = useState<string | null>(null);
  const [activeThreadAuthError, setActiveThreadAuthError] = useState<boolean>(false);
  const failedPropertyTargetRef = useRef<{ propertyId: string; studentId?: string; propertyData?: Property } | null>(null);
  const openPropertyConvRef = useRef<((propertyId: string, studentId?: string, initialPropData?: Property) => Promise<void>) | null>(null);
  const loadConvsRef = useRef<((preferredSelectId?: string) => Promise<void>) | null>(null);

  // WhatsApp Dedicated Chat Dark / Light Mode & Wallpaper Theme
  const [chatTheme, setChatTheme] = useState<'dark' | 'light'>(() => {
    const saved = safeStorage.getItem(CHAT_THEME_KEY);
    if (saved === 'light' || saved === 'dark') return saved;
    if (typeof document !== 'undefined' && !document.documentElement.classList.contains('dark')) {
      return 'light';
    }
    return 'dark';
  });
  const [chatWallpaper, setChatWallpaper] = useState<ChatWallpaperStyle>(() => {
    const saved = safeStorage.getItem(CHAT_WALLPAPER_KEY) as ChatWallpaperStyle | null;
    return saved && ['doodle', 'emerald', 'minimal', 'midnight'].includes(saved) ? saved : 'doodle';
  });
  const isDarkChat = chatTheme === 'dark';

  // WhatsApp Calling, Contact Info Drawer, Attachment Sheet, Pin/Mute/Star/Forward
  const [activeCall, setActiveCall] = useState<ActiveCallSession | null>(null);
  const [showInfoDrawer, setShowInfoDrawer] = useState<boolean>(false);
  const [showAttachmentSheet, setShowAttachmentSheet] = useState<boolean>(false);
  const [pinnedConvIds, setPinnedConvIds] = useState<string[]>(() => loadJsonArray(PINNED_CONVS_KEY));
  const [mutedConvIds, setMutedConvIds] = useState<string[]>(() => loadJsonArray(MUTED_CONVS_KEY));
  const [starredByConv, setStarredByConv] = useState<Record<string, string[]>>(() => loadStarredMap());
  const [forwardingMessage, setForwardingMessage] = useState<MessageItem | null>(null);
  const [showScrollToBottom, setShowScrollToBottom] = useState<boolean>(false);
  const [activeEmojiGroupIdx, setActiveEmojiGroupIdx] = useState<number>(0);
  const [newChatSearch, setNewChatSearch] = useState<string>('');
  const [showMobilePropertyBar, setShowMobilePropertyBar] = useState<boolean>(true);
  const [mobileViewportHeight, setMobileViewportHeight] = useState<number | null>(null);
  const imageUploadInputRef = useRef<HTMLInputElement>(null);
  const docUploadInputRef = useRef<HTMLInputElement>(null);

  // Track real mobile visual viewport height (iOS Safari & Android keyboard safe!)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const updateViewport = () => {
      if (window.innerWidth < 768) {
        const vv = window.visualViewport;
        setMobileViewportHeight(Math.round(vv ? vv.height : window.innerHeight));
      } else {
        setMobileViewportHeight(null);
      }
    };
    updateViewport();
    window.addEventListener('resize', updateViewport);
    window.visualViewport?.addEventListener('resize', updateViewport);
    return () => {
      window.removeEventListener('resize', updateViewport);
      window.visualViewport?.removeEventListener('resize', updateViewport);
    };
  }, []);

  // Advanced Snapchat / iMessage Features
  const [isTyping, setIsTyping] = useState<boolean>(false);
  const [typingCustomText, setTypingCustomText] = useState<string>('');
  const [showEmojiPicker, setShowEmojiPicker] = useState<boolean>(false);
  const [showPhotoModal, setShowPhotoModal] = useState<boolean>(false);
  const [previewImage, setPreviewImage] = useState<{ url: string; caption?: string } | null>(null);
  const [hoveredMessageId, setHoveredMessageId] = useState<string | null>(null);
  const [activeVoiceNoteId, setActiveVoiceNoteId] = useState<string | null>(null);
  const [playingAudioId, setPlayingAudioId] = useState<string | null>(null);
  const [audioPlayProgress, setAudioPlayProgress] = useState<Record<string, number>>({});
  const [isRecordingVoice, setIsRecordingVoice] = useState<boolean>(false);
  const [recordingSeconds, setRecordingSeconds] = useState<number>(0);
  const [copiedPasscodeId, setCopiedPasscodeId] = useState<string | null>(null);

  // WhatsApp Features State
  const [playbackSpeed, setPlaybackSpeed] = useState<number>(1);
  const [showChatMenu, setShowChatMenu] = useState<boolean>(false);
  const [showInChatSearch, setShowInChatSearch] = useState<boolean>(false);
  const [inChatSearchQuery, setInChatSearchQuery] = useState<string>('');
  const [confirmDeleteModal, setConfirmDeleteModal] = useState<{
    type: 'DELETE_MESSAGE' | 'CLEAR_CHAT' | 'DELETE_CONVERSATION';
    messageId?: string;
    conversationId?: string;
    targetName?: string;
  } | null>(null);

  // Full-Screen Profile / Hostel Image Preview Modal
  const [fullScreenImage, setFullScreenImage] = useState<{
    imageUrl: string;
    title: string;
    subtitle?: string;
    isOnline?: boolean;
    presenceText?: string;
  } | null>(null);

  // Presence heartbeat loop while active on messaging screen
  useEffect(() => {
    if (!user) return;
    
    // Immediate heartbeat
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

  // Real Audio Recording & Playback References
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const currentAudioRef = useRef<HTMLAudioElement | null>(null);
  const audioIntervalRef = useRef<any>(null);

  // Play Real Voice Note (WhatsApp style playback)
  const playVoiceNote = (msgId: string, durationSec: number, audioUrl?: string) => {
    // If clicking on the currently playing audio, toggle pause
    if (playingAudioId === msgId) {
      if (currentAudioRef.current) {
        currentAudioRef.current.pause();
        currentAudioRef.current = null;
      }
      clearInterval(audioIntervalRef.current);
      setPlayingAudioId(null);
      return;
    }

    // Stop any previously playing audio
    if (currentAudioRef.current) {
      currentAudioRef.current.pause();
      currentAudioRef.current = null;
    }
    clearInterval(audioIntervalRef.current);

    setPlayingAudioId(msgId);
    setAudioPlayProgress(prev => ({ ...prev, [msgId]: 0 }));

    // If real recorded audio is present (base64 Data URL, blob URL, or HTTP URL)
    if (audioUrl && audioUrl !== '#' && (audioUrl.startsWith('data:audio') || audioUrl.startsWith('http') || audioUrl.startsWith('blob:'))) {
      try {
        const audio = new Audio(audioUrl);
        audio.playbackRate = playbackSpeed;
        currentAudioRef.current = audio;

        audio.ontimeupdate = () => {
          const currentSec = Math.floor(audio.currentTime);
          setAudioPlayProgress(prev => ({ ...prev, [msgId]: currentSec }));
        };

        audio.onended = () => {
          setPlayingAudioId(null);
          setAudioPlayProgress(prev => ({ ...prev, [msgId]: 0 }));
          currentAudioRef.current = null;
        };

        audio.onerror = () => {
          setPlayingAudioId(null);
          currentAudioRef.current = null;
        };

        audio.play().catch(() => {
          setPlayingAudioId(null);
          currentAudioRef.current = null;
        });
        return;
      } catch (err) {
        console.warn('Audio playback error:', err);
      }
    }

    // For legacy messages without recorded audio, just advance progress bar silently without fake sounds
    let currentSec = 0;
    audioIntervalRef.current = setInterval(() => {
      currentSec += 1;
      setAudioPlayProgress(prev => ({ ...prev, [msgId]: currentSec }));
      if (currentSec >= durationSec) {
        clearInterval(audioIntervalRef.current);
        setPlayingAudioId(null);
        setAudioPlayProgress(prev => ({ ...prev, [msgId]: 0 }));
      }
    }, 1000);
  };

  useEffect(() => {
    return () => {
      clearInterval(audioIntervalRef.current);
      if (currentAudioRef.current) {
        currentAudioRef.current.pause();
        currentAudioRef.current = null;
      }
    };
  }, []);

  // Slide / Swipe-to-Reply State
  const [replyingToMessage, setReplyingToMessage] = useState<MessageItem | null>(null);
  const [touchStartX, setTouchStartX] = useState<number | null>(null);
  const [swipingMessageId, setSwipingMessageId] = useState<string | null>(null);
  const [swipeOffset, setSwipeOffset] = useState<number>(0);

  // Available Hostels for starting a new chat
  const [availableHostels, setAvailableHostels] = useState<Property[]>([]);
  const [showNewChatSelector, setShowNewChatSelector] = useState<boolean>(false);

  // Inspection Details & Booking Modals
  const [showInspectionDetailsModal, setShowInspectionDetailsModal] = useState<boolean>(false);
  const [showBookTourModal, setShowBookTourModal] = useState<boolean>(false);
  const [tourType, setTourType] = useState<'PHYSICAL' | 'VIRTUAL'>('PHYSICAL');
  const [tourDate, setTourDate] = useState<string>(() => {
    const d = new Date();
    d.setDate(d.getDate() + 1);
    return d.toISOString().split('T')[0];
  });
  const [tourTime, setTourTime] = useState<string>('10:00 AM');
  const [studentPhoneInput, setStudentPhoneInput] = useState<string>(user?.phone || '');
  const [tourNotes, setTourNotes] = useState<string>('');
  const [bookingTour, setBookingTour] = useState<boolean>(false);

  // Report Modal
  const [reportModalOpen, setReportModalOpen] = useState<boolean>(false);

  // Scroll Container Ref (Avoids scrolling the entire window!)
  const messagesContainerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const voiceTimerRef = useRef<any>(null);
  const typingTimerRef = useRef<any>(null);
  const lastTypingSentRef = useRef<number>(0);

  const handleInputChange = (val: string) => {
    setMessageInput(val);
    if (!activeConversationId) return;

    const now = Date.now();
    // Throttle typing heartbeats to server (at most once every 2 seconds)
    if (now - lastTypingSentRef.current > 2000) {
      lastTypingSentRef.current = now;
      api.messages.setTyping(activeConversationId, true).catch(() => {});
    }

    // Reset 3s inactivity timer to mark typing false
    if (typingTimerRef.current) clearTimeout(typingTimerRef.current);
    typingTimerRef.current = setTimeout(() => {
      if (activeConversationId) {
        api.messages.setTyping(activeConversationId, false).catch(() => {});
      }
    }, 3000);
  };

  const stopTypingNow = () => {
    if (typingTimerRef.current) clearTimeout(typingTimerRef.current);
    if (activeConversationId) {
      api.messages.setTyping(activeConversationId, false).catch(() => {});
    }
  };

  // Clear typing on conversation switch or unmount
  useEffect(() => {
    return () => {
      stopTypingNow();
    };
  }, [activeConversationId]);

  const quickQuestions = [
    { text: 'Is this hostel still available for the 2026/2027 session?', icon: '🏢' },
    { text: 'Is running borehole water available inside the room 24/7?', icon: '💧' },
    { text: 'How steady is the electricity and neighborhood feeder line?', icon: '⚡' },
    { text: 'What is the full first-year fee breakdown and caution deposit?', icon: '💰' },
    { text: 'Can I schedule a physical inspection tour this Saturday?', icon: '📅' }
  ];

  // Fetch available hostels so student/user can start a new inquiry anytime
  useEffect(() => {
    api.properties.search({ page: 1 })
      .then(res => setAvailableHostels(res.properties || []))
      .catch(() => {});
  }, []);

  // Safe inner container scroll (Never scrolls the document/window!)
  const scrollToBottom = (behavior: ScrollBehavior = 'smooth') => {
    if (messagesContainerRef.current) {
      messagesContainerRef.current.scrollTo({
        top: messagesContainerRef.current.scrollHeight,
        behavior
      });
    }
  };

  // Fetch conversations and maintain accurate active conversation
  const loadConversations = async (preferredSelectId?: string) => {
    setLoading(true);
    setConversationsError(false);
    try {
      const res = await api.messages.getConversations();
      const convs = res.conversations || [];
      setConversations(convs);

      const targetId = preferredSelectId || activeConversationId;
      if (targetId) {
        const item = convs.find(c => c.id === targetId || (resolvingPropertyRef.current && c.propertyId === resolvingPropertyRef.current));
        if (item) {
          selectAndLoadConversation(item.id, false, item);
        } else if (!resolvingPropertyRef.current && !initialPropertyId) {
          // If a specific targetId was requested (e.g. from URL), load it directly even if not yet in sidebar list
          selectAndLoadConversation(targetId, false);
        }
      } else if (convs.length > 0 && !resolvingPropertyRef.current && !initialPropertyId) {
        // Auto-select first conversation on wider desktop screens ONLY if not currently resolving a property chat
        if (typeof window !== 'undefined' && window.innerWidth >= 768) {
          selectAndLoadConversation(convs[0].id, false, convs[0]);
        }
      }
    } catch (err: any) {
      console.error('[MessagingCenter] Failed to load conversations:', err);
      setConversationsError(true);
      const isAuthErr = err?.status === 401;
      setConversationsAuthError(isAuthErr);
      setConversationsErrorMessage(
        isAuthErr
          ? 'Your session has expired. Please log in again to load your messages.'
          : err?.message || 'Please check your connection and try again.'
      );
    } finally {
      setLoading(false);
    }
  };

  const selectAndLoadConversation = async (convId: string, forceReload = false, fallbackItem?: ConversationItem) => {
    if (!convId) return;

    const currentItem = fallbackItem || conversations.find(c => c.id === convId);

    // If already active with detail and not forcing reload, return
    if (convId === activeConversationId && activeDetail && !forceReload) {
      return;
    }

    setActiveConversationId(convId);
    // Immediately clear unreadCount in local state so UI updates in 0ms without waiting for network
    setConversations(prev => prev.map(c => c.id === convId ? { ...c, unreadCount: 0 } : c));
    setMessagesLoading(true);
    setActiveThreadError(false);

    // Trigger backend mark-as-read immediately
    api.messages.markAsRead(convId).then(() => {
      window.dispatchEvent(new CustomEvent('hostel_ease_notification_updated'));
      window.dispatchEvent(new CustomEvent('hostel_ease_conversations_updated'));
    }).catch(() => {});

    // Optimistically initialize activeDetail from conversation summary so UI opens instantly without blank screen
    if (currentItem && (!activeDetail || activeDetail.conversation.id !== convId)) {
      setActiveDetail({
        conversation: {
          id: convId,
          property: {
            id: currentItem.propertyId || 'prop-default',
            title: currentItem.propertyTitle || 'Hostel Accommodation',
            address: currentItem.propertyAddress || 'LAUTECH Area, Ogbomoso',
            areaName: currentItem.areaName || 'Under G',
            propertyType: 'SELF_CONTAIN',
            distanceFromCampusKm: 0.5,
            rentAmount: (currentItem as any).rentAmount || 0,
            totalMandatoryCost: (currentItem as any).totalMandatoryCost || 0,
            coverImage: currentItem.propertyCoverImage || currentItem.avatarUrl || 'https://images.unsplash.com/photo-1555854877-bab0e564b8d5?auto=format&fit=crop&w=1200&q=85'
          },
          student: {
            id: currentItem.studentId || user?.id || 'student',
            name: currentItem.studentName || user?.fullName || 'Student',
            avatarUrl: currentItem.avatarUrl || user?.avatarUrl || null,
            isOnline: Boolean(currentItem.isOnline),
            lastSeenAt: currentItem.lastSeenAt || null
          },
          provider: {
            id: currentItem.providerId || 'provider',
            name: currentItem.providerName || 'Verified Agent',
            avatarUrl: currentItem.avatarUrl || currentItem.propertyCoverImage || null,
            isOnline: Boolean(currentItem.isOnline),
            lastSeenAt: currentItem.lastSeenAt || null
          },
          status: currentItem.status || 'ACTIVE',
          createdAt: currentItem.createdAt || new Date().toISOString()
        },
        messages: [],
        typingUser: null
      });
    }

    try {
      const res = await api.messages.getConversation(convId);
      if (res && res.conversation) {
        setActiveDetail(res);
        setActiveThreadError(false);
        setActiveThreadErrorMessage(null);
        failedPropertyTargetRef.current = null;
        setTimeout(() => scrollToBottom('auto'), 50);
        setTimeout(() => inputRef.current?.focus(), 100);
      }

      // Re-confirm conversation unread badge cleared in local list
      setConversations(prev => prev.map(c => c.id === convId ? { ...c, unreadCount: 0 } : c));
    } catch (err: any) {
      console.error('[MessagingCenter] Failed to load conversation messages:', err);
      setActiveThreadError(true);
      const isAuthErr = err?.status === 401;
      setActiveThreadAuthError(isAuthErr);
      setActiveThreadErrorMessage(
        isAuthErr
          ? 'Your session has expired. Please log in again to view this conversation.'
          : err?.status === 403
            ? 'You do not have permission to view this conversation.'
            : err?.message || "We couldn't load this conversation right now. Please check your connection and try again."
      );
    } finally {
      setMessagesLoading(false);
      setTimeout(() => inputRef.current?.focus(), 100);
    }
  };

  // Open and foreground conversation for a specific hostel property
  const openPropertyConversation = async (propertyId: string, studentId?: string, initialPropData?: Property) => {
    if (!propertyId || !propertyId.trim()) return;
    if (!user) return;
    const cleanPropId = propertyId.trim();

    // Prevent duplicate concurrent resolution for the same property
    if (resolvingPropertyRef.current === cleanPropId) {
      return;
    }

    // Look up hostel and agent information immediately
    const propertyInfo = initialPropData || initialProperty ||
      availableHostels.find(p => p.id === cleanPropId || (p as any).slug === cleanPropId) ||
      DEFAULT_PROPERTIES.find(p => p.id === cleanPropId || (p as any).slug === cleanPropId);

    // 1. Check if we already have this conversation loaded in memory list
    const existingConv = conversations.find(c => c.propertyId === cleanPropId && (!studentId || c.studentId === studentId));
    if (existingConv) {
      failedPropertyTargetRef.current = null;
      setActiveConversationId(existingConv.id);
      await selectAndLoadConversation(existingConv.id, true, existingConv);
      resolvingPropertyRef.current = null;
      setResolvingPropertyId(null);
      setLoading(false);
      setTimeout(() => inputRef.current?.focus(), 100);
      return;
    }

    resolvingPropertyRef.current = cleanPropId;
    setResolvingPropertyId(cleanPropId);
    setMessagesLoading(true);
    setActiveThreadError(false);
    setActiveThreadErrorMessage(null);
    failedPropertyTargetRef.current = null;

    const pTitle = propertyInfo?.title || 'Hostel Accommodation';
    const pAddress = propertyInfo?.address || 'LAUTECH Area, Ogbomoso';
    const pArea = propertyInfo?.area?.name || (propertyInfo as any)?.areaName || 'Under G';
    const pCover = propertyInfo?.coverImage || 'https://images.unsplash.com/photo-1555854877-bab0e564b8d5?auto=format&fit=crop&w=1200&q=85';
    const pAgentName = propertyInfo?.provider?.name || (propertyInfo as any)?.providerName || 'Verified Agent';
    const pAgentAvatar = (propertyInfo?.provider as any)?.avatarUrl || pCover;
    const pRent = propertyInfo?.priceSummary?.rentAmount || 0;
    const pTotal = propertyInfo?.priceSummary?.totalMandatoryCost || pRent;
    const pAgentId = (propertyInfo as any)?.providerId || (propertyInfo?.provider as any)?.id || '';

    try {
      // 2. Resolve or create on backend (single source of truth with trusted property -> agent ownership)
      const res = await api.messages.startConversation(cleanPropId, undefined, studentId, propertyInfo);
      if (!res || !res.conversationId) {
        throw new Error('Server did not return a valid conversation ID.');
      }

      const finalConvId = res.conversationId;
      setActiveConversationId(finalConvId);
      setActiveThreadError(false);
      setActiveThreadErrorMessage(null);
      failedPropertyTargetRef.current = null;

      // Immediately reflect server-confirmed conversation in sidebar list (prevents false "No Conversations Found")
      if (res.conversation) {
        const c = res.conversation;
        setConversations(prev => {
          const withoutDup = prev.filter(item => item.id !== finalConvId);
          return [c, ...withoutDup];
        });
        setConversationsError(false);

        setActiveDetail(prev => ({
          conversation: {
            id: finalConvId,
            property: {
              id: c.propertyId || cleanPropId,
              title: c.propertyTitle || pTitle,
              address: c.propertyAddress || pAddress,
              areaName: c.areaName || pArea,
              propertyType: 'SELF_CONTAIN',
              distanceFromCampusKm: propertyInfo?.distanceFromCampusKm || 0.5,
              rentAmount: pRent,
              totalMandatoryCost: pTotal,
              coverImage: c.propertyCoverImage || c.avatarUrl || pCover
            },
            student: {
              id: c.studentId || user.id,
              name: (c as any).studentName || user.fullName || 'Student',
              avatarUrl: user.avatarUrl || null,
              isOnline: Boolean(c.isOnline),
              lastSeenAt: c.lastSeenAt || null
            },
            provider: {
              id: c.providerId || pAgentId,
              name: c.providerName || pAgentName,
              avatarUrl: c.avatarUrl || (c as any).providerAvatarUrl || pAgentAvatar,
              isOnline: Boolean(c.isOnline),
              lastSeenAt: c.lastSeenAt || null
            },
            status: c.status || 'ACTIVE',
            createdAt: c.createdAt || new Date().toISOString()
          },
          messages: prev?.conversation?.id === finalConvId ? (prev.messages || []) : [],
          typingUser: null
        }));
      }

      // 3. Load full persisted message history from backend
      const detailRes = await api.messages.getConversation(finalConvId);
      if (detailRes && detailRes.conversation) {
        setActiveDetail(detailRes);
        setTimeout(() => scrollToBottom('auto'), 50);
      }

      // 4. Sync full authorized conversations list in sidebar
      api.messages.getConversations().then(listRes => {
        if (listRes?.conversations) {
          setConversations(listRes.conversations);
          setConversationsError(false);
        }
        setLoading(false);
      }).catch(() => {
        setLoading(false);
      });
    } catch (err: any) {
      console.error('[MessagingCenter] Failed to open property conversation:', err);
      failedPropertyTargetRef.current = {
        propertyId: cleanPropId,
        studentId,
        propertyData: propertyInfo
      };
      setActiveDetail(null);
      setActiveThreadError(true);
      const isAuthErr = err?.status === 401;
      setActiveThreadAuthError(isAuthErr);
      setActiveThreadErrorMessage(
        isAuthErr
          ? 'Your session has expired. Please log in again to message this agent.'
          : err?.status === 403
            ? err?.message || 'You are not authorized to open this conversation.'
            : err?.message || "We couldn't load this conversation right now. Please check your connection and try again."
      );
      // Also refresh sidebar so genuine error vs empty state is accurate
      api.messages.getConversations().then(listRes => {
        if (listRes?.conversations) {
          setConversations(listRes.conversations);
          setConversationsError(false);
          setConversationsAuthError(false);
          setConversationsErrorMessage(null);
        }
      }).catch((listErr: any) => {
        setConversationsError(true);
        setConversationsAuthError(listErr?.status === 401);
        setConversationsErrorMessage(
          listErr?.status === 401
            ? 'Your session has expired. Please log in again to load your messages.'
            : listErr?.message || 'Please check your connection and try again.'
        );
      });
    } finally {
      resolvingPropertyRef.current = null;
      setResolvingPropertyId(null);
      setMessagesLoading(false);
      setLoading(false);
      setTimeout(() => inputRef.current?.focus(), 100);
    }
  };

  // Reset all conversation state when user logs out or switches accounts (Strict Session Isolation)
  useEffect(() => {
    if (!user || (prevUserIdRef.current && prevUserIdRef.current !== user.id)) {
      setConversations([]);
      setActiveConversationId(null);
      setActiveDetail(null);
      setResolvingPropertyId(null);
      setConversationsError(false);
      setActiveThreadError(false);
      setActiveThreadErrorMessage(null);
      resolvingPropertyRef.current = null;
      failedPropertyTargetRef.current = null;
    }
    prevUserIdRef.current = user?.id || null;
  }, [user?.id]);

  // If initialConversationId or initialPropertyId is provided from a hostel card or inspection click, open that exact conversation
  useEffect(() => {
    if (!user || isLoading) return;
    if (initialConversationId) {
      setActiveConversationId(initialConversationId);
      loadConversations(initialConversationId);
    } else if (initialPropertyId) {
      openPropertyConversation(initialPropertyId, undefined, initialProperty || undefined);
    } else {
      loadConversations();
    }
  }, [initialConversationId, initialPropertyId, user?.id, isLoading]);

  openPropertyConvRef.current = openPropertyConversation;
  loadConvsRef.current = loadConversations;

  // Instant notification navigation listener (always uses fresh handlers, never stale closures)
  useEffect(() => {
    const handleOpenConv = (e: any) => {
      const convId = e.detail?.conversationId;
      const propId = e.detail?.propertyId;
      const studentId = e.detail?.studentId;
      const propData = e.detail?.property;
      if (convId) {
        setActiveConversationId(convId);
        loadConvsRef.current?.(convId);
      } else if (propId) {
        openPropertyConvRef.current?.(propId, studentId, propData);
      }
    };
    window.addEventListener('hostel_ease_open_conversation', handleOpenConv);
    return () => window.removeEventListener('hostel_ease_open_conversation', handleOpenConv);
  }, []);

  // Synchronize URL hash with active conversation for persistence on refresh
  useEffect(() => {
    if (activeConversationId) {
      try {
        const expectedHash = `#messages?conversationId=${encodeURIComponent(activeConversationId)}`;
        if (window.location.hash !== expectedHash) {
          window.history.replaceState(
            { view: 'messages', conversationId: activeConversationId },
            '',
            expectedHash
          );
        }
      } catch {}
    }
  }, [activeConversationId]);

  // Active cross-device real-time sync (poll every 2.5 seconds when document is visible)
  useEffect(() => {
    const syncInterval = setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
        // Silently update conversations list
        api.messages.getConversations().then(res => {
          if (res?.conversations) {
            // Check for new incoming messages across all conversations to play chime
            res.conversations.forEach(c => {
              const prevC = conversations.find(p => p.id === c.id);
              if (prevC && (c.unreadCount || 0) > (prevC.unreadCount || 0) && !mutedConvIds.includes(c.id)) {
                playMessageNotificationSound(`conv-notif-${c.id}-${c.lastMessageAt}`, c.studentId === user?.id ? c.providerId : c.studentId, user?.id);
              }
            });
            // If the user currently has an active conversation open on screen, ensure its unread count stays 0
            const sanitized = res.conversations.map(c => {
              if (c.id === activeConversationId) {
                return { ...c, unreadCount: 0 };
              }
              return c;
            });
            setConversations(sanitized);
          }
        }).catch(() => {});

        // If an active conversation is open, poll latest messages and typing status silently
        if (activeConversationId) {
          api.messages.getConversation(activeConversationId).then(res => {
            if (res && res.messages) {
              setActiveDetail(prev => {
                if (!prev) return res;
                const prevMsgs = prev.messages || [];
                const newMsgs = res.messages || [];

                // Check for new incoming messages in active conversation to trigger chime
                if (newMsgs.length > prevMsgs.length) {
                  const newestMsg = newMsgs[newMsgs.length - 1];
                  if (newestMsg && newestMsg.senderId !== user?.id) {
                    playMessageNotificationSound(newestMsg.id, newestMsg.senderId, user?.id, newestMsg.createdAt);
                  }
                }

                const msgsChanged = prevMsgs.length !== newMsgs.length ||
                  (newMsgs.length > 0 && prevMsgs.length > 0 && newMsgs[newMsgs.length - 1].id !== prevMsgs[prevMsgs.length - 1].id) ||
                  newMsgs.some((m, i) => m.isRead !== prevMsgs[i]?.isRead);
                const typingChanged = (prev.typingUser?.userId !== res.typingUser?.userId) ||
                  (prev.typingUser?.userName !== res.typingUser?.userName);
                const presenceChanged = 
                  prev.conversation.student?.isOnline !== res.conversation.student?.isOnline ||
                  prev.conversation.provider?.isOnline !== res.conversation.provider?.isOnline;

                if (msgsChanged || typingChanged || presenceChanged) {
                  return res;
                }
                return prev;
              });

              // If there are unread messages from the other user while this conversation is open, mark as read
              const hasUnreadFromOther = res.messages.some(m => !m.isRead && m.senderId !== user?.id);
              if (hasUnreadFromOther) {
                api.messages.markAsRead(activeConversationId).then(() => {
                  window.dispatchEvent(new CustomEvent('hostel_ease_notification_updated'));
                  window.dispatchEvent(new CustomEvent('hostel_ease_conversations_updated'));
                }).catch(() => {});
              }
            }
          }).catch(() => {});
        }
      }
    }, 2500);

    return () => clearInterval(syncInterval);
  }, [activeConversationId, user?.id, conversations]);

  // Synchronize read/unread state on tab focus & iOS Safari restore (pageshow)
  useEffect(() => {
    const handleSyncOnVisible = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
        loadConversations(activeConversationId || undefined);
        if (activeConversationId) {
          api.messages.getConversation(activeConversationId).then(res => {
            if (res) setActiveDetail(res);
          }).catch(() => {});
        }
      }
    };

    document.addEventListener('visibilitychange', handleSyncOnVisible);
    window.addEventListener('pageshow', handleSyncOnVisible);

    return () => {
      document.removeEventListener('visibilitychange', handleSyncOnVisible);
      window.removeEventListener('pageshow', handleSyncOnVisible);
    };
  }, [activeConversationId]);

  // Handle immediate refresh when message shortcut icon is clicked in Navbar
  useEffect(() => {
    const handleRefreshMessages = () => {
      loadConversations(activeConversationId || undefined);
      if (activeConversationId) {
        selectAndLoadConversation(activeConversationId, true);
      }
    };
    window.addEventListener('hostel_ease_refresh_messages', handleRefreshMessages);
    return () => window.removeEventListener('hostel_ease_refresh_messages', handleRefreshMessages);
  }, [activeConversationId]);

  // Load message detail whenever activeConversationId changes from an external prop or route
  useEffect(() => {
    if (!activeConversationId) {
      setActiveDetail(null);
      return;
    }
    // Only load if activeDetail is missing or has a different ID
    if (!activeDetail || activeDetail.conversation.id !== activeConversationId) {
      const item = conversations.find(c => c.id === activeConversationId);
      selectAndLoadConversation(activeConversationId, false, item);
    }
  }, [activeConversationId]);

  // Auto-scroll on new messages
  useEffect(() => {
    if (!messagesLoading && activeDetail?.messages) {
      scrollToBottom('smooth');
    }
  }, [activeDetail?.messages?.length]);

  const handleSelectConversation = (convId: string) => {
    const item = conversations.find(c => c.id === convId);
    selectAndLoadConversation(convId, true, item);
  };

  const handleStartNewChatWithHostel = async (propertyId: string) => {
    try {
      const res = await api.messages.startConversation(propertyId);
      setShowNewChatSelector(false);
      setActiveConversationId(res.conversationId);
      loadConversations(res.conversationId);
      onShowToast('Direct chat opened with verified agent', 'success');
    } catch (err: any) {
      onShowToast(err.message || 'Failed to start conversation', 'error');
    }
  };

  // Send Text Message or Quick Inquiry with Optimistic State and Failure Handling
  const handleSendMessage = async (contentToSend?: string) => {
    const text = (contentToSend || messageInput).trim();
    if (!text || !activeConversationId) return;

    const meta: any = {};
    if (replyingToMessage) {
      meta.replyToMessageId = replyingToMessage.id;
      meta.replyToText = replyingToMessage.content;
      meta.replyToSender = replyingToMessage.senderRole;
    }

    const tempId = `temp-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
    const optimisticMessage: MessageItem = {
      id: tempId,
      conversationId: activeConversationId,
      senderId: user?.id || 'me',
      senderRole: isStudent ? 'STUDENT' : 'PROVIDER',
      messageType: 'TEXT',
      content: text,
      metadata: Object.keys(meta).length > 0 ? meta : undefined,
      isRead: false,
      createdAt: new Date().toISOString(),
      isSending: true,
      isFailed: false,
    };

    // Optimistically show message immediately
    setActiveDetail(prev => {
      if (!prev) return null;
      return {
        ...prev,
        messages: [...prev.messages, optimisticMessage]
      };
    });

    stopTypingNow();
    setMessageInput('');
    setReplyingToMessage(null);
    setShowEmojiPicker(false);
    setSending(true);

    try {
      const res: any = await api.messages.sendMessage(
        activeConversationId,
        text,
        'TEXT',
        Object.keys(meta).length > 0 ? meta : undefined
      );
      if (!res || !res.message) {
        throw new Error('Server did not confirm message delivery.');
      }

      // Replace optimistic message with server-confirmed message
      const confirmedConvId = res?.message?.conversationId || activeConversationId;
      if (confirmedConvId && confirmedConvId !== activeConversationId) {
        setActiveConversationId(confirmedConvId);
      }

      setActiveDetail(prev => {
        if (!prev) return null;
        let updatedMsgs = prev.messages.map(m => m.id === tempId ? { ...res.message, isSending: false, isFailed: false } : m);
        if (res.autoReply && !updatedMsgs.some(m => m.id === res.autoReply.id)) {
          updatedMsgs = [...updatedMsgs, { ...res.autoReply, isSending: false, isFailed: false }];
          playMessageNotificationSound(res.autoReply.id, res.autoReply.senderId, user?.id, res.autoReply.createdAt);
        }
        return {
          ...prev,
          conversation: {
            ...prev.conversation,
            id: confirmedConvId || prev.conversation.id
          },
          messages: updatedMsgs
        };
      });

      // Update last message preview in conversations list
      const latestSnippet = res.autoReply ? res.autoReply.content : text;
      setConversations(prev => prev.map(c => {
        if (c.id === activeConversationId || c.id === confirmedConvId) {
          return { ...c, id: confirmedConvId || c.id, lastMessageText: latestSnippet, lastMessageAt: new Date().toISOString(), unreadCount: 0 };
        }
        return c;
      }));

      window.dispatchEvent(new CustomEvent('hostel_ease_conversations_updated'));

      inputRef.current?.focus();
    } catch (err: any) {
      // Mark optimistic message as failed for retry
      setActiveDetail(prev => {
        if (!prev) return null;
        return {
          ...prev,
          messages: prev.messages.map(m => m.id === tempId ? { ...m, isSending: false, isFailed: true } : m)
        };
      });
      onShowToast(err.message || 'Failed to send message. Tap retry.', 'error');
    } finally {
      setSending(false);
    }
  };

  const handleRetrySendMessage = async (failedMsg: MessageItem) => {
    if (!activeConversationId) return;

    // Set sending state on the failed message
    setActiveDetail(prev => {
      if (!prev) return null;
      return {
        ...prev,
        messages: prev.messages.map(m => m.id === failedMsg.id ? { ...m, isSending: true, isFailed: false } : m)
      };
    });

    try {
      const res = await api.messages.sendMessage(
        activeConversationId,
        failedMsg.content,
        failedMsg.messageType || 'TEXT',
        failedMsg.metadata
      );

      setActiveDetail(prev => {
        if (!prev) return null;
        return {
          ...prev,
          messages: prev.messages.map(m => m.id === failedMsg.id ? { ...res.message, isSending: false, isFailed: false } : m)
        };
      });

      setConversations(prev => prev.map(c => {
        if (c.id === activeConversationId) {
          return { ...c, lastMessageText: failedMsg.content, lastMessageAt: new Date().toISOString() };
        }
        return c;
      }));
    } catch (err: any) {
      setActiveDetail(prev => {
        if (!prev) return null;
        return {
          ...prev,
          messages: prev.messages.map(m => m.id === failedMsg.id ? { ...m, isSending: false, isFailed: true } : m)
        };
      });
      onShowToast(err.message || 'Retry failed. Please check connection.', 'error');
    }
  };

  // Send Photo Snap
  const handleSendPhotoSnap = async (photoUrl: string, caption?: string) => {
    if (!activeConversationId) return;
    try {
      const res = await api.messages.sendMessage(
        activeConversationId,
        caption || '📸 Sent a Room Inspection Photo',
        'IMAGE',
        { imageUrl: photoUrl, imageCaption: caption }
      );
      setShowPhotoModal(false);

      setActiveDetail(prev => {
        if (!prev) return null;
        return { ...prev, messages: [...prev.messages, res.message] };
      });
      setConversations(prev => prev.map(c => {
        if (c.id === activeConversationId) {
          return { ...c, lastMessageText: '📷 Photo', lastMessageAt: new Date().toISOString() };
        }
        return c;
      }));
      onShowToast('Photo Snap sent successfully!', 'success');
    } catch (err: any) {
      onShowToast(err.message || 'Failed to send photo', 'error');
    }
  };

  // Real Microphone Voice Note Recording via MediaRecorder API
  const handleStartVoiceRecording = async () => {
    try {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        onShowToast('Microphone recording is not supported in this browser.', 'error');
        return;
      }

      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      audioChunksRef.current = [];

      let mimeType = 'audio/webm';
      if (typeof MediaRecorder.isTypeSupported === 'function') {
        if (MediaRecorder.isTypeSupported('audio/webm;codecs=opus')) {
          mimeType = 'audio/webm;codecs=opus';
        } else if (MediaRecorder.isTypeSupported('audio/mp4')) {
          mimeType = 'audio/mp4';
        } else if (MediaRecorder.isTypeSupported('audio/ogg')) {
          mimeType = 'audio/ogg';
        }
      }

      const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) {
          audioChunksRef.current.push(e.data);
        }
      };

      recorder.start(100);
      setIsRecordingVoice(true);
      setRecordingSeconds(0);
      clearInterval(voiceTimerRef.current);
      voiceTimerRef.current = setInterval(() => {
        setRecordingSeconds(s => s + 1);
      }, 1000);
    } catch (err: any) {
      console.error('Microphone error:', err);
      onShowToast('Microphone permission denied or unavailable. Please enable microphone access in your browser.', 'error');
    }
  };

  const handleStopAndSendVoiceRecording = async () => {
    clearInterval(voiceTimerRef.current);
    setIsRecordingVoice(false);
    const durationSec = Math.max(1, recordingSeconds);
    if (!activeConversationId) return;

    const recorder = mediaRecorderRef.current;
    if (recorder && recorder.state !== 'inactive') {
      recorder.onstop = async () => {
        try {
          const blob = new Blob(audioChunksRef.current, { type: recorder.mimeType || 'audio/webm' });
          // Release microphone tracks immediately
          recorder.stream.getTracks().forEach(t => t.stop());

          const reader = new FileReader();
          reader.onloadend = async () => {
            const base64Audio = reader.result as string;

            try {
              const quotedMeta = replyingToMessage ? {
                replyToId: replyingToMessage.id,
                replyToSender: replyingToMessage.senderRole,
                replyToText: replyingToMessage.content.slice(0, 70)
              } : {};

              // Send authentic WhatsApp-style voice note without any fake transcripts or subtitles
              const res = await api.messages.sendMessage(
                activeConversationId,
                `🎙️ Voice note (${durationSec}s)`,
                'AUDIO',
                { 
                  audioDuration: durationSec, 
                  audioUrl: base64Audio,
                  ...quotedMeta
                }
              );

              setReplyingToMessage(null);

              setActiveDetail(prev => {
                if (!prev) return null;
                return { ...prev, messages: [...prev.messages, res.message] };
              });
              setConversations(prev => prev.map(c => {
                if (c.id === activeConversationId) {
                  return { ...c, lastMessageText: `🎙️ Voice note (${durationSec}s)`, lastMessageAt: new Date().toISOString() };
                }
                return c;
              }));
            } catch (sendErr: any) {
              onShowToast(sendErr.message || 'Failed to send voice note', 'error');
            }
          };
          reader.readAsDataURL(blob);
        } catch (procErr) {
          console.error('Failed to process voice note blob:', procErr);
        }
      };
      recorder.stop();
    }
  };

  const handleCancelVoiceRecording = () => {
    clearInterval(voiceTimerRef.current);
    setIsRecordingVoice(false);
    setRecordingSeconds(0);
    if (mediaRecorderRef.current) {
      try {
        mediaRecorderRef.current.stream.getTracks().forEach(t => t.stop());
        if (mediaRecorderRef.current.state !== 'inactive') {
          mediaRecorderRef.current.stop();
        }
      } catch {}
      mediaRecorderRef.current = null;
    }
    audioChunksRef.current = [];
  };

  // Send Secure Gate / Inspection Passcode
  const handleSendGatePasscode = async () => {
    if (!activeConversationId || !activeDetail) return;
    const randomPin = Math.floor(1000 + Math.random() * 9000);
    const code = `HOSTEL-${randomPin}-SECURE`;
    try {
      const res = await api.messages.sendMessage(
        activeConversationId,
        `🔒 Official Inspection Access PIN: ${code}`,
        'SNAP_PASSCODE',
        { passcode: code, passcodeExpiry: 'Valid for 24 Hours' }
      );

      setActiveDetail(prev => {
        if (!prev) return null;
        return { ...prev, messages: [...prev.messages, res.message] };
      });
      onShowToast('Inspection gate passcode generated and sent!', 'success');
    } catch (err: any) {
      onShowToast(err.message || 'Failed to send passcode', 'error');
    }
  };

  // Tapback Emoji Reaction Toggle
  const handleToggleReaction = async (messageId: string, emoji: string) => {
    if (!activeConversationId) return;
    try {
      const res = await api.messages.toggleReaction(activeConversationId, messageId, emoji);
      setActiveDetail(prev => {
        if (!prev) return null;
        return {
          ...prev,
          messages: prev.messages.map(m => m.id === messageId ? { ...m, metadata: { ...m.metadata, reactions: res.reactions } } : m)
        };
      });
    } catch (err) {
      console.error('Failed to toggle reaction', err);
    }
  };

  // WhatsApp Style Delete Message
  const handleDeleteMessage = async (msgId: string) => {
    if (!activeConversationId) return;
    try {
      await api.messages.deleteMessage(activeConversationId, msgId);
      setActiveDetail(prev => {
        if (!prev) return null;
        const filtered = prev.messages.filter(m => m.id !== msgId);
        return { ...prev, messages: filtered };
      });
      setConversations(prev => prev.map(c => {
        if (c.id === activeConversationId) {
          const remaining = (activeDetail?.messages || []).filter(m => m.id !== msgId);
          const last = remaining[remaining.length - 1];
          return {
            ...c,
            lastMessageText: last ? last.content : 'No messages',
            lastMessageAt: last ? last.createdAt : c.lastMessageAt
          };
        }
        return c;
      }));
      onShowToast('Message deleted', 'info');
    } catch (err: any) {
      onShowToast('Failed to delete message', 'error');
    }
    setConfirmDeleteModal(null);
  };

  // WhatsApp Style Clear Chat
  const handleClearChat = async () => {
    if (!activeConversationId) return;
    try {
      await api.messages.clearChat(activeConversationId);
      setActiveDetail(prev => prev ? { ...prev, messages: [] } : null);
      setConversations(prev => prev.map(c => {
        if (c.id === activeConversationId) {
          return {
            ...c,
            lastMessageText: 'Chat cleared',
            lastMessageAt: new Date().toISOString()
          };
        }
        return c;
      }));
      onShowToast('Chat cleared successfully', 'success');
    } catch (err: any) {
      onShowToast('Failed to clear chat', 'error');
    }
    setConfirmDeleteModal(null);
    setShowChatMenu(false);
  };

  // WhatsApp Style Delete Conversation
  const handleDeleteConversation = async (convId: string) => {
    try {
      await api.messages.deleteConversation(convId);
      setConversations(prev => prev.filter(c => c.id !== convId));
      if (activeConversationId === convId) {
        setActiveConversationId(null);
        setActiveDetail(null);
      }
      onShowToast('Conversation deleted', 'success');
    } catch (err: any) {
      onShowToast('Failed to delete conversation', 'error');
    }
    setConfirmDeleteModal(null);
    setShowChatMenu(false);
  };

  // Direct In-Chat Hostel Tour & Inspection Booking Submission
  const handleBookTourSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeDetail || !activeConversationId) return;
    setBookingTour(true);
    try {
      const prop = activeDetail.conversation.property;
      const res = await api.inspections.request(prop?.id || 'prop-default', {
        inspectionType: tourType,
        preferredDate: tourDate,
        preferredTime: tourTime,
        studentPhone: studentPhoneInput.trim() || user?.phone || '08012345678',
        notes: tourNotes.trim() || undefined
      });

      const pin = `PASS-${Math.floor(1000 + Math.random() * 9000)}-LAUTECH`;
      const propTitle = prop?.title || 'Hostel Accommodation';
      const propArea = prop?.areaName || 'LAUTECH Area';
      const agentName = activeDetail.conversation.provider?.name || 'Verified Agent';
      const messageText = `📅 Inspection Tour Appointment Confirmed!\n• Visit Type: ${tourType === 'PHYSICAL' ? '🚶 Physical Walkthrough' : '📹 Live Video Tour'}\n• Scheduled: ${tourDate} at ${tourTime}\n• Gate Passcode: ${pin}\n• Location: ${propTitle} (${propArea})\n• Agent: ${agentName}`;

      // Send verification pass directly into active conversation
      const chatRes = await api.messages.sendMessage(activeConversationId, messageText, 'SNAP_PASSCODE', {
        passcode: pin,
        passcodeExpiry: `${tourDate} at ${tourTime}`
      });

      setActiveDetail(prev => {
        if (!prev) return null;
        return { ...prev, messages: [...prev.messages, chatRes.message] };
      });

      setShowBookTourModal(false);
      onShowToast(res.message || 'Inspection tour booked successfully! Passcode sent to chat.', 'success');
    } catch (err: any) {
      onShowToast(err.message || 'Failed to book inspection', 'error');
    } finally {
      setBookingTour(false);
    }
  };

  // =========================================================================
  // WHATSAPP-GRADE FEATURES: THEME, CALLING, PIN/MUTE/STAR, MEDIA, LOCATION
  // =========================================================================
  const handleToggleChatTheme = () => {
    const next = chatTheme === 'dark' ? 'light' : 'dark';
    setChatTheme(next);
    safeStorage.setItem(CHAT_THEME_KEY, next);
    window.dispatchEvent(new CustomEvent('hostel_ease_chat_theme_changed', { detail: { theme: next } }));
    onShowToast(`Chat switched to ${next === 'dark' ? 'Dark Mode' : 'Light Mode'}`, 'info');
  };

  const handleChangeWallpaper = (wp: ChatWallpaperStyle) => {
    setChatWallpaper(wp);
    safeStorage.setItem(CHAT_WALLPAPER_KEY, wp);
    onShowToast('Chat wallpaper updated', 'info');
  };

  const handleTogglePinConversation = (convId: string) => {
    setPinnedConvIds(prev => {
      const exists = prev.includes(convId);
      const next = exists ? prev.filter(id => id !== convId) : [convId, ...prev];
      safeStorage.setItem(PINNED_CONVS_KEY, JSON.stringify(next));
      onShowToast(exists ? 'Conversation unpinned' : 'Conversation pinned to top', 'info');
      return next;
    });
  };

  const handleToggleMuteConversation = (convId: string) => {
    setMutedConvIds(prev => {
      const exists = prev.includes(convId);
      const next = exists ? prev.filter(id => id !== convId) : [convId, ...prev];
      safeStorage.setItem(MUTED_CONVS_KEY, JSON.stringify(next));
      onShowToast(exists ? 'Notifications unmuted' : 'Chat notifications muted', 'info');
      return next;
    });
  };

  const handleToggleStarMessage = (msgId: string) => {
    if (!activeConversationId) return;
    setStarredByConv(prev => {
      const current = prev[activeConversationId] || [];
      const exists = current.includes(msgId);
      const updated = exists ? current.filter(id => id !== msgId) : [...current, msgId];
      const nextMap = { ...prev, [activeConversationId]: updated };
      safeStorage.setItem(STARRED_MSGS_KEY, JSON.stringify(nextMap));
      onShowToast(exists ? 'Removed from Starred Messages' : 'Message starred', 'info');
      return nextMap;
    });
  };

  const handleStartCall = (callType: 'VOICE' | 'VIDEO') => {
    if (!activeConversationId || !activeDetail) return;
    const peer = isStudent ? activeDetail.conversation.provider : activeDetail.conversation.student;
    const peerName = peer?.name || (isStudent ? 'Verified Agent' : 'Student');
    const rawAvatar = isStudent
      ? (activeDetail.conversation.provider?.avatarUrl || activeDetail.conversation.property?.coverImage)
      : activeDetail.conversation.student?.avatarUrl;
    setActiveCall({
      conversationId: activeConversationId,
      peerName,
      peerAvatar: getMediaUrl(rawAvatar),
      peerPhone: (peer as any)?.phone || undefined,
      propertyTitle: activeDetail.conversation.property?.title,
      callType,
      isOnline: Boolean(peer?.isOnline)
    });
  };

  const handleCallEnded = async (summary: {
    conversationId: string;
    callType: 'VOICE' | 'VIDEO';
    callStatus: 'COMPLETED' | 'MISSED' | 'CANCELLED' | 'DECLINED';
    durationSeconds: number;
    shouldLogMessage?: boolean;
  }) => {
    setActiveCall(null);
    if (summary.shouldLogMessage === false) return;
    const label = summary.callType === 'VIDEO' ? 'Video call' : 'Voice call';
    const durMins = Math.floor(summary.durationSeconds / 60);
    const durRem = summary.durationSeconds % 60;
    const durFormatted = summary.durationSeconds > 0
      ? (durMins > 0 ? `${durMins}m ${durRem}s` : `${durRem}s`)
      : '';
    const content =
      summary.callStatus === 'COMPLETED'
        ? `${summary.callType === 'VIDEO' ? '📹' : '📞'} ${label} • ${durFormatted || 'Connected'}`
        : `${summary.callType === 'VIDEO' ? '📹' : '📞'} ${label} • ${
            summary.callStatus === 'DECLINED'
              ? 'Declined'
              : summary.callStatus === 'MISSED'
                ? 'No answer'
                : 'Cancelled'
          }`;

    try {
      const res = await api.messages.sendMessage(summary.conversationId, content, 'CALL_EVENT', {
        callType: summary.callType,
        callStatus: summary.callStatus,
        callDurationSeconds: summary.durationSeconds
      });
      if (res?.message && summary.conversationId === activeConversationId) {
        setActiveDetail(prev => (prev ? { ...prev, messages: [...prev.messages, res.message] } : null));
      }
      setConversations(prev =>
        prev.map(c =>
          c.id === summary.conversationId
            ? { ...c, lastMessageText: content, lastMessageAt: new Date().toISOString() }
            : c
        )
      );
    } catch {
      // Non-fatal if call log couldn't be written
    }
  };

  const handleUploadRealImage = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !activeConversationId) return;
    if (!file.type.startsWith('image/')) {
      onShowToast('Please choose an image file (JPG, PNG, WEBP).', 'error');
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        try {
          const maxDim = 960;
          let { width, height } = img;
          if (width > maxDim || height > maxDim) {
            const scale = Math.min(maxDim / width, maxDim / height);
            width = Math.round(width * scale);
            height = Math.round(height * scale);
          }
          const canvas = document.createElement('canvas');
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          if (!ctx) return;
          ctx.drawImage(img, 0, 0, width, height);
          const compressedDataUrl = canvas.toDataURL('image/jpeg', 0.78);
          setShowAttachmentSheet(false);
          handleSendPhotoSnap(compressedDataUrl, file.name.replace(/\.[^.]+$/, ''));
        } catch {
          onShowToast('Could not process selected photo.', 'error');
        }
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  };

  const handleSendLocationPin = async () => {
    if (!activeConversationId || !activeDetail) return;
    setShowAttachmentSheet(false);
    const prop = activeDetail.conversation?.property;
    const defaultLabel = prop?.title || 'Hostel Location Pin';
    const defaultAddress = prop?.address || `${prop?.areaName || 'Under G'}, LAUTECH Ogbomoso`;

    const sendPin = async (lat?: number, lng?: number, labelOverride?: string) => {
      try {
        const label = labelOverride || defaultLabel;
        const text = `📍 Location Shared: ${label} (${defaultAddress})`;
        const res = await api.messages.sendMessage(activeConversationId, text, 'LOCATION', {
          locationLabel: label,
          locationAddress: defaultAddress,
          locationLat: lat,
          locationLng: lng
        });
        setActiveDetail(prev => (prev ? { ...prev, messages: [...prev.messages, res.message] } : null));
        setConversations(prev =>
          prev.map(c =>
            c.id === activeConversationId
              ? { ...c, lastMessageText: `📍 ${label}`, lastMessageAt: new Date().toISOString() }
              : c
          )
        );
        onShowToast('Location pin shared in chat!', 'success');
      } catch (err: any) {
        onShowToast(err.message || 'Failed to share location pin', 'error');
      }
    };

    if (typeof navigator !== 'undefined' && navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (pos) => sendPin(pos.coords.latitude, pos.coords.longitude, 'Current Live Location'),
        () => sendPin(8.1667, 4.2667, defaultLabel),
        { timeout: 3500 }
      );
    } else {
      await sendPin(8.1667, 4.2667, defaultLabel);
    }
  };

  const handleUploadDocument = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !activeConversationId) return;
    if (file.size > 1.5 * 1024 * 1024) {
      onShowToast('Document must be under 1.5 MB for fast chat delivery.', 'error');
      return;
    }

    const sizeText = file.size < 1024 * 1024
      ? `${Math.max(1, Math.round(file.size / 1024))} KB`
      : `${(file.size / (1024 * 1024)).toFixed(1)} MB`;

    const reader = new FileReader();
    reader.onloadend = async () => {
      try {
        const dataUrl = typeof reader.result === 'string' ? reader.result : undefined;
        const res = await api.messages.sendMessage(
          activeConversationId,
          `📄 Document: ${file.name} (${sizeText})`,
          'DOCUMENT',
          {
            documentName: file.name,
            documentSize: sizeText,
            documentMime: file.type || 'application/octet-stream',
            documentUrl: dataUrl
          }
        );
        setShowAttachmentSheet(false);
        setActiveDetail(prev => (prev ? { ...prev, messages: [...prev.messages, res.message] } : null));
        setConversations(prev =>
          prev.map(c =>
            c.id === activeConversationId
              ? { ...c, lastMessageText: `📄 ${file.name}`, lastMessageAt: new Date().toISOString() }
              : c
          )
        );
        onShowToast('Document shared successfully!', 'success');
      } catch (err: any) {
        onShowToast(err.message || 'Failed to send document', 'error');
      }
    };
    reader.readAsDataURL(file);
  };

  const handleCopyMessageText = (text: string) => {
    try {
      navigator.clipboard.writeText(text);
      onShowToast('Message copied to clipboard', 'success');
    } catch {
      onShowToast('Unable to copy message', 'error');
    }
  };

  const handleForwardMessageToConversation = async (targetConvId: string) => {
    if (!forwardingMessage) return;
    try {
      const fwdMeta: Record<string, any> = {
        ...(forwardingMessage.metadata || {}),
        forwarded: true
      };
      delete fwdMeta.reactions;
      delete fwdMeta.replyToMessageId;
      delete fwdMeta.replyToText;
      delete fwdMeta.replyToSender;

      await api.messages.sendMessage(
        targetConvId,
        forwardingMessage.content,
        forwardingMessage.messageType || 'TEXT',
        fwdMeta
      );
      setForwardingMessage(null);
      onShowToast('Message forwarded!', 'success');
      if (targetConvId === activeConversationId) {
        selectAndLoadConversation(targetConvId, true);
      } else {
        loadConversations(activeConversationId || undefined);
      }
    } catch (err: any) {
      onShowToast(err.message || 'Failed to forward message', 'error');
    }
  };

  const handleMessagesScroll = () => {
    const el = messagesContainerRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    setShowScrollToBottom(distanceFromBottom > 180);
  };

  // Filtered & pinned-first sorted conversations list
  const filteredConversations = conversations
    .filter(c => {
      const q = searchQuery.toLowerCase();
      const matchesSearch =
        !q ||
        (c.propertyTitle && c.propertyTitle.toLowerCase().includes(q)) ||
        (c.studentName && c.studentName.toLowerCase().includes(q)) ||
        (c.providerName && c.providerName.toLowerCase().includes(q)) ||
        (c.areaName && c.areaName.toLowerCase().includes(q)) ||
        (c.lastMessageText && c.lastMessageText.toLowerCase().includes(q));

      if (!matchesSearch) return false;
      if (activeFilterTab === 'unread') return (c.unreadCount || 0) > 0;
      if (activeFilterTab === 'pinned') return pinnedConvIds.includes(c.id);
      if (activeFilterTab === 'starred') return (starredByConv[c.id] || []).length > 0;
      return true;
    })
    .sort((a, b) => {
      const aPinned = pinnedConvIds.includes(a.id) ? 1 : 0;
      const bPinned = pinnedConvIds.includes(b.id) ? 1 : 0;
      if (aPinned !== bPinned) return bPinned - aPinned;
      return (
        new Date(b.lastMessageAt || b.createdAt || 0).getTime() -
        new Date(a.lastMessageAt || a.createdAt || 0).getTime()
      );
    });

  if (isLoading && !user) {
    return (
      <div className="max-w-7xl mx-auto px-4 py-20 flex flex-col items-center justify-center space-y-4">
        <div className="w-10 h-10 border-4 border-emerald-500 border-t-transparent rounded-full animate-spin" />
        <p className="text-sm font-bold text-slate-400">Verifying session...</p>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="max-w-md mx-auto my-16 p-8 bg-slate-900 border border-slate-800 rounded-3xl text-center space-y-5 shadow-2xl">
        <div className="w-14 h-14 mx-auto rounded-2xl bg-emerald-500/10 text-emerald-400 flex items-center justify-center">
          <MessageCircle className="w-7 h-7" />
        </div>
        <div className="space-y-2">
          <h2 className="text-xl font-black text-white">Sign In to Hostel Ease Chat</h2>
          <p className="text-xs text-slate-400 leading-relaxed">
            Please sign in with your student or agent account to access direct messages, inquiries, and verified chat histories.
          </p>
        </div>
        <button
          type="button"
          onClick={() => window.dispatchEvent(new CustomEvent('hostel_ease_open_auth', { detail: { role: 'STUDENT' } }))}
          className="w-full py-3 bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs rounded-2xl transition-all shadow-lg shadow-emerald-950/40 cursor-pointer"
        >
          Sign In / Create Account
        </button>
      </div>
    );
  }

  const isMobileThreadActive = Boolean(activeConversationId || resolvingPropertyId || activeDetail || activeThreadError);
  const unreadTotalCount = conversations.reduce((acc, c) => acc + ((c.unreadCount || 0) > 0 ? 1 : 0), 0);
  const activeStarredIds = activeConversationId ? (starredByConv[activeConversationId] || []) : [];

  return (
    <div
      data-testid="messaging-center-container"
      data-chat-theme={chatTheme}
      className={`${
        isMobileThreadActive
          ? 'fixed inset-0 z-[60] md:static md:inset-auto md:z-auto md:max-w-7xl md:mx-auto md:px-4 lg:px-6 md:pt-4 md:pb-4'
          : 'max-w-7xl mx-auto px-0 sm:px-4 lg:px-6 pt-0 sm:pt-4 pb-16 md:pb-4'
      }`}
    >
      {/* Hidden Real File Upload Inputs (Device Photos & Documents) */}
      <input
        ref={imageUploadInputRef}
        type="file"
        accept="image/*"
        onChange={handleUploadRealImage}
        className="hidden"
      />
      <input
        ref={docUploadInputRef}
        type="file"
        accept=".pdf,.doc,.docx,.txt,.png,.jpg,.jpeg"
        onChange={handleUploadDocument}
        className="hidden"
      />

      {/* WhatsApp-Grade Docked Messenger Shell (Native Fullscreen on Phones ABOVE MobileBottomNav, Crisp Split-Pane on Desktop) */}
      <div
        style={isMobileThreadActive && mobileViewportHeight ? { height: `${mobileViewportHeight}px` } : undefined}
        className={`overflow-hidden flex flex-col md:grid md:grid-cols-12 transition-colors duration-200 ${
          isMobileThreadActive
            ? 'h-[100dvh] w-full md:h-[calc(100vh-5.5rem)] md:max-h-[880px] rounded-none md:rounded-3xl border-0 md:border shadow-none md:shadow-2xl'
            : 'h-[calc(100dvh-7.5rem)] sm:h-[calc(100vh-5.5rem)] md:max-h-[880px] rounded-none sm:rounded-3xl border-y sm:border shadow-none sm:shadow-2xl'
        } ${
          isDarkChat
            ? 'bg-[#111b21] border-[#2a3942] text-[#e9edef]'
            : 'bg-white border-slate-200 text-[#111b21]'
        }`}
      >
        {/* ========================================================================= */}
        {/* LEFT COLUMN: WHATSAPP CONVERSATION LIST (LIGHT & DARK MODE)               */}
        {/* ========================================================================= */}
        <div
          className={`flex-1 md:flex-none md:col-span-4 border-r flex flex-col relative min-h-0 ${
            isDarkChat ? 'bg-[#111b21] border-[#2a3942]' : 'bg-white border-slate-200'
          } ${isMobileThreadActive ? 'hidden md:flex' : 'flex'}`}
        >
          {/* WhatsApp Top Header */}
          <div
            className={`px-3.5 py-3 border-b space-y-2.5 shrink-0 ${
              isDarkChat ? 'bg-[#202c33] border-[#2a3942]' : 'bg-[#f0f2f5] border-slate-200/90'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-full bg-gradient-to-br from-[#00a884] to-emerald-600 text-white flex items-center justify-center shadow-md shrink-0">
                  <MessageCircle className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <h2 className={`font-black text-sm tracking-tight truncate ${isDarkChat ? 'text-[#e9edef]' : 'text-[#111b21]'}`}>
                    Direct Messages
                  </h2>
                  <p className="text-[10px] text-[#00a884] font-bold flex items-center gap-1 truncate">
                    <Lock className="w-2.5 h-2.5 shrink-0" />
                    <span>Verified & Escrow Protected</span>
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                {/* Chat Dark / Light Mode Toggle */}
                <button
                  type="button"
                  onClick={handleToggleChatTheme}
                  className={`p-2 rounded-full transition-colors cursor-pointer ${
                    isDarkChat
                      ? 'bg-[#2a3942] text-amber-300 hover:bg-[#374650]'
                      : 'bg-white text-slate-700 hover:bg-slate-200 border border-slate-200'
                  }`}
                  title={isDarkChat ? 'Switch Chat to Light Mode' : 'Switch Chat to Dark Mode'}
                  aria-label="Toggle chat dark or light mode"
                >
                  {isDarkChat ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
                </button>

                {/* Hostel Ease AI Bot Launcher */}
                <button
                  type="button"
                  onClick={() => window.dispatchEvent(new CustomEvent('hostel_ease_open_ai'))}
                  className="px-2.5 py-1.5 bg-gradient-to-r from-[#00a884] to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white rounded-full text-[11px] font-black shadow-sm transition-all flex items-center gap-1 cursor-pointer"
                  title={isStudent ? 'Open Student AI Assistant Bot' : 'Open Agent AI Assistant Bot'}
                >
                  <Sparkles className="w-3.5 h-3.5 text-amber-200" />
                  <span>{isStudent ? 'AI Bot' : 'Agent Bot'}</span>
                </button>

                {isStudent && (
                  <button
                    type="button"
                    onClick={() => setShowNewChatSelector(true)}
                    className="hidden md:flex p-2 bg-[#00a884] hover:bg-emerald-500 text-white rounded-full shadow-sm transition-all cursor-pointer"
                    title="Start new hostel chat"
                    aria-label="Start new hostel chat"
                  >
                    <PlusCircle className="w-4 h-4" />
                  </button>
                )}
              </div>
            </div>

            {/* WhatsApp Pill Search Input */}
            <div
              className={`relative flex items-center rounded-full px-3.5 py-2 text-xs transition-colors ${
                isDarkChat
                  ? 'bg-[#111b21] border border-[#2a3942] text-[#e9edef] focus-within:border-[#00a884]'
                  : 'bg-white border border-slate-200/90 text-[#111b21] focus-within:border-[#00a884] shadow-2xs'
              }`}
            >
              <Search className={`w-4 h-4 mr-2 shrink-0 ${isDarkChat ? 'text-[#8696a0]' : 'text-slate-400'}`} />
              <input
                type="text"
                placeholder="Search agent, student, or hostel..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className={`w-full bg-transparent outline-none text-xs font-medium ${
                  isDarkChat ? 'text-[#e9edef] placeholder:text-[#8696a0]' : 'text-[#111b21] placeholder:text-slate-400'
                }`}
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className={isDarkChat ? 'text-[#8696a0] hover:text-white' : 'text-slate-400 hover:text-slate-700'}
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {/* WhatsApp Filter Chips (All / Unread / Pinned / Starred) */}
            <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none pb-0.5">
              {(
                [
                  { id: 'all', label: `All (${conversations.length})` },
                  { id: 'unread', label: unreadTotalCount > 0 ? `Unread (${unreadTotalCount})` : 'Unread' },
                  { id: 'pinned', label: 'Pinned' },
                  { id: 'starred', label: 'Starred' }
                ] as const
              ).map((tab) => {
                const active = activeFilterTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveFilterTab(tab.id)}
                    className={`px-3 py-1 text-[11px] font-bold rounded-full transition-all cursor-pointer whitespace-nowrap shrink-0 ${
                      active
                        ? 'bg-[#00a884] text-white shadow-xs'
                        : isDarkChat
                          ? 'bg-[#2a3942] text-[#8696a0] hover:text-[#e9edef]'
                          : 'bg-white text-slate-600 hover:text-slate-900 border border-slate-200'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Conversations Scrollable List */}
          <div
            className={`flex-1 overflow-y-auto divide-y ${
              isDarkChat ? 'divide-[#222e35]' : 'divide-slate-100'
            }`}
          >
            {/* Pinned AI Assistant Bot Banner Entry (Like Meta AI in WhatsApp!) */}
            {!searchQuery && activeFilterTab === 'all' && (
              <button
                type="button"
                onClick={() => window.dispatchEvent(new CustomEvent('hostel_ease_open_ai'))}
                className={`w-full px-3.5 py-2.5 flex items-center gap-3 text-left transition-colors cursor-pointer ${
                  isDarkChat ? 'hover:bg-[#202c33]' : 'hover:bg-[#f5f6f6]'
                }`}
              >
                <div className="w-11 h-11 rounded-full bg-gradient-to-tr from-[#00a884] via-teal-500 to-cyan-400 p-[2px] shrink-0 shadow-sm">
                  <div className={`w-full h-full rounded-full flex items-center justify-center ${isDarkChat ? 'bg-[#111b21]' : 'bg-white'}`}>
                    <Bot className="w-5 h-5 text-[#00a884]" />
                  </div>
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <span className={`text-xs font-black truncate flex items-center gap-1 ${isDarkChat ? 'text-[#e9edef]' : 'text-[#111b21]'}`}>
                      Hostel Ease AI Assistant
                      <Sparkles className="w-3 h-3 text-amber-400 shrink-0" />
                    </span>
                    <span className="px-1.5 py-0.5 rounded-full bg-[#00a884]/15 text-[#00a884] text-[9px] font-black uppercase">
                      24/7 AI
                    </span>
                  </div>
                  <p className={`text-[11px] truncate ${isDarkChat ? 'text-[#8696a0]' : 'text-slate-500'}`}>
                    Ask about hostels, Pidgin mode, escrow safety, or compare lodges
                  </p>
                </div>
              </button>
            )}

            {loading ? (
              <div className="py-20 text-center space-y-2">
                <div className="w-6 h-6 border-2 border-[#00a884] border-t-transparent rounded-full animate-spin mx-auto" />
                <p className={`text-xs font-bold ${isDarkChat ? 'text-[#8696a0]' : 'text-slate-500'}`}>
                  Loading conversations...
                </p>
              </div>
            ) : conversationsError && conversations.length === 0 ? (
              <div className="py-16 px-4 text-center space-y-3">
                <div className={`w-12 h-12 rounded-2xl flex items-center justify-center mx-auto ${isDarkChat ? 'bg-[#202c33] text-[#8696a0]' : 'bg-slate-100 text-slate-500'}`}>
                  <MessageSquare className="w-6 h-6" />
                </div>
                <h4 className={`text-xs font-black ${isDarkChat ? 'text-[#e9edef]' : 'text-slate-800'}`}>
                  {conversationsAuthError ? 'Session expired' : 'Unable to load your messages right now'}
                </h4>
                <p className={`text-[11px] max-w-xs mx-auto ${isDarkChat ? 'text-[#8696a0]' : 'text-slate-500'}`}>
                  {conversationsErrorMessage || 'Please check your connection and try again.'}
                </p>
                {conversationsAuthError ? (
                  <button
                    type="button"
                    onClick={() => {
                      logout();
                      window.dispatchEvent(new CustomEvent('hostel_ease_open_auth', { detail: { role: isStudent ? 'STUDENT' : 'PROVIDER' } }));
                    }}
                    className="px-4 py-2 bg-[#00a884] hover:bg-emerald-500 text-white text-xs font-bold rounded-full transition-colors cursor-pointer"
                  >
                    Log In Again
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => loadConversations()}
                    className="px-4 py-2 bg-[#00a884] hover:bg-emerald-500 text-white text-xs font-bold rounded-full transition-colors cursor-pointer"
                  >
                    Try Again
                  </button>
                )}
              </div>
            ) : filteredConversations.length === 0 ? (
              <div className="py-16 px-4 text-center space-y-3">
                <div className={`w-12 h-12 rounded-2xl flex items-center justify-center mx-auto ${isDarkChat ? 'bg-[#202c33] text-[#8696a0]' : 'bg-slate-100 text-slate-400'}`}>
                  <MessageSquare className="w-6 h-6" />
                </div>
                <h4 className={`text-xs font-black ${isDarkChat ? 'text-[#e9edef]' : 'text-slate-700'}`}>
                  No Conversations Found
                </h4>
                <p className={`text-[11px] max-w-xs mx-auto ${isDarkChat ? 'text-[#8696a0]' : 'text-slate-500'}`}>
                  {activeFilterTab !== 'all'
                    ? `No ${activeFilterTab} conversations yet. Switch back to All to see your chats.`
                    : isStudent
                      ? 'Tap the + button to select any verified hostel and message the agent directly.'
                      : 'Incoming messages from interested students will appear here.'}
                </p>
              </div>
            ) : (
              filteredConversations.map(conv => {
                const isSelected = conv.id === activeConversationId;
                const otherPartyName = isStudent ? conv.providerName : conv.studentName;
                const hasUnread = (conv.unreadCount || 0) > 0;
                const isOnline = !!conv.isOnline;
                const isPinned = pinnedConvIds.includes(conv.id);
                const isMuted = mutedConvIds.includes(conv.id);
                const convPresenceText = formatPresence(conv.isOnline, conv.lastSeenAt);
                const rawAvatar = conv.avatarUrl || conv.propertyCoverImage || 'https://images.unsplash.com/photo-1555854877-bab0e564b8d5?auto=format&fit=crop&w=1200&q=85';
                const convAvatar = getMediaUrl(rawAvatar);

                return (
                  <div
                    key={conv.id}
                    onClick={() => handleSelectConversation(conv.id)}
                    className={`px-3.5 py-3 cursor-pointer transition-colors flex items-center gap-3 group/conv ${
                      isSelected
                        ? isDarkChat
                          ? 'bg-[#2a3942]'
                          : 'bg-[#f0f2f5]'
                        : isDarkChat
                          ? 'hover:bg-[#202c33]'
                          : 'hover:bg-[#f5f6f6]'
                    }`}
                  >
                    {/* WhatsApp Circular Avatar + Online Dot */}
                    <div
                      onClick={(e) => {
                        e.stopPropagation();
                        setFullScreenImage({
                          imageUrl: convAvatar,
                          title: otherPartyName,
                          subtitle: conv.propertyTitle,
                          isOnline,
                          presenceText: convPresenceText
                        });
                      }}
                      className="relative shrink-0 cursor-pointer group/itemavatar"
                      title="View full photo"
                    >
                      <div className={`w-12 h-12 rounded-full overflow-hidden shadow-xs flex items-center justify-center transition-transform group-hover/itemavatar:scale-105 ${isDarkChat ? 'bg-[#202c33]' : 'bg-slate-200'}`}>
                        {convAvatar ? (
                          <img
                            src={convAvatar}
                            alt={otherPartyName}
                            className="w-full h-full object-cover object-center"
                            onError={(e) => {
                              (e.currentTarget as HTMLElement).style.display = 'none';
                            }}
                          />
                        ) : null}
                        <div className={`absolute inset-0 flex items-center justify-center font-black text-sm text-white -z-10 ${
                          isStudent ? 'bg-gradient-to-br from-[#00a884] to-teal-700' : 'bg-gradient-to-br from-indigo-500 to-purple-700'
                        }`}>
                          {otherPartyName ? otherPartyName.charAt(0).toUpperCase() : 'H'}
                        </div>
                      </div>
                      {isOnline && (
                        <span className={`absolute bottom-0 right-0 w-3.5 h-3.5 bg-[#00a884] border-2 rounded-full ${isDarkChat ? 'border-[#111b21]' : 'border-white'}`} />
                      )}
                    </div>

                    <div className="flex-1 min-w-0 space-y-0.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className={`text-[13px] font-bold truncate flex items-center gap-1 ${isDarkChat ? 'text-[#e9edef]' : 'text-[#111b21]'}`}>
                          <span className="truncate">{otherPartyName}</span>
                          {isStudent && <ShieldCheck className="w-3.5 h-3.5 text-[#00a884] shrink-0" />}
                        </span>
                        <div className="flex items-center gap-1 shrink-0">
                          <span className={`text-[10px] font-semibold ${hasUnread ? 'text-[#00a884]' : isDarkChat ? 'text-[#8696a0]' : 'text-slate-400'}`}>
                            {conv.lastMessageAt ? new Date(conv.lastMessageAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : ''}
                          </span>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleTogglePinConversation(conv.id);
                            }}
                            className={`p-1 rounded-full transition-all opacity-0 group-hover/conv:opacity-100 cursor-pointer ${
                              isPinned ? 'opacity-100 text-[#00a884]' : isDarkChat ? 'text-[#8696a0] hover:text-white' : 'text-slate-400 hover:text-slate-700'
                            }`}
                            title={isPinned ? 'Unpin chat' : 'Pin chat'}
                          >
                            <Pin className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setConfirmDeleteModal({
                                type: 'DELETE_CONVERSATION',
                                conversationId: conv.id,
                                targetName: otherPartyName
                              });
                            }}
                            className="p-1 text-slate-400 hover:text-rose-500 rounded-full transition-all opacity-0 group-hover/conv:opacity-100 cursor-pointer"
                            title="Delete Conversation"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      </div>

                      <p className="text-[11px] font-semibold text-[#00a884] truncate">
                        🏢 {conv.propertyTitle} <span className={`font-normal ${isDarkChat ? 'text-[#8696a0]' : 'text-slate-500'}`}>• {conv.areaName}</span>
                      </p>

                      <div className="flex items-center justify-between gap-2">
                        <p className={`text-[11px] truncate ${hasUnread ? (isDarkChat ? 'font-bold text-white' : 'font-bold text-[#111b21]') : (isDarkChat ? 'text-[#8696a0]' : 'text-slate-500')}`}>
                          {conv.lastMessageText || 'Tap to start chatting'}
                        </p>
                        <div className="flex items-center gap-1 shrink-0">
                          {isMuted && <BellOff className={`w-3 h-3 ${isDarkChat ? 'text-[#8696a0]' : 'text-slate-400'}`} />}
                          {hasUnread && (
                            <span className="min-w-[20px] h-5 px-1.5 bg-[#00a884] text-white text-[10px] font-black rounded-full flex items-center justify-center">
                              {conv.unreadCount}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* Mobile Phone Floating WhatsApp New Chat Button (FAB) */}
          {isStudent && !isMobileThreadActive && (
            <button
              type="button"
              onClick={() => setShowNewChatSelector(true)}
              className="md:hidden absolute bottom-4 right-4 z-20 w-14 h-14 rounded-2xl bg-[#00a884] hover:bg-emerald-500 active:scale-95 text-white shadow-xl shadow-emerald-900/40 flex items-center justify-center transition-all cursor-pointer"
              title="New Hostel Chat"
              aria-label="Start new hostel chat"
            >
              <MessageSquare className="w-6 h-6" />
            </button>
          )}
        </div>

        {/* ========================================================================= */}
        {/* RIGHT COLUMN: WHATSAPP CHAT STREAM (LIGHT & DARK MODE + VOICE/VIDEO CALL) */}
        {/* ========================================================================= */}
        <div
          className={`flex-1 md:flex-none md:col-span-8 flex flex-col relative overflow-hidden min-h-0 w-full ${
            isDarkChat ? 'bg-[#0b141a]' : 'bg-[#efeae2]'
          } ${!isMobileThreadActive ? 'hidden md:flex' : 'flex'}`}
        >
          {(!activeDetail && resolvingPropertyId) ? (
            <div className="flex-1 flex flex-col items-center justify-center p-8 text-center space-y-4">
              <div className="w-10 h-10 border-3 border-[#00a884] border-t-transparent rounded-full animate-spin mx-auto" />
              <div className="space-y-1">
                <h4 className={`font-bold text-base ${isDarkChat ? 'text-white' : 'text-slate-900'}`}>
                  Connecting with Verified Agent...
                </h4>
                <p className={`text-xs ${isDarkChat ? 'text-[#8696a0]' : 'text-slate-500'}`}>
                  Loading conversation and accommodation inquiry thread
                </p>
              </div>
            </div>
          ) : activeThreadError ? (
            <div className="flex-1 flex flex-col items-center justify-center p-8 text-center space-y-4">
              <div
                className={`w-14 h-14 rounded-3xl flex items-center justify-center shadow-inner border ${
                  isDarkChat
                    ? 'bg-[#202c33] text-[#8696a0] border-[#2a3942]'
                    : 'bg-white text-slate-500 border-slate-200'
                }`}
              >
                <MessageSquare className="w-7 h-7" />
              </div>
              <div className="space-y-1">
                <h3 className={`font-black text-base ${isDarkChat ? 'text-white' : 'text-slate-900'}`}>
                  Unable to load this conversation right now
                </h3>
                <p className={`text-xs max-w-sm ${isDarkChat ? 'text-[#8696a0]' : 'text-slate-500'}`}>
                  {activeThreadErrorMessage || "We couldn't load this conversation right now. Please check your connection and try again."}
                </p>
              </div>
              <div className="flex items-center gap-2 justify-center">
                {activeThreadAuthError ? (
                  <button
                    type="button"
                    onClick={() => {
                      logout();
                      window.dispatchEvent(new CustomEvent('hostel_ease_open_auth', { detail: { role: isStudent ? 'STUDENT' : 'PROVIDER' } }));
                    }}
                    className="px-5 py-2.5 bg-[#00a884] hover:bg-emerald-500 text-white font-bold text-xs rounded-full shadow-md cursor-pointer transition-colors"
                  >
                    Log In Again
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      const failedTarget = failedPropertyTargetRef.current;
                      if (failedTarget) {
                        openPropertyConversation(failedTarget.propertyId, failedTarget.studentId, failedTarget.propertyData);
                      } else if (activeConversationId) {
                        selectAndLoadConversation(activeConversationId, true);
                        loadConversations(activeConversationId);
                      } else if (initialPropertyId) {
                        openPropertyConversation(initialPropertyId, undefined, initialProperty || undefined);
                      } else {
                        loadConversations();
                      }
                    }}
                    className="px-5 py-2.5 bg-[#00a884] hover:bg-emerald-500 text-white font-bold text-xs rounded-full shadow-md cursor-pointer transition-colors"
                  >
                    Retry
                  </button>
                )}
              </div>
            </div>
          ) : (!activeConversationId && !activeDetail) ? (
            <div
              style={getWallpaperStyle(chatTheme, chatWallpaper)}
              className="flex-1 flex flex-col items-center justify-center p-8 text-center space-y-5"
            >
              <div
                className={`w-20 h-20 rounded-full flex items-center justify-center shadow-lg border ${
                  isDarkChat
                    ? 'bg-[#202c33] text-[#00a884] border-[#2a3942]'
                    : 'bg-white text-[#00a884] border-slate-200'
                }`}
              >
                <MessageCircle className="w-10 h-10" />
              </div>
              <div className="space-y-1.5 max-w-sm">
                <h3 className={`font-black text-lg ${isDarkChat ? 'text-[#e9edef]' : 'text-[#111b21]'}`}>
                  Hostel Ease Messenger
                </h3>
                <p className={`text-xs leading-relaxed ${isDarkChat ? 'text-[#8696a0]' : 'text-slate-600'}`}>
                  Message verified agents directly, start voice or HD video calls, share room photos, location pins, and book safe escrow-backed tours.
                </p>
              </div>
              <div className="flex items-center gap-2 flex-wrap justify-center">
                {isStudent && (
                  <button
                    type="button"
                    onClick={() => setShowNewChatSelector(true)}
                    className="px-5 py-2.5 bg-[#00a884] hover:bg-emerald-500 text-white font-black text-xs rounded-full shadow-lg cursor-pointer transition-all"
                  >
                    Start New Hostel Chat
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleToggleChatTheme}
                  className={`px-4 py-2.5 rounded-full text-xs font-bold border flex items-center gap-1.5 cursor-pointer transition-colors ${
                    isDarkChat
                      ? 'bg-[#202c33] border-[#2a3942] text-amber-300 hover:bg-[#2a3942]'
                      : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  {isDarkChat ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
                  <span>{isDarkChat ? 'Try Light Mode' : 'Try Dark Mode'}</span>
                </button>
              </div>
              <p className={`text-[10px] font-semibold flex items-center gap-1 pt-2 ${isDarkChat ? 'text-[#8696a0]' : 'text-slate-500'}`}>
                <Lock className="w-3 h-3 text-[#00a884]" />
                Private participant-verified chat • Escrow Protected
              </p>
            </div>
          ) : (!activeDetail || messagesLoading) ? (
            <div className="flex-1 flex flex-col items-center justify-center p-8 text-center space-y-4">
              <div className="w-8 h-8 border-3 border-[#00a884] border-t-transparent rounded-full animate-spin mx-auto" />
              <div className="space-y-1">
                <h4 className={`font-bold text-sm ${isDarkChat ? 'text-white' : 'text-slate-900'}`}>
                  Loading messages...
                </h4>
                <p className={`text-xs ${isDarkChat ? 'text-[#8696a0]' : 'text-slate-500'}`}>
                  Loading verified inquiry history and messages
                </p>
              </div>
            </div>
          ) : (
            <>
              {/* TOP STICKY WHATSAPP HEADER: Back, Contact Profile, Voice/Video Call, Menu */}
              <div
                className={`px-2.5 sm:px-4 py-2.5 border-b shadow-xs space-y-2 shrink-0 z-20 ${
                  isDarkChat
                    ? 'bg-[#202c33] border-[#2a3942] text-[#e9edef]'
                    : 'bg-[#f0f2f5] border-slate-200/90 text-[#111b21]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  {(() => {
                    const otherUser = isStudent ? activeDetail.conversation.provider : activeDetail.conversation.student;
                    const otherName = isStudent
                      ? (activeDetail.conversation.provider?.name || 'Verified Agent')
                      : (activeDetail.conversation.student?.name || 'Student');
                    const rawAvatar = isStudent
                      ? (activeDetail.conversation.provider?.avatarUrl || activeDetail.conversation.property?.coverImage)
                      : (activeDetail.conversation.student?.avatarUrl);
                    const otherAvatar = getMediaUrl(rawAvatar);
                    const isOnline = otherUser?.isOnline ?? false;
                    const lastSeenAt = otherUser?.lastSeenAt ?? null;
                    const presenceText = formatPresence(isOnline, lastSeenAt);
                    const isPeerTyping = !!activeDetail.typingUser;

                    return (
                      <div className="flex items-center gap-2 sm:gap-3 min-w-0 flex-1">
                        {/* Mobile Back Button */}
                        <button
                          type="button"
                          onClick={() => {
                            setActiveConversationId(null);
                            setActiveDetail(null);
                            setResolvingPropertyId(null);
                            setShowInfoDrawer(false);
                            setShowAttachmentSheet(false);
                            resolvingPropertyRef.current = null;
                            try {
                              window.history.replaceState({ view: 'messages' }, '', '#messages');
                            } catch {}
                          }}
                          className={`md:hidden p-2 min-w-[38px] min-h-[38px] flex items-center justify-center rounded-full cursor-pointer shrink-0 transition-colors ${
                            isDarkChat ? 'text-[#aebac1] hover:bg-[#2a3942]' : 'text-slate-700 hover:bg-slate-200'
                          }`}
                          aria-label="Back to conversations"
                        >
                          <ChevronLeft className="w-6 h-6" />
                        </button>

                        {/* Clickable Avatar (Opens Contact Info Drawer) */}
                        <button
                          type="button"
                          onClick={() => setShowInfoDrawer(true)}
                          className="relative shrink-0 rounded-full group cursor-pointer focus:outline-none"
                          title={`View ${otherName}'s contact & hostel info`}
                        >
                          {otherAvatar ? (
                            <img
                              src={otherAvatar}
                              alt={otherName}
                              className="w-10 h-10 rounded-full object-cover shadow-xs border border-[#00a884]/30"
                              onError={(e) => {
                                (e.currentTarget as HTMLElement).style.display = 'none';
                                (e.currentTarget.parentElement?.querySelector('.fallback-initial') as HTMLElement)?.style.setProperty('display', 'flex');
                              }}
                            />
                          ) : null}
                          <div
                            className={`fallback-initial w-10 h-10 rounded-full bg-gradient-to-br from-[#00a884] to-teal-700 text-white items-center justify-center font-black text-sm shadow-xs ${
                              otherAvatar ? 'hidden' : 'flex'
                            }`}
                          >
                            {otherName.charAt(0).toUpperCase()}
                          </div>
                          <span
                            className={`absolute bottom-0 right-0 w-3 h-3 rounded-full border-2 ${
                              isDarkChat ? 'border-[#202c33]' : 'border-[#f0f2f5]'
                            } ${isPeerTyping || isOnline ? 'bg-[#00a884]' : 'bg-slate-400'}`}
                          />
                        </button>

                        {/* Clickable Name & Live Status */}
                        <button
                          type="button"
                          onClick={() => setShowInfoDrawer(true)}
                          className="min-w-0 text-left flex-1 cursor-pointer group"
                          title="Tap for Contact & Hostel Info"
                        >
                          <div className="flex items-center gap-1.5">
                            <span className={`text-[13px] sm:text-sm font-black truncate group-hover:underline ${isDarkChat ? 'text-[#e9edef]' : 'text-[#111b21]'}`}>
                              {otherName}
                            </span>
                            <ShieldCheck className="w-3.5 h-3.5 text-[#00a884] shrink-0" />
                            <span className="hidden lg:inline-flex px-2 py-0.5 rounded-full text-[9px] font-black bg-[#00a884]/15 text-[#00a884] uppercase">
                              {isStudent ? 'Verified Agent' : 'Verified Student'}
                            </span>
                          </div>
                          <p className="text-[11px] font-medium truncate flex items-center gap-1">
                            {isPeerTyping ? (
                              <span className="text-[#00a884] font-bold animate-pulse">typing...</span>
                            ) : (
                              <span className={isOnline ? 'text-[#00a884] font-semibold' : isDarkChat ? 'text-[#8696a0]' : 'text-slate-500'}>
                                {presenceText}
                              </span>
                            )}
                            <span className={`hidden sm:inline ${isDarkChat ? 'text-[#8696a0]' : 'text-slate-400'}`}>
                              • Tap for info
                            </span>
                          </p>
                        </button>
                      </div>
                    );
                  })()}

                  {/* WhatsApp Right Action Controls: Video Call, Voice Call, Theme, Search, 3-Dots */}
                  <div className="flex items-center gap-0.5 sm:gap-1 shrink-0">
                    {/* HD Video Call Button */}
                    <button
                      type="button"
                      onClick={() => handleStartCall('VIDEO')}
                      className={`p-2 sm:p-2.5 rounded-full transition-colors cursor-pointer ${
                        isDarkChat
                          ? 'text-[#aebac1] hover:text-[#00a884] hover:bg-[#2a3942]'
                          : 'text-slate-700 hover:text-[#00a884] hover:bg-slate-200/80'
                      }`}
                      title="Start HD Video Call"
                      aria-label="Start Video Call"
                    >
                      <Video className="w-4 h-4 sm:w-[18px] sm:h-[18px]" />
                    </button>

                    {/* Voice Call Button */}
                    <button
                      type="button"
                      onClick={() => handleStartCall('VOICE')}
                      className={`p-2 sm:p-2.5 rounded-full transition-colors cursor-pointer ${
                        isDarkChat
                          ? 'text-[#aebac1] hover:text-[#00a884] hover:bg-[#2a3942]'
                          : 'text-slate-700 hover:text-[#00a884] hover:bg-slate-200/80'
                      }`}
                      title="Start Voice Call"
                      aria-label="Start Voice Call"
                    >
                      <Phone className="w-4 h-4 sm:w-[18px] sm:h-[18px]" />
                    </button>

                    {/* Desktop Quick Book Tour Button */}
                    <button
                      type="button"
                      onClick={() => setShowBookTourModal(true)}
                      className="hidden lg:flex px-3 py-1.5 ml-1 bg-[#00a884] hover:bg-emerald-500 text-white font-black text-[11px] rounded-full shadow-sm items-center gap-1.5 transition-all cursor-pointer"
                      title="Book Hostel Inspection Tour"
                    >
                      <Calendar className="w-3.5 h-3.5" />
                      <span>Book Tour</span>
                    </button>

                    {/* Desktop Quick Theme Toggle */}
                    <button
                      type="button"
                      onClick={handleToggleChatTheme}
                      className={`hidden sm:flex p-2 rounded-full transition-colors cursor-pointer ${
                        isDarkChat
                          ? 'text-amber-300 hover:bg-[#2a3942]'
                          : 'text-slate-600 hover:bg-slate-200/80'
                      }`}
                      title={isDarkChat ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
                      aria-label="Toggle chat theme"
                    >
                      {isDarkChat ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
                    </button>

                    {/* In-Chat Search */}
                    <button
                      type="button"
                      onClick={() => setShowInChatSearch(!showInChatSearch)}
                      className={`hidden sm:flex p-2 rounded-full transition-colors cursor-pointer ${
                        showInChatSearch
                          ? 'text-[#00a884] bg-[#00a884]/15'
                          : isDarkChat
                            ? 'text-[#aebac1] hover:text-white hover:bg-[#2a3942]'
                            : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/80'
                      }`}
                      title="Search in chat"
                    >
                      <Search className="w-4 h-4" />
                    </button>

                    {/* WhatsApp 3-Dots Options Menu */}
                    <div className="relative">
                      <button
                        type="button"
                        onClick={() => setShowChatMenu(!showChatMenu)}
                        className={`p-2 sm:p-2.5 rounded-full transition-colors cursor-pointer ${
                          isDarkChat
                            ? 'text-[#aebac1] hover:text-white hover:bg-[#2a3942]'
                            : 'text-slate-700 hover:text-slate-900 hover:bg-slate-200/80'
                        }`}
                        title="More options"
                        aria-label="More chat options"
                      >
                        <MoreVertical className="w-4 h-4 sm:w-[18px] sm:h-[18px]" />
                      </button>

                      {showChatMenu && (
                        <div
                          className={`absolute right-0 top-11 z-40 w-56 rounded-2xl p-1.5 shadow-2xl border animate-in fade-in zoom-in-95 space-y-0.5 ${
                            isDarkChat
                              ? 'bg-[#233138] border-[#374650] text-[#e9edef]'
                              : 'bg-white border-slate-200 text-slate-800'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => {
                              setShowInfoDrawer(true);
                              setShowChatMenu(false);
                            }}
                            className={`w-full px-3 py-2 text-left text-xs font-bold rounded-xl flex items-center gap-2.5 cursor-pointer ${
                              isDarkChat ? 'hover:bg-[#182229]' : 'hover:bg-slate-100'
                            }`}
                          >
                            <Info className="w-4 h-4 text-[#00a884]" />
                            <span>Contact & Hostel Info</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              handleToggleChatTheme();
                              setShowChatMenu(false);
                            }}
                            className={`w-full px-3 py-2 text-left text-xs font-bold rounded-xl flex items-center gap-2.5 cursor-pointer ${
                              isDarkChat ? 'hover:bg-[#182229]' : 'hover:bg-slate-100'
                            }`}
                          >
                            {isDarkChat ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4 text-indigo-500" />}
                            <span>{isDarkChat ? 'Light Mode' : 'Dark Mode'}</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              setShowBookTourModal(true);
                              setShowChatMenu(false);
                            }}
                            className={`w-full px-3 py-2 text-left text-xs font-bold rounded-xl flex items-center gap-2.5 cursor-pointer ${
                              isDarkChat ? 'hover:bg-[#182229]' : 'hover:bg-slate-100'
                            }`}
                          >
                            <Calendar className="w-4 h-4 text-[#00a884]" />
                            <span>Book Inspection Tour</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              handleSendGatePasscode();
                              setShowChatMenu(false);
                            }}
                            className={`w-full px-3 py-2 text-left text-xs font-bold rounded-xl flex items-center gap-2.5 cursor-pointer ${
                              isDarkChat ? 'hover:bg-[#182229]' : 'hover:bg-slate-100'
                            }`}
                          >
                            <Key className="w-4 h-4 text-amber-500" />
                            <span>Generate Gate Passcode</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              setShowInChatSearch(true);
                              setShowChatMenu(false);
                            }}
                            className={`w-full px-3 py-2 text-left text-xs font-bold rounded-xl flex items-center gap-2.5 cursor-pointer ${
                              isDarkChat ? 'hover:bg-[#182229]' : 'hover:bg-slate-100'
                            }`}
                          >
                            <Search className="w-4 h-4 text-sky-500" />
                            <span>Search Messages</span>
                          </button>

                          {activeConversationId && (
                            <>
                              <button
                                type="button"
                                onClick={() => {
                                  handleTogglePinConversation(activeConversationId);
                                  setShowChatMenu(false);
                                }}
                                className={`w-full px-3 py-2 text-left text-xs font-bold rounded-xl flex items-center gap-2.5 cursor-pointer ${
                                  isDarkChat ? 'hover:bg-[#182229]' : 'hover:bg-slate-100'
                                }`}
                              >
                                <Pin className="w-4 h-4 text-[#00a884]" />
                                <span>{pinnedConvIds.includes(activeConversationId) ? 'Unpin Chat' : 'Pin Chat'}</span>
                              </button>

                              <button
                                type="button"
                                onClick={() => {
                                  handleToggleMuteConversation(activeConversationId);
                                  setShowChatMenu(false);
                                }}
                                className={`w-full px-3 py-2 text-left text-xs font-bold rounded-xl flex items-center gap-2.5 cursor-pointer ${
                                  isDarkChat ? 'hover:bg-[#182229]' : 'hover:bg-slate-100'
                                }`}
                              >
                                <BellOff className="w-4 h-4 text-amber-500" />
                                <span>{mutedConvIds.includes(activeConversationId) ? 'Unmute Notifications' : 'Mute Notifications'}</span>
                              </button>
                            </>
                          )}

                          <div className={`border-t my-1 ${isDarkChat ? 'border-[#374650]' : 'border-slate-200'}`} />

                          <button
                            type="button"
                            onClick={() => {
                              setConfirmDeleteModal({
                                type: 'CLEAR_CHAT',
                                conversationId: activeConversationId || undefined
                              });
                              setShowChatMenu(false);
                            }}
                            className={`w-full px-3 py-2 text-left text-xs font-bold text-amber-500 rounded-xl flex items-center gap-2.5 cursor-pointer ${
                              isDarkChat ? 'hover:bg-amber-950/30' : 'hover:bg-amber-50'
                            }`}
                          >
                            <Trash2 className="w-4 h-4" />
                            <span>Clear Chat</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              setConfirmDeleteModal({
                                type: 'DELETE_CONVERSATION',
                                conversationId: activeConversationId || undefined,
                                targetName: isStudent ? (activeDetail.conversation?.provider?.name || 'Agent') : (activeDetail.conversation?.student?.name || 'Student')
                              });
                              setShowChatMenu(false);
                            }}
                            className={`w-full px-3 py-2 text-left text-xs font-bold text-rose-500 rounded-xl flex items-center gap-2.5 cursor-pointer ${
                              isDarkChat ? 'hover:bg-rose-950/30' : 'hover:bg-rose-50'
                            }`}
                          >
                            <Trash2 className="w-4 h-4" />
                            <span>Delete Conversation</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              setReportModalOpen(true);
                              setShowChatMenu(false);
                            }}
                            className={`w-full px-3 py-2 text-left text-xs font-bold text-rose-500 rounded-xl flex items-center gap-2.5 cursor-pointer ${
                              isDarkChat ? 'hover:bg-rose-950/30' : 'hover:bg-rose-50'
                            }`}
                          >
                            <Flag className="w-4 h-4" />
                            <span>Report User</span>
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                {/* In-Chat Search Bar */}
                {showInChatSearch && (
                  <div
                    className={`px-3 py-2 rounded-full flex items-center gap-2 border animate-in slide-in-from-top-2 ${
                      isDarkChat
                        ? 'bg-[#111b21] border-[#2a3942] text-white'
                        : 'bg-white border-slate-300 text-slate-900'
                    }`}
                  >
                    <Search className="w-4 h-4 text-[#00a884] shrink-0" />
                    <input
                      type="text"
                      value={inChatSearchQuery}
                      onChange={(e) => setInChatSearchQuery(e.target.value)}
                      placeholder="Search messages in this chat..."
                      className={`flex-1 bg-transparent text-xs focus:outline-none ${
                        isDarkChat ? 'text-white placeholder:text-[#8696a0]' : 'text-slate-900 placeholder:text-slate-400'
                      }`}
                      autoFocus
                    />
                    {inChatSearchQuery && (
                      <button
                        type="button"
                        onClick={() => setInChatSearchQuery('')}
                        className="p-1 text-slate-400 hover:text-emerald-500"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setShowInChatSearch(false);
                        setInChatSearchQuery('');
                      }}
                      className="text-[11px] font-bold text-[#00a884] px-2 py-0.5 rounded-full cursor-pointer"
                    >
                      Done
                    </button>
                  </div>
                )}

                {/* Compact Collapsible Hostel Context Strip */}
                {activeDetail.conversation?.property && showMobilePropertyBar && (
                  <div
                    className={`px-2.5 py-1.5 rounded-2xl border flex items-center justify-between gap-2 text-xs ${
                      isDarkChat
                        ? 'bg-[#111b21]/85 border-[#2a3942]'
                        : 'bg-white/95 border-slate-200/90 shadow-2xs'
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <img
                        src={getMediaUrl(activeDetail.conversation.property.coverImage) || 'https://images.unsplash.com/photo-1555854877-bab0e564b8d5?w=600'}
                        alt={activeDetail.conversation.property.title || 'Hostel Accommodation'}
                        className="w-8 h-8 rounded-xl object-cover shrink-0 cursor-pointer"
                        onClick={() => {
                          const cover = getMediaUrl(activeDetail.conversation.property.coverImage) || 'https://images.unsplash.com/photo-1555854877-bab0e564b8d5?auto=format&fit=crop&w=1200&q=85';
                          setFullScreenImage({
                            imageUrl: cover,
                            title: activeDetail.conversation.property.title || 'Hostel Accommodation',
                            subtitle: `${activeDetail.conversation.property.areaName || 'LAUTECH Area'} • ${formatNaira(activeDetail.conversation.property.rentAmount || 0)}/yr`
                          });
                        }}
                      />
                      <div className="min-w-0">
                        <p className={`font-bold text-[11px] sm:text-xs truncate ${isDarkChat ? 'text-[#e9edef]' : 'text-[#111b21]'}`}>
                          🏢 {activeDetail.conversation.property.title || 'Hostel Accommodation'}
                        </p>
                        <p className={`text-[10px] truncate ${isDarkChat ? 'text-[#8696a0]' : 'text-slate-500'}`}>
                          📍 {activeDetail.conversation.property.areaName || 'LAUTECH Area'} •{' '}
                          <strong className="text-[#00a884] font-black">{formatNaira(activeDetail.conversation.property.rentAmount || 0)}/yr</strong>
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => setShowInspectionDetailsModal(true)}
                        className="px-2 py-1 text-[10px] font-bold text-[#00a884] bg-[#00a884]/15 hover:bg-[#00a884]/25 rounded-full flex items-center gap-1 whitespace-nowrap cursor-pointer"
                        title="Inspection Audit"
                      >
                        <ShieldCheck className="w-3 h-3" />
                        <span className="hidden sm:inline">Inspect</span>
                      </button>

                      {onViewOnMap && (
                        <button
                          type="button"
                          onClick={() => {
                            const addr = activeDetail.conversation?.property?.address || activeDetail.conversation?.property?.areaName || '';
                            onViewOnMap(addr);
                          }}
                          className="px-2 py-1 text-[10px] font-bold text-sky-500 bg-sky-500/15 hover:bg-sky-500/25 rounded-full flex items-center gap-1 whitespace-nowrap cursor-pointer"
                          title="Google Map"
                        >
                          <MapPin className="w-3 h-3" />
                          <span className="hidden sm:inline">Map</span>
                        </button>
                      )}

                      {onSelectProperty && activeDetail.conversation.property.id && (
                        <button
                          type="button"
                          onClick={() => onSelectProperty(activeDetail.conversation.property.id)}
                          className={`p-1.5 rounded-full cursor-pointer ${
                            isDarkChat ? 'bg-[#2a3942] text-slate-200 hover:bg-[#374650]' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                          }`}
                          title="View Full Listing"
                        >
                          <Eye className="w-3.5 h-3.5" />
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => setShowMobilePropertyBar(false)}
                        className={`sm:hidden p-1 rounded-full ${isDarkChat ? 'text-[#8696a0]' : 'text-slate-400'}`}
                        title="Hide property strip"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* MESSAGES FEED CONTAINER (Authentic WhatsApp Wallpaper + Scroll Contained) */}
              <div
                ref={messagesContainerRef}
                onScroll={handleMessagesScroll}
                onClick={() => {
                  if (showChatMenu) setShowChatMenu(false);
                  if (showAttachmentSheet) setShowAttachmentSheet(false);
                  if (showEmojiPicker) setShowEmojiPicker(false);
                }}
                style={getWallpaperStyle(chatTheme, chatWallpaper)}
                className="flex-1 px-2.5 sm:px-5 py-3 sm:py-4 overflow-y-auto space-y-2.5 relative"
              >
                {/* WhatsApp End-to-End Privacy Notice Chip */}
                {!messagesLoading && (
                  <div className="flex justify-center pb-1">
                    <div
                      className={`px-3 py-1 rounded-xl text-[10px] font-semibold text-center max-w-sm flex items-center gap-1.5 shadow-2xs ${
                        isDarkChat
                          ? 'bg-[#182229]/95 text-[#ffd279] border border-[#2a3942]/80'
                          : 'bg-[#fff5c4]/95 text-[#54656f] border border-amber-200/80'
                      }`}
                    >
                      <Lock className="w-3 h-3 shrink-0" />
                      <span>Messages & calls are private to this verified Hostel Ease thread.</span>
                    </div>
                  </div>
                )}

                {messagesLoading && (!activeDetail.messages || activeDetail.messages.length === 0) ? (
                  <div className="py-20 text-center space-y-2">
                    <div className="w-6 h-6 border-2 border-[#00a884] border-t-transparent rounded-full animate-spin mx-auto" />
                    <p className={`text-xs font-bold ${isDarkChat ? 'text-[#8696a0]' : 'text-slate-600'}`}>
                      Loading message history...
                    </p>
                  </div>
                ) : (() => {
                  const filteredMessages = inChatSearchQuery.trim()
                    ? activeDetail.messages.filter(m => (m.content || '').toLowerCase().includes(inChatSearchQuery.toLowerCase().trim()))
                    : (activeDetail.messages || []);

                  if (inChatSearchQuery.trim() && filteredMessages.length === 0) {
                    return (
                      <div className="py-16 text-center space-y-3">
                        <div className={`w-12 h-12 rounded-full flex items-center justify-center mx-auto ${isDarkChat ? 'bg-[#202c33] text-[#8696a0]' : 'bg-white text-slate-500 shadow-xs'}`}>
                          <Search className="w-5 h-5" />
                        </div>
                        <p className={`text-xs font-bold ${isDarkChat ? 'text-[#e9edef]' : 'text-slate-700'}`}>
                          No messages match "{inChatSearchQuery}"
                        </p>
                        <button
                          type="button"
                          onClick={() => setInChatSearchQuery('')}
                          className="px-3.5 py-1.5 bg-[#00a884] text-white rounded-full text-xs font-bold transition-colors cursor-pointer"
                        >
                          Clear search
                        </button>
                      </div>
                    );
                  }

                  if (filteredMessages.length === 0) {
                    const peerName = isStudent
                      ? (activeDetail.conversation?.provider?.name || 'Agent')
                      : (activeDetail.conversation?.student?.name || 'Student');
                    return (
                      <div className="py-16 text-center space-y-2.5">
                        <div className={`w-14 h-14 rounded-full flex items-center justify-center mx-auto shadow-sm ${isDarkChat ? 'bg-[#202c33] text-[#00a884]' : 'bg-white text-[#00a884]'}`}>
                          <MessageSquare className="w-7 h-7" />
                        </div>
                        <p className={`text-sm font-black ${isDarkChat ? 'text-[#e9edef]' : 'text-[#111b21]'}`}>
                          No messages yet. Start the conversation with {peerName}
                        </p>
                        <p className={`text-xs max-w-sm mx-auto ${isDarkChat ? 'text-[#8696a0]' : 'text-slate-600'}`}>
                          {isStudent
                            ? 'Ask about room availability, power, running water, caution fees, start a call, or schedule an inspection.'
                            : 'Reply to this student inquiry or send photos, documents, location pins, or start a call.'}
                        </p>
                      </div>
                    );
                  }

                  let lastDateLabel = '';

                  return filteredMessages.map(msg => {
                    const dateLabel = formatMessageDateDivider(msg.createdAt);
                    const showDateDivider = Boolean(dateLabel && dateLabel !== lastDateLabel);
                    if (dateLabel) lastDateLabel = dateLabel;

                    const isMe = Boolean(user?.id && msg.senderId === user.id) || Boolean(user?.email && (msg as any).senderEmail && (msg as any).senderEmail.toLowerCase() === user.email.toLowerCase());
                    const isAutoReply = Boolean(msg.metadata?.isAutoReply || msg.metadata?.automated);
                    const isImage = msg.messageType === 'IMAGE' || Boolean(msg.metadata?.imageUrl);
                    const isAudio = msg.messageType === 'AUDIO' || Boolean(msg.metadata?.audioDuration);
                    const isPasscode = msg.messageType === 'SNAP_PASSCODE' || Boolean(msg.metadata?.passcode);
                    const isCallEvent = msg.messageType === 'CALL_EVENT' || Boolean(msg.metadata?.callType);
                    const isLocation = msg.messageType === 'LOCATION' || Boolean(msg.metadata?.locationLabel);
                    const isDocument = msg.messageType === 'DOCUMENT' || Boolean(msg.metadata?.documentName);
                    const isSystem = msg.messageType === 'SYSTEM_EVENT';
                    const isStarred = activeStarredIds.includes(msg.id);
                    const isForwarded = Boolean(msg.metadata?.forwarded);
                    const reactions = msg.metadata?.reactions || {};

                    const dateDividerNode = showDateDivider ? (
                      <div className="flex justify-center my-2.5">
                        <span
                          className={`px-3 py-1 rounded-xl text-[10px] font-bold shadow-2xs ${
                            isDarkChat
                              ? 'bg-[#182229] text-[#8696a0] border border-[#2a3942]/60'
                              : 'bg-white/95 text-[#54656f] border border-slate-200/80'
                          }`}
                        >
                          {dateLabel}
                        </span>
                      </div>
                    ) : null;

                    if (isSystem) {
                      return (
                        <React.Fragment key={msg.id}>
                          {dateDividerNode}
                          <div className="flex justify-center my-2">
                            <div
                              className={`px-3.5 py-1.5 rounded-2xl text-[11px] font-bold max-w-md text-center flex items-center gap-1.5 shadow-xs border ${
                                isDarkChat
                                  ? 'bg-[#182229] text-[#aebac1] border-[#2a3942]'
                                  : 'bg-white/95 text-slate-700 border-slate-200'
                              }`}
                            >
                              <Info className="w-3.5 h-3.5 text-[#00a884] shrink-0" />
                              <span>{msg.content}</span>
                            </div>
                          </div>
                        </React.Fragment>
                      );
                    }

                    const isSwipingThis = swipingMessageId === msg.id;

                    // Authentic WhatsApp Bubble Surface Colors
                    const bubbleSurfaceClass = isMe
                      ? isDarkChat
                        ? 'bg-[#005c4b] text-[#e9edef] rounded-2xl rounded-tr-xs shadow-md'
                        : 'bg-[#d9fdd3] text-[#111b21] rounded-2xl rounded-tr-xs shadow-sm border border-emerald-200/60'
                      : isDarkChat
                        ? 'bg-[#202c33] text-[#e9edef] rounded-2xl rounded-tl-xs shadow-md border border-[#2a3942]/70'
                        : 'bg-white text-[#111b21] rounded-2xl rounded-tl-xs shadow-sm border border-slate-200/70';

                    return (
                      <React.Fragment key={msg.id}>
                        {dateDividerNode}
                        <div
                          onMouseEnter={() => setHoveredMessageId(msg.id)}
                          onMouseLeave={() => setHoveredMessageId(null)}
                          onTouchStart={(e) => {
                            setTouchStartX(e.touches[0].clientX);
                            setSwipingMessageId(msg.id);
                          }}
                          onTouchMove={(e) => {
                            if (touchStartX !== null) {
                              const diff = e.touches[0].clientX - touchStartX;
                              if (diff > 0 && diff < 80) {
                                setSwipeOffset(diff);
                              }
                            }
                          }}
                          onTouchEnd={() => {
                            if (swipeOffset > 35) {
                              setReplyingToMessage(msg);
                              onShowToast(`Replying to ${msg.senderRole === 'PROVIDER' ? 'Agent' : 'Student'}`, 'info');
                              inputRef.current?.focus();
                            }
                            setTouchStartX(null);
                            setSwipingMessageId(null);
                            setSwipeOffset(0);
                          }}
                          style={{
                            transform: isSwipingThis && swipeOffset > 0 ? `translateX(${swipeOffset}px)` : undefined,
                            transition: isSwipingThis ? 'none' : 'transform 0.2s ease-out'
                          }}
                          className={`flex flex-col relative group ${isMe ? 'items-end' : 'items-start'}`}
                        >
                          {/* Floating WhatsApp Tapback & Action Bar (Hover on Desktop, Tap Bubble on Mobile!) */}
                          {hoveredMessageId === msg.id && (
                            <div
                              onClick={(e) => e.stopPropagation()}
                              className={`mb-1 z-20 flex items-center gap-0.5 sm:gap-1 rounded-full px-2 py-1 shadow-xl border backdrop-blur-md animate-in zoom-in-95 duration-100 max-w-full overflow-x-auto scrollbar-none ${
                                isDarkChat
                                  ? 'bg-[#233138]/98 border-[#374650] text-[#e9edef]'
                                  : 'bg-white/98 border-slate-200 text-slate-700'
                              }`}
                            >
                              {TAPBACK_EMOJIS.slice(0, 6).map(emoji => (
                                <button
                                  key={emoji}
                                  type="button"
                                  onClick={() => {
                                    handleToggleReaction(msg.id, emoji);
                                    setHoveredMessageId(null);
                                  }}
                                  className="hover:scale-125 transition-transform text-sm px-1 py-0.5 cursor-pointer"
                                >
                                  {emoji}
                                </button>
                              ))}

                              <div className={`w-px h-4 mx-0.5 ${isDarkChat ? 'bg-[#374650]' : 'bg-slate-200'}`} />

                              {/* Reply */}
                              <button
                                type="button"
                                onClick={() => {
                                  setReplyingToMessage(msg);
                                  setHoveredMessageId(null);
                                  inputRef.current?.focus();
                                }}
                                className="px-2 py-0.5 text-[10px] font-bold text-[#00a884] hover:bg-[#00a884]/15 rounded-full cursor-pointer whitespace-nowrap"
                                title="Reply"
                              >
                                ↩ Reply
                              </button>

                              {/* Star */}
                              <button
                                type="button"
                                onClick={() => {
                                  handleToggleStarMessage(msg.id);
                                  setHoveredMessageId(null);
                                }}
                                className={`p-1 rounded-full cursor-pointer ${isStarred ? 'text-amber-400' : 'hover:text-amber-400'}`}
                                title={isStarred ? 'Unstar message' : 'Star message'}
                              >
                                <Star className={`w-3.5 h-3.5 ${isStarred ? 'fill-current' : ''}`} />
                              </button>

                              {/* Copy */}
                              <button
                                type="button"
                                onClick={() => {
                                  handleCopyMessageText(msg.content);
                                  setHoveredMessageId(null);
                                }}
                                className="p-1 rounded-full hover:text-[#00a884] cursor-pointer"
                                title="Copy text"
                              >
                                <Copy className="w-3.5 h-3.5" />
                              </button>

                              {/* Forward */}
                              <button
                                type="button"
                                onClick={() => {
                                  setForwardingMessage(msg);
                                  setHoveredMessageId(null);
                                }}
                                className="p-1 rounded-full hover:text-sky-500 cursor-pointer"
                                title="Forward message"
                              >
                                <Forward className="w-3.5 h-3.5" />
                              </button>

                              {/* Delete */}
                              <button
                                type="button"
                                onClick={() => {
                                  setConfirmDeleteModal({
                                    type: 'DELETE_MESSAGE',
                                    messageId: msg.id,
                                    targetName: isAudio ? 'voice note' : 'message'
                                  });
                                  setHoveredMessageId(null);
                                }}
                                className="p-1 text-rose-500 hover:bg-rose-500/15 rounded-full cursor-pointer"
                                title="Delete message"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          )}

                          {/* WhatsApp Message Bubble Row */}
                          <div className="flex items-center gap-1.5 max-w-[88%] sm:max-w-[76%]">
                            <div
                              onClick={() => setHoveredMessageId(prev => (prev === msg.id ? null : msg.id))}
                              className={`px-3 py-2 sm:px-3.5 sm:py-2.5 text-[13px] font-normal space-y-1.5 relative cursor-pointer ${bubbleSurfaceClass}`}
                            >
                              {/* Forwarded Label */}
                              {isForwarded && (
                                <div className={`flex items-center gap-1 text-[10px] italic font-semibold ${isDarkChat ? 'text-[#8696a0]' : 'text-slate-500'}`}>
                                  <Forward className="w-3 h-3" />
                                  <span>Forwarded</span>
                                </div>
                              )}

                              {/* QUOTED / REPLIED MESSAGE PREVIEW PILL */}
                              {msg.metadata?.replyToText && (
                                <div
                                  className={`p-2 rounded-xl border-l-4 border-[#00a884] text-[11px] mb-1 space-y-0.5 ${
                                    isDarkChat ? 'bg-black/25' : 'bg-black/5'
                                  }`}
                                >
                                  <span className="font-black text-[10px] text-[#00a884] flex items-center gap-1">
                                    <span>{msg.metadata.replyToSender === 'PROVIDER' ? 'Agent' : 'Student'}</span>
                                  </span>
                                  <p className="truncate opacity-85 text-[11px]">
                                    {msg.metadata.replyToText}
                                  </p>
                                </div>
                              )}

                              {/* 0A. WHATSAPP VOICE / VIDEO CALL EVENT CARD */}
                              {isCallEvent && (
                                <div
                                  className={`p-2.5 rounded-xl border flex items-center gap-3 min-w-[210px] ${
                                    isDarkChat
                                      ? 'bg-black/20 border-white/10'
                                      : 'bg-black/5 border-black/10'
                                  }`}
                                >
                                  <div
                                    className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 ${
                                      msg.metadata?.callStatus === 'MISSED'
                                        ? 'bg-rose-500/20 text-rose-500'
                                        : 'bg-[#00a884]/20 text-[#00a884]'
                                    }`}
                                  >
                                    {msg.metadata?.callType === 'VIDEO' ? (
                                      <Video className="w-4 h-4" />
                                    ) : msg.metadata?.callStatus === 'MISSED' ? (
                                      <PhoneMissed className="w-4 h-4" />
                                    ) : (
                                      <PhoneCall className="w-4 h-4" />
                                    )}
                                  </div>
                                  <div className="flex-1 min-w-0">
                                    <p className="text-xs font-black truncate">
                                      {msg.metadata?.callType === 'VIDEO' ? 'HD Video Call' : 'Voice Call'}
                                    </p>
                                    <p className={`text-[10px] font-semibold ${isDarkChat ? 'text-[#8696a0]' : 'text-slate-600'}`}>
                                      {msg.metadata?.callStatus === 'COMPLETED'
                                        ? `Duration: ${Math.floor((msg.metadata?.callDurationSeconds || 0) / 60)}m ${(msg.metadata?.callDurationSeconds || 0) % 60}s`
                                        : msg.metadata?.callStatus === 'DECLINED'
                                          ? 'Declined'
                                          : msg.metadata?.callStatus === 'MISSED'
                                            ? 'No answer'
                                            : 'Cancelled'}
                                    </p>
                                  </div>
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      handleStartCall(msg.metadata?.callType === 'VIDEO' ? 'VIDEO' : 'VOICE');
                                    }}
                                    className="px-2.5 py-1 rounded-full bg-[#00a884] hover:bg-emerald-500 text-white text-[10px] font-black cursor-pointer shrink-0"
                                  >
                                    Call Back
                                  </button>
                                </div>
                              )}

                              {/* 0B. WHATSAPP LOCATION PIN CARD */}
                              {isLocation && (
                                <div
                                  className={`rounded-xl overflow-hidden border min-w-[220px] max-w-[280px] ${
                                    isDarkChat ? 'bg-[#111b21] border-[#2a3942]' : 'bg-white border-slate-200'
                                  }`}
                                >
                                  <div className="h-24 bg-gradient-to-br from-emerald-600/30 via-sky-600/25 to-teal-700/30 relative flex items-center justify-center">
                                    <div className="w-10 h-10 rounded-full bg-rose-500 text-white flex items-center justify-center shadow-lg">
                                      <MapPin className="w-5 h-5" />
                                    </div>
                                    <span className="absolute bottom-1.5 right-2 px-2 py-0.5 rounded-full bg-black/55 text-white text-[9px] font-bold">
                                      LAUTECH Pin
                                    </span>
                                  </div>
                                  <div className="p-2.5 space-y-1.5">
                                    <p className={`text-xs font-black truncate ${isDarkChat ? 'text-white' : 'text-slate-900'}`}>
                                      {msg.metadata?.locationLabel || 'Shared Location'}
                                    </p>
                                    <p className={`text-[10px] line-clamp-2 ${isDarkChat ? 'text-[#8696a0]' : 'text-slate-500'}`}>
                                      {msg.metadata?.locationAddress || 'LAUTECH Area, Ogbomoso'}
                                    </p>
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        const addr = msg.metadata?.locationAddress || msg.metadata?.locationLabel || 'LAUTECH Ogbomoso';
                                        if (onViewOnMap) {
                                          onViewOnMap(addr);
                                        } else {
                                          window.open(`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(addr)}`, '_blank');
                                        }
                                      }}
                                      className="w-full py-1.5 rounded-lg bg-[#00a884] hover:bg-emerald-500 text-white text-[10px] font-black flex items-center justify-center gap-1 cursor-pointer"
                                    >
                                      <Navigation className="w-3 h-3" />
                                      <span>Open in Maps</span>
                                    </button>
                                  </div>
                                </div>
                              )}

                              {/* 0C. WHATSAPP DOCUMENT ATTACHMENT CARD */}
                              {isDocument && (
                                <div
                                  className={`p-2.5 rounded-xl border flex items-center gap-2.5 min-w-[210px] ${
                                    isDarkChat ? 'bg-black/25 border-white/10' : 'bg-black/5 border-black/10'
                                  }`}
                                >
                                  <div className="w-10 h-10 rounded-xl bg-sky-500/20 text-sky-500 flex items-center justify-center shrink-0">
                                    <FileText className="w-5 h-5" />
                                  </div>
                                  <div className="flex-1 min-w-0">
                                    <p className="text-xs font-bold truncate">
                                      {msg.metadata?.documentName || 'Document'}
                                    </p>
                                    <p className={`text-[10px] ${isDarkChat ? 'text-[#8696a0]' : 'text-slate-500'}`}>
                                      {msg.metadata?.documentSize || 'Attachment'}
                                    </p>
                                  </div>
                                  {msg.metadata?.documentUrl && (
                                    <a
                                      href={msg.metadata.documentUrl}
                                      download={msg.metadata.documentName || 'document'}
                                      onClick={(e) => e.stopPropagation()}
                                      className="p-2 rounded-full bg-[#00a884]/20 text-[#00a884] hover:bg-[#00a884] hover:text-white transition-colors shrink-0"
                                      title="Download document"
                                    >
                                      <Download className="w-4 h-4" />
                                    </a>
                                  )}
                                </div>
                              )}

                            {/* 1. PHOTO SNAP MESSAGE */}
                            {isImage && msg.metadata?.imageUrl && (
                              <div className="space-y-1.5">
                                <div
                                  onClick={() => setPreviewImage({ url: getMediaUrl(msg.metadata?.imageUrl!), caption: msg.metadata?.imageCaption })}
                                  className="relative rounded-2xl overflow-hidden cursor-pointer group/img border border-white/10"
                                >
                                  <img
                                    src={getMediaUrl(msg.metadata.imageUrl)}
                                    alt="Room Snap"
                                    className="w-full max-h-60 object-cover group-hover/img:scale-105 transition-transform duration-300"
                                  />
                                  <div className="absolute inset-0 bg-black/20 opacity-0 group-hover/img:opacity-100 transition-opacity flex items-center justify-center text-white font-bold text-[11px] gap-1">
                                    <Eye className="w-4 h-4" />
                                    <span>Tap to Expand Snap</span>
                                  </div>
                                </div>
                                {msg.metadata.imageCaption && (
                                  <p className="text-[11px] font-medium opacity-90">{msg.metadata.imageCaption}</p>
                                )}
                              </div>
                            )}

                            {/* 2. AUDIO / VOICE NOTE MESSAGE (WhatsApp Authentic Style) */}
                            {isAudio && (
                              <div className="py-1 min-w-[220px] sm:min-w-[270px] max-w-[340px]">
                                <div className="flex items-center gap-2.5">
                                  {/* Direct Delete Voice Note Button on the Left Side of Voice Player */}
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setConfirmDeleteModal({
                                        type: 'DELETE_MESSAGE',
                                        messageId: msg.id,
                                        targetName: 'voice note'
                                      });
                                    }}
                                    className={`p-1.5 rounded-full transition-colors cursor-pointer shrink-0 ${
                                      isMe
                                        ? 'text-emerald-200 hover:text-rose-200 hover:bg-emerald-800/80'
                                        : 'text-slate-400 hover:text-rose-400 hover:bg-slate-700/80'
                                    }`}
                                    title="Delete voice note"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>

                                  {/* WhatsApp Circular Play/Pause Button */}
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const duration = msg.metadata?.audioDuration || 6;
                                      playVoiceNote(msg.id, duration, msg.metadata?.audioUrl);
                                    }}
                                    className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 shadow-sm transition-transform active:scale-90 cursor-pointer ${
                                      isMe 
                                        ? 'bg-white text-emerald-800 hover:bg-emerald-50' 
                                        : 'bg-emerald-500 text-white hover:bg-emerald-400'
                                    }`}
                                    title={playingAudioId === msg.id ? 'Pause' : 'Play'}
                                  >
                                    {playingAudioId === msg.id ? (
                                      <Pause className="w-4 h-4 fill-current" />
                                    ) : (
                                      <Play className="w-4 h-4 fill-current ml-0.5" />
                                    )}
                                  </button>

                                  {/* WhatsApp Waveform Track with Scrubbing / Progress Dot */}
                                  <div className="flex-1 space-y-1">
                                    <div 
                                      onClick={() => {
                                        const duration = msg.metadata?.audioDuration || 6;
                                        playVoiceNote(msg.id, duration, msg.metadata?.audioUrl);
                                      }}
                                      className="relative flex items-center gap-[2px] h-6 cursor-pointer py-1"
                                    >
                                      {[30, 60, 45, 80, 50, 95, 70, 40, 85, 60, 100, 75, 45, 90, 65, 80, 50, 70, 90, 55, 35, 65, 85, 40].map((h, i) => {
                                        const progress = (audioPlayProgress[msg.id] || 0) / (msg.metadata?.audioDuration || 6);
                                        const barProgress = i / 24;
                                        const isPlayed = barProgress <= progress;

                                        return (
                                          <span
                                            key={i}
                                            style={{ height: `${h}%` }}
                                            className={`w-[2.5px] rounded-full transition-colors duration-100 ${
                                              isPlayed 
                                                ? (isMe ? 'bg-white' : 'bg-emerald-400') 
                                                : (isMe ? 'bg-emerald-400/50' : 'bg-slate-500')
                                            }`}
                                          />
                                        );
                                      })}

                                      {/* Scrubber Dot */}
                                      {playingAudioId === msg.id && (
                                        <div 
                                          style={{
                                            left: `${Math.min(100, Math.max(0, ((audioPlayProgress[msg.id] || 0) / (msg.metadata?.audioDuration || 6)) * 100))}%`
                                          }}
                                          className="absolute top-1/2 -translate-y-1/2 w-2.5 h-2.5 rounded-full bg-white shadow-md -ml-1 pointer-events-none transition-all duration-100"
                                        />
                                      )}
                                    </div>

                                    {/* WhatsApp Duration, 1x/1.5x/2x Speed Toggle & Badge */}
                                    <div className="flex justify-between items-center text-[10px] font-mono opacity-85">
                                      <div className="flex items-center gap-1.5">
                                        <span>
                                          0:{String(playingAudioId === msg.id ? (audioPlayProgress[msg.id] || 0) : (msg.metadata?.audioDuration || 6)).padStart(2, '0')}
                                        </span>
                                        {/* WhatsApp 1x / 1.5x / 2x Speed Multiplier Pill */}
                                        <button
                                          type="button"
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            const nextSpeed = playbackSpeed === 1 ? 1.5 : playbackSpeed === 1.5 ? 2 : 1;
                                            setPlaybackSpeed(nextSpeed);
                                            if (currentAudioRef.current) {
                                              currentAudioRef.current.playbackRate = nextSpeed;
                                            }
                                          }}
                                          className={`px-1.5 py-0.5 rounded text-[9px] font-black tracking-wider transition-colors cursor-pointer ${
                                            isMe
                                              ? 'bg-emerald-800/80 text-emerald-200 hover:bg-emerald-900'
                                              : 'bg-slate-700 text-emerald-300 hover:bg-slate-600'
                                          }`}
                                          title="Click to toggle playback speed: 1x, 1.5x, 2x"
                                        >
                                          {playbackSpeed}x
                                        </button>
                                      </div>
                                      <span className="text-[9px] opacity-75 font-sans flex items-center gap-0.5">
                                        <Mic className={`w-2.5 h-2.5 inline ${playingAudioId === msg.id ? 'text-cyan-300 animate-pulse' : ''}`} />
                                        <span>Voice note</span>
                                      </span>
                                    </div>
                                  </div>
                                </div>
                              </div>
                            )}

                            {/* 3. SECURE PASSCODE MESSAGE */}
                            {isPasscode && msg.metadata?.passcode && (
                              <div className="p-3 bg-slate-950/80 rounded-2xl border border-amber-500/40 space-y-2">
                                <div className="flex items-center justify-between">
                                  <span className="text-[10px] font-black text-amber-400 flex items-center gap-1 uppercase">
                                    <Key className="w-3.5 h-3.5" />
                                    Official Gate Tour Passcode
                                  </span>
                                  <span className="text-[9px] text-slate-400">Valid 24h</span>
                                </div>
                                <div className="flex items-center justify-between bg-slate-900 p-2 rounded-xl border border-slate-800">
                                  <code className="text-sm font-black text-emerald-400 font-mono tracking-widest">
                                    {msg.metadata.passcode}
                                  </code>
                                  <button
                                    onClick={() => {
                                      navigator.clipboard.writeText(msg.metadata?.passcode!);
                                      setCopiedPasscodeId(msg.id);
                                      setTimeout(() => setCopiedPasscodeId(null), 2000);
                                      onShowToast('Passcode copied to clipboard!', 'success');
                                    }}
                                    className="px-2 py-1 bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-[10px] rounded-lg transition-colors flex items-center gap-1 cursor-pointer"
                                  >
                                    {copiedPasscodeId === msg.id ? <Check className="w-3 h-3 text-white" /> : <Copy className="w-3 h-3" />}
                                    <span>{copiedPasscodeId === msg.id ? 'Copied' : 'Copy'}</span>
                                  </button>
                                </div>
                              </div>
                            )}

                              {/* 4. REGULAR TEXT CONTENT */}
                              {!isImage && !isAudio && !isPasscode && !isCallEvent && !isLocation && !isDocument && (
                                <div className="space-y-1.5">
                                  {isAutoReply && (
                                    <div className="flex items-center gap-1.5 pb-1 text-[10px] font-bold text-[#00a884] border-b border-[#00a884]/20">
                                      <Sparkles className="w-3 h-3" />
                                      <span>Automated Acknowledgement</span>
                                    </div>
                                  )}
                                  <p className="leading-relaxed whitespace-pre-wrap break-words">{msg.content}</p>
                                  {onViewOnMap && /(?:no\.?\s*\d+|street|avenue|road|close|crescent|lane|ibadan|ogbomoso|oluyole|bodija|olubere|under-?g|adenike|stadium)/i.test(msg.content) && (
                                    <div className="pt-1">
                                      <button
                                        type="button"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          let addr = msg.content;
                                          const match = addr.match(/(?:address(?:\s+is)?[:\s]+)?(no\.?\s*\d+[^,\n.]+(?:,[^,\n.]+)*)/i);
                                          if (match && match[1]) {
                                            addr = match[1].trim();
                                          }
                                          onViewOnMap(addr);
                                        }}
                                        className={`px-2.5 py-1 text-[10px] font-bold rounded-full flex items-center gap-1.5 border transition-all cursor-pointer ${
                                          isDarkChat
                                            ? 'bg-black/25 text-sky-300 border-sky-400/30 hover:bg-black/40'
                                            : 'bg-sky-50 text-sky-700 border-sky-200 hover:bg-sky-100'
                                        }`}
                                        title="Open and track this address on Google Maps"
                                      >
                                        <MapPin className="w-3 h-3 shrink-0" />
                                        <span>Locate on Google Maps 🗺️</span>
                                      </button>
                                    </div>
                                  )}
                                </div>
                              )}

                              {/* Timestamp, Star Badge & Authentic WhatsApp Blue Read Ticks */}
                              <div
                                className={`flex items-center justify-end gap-1 text-[10px] pt-0.5 ${
                                  isMe
                                    ? isDarkChat
                                      ? 'text-[#ffffff99]'
                                      : 'text-[#667781]'
                                    : isDarkChat
                                      ? 'text-[#8696a0]'
                                      : 'text-[#667781]'
                                }`}
                              >
                                {isStarred && <Star className="w-2.5 h-2.5 text-amber-400 fill-current" />}
                                <span>
                                  {new Date(msg.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                                </span>
                                {msg.isSending ? (
                                  <span title="Sending...">
                                    <Clock className="w-3 h-3 animate-spin opacity-75" />
                                  </span>
                                ) : msg.isFailed ? (
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      handleRetrySendMessage(msg);
                                    }}
                                    className="flex items-center gap-0.5 text-rose-500 font-bold underline px-1 py-0.5 rounded cursor-pointer"
                                    title="Failed to deliver. Click to retry."
                                  >
                                    <AlertCircle className="w-3 h-3" />
                                    <span>Retry</span>
                                  </button>
                                ) : isMe ? (
                                  <CheckCheck className={`w-3.5 h-3.5 ${msg.isRead ? 'text-[#53bdeb]' : 'opacity-70'}`} />
                                ) : null}
                              </div>
                            </div>
                          </div>

                          {/* Reaction Badges */}
                          {Object.keys(reactions).length > 0 && (
                            <div className={`flex items-center gap-1 -mt-1 z-10 ${isMe ? 'justify-end pr-2' : 'justify-start pl-2'}`}>
                              {Object.entries(reactions).map(([emoji, users]) => (
                                <button
                                  key={emoji}
                                  type="button"
                                  onClick={() => handleToggleReaction(msg.id, emoji)}
                                  className={`px-2 py-0.5 rounded-full border text-[11px] flex items-center gap-1 shadow-sm transition-colors cursor-pointer ${
                                    isDarkChat
                                      ? 'bg-[#202c33] border-[#2a3942] text-white hover:bg-[#2a3942]'
                                      : 'bg-white border-slate-200 text-slate-800 hover:bg-slate-50'
                                  }`}
                                >
                                  <span>{emoji}</span>
                                  <span className="text-[10px] font-bold">{users.length}</span>
                                </button>
                              ))}
                            </div>
                          )}
                        </div>
                      </React.Fragment>
                    );
                  });
                })()}

                {/* Live "Agent is typing..." / "Student is typing..." indicator */}
                {(isTyping || activeDetail.typingUser) && (
                  <div className="flex items-center gap-2 text-xs animate-in fade-in">
                    <div className="w-7 h-7 rounded-full bg-[#00a884] text-white font-black text-xs flex items-center justify-center shadow-sm">
                      {activeDetail.typingUser?.userName?.charAt(0) || (isStudent ? (activeDetail.conversation?.provider?.name?.charAt(0) || 'A') : (activeDetail.conversation?.student?.name?.charAt(0) || 'S'))}
                    </div>
                    <div
                      className={`px-3.5 py-2.5 rounded-2xl rounded-tl-xs border flex items-center gap-1.5 shadow-sm ${
                        isDarkChat
                          ? 'bg-[#202c33] border-[#2a3942]'
                          : 'bg-white border-slate-200'
                      }`}
                    >
                      <span className="w-1.5 h-1.5 rounded-full bg-[#00a884] animate-bounce" />
                      <span className="w-1.5 h-1.5 rounded-full bg-[#00a884] animate-bounce [animation-delay:0.15s]" />
                      <span className="w-1.5 h-1.5 rounded-full bg-[#00a884] animate-bounce [animation-delay:0.3s]" />
                      <span className="text-[11px] text-[#00a884] font-bold ml-1">
                        {activeDetail.typingUser
                          ? `${activeDetail.typingUser.userName || (activeDetail.typingUser.role === 'PROVIDER' ? 'Agent' : 'Student')} is typing...`
                          : (typingCustomText || (isStudent ? `${activeDetail.conversation?.provider?.name || 'Agent'} is typing...` : `${activeDetail.conversation?.student?.name || 'Student'} is typing...`))}
                      </span>
                    </div>
                  </div>
                )}
              </div>

              {/* WhatsApp Jump-to-Bottom Floating Button */}
              {showScrollToBottom && (
                <button
                  type="button"
                  onClick={() => scrollToBottom('smooth')}
                  className={`absolute right-4 bottom-28 sm:bottom-32 z-20 w-10 h-10 rounded-full shadow-xl border flex items-center justify-center transition-all hover:scale-105 cursor-pointer ${
                    isDarkChat
                      ? 'bg-[#202c33] border-[#374650] text-[#aebac1] hover:text-white'
                      : 'bg-white border-slate-200 text-slate-600 hover:text-slate-900'
                  }`}
                  title="Jump to latest messages"
                  aria-label="Scroll to bottom"
                >
                  <ChevronDown className="w-5 h-5" />
                </button>
              )}

              {/* QUICK INQUIRY SMART CHIPS */}
              {isStudent && (
                <div
                  className={`px-3 py-1.5 border-t overflow-x-auto flex items-center gap-1.5 shrink-0 scrollbar-none ${
                    isDarkChat
                      ? 'bg-[#182229] border-[#2a3942]'
                      : 'bg-[#f0f2f5]/90 border-slate-200'
                  }`}
                >
                  <span className={`text-[10px] font-black uppercase tracking-wider shrink-0 flex items-center gap-0.5 ${isDarkChat ? 'text-[#8696a0]' : 'text-slate-500'}`}>
                    <Sparkles className="w-3 h-3 text-[#00a884] inline" />
                    Quick:
                  </span>
                  {quickQuestions.map((q, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => handleSendMessage(q.text)}
                      className={`px-2.5 py-1 rounded-full text-[11px] font-medium whitespace-nowrap transition-colors shrink-0 cursor-pointer flex items-center gap-1 border ${
                        isDarkChat
                          ? 'bg-[#202c33] hover:bg-[#005c4b] text-[#d1d7db] hover:text-white border-[#2a3942]'
                          : 'bg-white hover:bg-emerald-50 text-slate-700 hover:text-emerald-800 border-slate-200'
                      }`}
                    >
                      <span>{q.icon}</span>
                      <span>"{q.text}"</span>
                    </button>
                  ))}
                </div>
              )}

              {/* WHATSAPP ATTACHMENT DRAWER (Phone & Desktop Bottom Sheet) */}
              {showAttachmentSheet && (
                <div
                  className={`px-4 py-4 border-t shrink-0 animate-in slide-in-from-bottom-3 duration-150 ${
                    isDarkChat
                      ? 'bg-[#202c33] border-[#2a3942] text-[#e9edef]'
                      : 'bg-white border-slate-200 text-slate-800'
                  }`}
                >
                  <div className="grid grid-cols-3 sm:grid-cols-6 gap-3 max-w-xl mx-auto text-center">
                    <button
                      type="button"
                      onClick={() => imageUploadInputRef.current?.click()}
                      className="flex flex-col items-center gap-1.5 group cursor-pointer"
                    >
                      <span className="w-12 h-12 rounded-full bg-purple-600 group-hover:scale-105 text-white flex items-center justify-center shadow-md transition-transform">
                        <Upload className="w-5 h-5" />
                      </span>
                      <span className="text-[11px] font-bold">Gallery Photo</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setShowAttachmentSheet(false);
                        setShowPhotoModal(true);
                      }}
                      className="flex flex-col items-center gap-1.5 group cursor-pointer"
                    >
                      <span className="w-12 h-12 rounded-full bg-pink-600 group-hover:scale-105 text-white flex items-center justify-center shadow-md transition-transform">
                        <Camera className="w-5 h-5" />
                      </span>
                      <span className="text-[11px] font-bold">Room Snaps</span>
                    </button>

                    <button
                      type="button"
                      onClick={handleSendLocationPin}
                      className="flex flex-col items-center gap-1.5 group cursor-pointer"
                    >
                      <span className="w-12 h-12 rounded-full bg-emerald-600 group-hover:scale-105 text-white flex items-center justify-center shadow-md transition-transform">
                        <MapPin className="w-5 h-5" />
                      </span>
                      <span className="text-[11px] font-bold">Location</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => docUploadInputRef.current?.click()}
                      className="flex flex-col items-center gap-1.5 group cursor-pointer"
                    >
                      <span className="w-12 h-12 rounded-full bg-indigo-600 group-hover:scale-105 text-white flex items-center justify-center shadow-md transition-transform">
                        <FileText className="w-5 h-5" />
                      </span>
                      <span className="text-[11px] font-bold">Document</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setShowAttachmentSheet(false);
                        setShowBookTourModal(true);
                      }}
                      className="flex flex-col items-center gap-1.5 group cursor-pointer"
                    >
                      <span className="w-12 h-12 rounded-full bg-sky-600 group-hover:scale-105 text-white flex items-center justify-center shadow-md transition-transform">
                        <Calendar className="w-5 h-5" />
                      </span>
                      <span className="text-[11px] font-bold">Book Tour</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setShowAttachmentSheet(false);
                        handleSendGatePasscode();
                      }}
                      className="flex flex-col items-center gap-1.5 group cursor-pointer"
                    >
                      <span className="w-12 h-12 rounded-full bg-amber-500 group-hover:scale-105 text-white flex items-center justify-center shadow-md transition-transform">
                        <Key className="w-5 h-5" />
                      </span>
                      <span className="text-[11px] font-bold">Passcode</span>
                    </button>
                  </div>
                </div>
              )}

              {/* WHATSAPP CATEGORIZED EMOJI PICKER (Mobile & Desktop!) */}
              {showEmojiPicker && (
                <div
                  className={`px-3 py-2.5 border-t shrink-0 space-y-2 animate-in slide-in-from-bottom-2 ${
                    isDarkChat
                      ? 'bg-[#202c33] border-[#2a3942] text-[#e9edef]'
                      : 'bg-white border-slate-200 text-slate-800'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-1.5">
                      {WHATSAPP_EMOJI_GROUPS.map((grp, idx) => (
                        <button
                          key={grp.label}
                          type="button"
                          onClick={() => setActiveEmojiGroupIdx(idx)}
                          className={`px-2.5 py-1 rounded-full text-[10px] font-black cursor-pointer transition-colors ${
                            activeEmojiGroupIdx === idx
                              ? 'bg-[#00a884] text-white'
                              : isDarkChat
                                ? 'bg-[#2a3942] text-[#8696a0]'
                                : 'bg-slate-100 text-slate-600'
                          }`}
                        >
                          {grp.label}
                        </button>
                      ))}
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowEmojiPicker(false)}
                      className="p-1 text-slate-400 hover:text-emerald-500 cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="grid grid-cols-6 sm:grid-cols-12 gap-1">
                    {WHATSAPP_EMOJI_GROUPS[activeEmojiGroupIdx].emojis.map(em => (
                      <button
                        key={em}
                        type="button"
                        onClick={() => {
                          setMessageInput(prev => prev + em);
                          inputRef.current?.focus();
                        }}
                        className={`text-xl py-1.5 rounded-xl hover:scale-115 transition-transform cursor-pointer ${
                          isDarkChat ? 'hover:bg-[#2a3942]' : 'hover:bg-slate-100'
                        }`}
                      >
                        {em}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* WHATSAPP MESSAGE COMPOSER BAR (Safe-Area Mobile Friendly + Dynamic Mic/Send) */}
              <div
                className={`px-2.5 sm:px-3.5 py-2.5 pb-[max(0.65rem,env(safe-area-inset-bottom))] border-t shrink-0 ${
                  isDarkChat
                    ? 'bg-[#202c33] border-[#2a3942]'
                    : 'bg-[#f0f2f5] border-slate-200'
                }`}
              >
                {/* Voice Note Recording Live Bar */}
                {isRecordingVoice ? (
                  <div
                    className={`flex items-center justify-between px-3 py-2 rounded-full border shadow-md animate-in fade-in ${
                      isDarkChat
                        ? 'bg-[#2a3942] border-[#374650] text-white'
                        : 'bg-white border-slate-200 text-slate-900'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={handleCancelVoiceRecording}
                      className="p-2 text-rose-500 hover:bg-rose-500/15 rounded-full transition-colors cursor-pointer shrink-0"
                      title="Discard Voice Note"
                    >
                      <Trash2 className="w-5 h-5" />
                    </button>

                    <div className="flex items-center gap-2.5 flex-1 px-3 min-w-0">
                      <div className="relative flex items-center justify-center shrink-0">
                        <span className="w-3 h-3 rounded-full bg-rose-500 animate-ping absolute" />
                        <span className="w-2.5 h-2.5 rounded-full bg-rose-600 relative" />
                      </div>

                      <span className="text-xs sm:text-sm font-black font-mono tracking-wider shrink-0">
                        0:{String(recordingSeconds).padStart(2, '0')}
                      </span>

                      <div className="flex items-center gap-1 h-4 flex-1 max-w-[160px] overflow-hidden">
                        {[40, 80, 55, 90, 65, 100, 75, 95, 50, 85, 60, 90, 70, 85, 45, 95].map((h, i) => (
                          <span
                            key={i}
                            style={{ height: `${Math.max(25, (h + (i % 3) * 20) % 100)}%` }}
                            className="w-[2px] rounded-full bg-[#00a884] animate-pulse shrink-0"
                          />
                        ))}
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={handleStopAndSendVoiceRecording}
                      className="w-10 h-10 bg-[#00a884] hover:bg-emerald-500 text-white rounded-full flex items-center justify-center shadow-lg transition-transform active:scale-95 cursor-pointer shrink-0"
                      title="Send Voice Note"
                    >
                      <Send className="w-4 h-4 ml-0.5" />
                    </button>
                  </div>
                ) : (
                  <div>
                    {/* Active Quoted Message Banner */}
                    {replyingToMessage && (
                      <div
                        className={`flex items-center justify-between px-3 py-2 border-l-4 border-[#00a884] rounded-2xl mb-2 text-xs shadow-sm animate-in slide-in-from-bottom-2 ${
                          isDarkChat ? 'bg-[#111b21] text-[#e9edef]' : 'bg-white text-slate-800'
                        }`}
                      >
                        <div className="min-w-0 pr-2">
                          <span className="font-black text-[10px] text-[#00a884] block">
                            ↩ Replying to {replyingToMessage.senderRole === 'PROVIDER' ? 'Agent' : 'Student'}
                          </span>
                          <p className={`text-xs truncate max-w-lg mt-0.5 ${isDarkChat ? 'text-[#8696a0]' : 'text-slate-500'}`}>
                            {replyingToMessage.content}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => setReplyingToMessage(null)}
                          className="p-1.5 text-slate-400 hover:text-rose-500 rounded-full cursor-pointer shrink-0"
                          title="Cancel reply"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                    )}

                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        stopTypingNow();
                        handleSendMessage();
                      }}
                      className="flex items-center gap-1.5 sm:gap-2"
                    >
                      {/* WhatsApp Unified Pill Input Container */}
                      <div
                        className={`flex-1 min-w-0 flex items-center gap-1 rounded-full px-1.5 sm:px-2 py-1 border shadow-2xs ${
                          isDarkChat
                            ? 'bg-[#2a3942] border-[#374650]'
                            : 'bg-white border-slate-200/90'
                        }`}
                      >
                        {/* Emoji Button (Available on Phone & Desktop!) */}
                        <button
                          type="button"
                          onClick={() => {
                            setShowEmojiPicker(!showEmojiPicker);
                            setShowAttachmentSheet(false);
                          }}
                          className={`p-2 rounded-full transition-colors cursor-pointer shrink-0 ${
                            showEmojiPicker
                              ? 'text-[#00a884] bg-[#00a884]/15'
                              : isDarkChat
                                ? 'text-[#8696a0] hover:text-white'
                                : 'text-slate-500 hover:text-slate-800'
                          }`}
                          title="Emojis"
                          aria-label="Open emojis"
                        >
                          <Smile className="w-5 h-5" />
                        </button>

                        {/* Main Message Input */}
                        <input
                          ref={inputRef}
                          type="text"
                          value={messageInput}
                          onChange={(e) => handleInputChange(e.target.value)}
                          onBlur={() => stopTypingNow()}
                          placeholder={
                            isStudent
                              ? `Message ${activeDetail.conversation?.provider?.name || 'Agent'}...`
                              : `Message ${activeDetail.conversation?.student?.name || 'Student'}...`
                          }
                          className={`flex-1 min-w-0 py-2 px-1 bg-transparent text-[16px] sm:text-sm font-normal focus:outline-none ${
                            isDarkChat
                              ? 'text-[#e9edef] placeholder:text-[#8696a0]'
                              : 'text-[#111b21] placeholder:text-slate-400'
                          }`}
                        />

                        {/* Attachment Paperclip Button */}
                        <button
                          type="button"
                          onClick={() => {
                            setShowAttachmentSheet(!showAttachmentSheet);
                            setShowEmojiPicker(false);
                          }}
                          className={`p-2 rounded-full transition-colors cursor-pointer shrink-0 ${
                            showAttachmentSheet
                              ? 'text-[#00a884] bg-[#00a884]/15'
                              : isDarkChat
                                ? 'text-[#8696a0] hover:text-white'
                                : 'text-slate-500 hover:text-slate-800'
                          }`}
                          title="Attach photo, location, document, or tour"
                          aria-label="Attach files"
                        >
                          <Paperclip className="w-5 h-5" />
                        </button>

                        {/* Quick Camera / Photo Button */}
                        {!messageInput.trim() && (
                          <button
                            type="button"
                            onClick={() => imageUploadInputRef.current?.click()}
                            className={`p-2 rounded-full transition-colors cursor-pointer shrink-0 ${
                              isDarkChat
                                ? 'text-[#8696a0] hover:text-white'
                                : 'text-slate-500 hover:text-slate-800'
                            }`}
                            title="Send photo from device"
                            aria-label="Send photo"
                          >
                            <Camera className="w-5 h-5" />
                          </button>
                        )}
                      </div>

                      {/* WhatsApp Dynamic Circular Action Button: Send when typing, Mic when empty! */}
                      {messageInput.trim() ? (
                        <button
                          type="submit"
                          disabled={sending}
                          className="w-11 h-11 min-w-[44px] min-h-[44px] bg-[#00a884] hover:bg-emerald-500 active:scale-95 disabled:opacity-50 text-white rounded-full shadow-md transition-all flex items-center justify-center cursor-pointer shrink-0"
                          aria-label="Send message"
                        >
                          <Send className="w-5 h-5 ml-0.5" />
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={handleStartVoiceRecording}
                          className="w-11 h-11 min-w-[44px] min-h-[44px] bg-[#00a884] hover:bg-emerald-500 active:scale-95 text-white rounded-full shadow-md transition-all flex items-center justify-center cursor-pointer shrink-0"
                          title="Record Voice Note"
                          aria-label="Record Voice Note"
                        >
                          <Mic className="w-5 h-5" />
                        </button>
                      )}
                    </form>
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </div>

      {/* PHOTO SNAP MODAL (SNAPCHAT STYLE PHOTO SELECTOR) */}
      {showPhotoModal && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-3xl p-6 max-w-2xl w-full space-y-4 shadow-2xl animate-in zoom-in-95">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div>
                <h3 className="font-black text-base text-white flex items-center gap-2">
                  <Camera className="w-5 h-5 text-emerald-400" />
                  Send Room Inspection Photo Snap
                </h3>
                <p className="text-xs text-slate-400">Share instant live inspection photos with the other party.</p>
              </div>
              <button
                onClick={() => setShowPhotoModal(false)}
                className="p-2 text-slate-400 hover:text-white rounded-xl hover:bg-slate-800"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-h-80 overflow-y-auto p-1">
              {ROOM_PHOTO_PRESETS.map((preset, idx) => (
                <div
                  key={idx}
                  onClick={() => handleSendPhotoSnap(preset.url, preset.title)}
                  className="bg-slate-850 hover:bg-slate-800 border border-slate-700/80 hover:border-emerald-500 rounded-2xl overflow-hidden cursor-pointer transition-all group shadow-md"
                >
                  <img
                    src={preset.url}
                    alt={preset.title}
                    className="w-full h-32 object-cover group-hover:scale-105 transition-transform duration-300"
                  />
                  <div className="p-3 space-y-1">
                    <h4 className="font-bold text-xs text-white group-hover:text-emerald-400 transition-colors">
                      {preset.title}
                    </h4>
                    <p className="text-[10px] text-slate-400 leading-tight">
                      {preset.caption}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* FULLSCREEN PHOTO LIGHTBOX VIEWER */}
      {previewImage && (
        <div
          onClick={() => setPreviewImage(null)}
          className="fixed inset-0 z-50 bg-black/95 backdrop-blur-xl flex flex-col items-center justify-center p-4 cursor-pointer"
        >
          <button
            onClick={() => setPreviewImage(null)}
            className="absolute top-4 right-4 p-3 bg-slate-800 text-white rounded-2xl hover:bg-slate-700"
          >
            <X className="w-6 h-6" />
          </button>
          <img
            src={previewImage.url}
            alt="Snap Preview"
            className="max-w-4xl max-h-[80vh] object-contain rounded-3xl shadow-2xl"
          />
          {previewImage.caption && (
            <p className="text-white text-sm font-bold mt-4 max-w-lg text-center bg-slate-900/80 px-4 py-2 rounded-2xl border border-slate-700">
              {previewImage.caption}
            </p>
          )}
        </div>
      )}

      {/* ========================================================================= */}
      {/* 1. INSPECTION DETAILS & PHYSICAL VERIFICATION AUDIT MODAL                 */}
      {/* ========================================================================= */}
      {showInspectionDetailsModal && activeDetail && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-3xl p-6 max-w-2xl w-full space-y-5 shadow-2xl animate-in zoom-in-95 max-h-[90vh] overflow-y-auto">
            {/* Header */}
            <div className="flex items-center justify-between border-b border-slate-800 pb-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-emerald-500/20 text-emerald-400 flex items-center justify-center font-black">
                  <ShieldCheck className="w-6 h-6" />
                </div>
                <div>
                  <h3 className="font-black text-base text-white flex items-center gap-2">
                    Physical Inspection & Verification Audit
                  </h3>
                  <p className="text-xs text-slate-400">
                    Hostel Ease On-Site Verification for <strong className="text-emerald-400">{activeDetail.conversation?.property?.title || 'Accommodation'}</strong>
                  </p>
                </div>
              </div>
              <button
                onClick={() => setShowInspectionDetailsModal(false)}
                className="p-2 text-slate-400 hover:text-white rounded-xl hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Property Summary Banner */}
            <div className="p-3.5 bg-slate-800/80 rounded-2xl border border-slate-700/80 flex items-center justify-between gap-3 text-xs">
              <div className="flex items-center gap-3">
                <img
                  src={activeDetail.conversation?.property?.coverImage || 'https://images.unsplash.com/photo-1555854877-bab0e564b8d5?w=600'}
                  alt={activeDetail.conversation?.property?.title || 'Hostel'}
                  className="w-12 h-12 rounded-xl object-cover"
                />
                <div>
                  <h4 className="font-black text-white text-sm">{activeDetail.conversation?.property?.title || 'Hostel Accommodation'}</h4>
                  <p className="text-slate-400 text-[11px]">
                    📍 {activeDetail.conversation?.property?.areaName || 'LAUTECH Area'} ({formatDistance(activeDetail.conversation?.property?.distanceFromCampusKm || 0.5)} to campus)
                  </p>
                  <p className="text-emerald-400 font-black text-xs pt-0.5">
                    {formatNaira(activeDetail.conversation?.property?.rentAmount || 0)}/yr • Verified Agent: {activeDetail.conversation?.provider?.name || 'Verified Agent'}
                  </p>
                </div>
              </div>
            </div>

            {/* 8-Point Physical Inspection Checklist */}
            <div className="space-y-2">
              <h4 className="text-xs font-black text-slate-300 uppercase tracking-wider flex items-center gap-1.5">
                <Check className="w-4 h-4 text-emerald-400" />
                Physical Verification Checklist (Audit Score: 100% Passed)
              </h4>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                <div className="p-3 bg-slate-850 rounded-2xl border border-slate-700/70 space-y-1">
                  <div className="flex items-center gap-1.5 font-bold text-emerald-400">
                    <Droplets className="w-4 h-4 text-cyan-400" />
                    <span>Running Water & Borehole</span>
                  </div>
                  <p className="text-[11px] text-slate-300">
                    Dedicated overhead storage tank. Running water verified inside room & bathroom.
                  </p>
                </div>

                <div className="p-3 bg-slate-850 rounded-2xl border border-slate-700/70 space-y-1">
                  <div className="flex items-center gap-1.5 font-bold text-amber-400">
                    <Zap className="w-4 h-4 text-amber-400" />
                    <span>Electricity & Prepaid Meter</span>
                  </div>
                  <p className="text-[11px] text-slate-300">
                    Dedicated prepaid meter per room on the primary neighborhood feeder line.
                  </p>
                </div>

                <div className="p-3 bg-slate-850 rounded-2xl border border-slate-700/70 space-y-1">
                  <div className="flex items-center gap-1.5 font-bold text-indigo-400">
                    <ShieldCheck className="w-4 h-4 text-indigo-400" />
                    <span>Perimeter Gate & Security</span>
                  </div>
                  <p className="text-[11px] text-slate-300">
                    Lockable steel gate with resident access key, perimeter lighting, and caretaker presence.
                  </p>
                </div>

                <div className="p-3 bg-slate-850 rounded-2xl border border-slate-700/70 space-y-1">
                  <div className="flex items-center gap-1.5 font-bold text-teal-400">
                    <Building2 className="w-4 h-4 text-teal-400" />
                    <span>Private Ensuite Bathroom</span>
                  </div>
                  <p className="text-[11px] text-slate-300">
                    Private tiled bathroom with functional shower, toilet flush, and soakaway drainage.
                  </p>
                </div>

                <div className="p-3 bg-slate-850 rounded-2xl border border-slate-700/70 space-y-1">
                  <div className="flex items-center gap-1.5 font-bold text-purple-400">
                    <Eye className="w-4 h-4 text-purple-400" />
                    <span>Room Ventilation & Mesh</span>
                  </div>
                  <p className="text-[11px] text-slate-300">
                    Large cross-ventilated windows equipped with mosquito netting and burglar-proof iron bars.
                  </p>
                </div>

                <div className="p-3 bg-slate-850 rounded-2xl border border-slate-700/70 space-y-1">
                  <div className="flex items-center gap-1.5 font-bold text-emerald-400">
                    <CreditCard className="w-4 h-4 text-emerald-400" />
                    <span>Zero Agent Commission</span>
                  </div>
                  <p className="text-[11px] text-slate-300">
                    100% direct from verified agent. Fully protected by Hostel Ease Escrow Shield.
                  </p>
                </div>
              </div>
            </div>

            {/* Meeting Point & Directions */}
            <div className="p-3.5 bg-slate-800/90 rounded-2xl border border-slate-700 space-y-1.5 text-xs">
              <span className="text-[10px] font-black text-amber-400 uppercase tracking-wider flex items-center gap-1">
                <MapPin className="w-3.5 h-3.5" />
                Meeting & Navigation Directions
              </span>
              <p className="text-slate-300 font-medium">
                📍 Location: {activeDetail.conversation?.property?.areaName || 'Under G'}, near LAUTECH Campus, Ogbomoso.
              </p>
              <p className="text-slate-400 text-[11px]">
                When visiting, meet the agent or resident caretaker at the main gate. Present your digital Inspection Passcode.
              </p>
            </div>

            {/* Actions */}
            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-800">
              <button
                type="button"
                onClick={() => setShowInspectionDetailsModal(false)}
                className="px-4 py-2.5 bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold text-xs rounded-xl cursor-pointer"
              >
                Close
              </button>

              <button
                type="button"
                onClick={() => {
                  setShowInspectionDetailsModal(false);
                  setShowBookTourModal(true);
                }}
                className="px-5 py-2.5 bg-gradient-to-r from-emerald-500 to-teal-600 hover:from-emerald-400 hover:to-teal-500 text-slate-950 font-black text-xs rounded-xl shadow-lg transition-all flex items-center gap-1.5 cursor-pointer"
              >
                <Calendar className="w-4 h-4" />
                <span>Schedule Inspection Tour</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* 2. BOOK INSPECTION TOUR MODAL                                             */}
      {/* ========================================================================= */}
      {showBookTourModal && activeDetail && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-3xl p-6 max-w-lg w-full space-y-4 shadow-2xl animate-in zoom-in-95">
            {/* Header */}
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div>
                <h3 className="font-black text-base text-white flex items-center gap-2">
                  <Calendar className="w-5 h-5 text-emerald-400" />
                  Book Hostel Inspection Tour
                </h3>
                <p className="text-xs text-slate-400">
                  Pick your preferred date & time to tour {activeDetail.conversation?.property?.title || 'Accommodation'}.
                </p>
              </div>
              <button
                onClick={() => setShowBookTourModal(false)}
                className="p-2 text-slate-400 hover:text-white rounded-xl hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleBookTourSubmit} className="space-y-4 text-xs">
              {/* Tour Type */}
              <div className="space-y-1.5">
                <label className="font-black text-slate-300 uppercase tracking-wider text-[10px]">Tour Type</label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setTourType('PHYSICAL')}
                    className={`p-3 rounded-2xl font-bold border text-center transition-all cursor-pointer ${
                      tourType === 'PHYSICAL'
                        ? 'bg-emerald-600 text-white border-emerald-500 shadow-md'
                        : 'bg-slate-800 text-slate-400 border-slate-700 hover:text-white'
                    }`}
                  >
                    🚶 Physical Walkthrough
                  </button>
                  <button
                    type="button"
                    onClick={() => setTourType('VIRTUAL')}
                    className={`p-3 rounded-2xl font-bold border text-center transition-all cursor-pointer ${
                      tourType === 'VIRTUAL'
                        ? 'bg-emerald-600 text-white border-emerald-500 shadow-md'
                        : 'bg-slate-800 text-slate-400 border-slate-700 hover:text-white'
                    }`}
                  >
                    📹 Live Video Call Tour
                  </button>
                </div>
              </div>

              {/* Preferred Date */}
              <div className="space-y-1.5">
                <label className="font-black text-slate-300 uppercase tracking-wider text-[10px]">Preferred Date</label>
                <div className="flex items-center gap-1.5 flex-wrap">
                  {['Tomorrow', 'This Saturday', 'This Sunday'].map((label, idx) => {
                    const d = new Date();
                    d.setDate(d.getDate() + (idx === 0 ? 1 : idx === 1 ? (6 - d.getDay() + 7) % 7 || 7 : (7 - d.getDay() + 7) % 7 || 7));
                    const dateStr = d.toISOString().split('T')[0];
                    return (
                      <button
                        key={label}
                        type="button"
                        onClick={() => setTourDate(dateStr)}
                        className={`px-3 py-1.5 rounded-xl font-bold text-[11px] border transition-all cursor-pointer ${
                          tourDate === dateStr
                            ? 'bg-emerald-600 text-white border-emerald-500'
                            : 'bg-slate-800 text-slate-300 border-slate-700 hover:bg-slate-700'
                        }`}
                      >
                        {label} ({dateStr.slice(5)})
                      </button>
                    );
                  })}
                </div>
                <input
                  type="date"
                  value={tourDate}
                  min={new Date().toISOString().split('T')[0]}
                  onChange={(e) => setTourDate(e.target.value)}
                  className="w-full px-3.5 py-2.5 bg-slate-800 text-white rounded-xl border border-slate-700 font-medium focus:outline-none focus:ring-2 focus:ring-emerald-500 mt-1"
                />
              </div>

              {/* Preferred Time Slot */}
              <div className="space-y-1.5">
                <label className="font-black text-slate-300 uppercase tracking-wider text-[10px]">Preferred Time Slot</label>
                <div className="grid grid-cols-3 sm:grid-cols-5 gap-1.5">
                  {['10:00 AM', '12:00 PM', '02:00 PM', '04:00 PM', '05:30 PM'].map((slot) => (
                    <button
                      key={slot}
                      type="button"
                      onClick={() => setTourTime(slot)}
                      className={`py-2 rounded-xl font-bold text-[11px] border transition-all text-center cursor-pointer ${
                        tourTime === slot
                          ? 'bg-emerald-600 text-white border-emerald-500 shadow-sm'
                          : 'bg-slate-800 text-slate-300 border-slate-700 hover:bg-slate-700'
                      }`}
                    >
                      {slot}
                    </button>
                  ))}
                </div>
              </div>

              {/* Student Phone */}
              <div className="space-y-1">
                <label className="font-black text-slate-300 uppercase tracking-wider text-[10px]">Your Phone Number (For Agent Contact)</label>
                <input
                  type="tel"
                  value={studentPhoneInput}
                  onChange={(e) => setStudentPhoneInput(e.target.value)}
                  placeholder="e.g. 08012345678"
                  className="w-full px-3.5 py-2.5 bg-slate-800 text-white rounded-xl border border-slate-700 font-medium focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>

              {/* Optional Notes */}
              <div className="space-y-1">
                <label className="font-black text-slate-300 uppercase tracking-wider text-[10px]">Questions or Specific Requests (Optional)</label>
                <input
                  type="text"
                  value={tourNotes}
                  onChange={(e) => setTourNotes(e.target.value)}
                  placeholder="e.g. Would like to test the borehole water pressure and inspect room #4..."
                  className="w-full px-3.5 py-2.5 bg-slate-800 text-white rounded-xl border border-slate-700 font-medium focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>

              {/* Buttons */}
              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setShowBookTourModal(false)}
                  className="px-4 py-2.5 bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold rounded-xl cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={bookingTour}
                  className="px-5 py-2.5 bg-gradient-to-r from-emerald-500 to-teal-600 hover:from-emerald-400 hover:to-teal-500 disabled:opacity-50 text-slate-950 font-black rounded-xl shadow-lg transition-all flex items-center gap-1.5 cursor-pointer"
                >
                  <Check className="w-4 h-4" />
                  <span>{bookingTour ? 'Confirming Tour...' : 'Confirm & Generate Passcode'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Report Modal */}
      {activeDetail && (
        <ReportUserModal
          isOpen={reportModalOpen}
          onClose={() => setReportModalOpen(false)}
          reportedUserId={isStudent ? (activeDetail.conversation?.provider?.id || '') : (activeDetail.conversation?.student?.id || '')}
          reportedUserName={isStudent ? (activeDetail.conversation?.provider?.name || 'Verified Agent') : (activeDetail.conversation?.student?.name || 'Student')}
          conversationId={activeDetail.conversation?.id || ''}
          onShowToast={onShowToast}
        />
      )}

      {/* WhatsApp Authentic Confirmation Dialog (Delete Message, Clear Chat, Delete Conversation) */}
      {confirmDeleteModal && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in duration-150">
          <div
            className="w-full max-w-sm bg-slate-900 border border-slate-700/90 rounded-3xl p-5 sm:p-6 shadow-2xl space-y-4 animate-in zoom-in-95 duration-150"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start gap-3.5">
              <div className={`w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 shadow-inner ${
                confirmDeleteModal.type === 'CLEAR_CHAT'
                  ? 'bg-amber-950/80 text-amber-400 border border-amber-600/30'
                  : 'bg-rose-950/80 text-rose-400 border border-rose-600/30'
              }`}>
                <Trash2 className="w-5 h-5" />
              </div>
              <div className="space-y-1">
                <h3 className="text-base font-black text-white">
                  {confirmDeleteModal.type === 'DELETE_MESSAGE' && 'Delete message?'}
                  {confirmDeleteModal.type === 'CLEAR_CHAT' && 'Clear this chat?'}
                  {confirmDeleteModal.type === 'DELETE_CONVERSATION' && 'Delete this chat?'}
                </h3>
                <p className="text-xs text-slate-400 leading-relaxed">
                  {confirmDeleteModal.type === 'DELETE_MESSAGE' && 'This message will be removed from your chat history.'}
                  {confirmDeleteModal.type === 'CLEAR_CHAT' && 'All messages in this chat will be cleared. This action cannot be undone.'}
                  {confirmDeleteModal.type === 'DELETE_CONVERSATION' && `Delete conversation with ${confirmDeleteModal.targetName || 'this contact'}? Messages will be removed from this device.`}
                </p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-800">
              <button
                type="button"
                onClick={() => setConfirmDeleteModal(null)}
                className="px-4 py-2.5 text-xs font-bold text-slate-300 hover:text-white bg-slate-800 hover:bg-slate-750 rounded-xl transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  if (confirmDeleteModal.type === 'DELETE_MESSAGE' && confirmDeleteModal.messageId) {
                    handleDeleteMessage(confirmDeleteModal.messageId);
                  } else if (confirmDeleteModal.type === 'CLEAR_CHAT') {
                    handleClearChat();
                  } else if (confirmDeleteModal.type === 'DELETE_CONVERSATION' && confirmDeleteModal.conversationId) {
                    handleDeleteConversation(confirmDeleteModal.conversationId);
                  }
                }}
                className={`px-4 py-2.5 text-xs font-black rounded-xl shadow-lg transition-all flex items-center gap-1.5 cursor-pointer ${
                  confirmDeleteModal.type === 'CLEAR_CHAT'
                    ? 'bg-amber-600 hover:bg-amber-500 text-white'
                    : 'bg-rose-600 hover:bg-rose-500 text-white'
                }`}
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>
                  {confirmDeleteModal.type === 'DELETE_MESSAGE' && 'Delete'}
                  {confirmDeleteModal.type === 'CLEAR_CHAT' && 'Clear Chat'}
                  {confirmDeleteModal.type === 'DELETE_CONVERSATION' && 'Delete Chat'}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* WhatsApp-Style Fullscreen Profile / Hostel Image Preview Modal */}
      <ChatImageModal
        isOpen={!!fullScreenImage}
        imageUrl={fullScreenImage?.imageUrl || ''}
        title={fullScreenImage?.title || 'Profile'}
        subtitle={fullScreenImage?.subtitle}
        isOnline={fullScreenImage?.isOnline}
        presenceText={fullScreenImage?.presenceText}
        onClose={() => setFullScreenImage(null)}
      />

      {/* WhatsApp-Style Voice & HD Video Calling Modal (+ Minimized PiP Banner) */}
      <ChatCallModal
        callSession={activeCall}
        chatTheme={chatTheme}
        onEndCall={handleCallEnded}
        onShowToast={onShowToast}
      />

      {/* WhatsApp-Style Contact & Hostel Info Drawer */}
      {activeDetail && (
        <ChatInfoDrawer
          isOpen={showInfoDrawer}
          onClose={() => setShowInfoDrawer(false)}
          detail={activeDetail}
          isStudent={isStudent}
          otherName={
            isStudent
              ? (activeDetail.conversation.provider?.name || 'Verified Agent')
              : (activeDetail.conversation.student?.name || 'Student')
          }
          otherAvatar={getMediaUrl(
            isStudent
              ? (activeDetail.conversation.provider?.avatarUrl || activeDetail.conversation.property?.coverImage)
              : activeDetail.conversation.student?.avatarUrl
          )}
          otherPhone={
            isStudent
              ? (activeDetail.conversation.provider as any)?.phone
              : (activeDetail.conversation.student as any)?.phone
          }
          isOnline={Boolean(
            isStudent
              ? activeDetail.conversation.provider?.isOnline
              : activeDetail.conversation.student?.isOnline
          )}
          presenceText={formatPresence(
            isStudent
              ? activeDetail.conversation.provider?.isOnline
              : activeDetail.conversation.student?.isOnline,
            isStudent
              ? activeDetail.conversation.provider?.lastSeenAt
              : activeDetail.conversation.student?.lastSeenAt
          )}
          chatTheme={chatTheme}
          onToggleChatTheme={handleToggleChatTheme}
          wallpaper={chatWallpaper}
          onChangeWallpaper={handleChangeWallpaper}
          isPinned={Boolean(activeConversationId && pinnedConvIds.includes(activeConversationId))}
          onTogglePin={() => activeConversationId && handleTogglePinConversation(activeConversationId)}
          isMuted={Boolean(activeConversationId && mutedConvIds.includes(activeConversationId))}
          onToggleMute={() => activeConversationId && handleToggleMuteConversation(activeConversationId)}
          starredMessageIds={activeStarredIds}
          onToggleStarMessage={handleToggleStarMessage}
          onStartVoiceCall={() => handleStartCall('VOICE')}
          onStartVideoCall={() => handleStartCall('VIDEO')}
          onOpenSearch={() => setShowInChatSearch(true)}
          onOpenBookTour={() => setShowBookTourModal(true)}
          onOpenInspectionAudit={() => setShowInspectionDetailsModal(true)}
          onPreviewImage={(url, caption) => setPreviewImage({ url, caption })}
          onViewOnMap={onViewOnMap}
          onSelectProperty={onSelectProperty}
          onClearChat={() =>
            setConfirmDeleteModal({
              type: 'CLEAR_CHAT',
              conversationId: activeConversationId || undefined
            })
          }
          onDeleteConversation={() =>
            setConfirmDeleteModal({
              type: 'DELETE_CONVERSATION',
              conversationId: activeConversationId || undefined,
              targetName: isStudent
                ? (activeDetail.conversation?.provider?.name || 'Agent')
                : (activeDetail.conversation?.student?.name || 'Student')
            })
          }
          onReportUser={() => setReportModalOpen(true)}
        />
      )}

      {/* WhatsApp-Style New Chat Selector Modal (Pick a Verified Hostel to Message Agent) */}
      {showNewChatSelector && (
        <div
          onClick={() => setShowNewChatSelector(false)}
          className="fixed inset-0 z-[65] bg-black/70 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 animate-in fade-in"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className={`w-full max-w-lg rounded-3xl border shadow-2xl overflow-hidden flex flex-col max-h-[82vh] animate-in zoom-in-95 ${
              isDarkChat
                ? 'bg-[#111b21] border-[#2a3942] text-[#e9edef]'
                : 'bg-white border-slate-200 text-[#111b21]'
            }`}
          >
            <div
              className={`px-5 py-4 border-b flex items-center justify-between ${
                isDarkChat ? 'bg-[#202c33] border-[#2a3942]' : 'bg-[#f0f2f5] border-slate-200'
              }`}
            >
              <div>
                <h3 className="text-sm font-black">New Direct Chat</h3>
                <p className={`text-[11px] ${isDarkChat ? 'text-[#8696a0]' : 'text-slate-500'}`}>
                  Select any verified hostel to chat or call its agent directly
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowNewChatSelector(false)}
                className="p-2 rounded-full hover:bg-black/10 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-3 border-b border-inherit">
              <div
                className={`flex items-center gap-2 px-3.5 py-2 rounded-full border ${
                  isDarkChat
                    ? 'bg-[#202c33] border-[#2a3942] text-white'
                    : 'bg-slate-100 border-slate-200 text-slate-900'
                }`}
              >
                <Search className="w-4 h-4 text-[#00a884]" />
                <input
                  type="text"
                  value={newChatSearch}
                  onChange={(e) => setNewChatSearch(e.target.value)}
                  placeholder="Search hostel name or LAUTECH area..."
                  className="flex-1 bg-transparent text-xs focus:outline-none"
                  autoFocus
                />
              </div>
            </div>

            <div className="flex-1 overflow-y-auto divide-y divide-inherit">
              {(availableHostels.length > 0 ? availableHostels : DEFAULT_PROPERTIES)
                .filter((p) => {
                  const q = newChatSearch.trim().toLowerCase();
                  if (!q) return true;
                  return (
                    (p.title || '').toLowerCase().includes(q) ||
                    (p.area?.name || (p as any).areaName || '').toLowerCase().includes(q) ||
                    (p.provider?.name || '').toLowerCase().includes(q)
                  );
                })
                .slice(0, 30)
                .map((prop) => (
                  <button
                    key={prop.id}
                    type="button"
                    onClick={() => {
                      setShowNewChatSelector(false);
                      setNewChatSearch('');
                      openPropertyConversation(prop.id, undefined, prop);
                    }}
                    className={`w-full px-4 py-3 flex items-center gap-3 text-left transition-colors cursor-pointer ${
                      isDarkChat ? 'hover:bg-[#202c33]' : 'hover:bg-slate-50'
                    }`}
                  >
                    <img
                      src={getMediaUrl(prop.coverImage) || 'https://images.unsplash.com/photo-1555854877-bab0e564b8d5?w=400'}
                      alt={prop.title}
                      className="w-11 h-11 rounded-2xl object-cover shrink-0"
                    />
                    <div className="flex-1 min-w-0">
                      <p className="text-xs font-black truncate">{prop.title}</p>
                      <p className={`text-[11px] truncate ${isDarkChat ? 'text-[#8696a0]' : 'text-slate-500'}`}>
                        📍 {prop.area?.name || (prop as any).areaName || 'Under G'} •{' '}
                        <span className="text-[#00a884] font-bold">
                          {formatNaira(prop.priceSummary?.rentAmount || 0)}/yr
                        </span>
                      </p>
                    </div>
                    <span className="px-3 py-1 rounded-full bg-[#00a884] text-white text-[10px] font-black shrink-0">
                      Chat
                    </span>
                  </button>
                ))}
            </div>
          </div>
        </div>
      )}

      {/* WhatsApp-Style Forward Message Modal */}
      {forwardingMessage && (
        <div
          onClick={() => setForwardingMessage(null)}
          className="fixed inset-0 z-[65] bg-black/70 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className={`w-full max-w-md rounded-3xl border shadow-2xl overflow-hidden flex flex-col max-h-[75vh] animate-in zoom-in-95 ${
              isDarkChat
                ? 'bg-[#111b21] border-[#2a3942] text-[#e9edef]'
                : 'bg-white border-slate-200 text-[#111b21]'
            }`}
          >
            <div
              className={`px-5 py-4 border-b flex items-center justify-between ${
                isDarkChat ? 'bg-[#202c33] border-[#2a3942]' : 'bg-[#f0f2f5] border-slate-200'
              }`}
            >
              <div className="flex items-center gap-2">
                <Forward className="w-4 h-4 text-[#00a884]" />
                <h3 className="text-sm font-black">Forward Message To</h3>
              </div>
              <button
                type="button"
                onClick={() => setForwardingMessage(null)}
                className="p-1.5 rounded-full hover:bg-black/10 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className={`px-4 py-2.5 text-xs border-b ${isDarkChat ? 'bg-[#182229] border-[#2a3942] text-[#8696a0]' : 'bg-slate-50 border-slate-200 text-slate-600'}`}>
              <p className="truncate italic">"{forwardingMessage.content}"</p>
            </div>

            <div className="flex-1 overflow-y-auto divide-y divide-inherit">
              {conversations.length === 0 ? (
                <p className="p-6 text-center text-xs opacity-70">No other conversations available.</p>
              ) : (
                conversations.map((conv) => {
                  const name = isStudent ? conv.providerName : conv.studentName;
                  return (
                    <button
                      key={conv.id}
                      type="button"
                      onClick={() => handleForwardMessageToConversation(conv.id)}
                      className={`w-full px-4 py-3 flex items-center justify-between gap-3 text-left transition-colors cursor-pointer ${
                        isDarkChat ? 'hover:bg-[#202c33]' : 'hover:bg-slate-50'
                      }`}
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-black truncate">{name}</p>
                        <p className="text-[10px] text-[#00a884] truncate">🏢 {conv.propertyTitle}</p>
                      </div>
                      <span className="px-3 py-1 rounded-full bg-[#00a884] text-white text-[10px] font-black shrink-0">
                        Send
                      </span>
                    </button>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

