import React, { useState, useEffect, useRef, useCallback, Suspense, lazy } from 'react';
import { 
  Building2, 
  Search, 
  Bookmark, 
  MapPin, 
  Route,
  Lock,
  ShieldCheck, 
  Calendar, 
  SlidersHorizontal, 
  ArrowRight, 
  Eye, 
  Footprints, 
  Zap, 
  Droplets, 
  Shield, 
  AlertCircle, 
  CheckCircle2, 
  PlusCircle, 
  LayoutDashboard,
  Home,
  X,
  Map as MapIcon,
  List,
  Sparkles,
  Award,
  Layers,
  History,
  RotateCcw,
  Receipt,
  ShieldAlert,
  Play,
  Video,
  Clock,
  ChevronLeft,
  ChevronRight,
  Users,
  Wrench
} from 'lucide-react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { Property, Area, SearchFilterState, UserRole, AppView, InspectionType } from './types/hostelEase';
import { api } from './services/api';
import { Navbar } from './components/Navbar';
import { HeroSection } from './components/HeroSection';
import { HostelCard } from './components/HostelCard';
import { PremiumCarouselPagination } from './components/PremiumCarouselPagination';
import { HostelSearchFilters, ActiveFilterChips } from './components/HostelSearchFilters';
import { SmartSearchBar } from './components/SmartSearchBar';
import { SavedHostelsView } from './components/SavedHostelsView';
import { ComparisonDock } from './components/ComparisonDock';
import { BookingModal } from './components/BookingModal';
import { InspectionModal } from './components/InspectionModal';
import { LiveVirtualTourModal } from './components/LiveVirtualTourModal';
import { HostelVideoTourModal } from './components/HostelVideoTourModal';
import { VirtualToursView } from './components/VirtualToursView';
import { AuthModal, AuthModalMode } from './components/AuthModal';
import { Footer } from './components/Footer';
import { MobileBottomNav } from './components/MobileBottomNav';
import { NetworkStatusBanner } from './components/NetworkStatusBanner';
import { NotificationToastHUD } from './components/NotificationToastHUD';
import { HostelListSkeleton, DashboardSkeleton } from './components/SkeletonLoaders';
import { formatNaira, formatDistance, calculateHostelTravelTime } from './utils/formatters';
import { HostelDetailModal } from './components/HostelDetailModal';
import { AIAccommodationAssistantModal } from './components/AIAccommodationAssistantModal';
import { AIAgentAssistantModal } from './components/AILandlordAssistantModal';
import { IncomingCallManager } from './components/IncomingCallManager';
import { ErrorBoundary } from './components/ErrorBoundary';
import { MorePageView } from './components/MorePageView';
import { safeStorage } from './utils/safeStorage';
import { DEFAULT_PROPERTIES } from './services/offlineFallback';
import { ScrollReveal } from './components/ScrollReveal';
import { lazyWithRetry, createRetryableLazy } from './utils/lazyWithRetry';
import {
  getPortalConfigForRole,
  getDefaultPortalViewForUser,
  isPortalViewAuthorizedForRole
} from './utils/portalRouting';
import { clearApiSessionCaches } from './services/api';

// Dynamic Code Splitting with retry-aware reloadable wrappers for heavy portals
const AdminPortal = createRetryableLazy(() => import('./components/AdminPortal').then(m => ({ default: m.AdminPortal })));
const ProviderPortal = createRetryableLazy(() => import('./components/ProviderPortal').then(m => ({ default: m.ProviderPortal })));
const CampusMapExplorer = lazyWithRetry(() => import('./components/CampusMapExplorer').then(m => ({ default: m.CampusMapExplorer })));
const HostelComparisonModal = lazyWithRetry(() => import('./components/HostelComparisonModal').then(m => ({ default: m.HostelComparisonModal })));
const StudentDashboard = createRetryableLazy(() => import('./components/StudentDashboard').then(m => ({ default: m.StudentDashboard })));
const StudentInspectionCenter = lazyWithRetry(() => import('./components/StudentInspectionCenter').then(m => ({ default: m.StudentInspectionCenter })));
const StudentBookingDashboard = lazyWithRetry(() => import('./components/StudentBookingDashboard').then(m => ({ default: m.StudentBookingDashboard })));
const ProviderBookingDashboard = lazyWithRetry(() => import('./components/ProviderBookingDashboard').then(m => ({ default: m.ProviderBookingDashboard })));
const StudentPaymentHistory = lazyWithRetry(() => import('./components/StudentPaymentHistory').then(m => ({ default: m.StudentPaymentHistory })));
const MessagingCenter = lazyWithRetry(() => import('./components/MessagingCenter').then(m => ({ default: m.MessagingCenter })));
const MoveInCenter = lazyWithRetry(() => import('./components/MoveInCenter').then(m => ({ default: m.MoveInCenter })));
const AccommodationHistory = lazyWithRetry(() => import('./components/AccommodationHistory').then(m => ({ default: m.AccommodationHistory })));
const CommunityHub = lazyWithRetry(() => import('./components/CommunityHub').then(m => ({ default: m.CommunityHub })));
import { UtilityRadarModal } from './components/UtilityRadarModal';
import { CampusSafeWalkModal } from './components/CampusSafeWalkModal';
import { MaintenanceIssueModal } from './components/MaintenanceIssueModal';
import { SplitRentModal } from './components/SplitRentModal';
import { SafetyEscrowModal } from './components/SafetyEscrowModal';
import { WomensLivingModal } from './components/WomensLivingModal';
import { HostelEaseBrandedLoader } from './components/HostelEaseBrandedLoader';
import { AuthPageView } from './components/AuthPageView';

const initialFilters: SearchFilterState = {
  search: '',
  areaId: 'all',
  minPrice: '',
  maxPrice: '',
  maxDistance: '',
  roomType: 'all',
  genderPreference: 'ANY',
  availability: 'all',
  verifiedOnly: false,
  facilities: [],
  sortBy: 'recommended',
  page: 1
};

interface Toast {
  id: string;
  message: string;
  type: 'success' | 'info' | 'error';
}

function MainApp() {
  const { user, isAuthenticated, isStudent, isProvider, isAdmin, login, logout, refreshSession, loginDemo, impersonateUser, exitImpersonation, isImpersonating, isLoading } = useAuth();
  const [portalRetryNonce, setPortalRetryNonce] = useState<number>(0);

  // Navigation & View State with Hash Routing, Role Authorization & History Synchronization
  const [currentView, setCurrentView] = useState<AppView>(() => {
    try {
      const storedUser = safeStorage.getJSON<any | null>('hostel_ease_user', null);
      const hash = window.location.hash;
      if (hash) {
        const videoMatch = hash.match(/^#virtual-tours?\/([^/?#]+)/);
        if (videoMatch) return 'virtual-tours';
        const cleanHash = hash.replace('#', '').split('?')[0].split('/')[0] as AppView;
        const validViews: AppView[] = [
          'home', 'search', 'saved', 'community', 'student-dashboard', 
          'provider-portal', 'admin-portal', 'messages', 'inspections', 
          'bookings', 'payments', 'move-in', 'history', 'more', 'virtual-tours',
          'login', 'signup', 'forgot-password', 'reset-password'
        ];
        if (validViews.includes(cleanHash)) {
          if (storedUser && !isPortalViewAuthorizedForRole(cleanHash, storedUser)) {
            return getDefaultPortalViewForUser(storedUser);
          }
          return cleanHash;
        }
      }
      const saved = localStorage.getItem('hostel_ease_current_view') as AppView;
      if (saved) {
        if (storedUser && !isPortalViewAuthorizedForRole(saved, storedUser)) {
          return getDefaultPortalViewForUser(storedUser);
        }
        return saved;
      }
    } catch {}
    return 'home';
  });

  // Track initial deep-link property video if opened via #virtual-tours/:id or #virtual-tour/:id
  const [pendingVideoPropertyId, setPendingVideoPropertyId] = useState<string | null>(() => {
    try {
      const match = window.location.hash.match(/^#virtual-tours?\/([^/?#]+)/);
      return match ? match[1] : null;
    } catch {
      return null;
    }
  });

  // Data State
  const [areas, setAreas] = useState<Area[]>([]);
  const [properties, setProperties] = useState<Property[]>([]);
  const [featuredProperties, setFeaturedProperties] = useState<Property[]>([]);
  const [recentProperties, setRecentProperties] = useState<Property[]>([]);
  const [savedProperties, setSavedProperties] = useState<Property[]>([]);
  const [loadingSaved, setLoadingSaved] = useState<boolean>(false);
  const [pagination, setPagination] = useState({ page: 1, limit: 12, total: 0, totalPages: 1 });

  // Track navigation origin and scroll position before entering 4K video viewer
  const videoTourOriginRef = useRef<{
    fromView: AppView;
    scrollY: number;
    hasHistoryPushed: boolean;
  } | null>(null);

  // Messaging Target Navigation State (Phase 4)
  const [messagingTargetPropertyId, setMessagingTargetPropertyId] = useState<string | null>(() => {
    try {
      const hash = window.location.hash;
      const propMatch = hash.match(/[?&]propertyId=([^&]+)/);
      if (propMatch) return decodeURIComponent(propMatch[1]);
      const search = new URLSearchParams(window.location.search);
      return search.get('propertyId');
    } catch {
      return null;
    }
  });
  const [messagingTargetConversationId, setMessagingTargetConversationId] = useState<string | null>(() => {
    try {
      const hash = window.location.hash;
      const convMatch = hash.match(/[?&]conversationId=([^&]+)/);
      if (convMatch) return decodeURIComponent(convMatch[1]);
      const search = new URLSearchParams(window.location.search);
      return search.get('conversationId');
    } catch {
      return null;
    }
  });
  const [messagingTargetProperty, setMessagingTargetProperty] = useState<Property | null>(null);



  // Modals
  const [selectedPropertyId, setSelectedPropertyId] = useState<string | null>(() => {
    try {
      const hash = window.location.hash;
      const hostelMatch = hash.match(/^#hostel\/([^/?#]+)/);
      if (hostelMatch) return hostelMatch[1];
    } catch {}
    return null;
  });
  const [bookingModalOpen, setBookingModalOpen] = useState<boolean>(false);
  const [bookingTargetProperty, setBookingTargetProperty] = useState<Property | null>(null);
  const [standaloneInspectionModalOpen, setStandaloneInspectionModalOpen] = useState<boolean>(false);
  const [inspectionTargetProperty, setInspectionTargetProperty] = useState<Property | null>(null);
  const [inspectionInitialType, setInspectionInitialType] = useState<InspectionType>('PHYSICAL');
  const [inspectionInitialRoomId, setInspectionInitialRoomId] = useState<string | undefined>(undefined);
  const [activeLiveTourInspectionId, setActiveLiveTourInspectionId] = useState<string | null>(null);
  const [selectedVideoTourProperty, setSelectedVideoTourProperty] = useState<Property | null>(null);

  // Synchronize browser history entry so browser back button navigates between views naturally
  useEffect(() => {
    try {
      localStorage.setItem('hostel_ease_current_view', currentView);
    } catch {}

    // Only update history state if video tour or hostel modal is NOT active
    try {
      if (!selectedVideoTourProperty && !selectedPropertyId && !window.location.hash.startsWith('#hostel/') && !window.location.hash.startsWith('#agent/')) {
        const currentHash = window.location.hash;
        let expectedHash = currentView === 'home' ? '' : `#${currentView}`;
        if (currentView === 'messages' && messagingTargetPropertyId) {
          expectedHash = `#messages?propertyId=${encodeURIComponent(messagingTargetPropertyId)}`;
        }
        if (window.history.state?.view !== currentView || (!currentHash.startsWith(expectedHash) && currentHash !== expectedHash)) {
          window.history.pushState({ view: currentView, propertyId: messagingTargetPropertyId }, '', currentView === 'home' ? '/' : expectedHash);
        }
      }
    } catch {}
  }, [currentView, selectedVideoTourProperty, selectedPropertyId, messagingTargetPropertyId]);

  // Open Hostel Details with natural browser history push
  const handleOpenPropertyDetails = (propertyId: string) => {
    setSelectedPropertyId(propertyId);
    try {
      window.history.pushState(
        { view: currentView, propertyId, modal: 'hostel-detail' },
        '',
        `#hostel/${propertyId}`
      );
    } catch {}
  };

  // Close Hostel Details with browser history back or replace
  const handleClosePropertyDetails = () => {
    setSelectedPropertyId(null);
    if (window.location.hash.startsWith('#hostel/') || window.location.hash.startsWith('#agent/') || window.history.state?.modal === 'hostel-detail') {
      window.history.back();
    } else {
      const expectedHash = currentView === 'home' ? '/' : `#${currentView}`;
      try {
        window.history.replaceState({ view: currentView }, '', expectedHash);
      } catch {}
    }
  };

  // Open 4K video tour and push history entry so browser/mobile Back button navigates back cleanly
  const handleOpenVideoTour = (property: Property) => {
    const currentScroll = window.scrollY;
    const fromView = currentView;
    videoTourOriginRef.current = {
      fromView,
      scrollY: currentScroll,
      hasHistoryPushed: true
    };
    setSelectedVideoTourProperty(property);

    const tourHash = fromView === 'virtual-tours' ? `#virtual-tours/${property.id}` : `#virtual-tour/${property.id}`;
    try {
      window.history.pushState(
        {
          view: fromView,
          videoTourPropertyId: property.id,
          fromView,
          scrollY: currentScroll
        },
        '',
        tourHash
      );
    } catch {}
  };

  // Close 4K video tour and return to previous listing
  const handleCloseVideoTour = () => {
    if (window.history.state && window.history.state.videoTourPropertyId) {
      window.history.back();
    } else {
      setSelectedVideoTourProperty(null);
      const targetView = videoTourOriginRef.current?.fromView || (currentView === 'home' ? 'home' : 'virtual-tours');
      setCurrentView(targetView);
      try {
        window.history.replaceState({ view: targetView }, '', targetView === 'home' ? '/' : `#${targetView}`);
      } catch {}
      if (videoTourOriginRef.current?.scrollY !== undefined) {
        const y = videoTourOriginRef.current.scrollY;
        setTimeout(() => window.scrollTo({ top: y, behavior: 'instant' }), 10);
      }
      videoTourOriginRef.current = null;
    }
  };

  // Listen for browser Back/Forward popstate events
  useEffect(() => {
    const handlePopState = (event: PopStateEvent) => {
      const state = event.state;
      const hash = window.location.hash;

      // 1. If currently showing video tour modal
      if (selectedVideoTourProperty) {
        // If moving between videos in history
        if (state && state.videoTourPropertyId) {
          const nextProp = properties.find(p => p.id === state.videoTourPropertyId) ||
                           featuredProperties.find(p => p.id === state.videoTourPropertyId);
          if (nextProp) {
            setSelectedVideoTourProperty(nextProp);
            return;
          }
        }

        // User pressed BACK to return to the 4K video listing
        setSelectedVideoTourProperty(null);

        // Restore view: prioritize state.view or state.fromView or previous view
        const targetView: AppView = (state && state.view) || (state && state.fromView) || 
          (hash.includes('virtual-tours') ? 'virtual-tours' : (videoTourOriginRef.current?.fromView || 'virtual-tours'));
        setCurrentView(targetView);

        // Restore scroll position so user returns to exact browsing position
        const targetScroll = state?.scrollY ?? videoTourOriginRef.current?.scrollY;
        if (typeof targetScroll === 'number') {
          setTimeout(() => {
            window.scrollTo({ top: targetScroll, behavior: 'instant' });
          }, 15);
        }
        videoTourOriginRef.current = null;
        return;
      }

      // 2. If not showing video tour, but popstate moved to a video URL (e.g. Forward button)
      const videoMatch = hash.match(/^#virtual-tours?\/([^/?#]+)/);
      const targetVideoId = state?.videoTourPropertyId || (videoMatch ? videoMatch[1] : null);
      if (targetVideoId) {
        const targetProp = properties.find(p => p.id === targetVideoId) ||
                           featuredProperties.find(p => p.id === targetVideoId);
        if (targetProp) {
          videoTourOriginRef.current = {
            fromView: (state?.fromView as AppView) || currentView,
            scrollY: state?.scrollY ?? window.scrollY,
            hasHistoryPushed: true
          };
          setSelectedVideoTourProperty(targetProp);
          return;
        } else {
          setPendingVideoPropertyId(targetVideoId);
        }
      }

      // 3. Hostel details or agent modal navigation
      const hostelMatch = hash.match(/^#hostel\/([^/?#]+)/);
      const agentMatch = hash.match(/^#agent\/([^/?#]+)/);
      if (hostelMatch) {
        setSelectedPropertyId(hostelMatch[1]);
        if (state?.view) setCurrentView(state.view);
        return;
      } else if (agentMatch) {
        if (state?.propertyId || state?.hostelId) {
          setSelectedPropertyId(state.propertyId || state.hostelId);
        }
        return;
      } else {
        setSelectedPropertyId(null);
      }

      // 4. Normal view navigation
      if (state && state.view) {
        setCurrentView(state.view);
        if (state.view === 'messages') {
          if (state.propertyId) setMessagingTargetPropertyId(state.propertyId);
          if (state.conversationId) setMessagingTargetConversationId(state.conversationId);
        }
      } else if (hash) {
        const cleanHash = hash.replace('#', '').split('?')[0].split('/')[0] as AppView;
        const validViews: AppView[] = [
          'home', 'search', 'saved', 'community', 'student-dashboard', 
          'provider-portal', 'admin-portal', 'messages', 'inspections', 
          'bookings', 'payments', 'move-in', 'history', 'more', 'virtual-tours',
          'login', 'signup', 'forgot-password', 'reset-password'
        ];
        if (validViews.includes(cleanHash)) {
          setCurrentView(cleanHash);
          if (cleanHash === 'messages') {
            const propMatch = hash.match(/[?&]propertyId=([^&]+)/);
            if (propMatch) setMessagingTargetPropertyId(decodeURIComponent(propMatch[1]));
            const convMatch = hash.match(/[?&]conversationId=([^&]+)/);
            if (convMatch) setMessagingTargetConversationId(decodeURIComponent(convMatch[1]));
          }
        } else {
          setCurrentView('home');
        }
      } else {
        setCurrentView('home');
      }
    };

    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [selectedVideoTourProperty, properties, featuredProperties, currentView]);

  const [searchViewMode, setSearchViewMode] = useState<'list' | 'map'>('list');
  const [targetMapAddress, setTargetMapAddress] = useState<string>('');

  // Admin Direct Login State
  const [adminLoginUsername, setAdminLoginUsername] = useState('');
  const [adminLoginPassword, setAdminLoginPassword] = useState('');
  const [adminLoginError, setAdminLoginError] = useState<string | null>(null);
  const [adminLoginLoading, setAdminLoginLoading] = useState(false);

  // Branded 3D Initial Launch Loading Experience
  const [isInitialLoading, setIsInitialLoading] = useState<boolean>(true);
  const [isInitialReady, setIsInitialReady] = useState<boolean>(false);

  // Search & Filter State
  const [filters, setFilters] = useState<SearchFilterState>(initialFilters);
  const [searchLoading, setSearchLoading] = useState<boolean>(false);
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState<boolean>(false);
  const [activeSearchExplanation, setActiveSearchExplanation] = useState<string[]>([]);

  // 4-Hostel Comparison Tool State
  const [comparedPropertyIds, setComparedPropertyIds] = useState<string[]>([]);
  const [comparisonModalOpen, setComparisonModalOpen] = useState<boolean>(false);

  // Modals & Sliders
  const [videoSliderIndex, setVideoSliderIndex] = useState<number>(0);
  const [isVideoSliderHovered, setIsVideoSliderHovered] = useState<boolean>(false);
  const [videoTouchStart, setVideoTouchStart] = useState<number | null>(null);
  const [featuredSliderIndex, setFeaturedSliderIndex] = useState<number>(0);
  const [isFeaturedSliderHovered, setIsFeaturedSliderHovered] = useState<boolean>(false);
  const [featuredTouchStart, setFeaturedTouchStart] = useState<number | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState<boolean>(false);
  const [authModalDefaultRole, setAuthModalDefaultRole] = useState<UserRole>('STUDENT');
  const [authModalInitialMode, setAuthModalInitialMode] = useState<AuthModalMode>('login');
  const [authModalInitialEmail, setAuthModalInitialEmail] = useState<string>('');
  const [authModalInitialResetCode, setAuthModalInitialResetCode] = useState<string>('');
  const [authModalInitialResetToken, setAuthModalInitialResetToken] = useState<string>('');
  const [aiModalOpen, setAiModalOpen] = useState<boolean>(false);
  const [aiPropertyContext, setAiPropertyContext] = useState<Property | null>(null);
  const [studentDashboardTab, setStudentDashboardTab] = useState<'overview' | 'bookings' | 'inspections' | 'shortlist' | 'preferences' | 'search_history' | 'profile_security'>('overview');

  // Revolutionary Features & Tools Modal States
  const [utilityRadarOpen, setUtilityRadarOpen] = useState<boolean>(false);
  const [safeWalkOpen, setSafeWalkOpen] = useState<boolean>(false);
  const [maintenanceOpen, setMaintenanceOpen] = useState<boolean>(false);
  const [splitRentOpen, setSplitRentOpen] = useState<boolean>(false);
  const [safetyEscrowOpen, setSafetyEscrowOpen] = useState<boolean>(false);
  const [womensLivingOpen, setWomensLivingOpen] = useState<boolean>(false);

  const handleOpenAI = (property?: Property | null) => {
    setAiPropertyContext(property || null);
    setAiModalOpen(true);
  };

  // Toasts
  const [toasts, setToasts] = useState<Toast[]>([]);

  const showToast = (message: string, type: 'success' | 'info' | 'error' = 'info') => {
    const id = `toast-${Date.now()}-${Math.random().toString(36).substring(2, 5)}`;
    setToasts(prev => [...prev, { id, message, type }]);
    setTimeout(() => {
      setToasts(prev => prev.filter(t => t.id !== id));
    }, 4000);
  };

  // Centralized, robust navigation handler to open conversation for a property
  const handleOpenConversation = (propId?: string, studentId?: string, propertyData?: Property) => {
    if (!isAuthenticated) {
      showToast('Please sign in or create an account to message the hostel agent.', 'info');
      setAuthModalDefaultRole('STUDENT');
      setAuthModalOpen(true);
      return;
    }

    if (propId && propId.trim()) {
      const cleanPropId = propId.trim();
      setMessagingTargetPropertyId(cleanPropId);
      setMessagingTargetConversationId(null);

      const resolvedProp = propertyData || 
        properties.find(p => p.id === cleanPropId || (p as any).slug === cleanPropId) ||
        featuredProperties.find(p => p.id === cleanPropId || (p as any).slug === cleanPropId) ||
        DEFAULT_PROPERTIES.find(p => p.id === cleanPropId || (p as any).slug === cleanPropId) || null;
      setMessagingTargetProperty(resolvedProp);

      setCurrentView('messages');
      try {
        window.history.pushState({ view: 'messages', propertyId: cleanPropId }, '', `#messages?propertyId=${encodeURIComponent(cleanPropId)}`);
      } catch {}
      window.scrollTo({ top: 0, behavior: 'smooth' });
      setTimeout(() => {
        window.dispatchEvent(new CustomEvent('hostel_ease_open_conversation', { 
          detail: { 
            propertyId: cleanPropId, 
            studentId,
            property: resolvedProp
          } 
        }));
      }, 25);
    } else {
      setMessagingTargetPropertyId(null);
      setMessagingTargetConversationId(null);
      setMessagingTargetProperty(null);
      setCurrentView('messages');
      try {
        window.history.pushState({ view: 'messages' }, '', '#messages');
      } catch {}
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  // Listen for logout event to reset transient navigation and chat target states
  useEffect(() => {
    const handleLogoutClean = () => {
      setMessagingTargetPropertyId(null);
      setMessagingTargetConversationId(null);
      setMessagingTargetProperty(null);
      setSelectedPropertyId(null);
      setBookingTargetProperty(null);
      setInspectionTargetProperty(null);
      setCurrentView('home');
      try {
        window.history.pushState({ view: 'home' }, '', '/');
      } catch {}
    };
    window.addEventListener('hostel_ease_user_logged_out', handleLogoutClean);
    return () => window.removeEventListener('hostel_ease_user_logged_out', handleLogoutClean);
  }, []);

  // Load Areas and Initial Data
  const loadInitialData = () => {
    api.areas.getAll()
      .then(res => setAreas(res.areas || []))
      .catch(err => console.error('Failed to load areas:', err));

    api.properties.getFeatured()
      .then(res => setFeaturedProperties(res.properties || []))
      .catch(err => console.error('Failed to load featured:', err));

    api.properties.getRecent()
      .then(res => setRecentProperties(res.properties || []))
      .catch(err => console.error('Failed to load recent:', err));

    api.properties.search(filters)
      .then(res => {
        setProperties(res.properties || []);
        setPagination(res.pagination || { page: 1, limit: 12, total: res.properties?.length || 0, totalPages: 1 });
      })
      .catch(() => {});
  };

  useEffect(() => {
    // Resilient initial data bootstrap
    Promise.allSettled([
      api.areas.getAll().then(res => setAreas(res.areas || [])),
      api.properties.getFeatured().then(res => setFeaturedProperties(res.properties || [])),
      api.properties.getRecent().then(res => setRecentProperties(res.properties || []))
    ]).finally(() => {
      setIsInitialReady(true);
    });
  }, []);

  // Central function to fetch saved properties from backend
  const fetchSavedProperties = useCallback(async () => {
    if (!isAuthenticated) {
      setSavedProperties([]);
      return;
    }
    setLoadingSaved(true);
    try {
      const res = await api.properties.getSaved();
      const savedList = res.savedProperties || [];
      setSavedProperties(savedList);

      // Keep isSaved flags on loaded property cards in sync
      const savedIds = new Set(savedList.map(p => p.id));
      setProperties(prev => prev.map(p => ({ ...p, isSaved: savedIds.has(p.id) })));
      setFeaturedProperties(prev => prev.map(p => ({ ...p, isSaved: savedIds.has(p.id) })));
      setRecentProperties(prev => prev.map(p => ({ ...p, isSaved: savedIds.has(p.id) })));
    } catch (err) {
      console.error('Failed to load saved properties from backend:', err);
    } finally {
      setLoadingSaved(false);
    }
  }, [isAuthenticated]);

  // Fetch Saved properties whenever auth status or logged-in user changes
  useEffect(() => {
    fetchSavedProperties();
  }, [fetchSavedProperties, user?.id]);

  // Listen to cross-component saved update events (from modals or cards)
  useEffect(() => {
    const handleSavedUpdated = () => {
      fetchSavedProperties();
    };
    window.addEventListener('hostel_ease_saved_updated', handleSavedUpdated);
    return () => window.removeEventListener('hostel_ease_saved_updated', handleSavedUpdated);
  }, [fetchSavedProperties]);

  // Listen to authoritative property availability changes (realtime SSE / cross-device)
  useEffect(() => {
    const handlePropsUpdate = () => {
      loadInitialData();
      fetchSavedProperties();
    };
    window.addEventListener('hostel_ease_properties_updated', handlePropsUpdate);
    return () => window.removeEventListener('hostel_ease_properties_updated', handlePropsUpdate);
  }, [fetchSavedProperties]);

  // Strict role-based route guard: never display another role's portal or error screen
  useEffect(() => {
    if (isAuthenticated && user) {
      const userPortalView = getDefaultPortalViewForUser(user);

      if (['login', 'signup', 'forgot-password'].includes(currentView)) {
        setCurrentView(userPortalView);
        try {
          window.history.replaceState({ view: userPortalView }, '', `#${userPortalView}`);
        } catch {}
        return;
      }

      if (!isPortalViewAuthorizedForRole(currentView, user)) {
        setCurrentView(userPortalView);
        try {
          localStorage.setItem('hostel_ease_current_view', userPortalView);
          window.history.replaceState({ view: userPortalView }, '', `#${userPortalView}`);
        } catch {}
      }
    }
  }, [currentView, isAuthenticated, user]);

  // Clear stale user view & shortlist immediately on logout so next account never inherits previous portal
  useEffect(() => {
    const handleGlobalLogout = () => {
      setSavedProperties([]);
      setCurrentView('home');
      try {
        localStorage.removeItem('hostel_ease_current_view');
        window.history.replaceState({ view: 'home' }, '', '/');
      } catch {}
    };
    window.addEventListener('hostel_ease_user_logged_out', handleGlobalLogout);
    return () => window.removeEventListener('hostel_ease_user_logged_out', handleGlobalLogout);
  }, []);

  // Portal-Specific Recovery Handler ("Try Again" button):
  // 1. Rechecks authentication session without logging out valid users on transient errors
  // 2. Determines the user's actual role
  // 3. Clears stale caches and retries loading the correct portal for that role
  const handlePortalRetry = useCallback(async () => {
    clearApiSessionCaches();
    const verifiedUser = await refreshSession();
    const effectiveUser = verifiedUser || user || safeStorage.getJSON<any | null>('hostel_ease_user', null);
    const targetConfig = getPortalConfigForRole(effectiveUser);

    setPortalRetryNonce(prev => prev + 1);
    if (effectiveUser) {
      setCurrentView(targetConfig.portalView);
      try {
        localStorage.setItem('hostel_ease_current_view', targetConfig.portalView);
        window.history.replaceState({ view: targetConfig.portalView }, '', `#${targetConfig.portalView}`);
      } catch {}
    } else {
      setCurrentView('home');
    }
  }, [refreshSession, user]);

  const effectivePortalUser = user || safeStorage.getJSON<any | null>('hostel_ease_user', null);
  const activePortalConfig = getPortalConfigForRole(effectivePortalUser);
  const portalErrorResetKey = `${currentView}-${effectivePortalUser?.id || 'guest'}-${activePortalConfig.role}-${portalRetryNonce}`;

  // Intelligent Portal Chunk Pre-warming: Preload code-split portal chunks so navigation opens in 0ms
  useEffect(() => {
    if (isAuthenticated) {
      if (isStudent) {
        import('./components/StudentDashboard').catch(() => {});
      } else if (isProvider) {
        import('./components/ProviderPortal').catch(() => {});
      } else if (isAdmin) {
        import('./components/AdminPortal').catch(() => {});
      }
    }
  }, [isAuthenticated, isStudent, isProvider, isAdmin]);

  // Execute Search query when filters change or when search view is open (Instant Stale-While-Revalidate & Debounce)
  useEffect(() => {
    if (currentView !== 'search' && currentView !== 'home' && currentView !== 'virtual-tours') return;

    // Stale-While-Revalidate: Only show skeleton if we have no properties loaded yet
    if (properties.length === 0) {
      setSearchLoading(true);
    }

    const timer = setTimeout(() => {
      api.properties.search(filters)
        .then(res => {
          setProperties(res.properties || []);
          setPagination(res.pagination || { page: 1, limit: 12, total: res.properties?.length || 0, totalPages: 1 });
        })
        .catch(err => {
          console.warn('Search query fallback active:', err);
        })
        .finally(() => setSearchLoading(false));
    }, filters.search ? 250 : 0);

    return () => clearTimeout(timer);
  }, [filters, currentView]);

  // Resolve deep-linked video tour when properties are loaded
  useEffect(() => {
    if (pendingVideoPropertyId) {
      const prop = properties.find(p => p.id === pendingVideoPropertyId) ||
                   featuredProperties.find(p => p.id === pendingVideoPropertyId);
      if (prop) {
        handleOpenVideoTour(prop);
        setPendingVideoPropertyId(null);
      } else if (properties.length > 0) {
        api.properties.getById(pendingVideoPropertyId)
          .then(res => {
            if (res.property) {
              handleOpenVideoTour(res.property);
            }
          })
          .catch(() => {})
          .finally(() => setPendingVideoPropertyId(null));
      }
    }
  }, [pendingVideoPropertyId, properties, featuredProperties]);

  // Video properties for Virtual Campus Inspection 4K rolling carousel (only verified properties with authentic video tours)
  const rollingVideoList = properties.filter(p => 
    p.verificationStatus === 'APPROVED' && (
      p.media?.some(m => m.mediaType === 'VIDEO' || m.category === 'VIDEO_WALKTHROUGH' || String(m.url || '').toLowerCase().includes('.mp4')) || 
      Boolean((p as any).has4KVideo) || 
      Boolean((p as any).videoTourUrl)
    )
  );

  // Auto-roll 4K video walkthrough carousel every 3 minutes smoothly
  useEffect(() => {
    if (isVideoSliderHovered || rollingVideoList.length <= 1) return;
    const interval = setInterval(() => {
      setVideoSliderIndex(prev => (prev + 1) % rollingVideoList.length);
    }, 180000); // 3 minutes (180,000 ms)
    return () => clearInterval(interval);
  }, [isVideoSliderHovered, rollingVideoList.length]);

  // Featured verified hostels list for smart rolling carousel (includes all verified hostels around LAUTECH)
  const featuredRollList = (() => {
    const verifiedHouses = properties.filter(p => p.verificationStatus === 'APPROVED' || p.isFeatured || p.isDemo);
    if (verifiedHouses.length >= 3) return verifiedHouses;
    if (featuredProperties.length > 0) return featuredProperties;
    return properties;
  })();

  // Auto-roll Featured Verified Hostels carousel every 3 minutes smoothly
  useEffect(() => {
    if (isFeaturedSliderHovered || featuredRollList.length <= 1) return;
    const interval = setInterval(() => {
      setFeaturedSliderIndex(prev => (prev + 1) % featuredRollList.length);
    }, 180000); // 3 minutes (180,000 ms)
    return () => clearInterval(interval);
  }, [isFeaturedSliderHovered, featuredRollList.length]);

  // Handle Save / Unsave from cards
  const handleToggleSave = async (propertyId: string, willSave?: boolean) => {
    if (!isAuthenticated) {
      setAuthModalDefaultRole('STUDENT');
      setAuthModalOpen(true);
      showToast('Please log in as a student to save hostels', 'info');
      return;
    }

    const cleanId = String(propertyId || '').trim();
    if (!cleanId) return;

    // Determine target save state if not explicitly provided
    const isCurrentlySaved = savedProperties.some(p => p.id === cleanId || p.slug === cleanId);
    const targetWillSave = typeof willSave === 'boolean' ? willSave : !isCurrentlySaved;

    try {
      if (targetWillSave) {
        const res = await api.properties.saveProperty(cleanId);
        showToast(res.message || 'Hostel saved to your shortlist', 'success');
      } else {
        const res = await api.properties.unsaveProperty(cleanId);
        showToast(res.message || 'Hostel removed from shortlist', 'info');
      }

      // Re-fetch backend single source of truth after DB operation succeeds
      await fetchSavedProperties();
    } catch (err: any) {
      await fetchSavedProperties();
      showToast(err.message || 'Could not update saved hostel', 'error');
      throw err;
    }
  };

  // Handle Comparison Toggle
  const handleToggleCompare = (propertyId: string) => {
    if (comparedPropertyIds.includes(propertyId)) {
      setComparedPropertyIds(prev => prev.filter(id => id !== propertyId));
      showToast('Removed from comparison dock', 'info');
    } else {
      if (comparedPropertyIds.length >= 4) {
        showToast('You can compare a maximum of 4 hostels at a time', 'error');
        return;
      }
      setComparedPropertyIds(prev => [...prev, propertyId]);
      showToast(`Added to comparison (${comparedPropertyIds.length + 1} of 4)`, 'success');
    }
  };

  const handleHeroSearch = (searchTerm: string, areaId: string, roomType: string) => {
    setFilters(prev => ({
      ...prev,
      search: searchTerm,
      areaId,
      roomType,
      page: 1
    }));
    setCurrentView('search');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSelectArea = (areaId: string) => {
    setFilters(prev => ({
      ...prev,
      areaId,
      page: 1
    }));
    setCurrentView('search');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleApplySmartFilters = (interpreted: Partial<SearchFilterState>, explanation: string[]) => {
    setFilters(prev => ({
      ...prev,
      ...interpreted,
      page: 1
    }));
    setActiveSearchExplanation(explanation);
    setCurrentView('search');
    window.scrollTo({ top: 0, behavior: 'smooth' });
    showToast(`Smart search: ${explanation.length} filters applied`, 'success');
  };

  const handleRemoveSingleFilter = (key: keyof SearchFilterState, value?: any) => {
    if (key === 'facilities' && value) {
      setFilters(prev => ({
        ...prev,
        facilities: prev.facilities.filter(f => f !== value),
        page: 1
      }));
    } else {
      setFilters(prev => ({
        ...prev,
        [key]: initialFilters[key],
        page: 1
      }));
    }
  };

  const handleOpenAuth = (
    role: UserRole = 'STUDENT',
    mode: AuthModalMode = 'login',
    initialEmail = '',
    resetCode = '',
    resetToken = ''
  ) => {
    setAuthModalDefaultRole(role);
    setAuthModalInitialMode(mode);
    setAuthModalInitialEmail(initialEmail);
    setAuthModalInitialResetCode(resetCode);
    setAuthModalInitialResetToken(resetToken);
    setAuthModalOpen(true);
  };

  // Automatically handle password reset and email verification query links
  useEffect(() => {
    try {
      const search = new URLSearchParams(window.location.search);
      const action = search.get('action');
      if (action === 'reset-password') {
        const email = search.get('email') || '';
        const token = search.get('token') || '';
        const code = search.get('code') || '';
        setCurrentView('reset-password');
        handleOpenAuth('STUDENT', 'reset_password', email, code, token);
      } else if (action === 'verify-email') {
        const email = search.get('email') || '';
        setCurrentView('login');
        handleOpenAuth('STUDENT', 'login', email);
      }
    } catch {}
  }, []);

  useEffect(() => {
    const handleAuthEvent = (e: any) => {
      const role = e.detail?.role || 'STUDENT';
      const mode = e.detail?.mode || 'login';
      const email = e.detail?.email || '';
      const code = e.detail?.code || '';
      const token = e.detail?.token || '';
      handleOpenAuth(role, mode, email, code, token);
    };
    const handleAiEvent = (e: any) => {
      const prop = e.detail?.property || null;
      handleOpenAI(prop);
    };
    const handleNavigateEvent = (e: any) => {
      if (e.detail) {
        setCurrentView(e.detail);
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    };
    const handleOpenDetailsEvent = (e: any) => {
      if (e.detail) {
        handleOpenPropertyDetails(e.detail);
      }
    };
    const handleLiveTourEvent = (e: any) => {
      if (e.detail?.inspectionId) {
        setActiveLiveTourInspectionId(e.detail.inspectionId);
      }
    };
    const handleOpenConvEvent = (e: any) => {
      const convId = e.detail?.conversationId;
      const propId = e.detail?.propertyId;
      if (convId) {
        setMessagingTargetConversationId(convId);
        setMessagingTargetPropertyId(propId || null);
        setCurrentView('messages');
        window.scrollTo({ top: 0, behavior: 'smooth' });
      } else if (propId) {
        setMessagingTargetPropertyId(propId);
        setMessagingTargetConversationId(null);
        setCurrentView('messages');
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    };
    window.addEventListener('hostel_ease_navigate', handleNavigateEvent);
    window.addEventListener('hostel_ease_open_hostel_details', handleOpenDetailsEvent);
    window.addEventListener('hostel_ease_open_auth', handleAuthEvent);
    window.addEventListener('hostel_ease_open_ai', handleAiEvent);
    window.addEventListener('hostel_ease_open_live_tour', handleLiveTourEvent);
    window.addEventListener('hostel_ease_open_conversation', handleOpenConvEvent);
    return () => {
      window.removeEventListener('hostel_ease_navigate', handleNavigateEvent);
      window.removeEventListener('hostel_ease_open_hostel_details', handleOpenDetailsEvent);
      window.removeEventListener('hostel_ease_open_auth', handleAuthEvent);
      window.removeEventListener('hostel_ease_open_ai', handleAiEvent);
      window.removeEventListener('hostel_ease_open_live_tour', handleLiveTourEvent);
      window.removeEventListener('hostel_ease_open_conversation', handleOpenConvEvent);
    };
  }, []);

  // Real-time Platform-wide authenticated presence heartbeat & connectivity tracker
  useEffect(() => {
    if (!isAuthenticated || !user) return;

    // Send immediate heartbeat on authenticated session start
    api.presence.heartbeat().catch(() => {});

    // Periodic heartbeat every 25 seconds while document is visible
    const heartbeatTimer = setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible' && navigator.onLine) {
        api.presence.heartbeat().catch(() => {});
      }
    }, 25000);

    const handleActive = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible' && navigator.onLine) {
        api.presence.heartbeat().catch(() => {});
      }
    };

    const handleOnline = () => {
      // Re-connected to internet: immediately trigger heartbeat to restore Online status
      api.presence.heartbeat().catch(() => {});
      window.dispatchEvent(new CustomEvent('hostel_ease_refresh_messages'));
    };

    const handleUnload = () => {
      // Tab closed or page navigated away: fire beacon for instant Last Seen timestamp
      api.presence.setOfflineBeacon(user?.id);
    };

    window.addEventListener('visibilitychange', handleActive);
    window.addEventListener('focus', handleActive);
    window.addEventListener('online', handleOnline);
    window.addEventListener('beforeunload', handleUnload);
    window.addEventListener('pagehide', handleUnload);

    return () => {
      clearInterval(heartbeatTimer);
      window.removeEventListener('visibilitychange', handleActive);
      window.removeEventListener('focus', handleActive);
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('beforeunload', handleUnload);
      window.removeEventListener('pagehide', handleUnload);
    };
  }, [isAuthenticated, user?.id]);

  const handleOpenBookingModal = (property: Property) => {
    if (!isAuthenticated) {
      showToast('Please create an account or sign in first to book this hostel.', 'error');
      handleOpenAuth('STUDENT');
      return;
    }
    setBookingTargetProperty(property);
    setBookingModalOpen(true);
  };

  const handleOpenInspectionModal = (property: Property, initialType: InspectionType = 'PHYSICAL', roomId?: string) => {
    if (!isAuthenticated) {
      showToast('Please create an account or sign in first to schedule a hostel inspection.', 'error');
      handleOpenAuth('STUDENT');
      return;
    }
    setInspectionTargetProperty(property);
    setInspectionInitialType(initialType);
    setInspectionInitialRoomId(roomId);
    setStandaloneInspectionModalOpen(true);
  };

  const handleReservePropertyById = async (propertyId: string) => {
    if (!isAuthenticated) {
      showToast('Please create an account or sign in first to book a hostel.', 'error');
      handleOpenAuth('STUDENT');
      return;
    }
    try {
      const prop = properties.find(p => p.id === propertyId) || 
                   featuredProperties.find(p => p.id === propertyId) ||
                   (await api.properties.getById(propertyId)).property;
      if (prop) {
        handleOpenBookingModal(prop);
      }
    } catch (err) {
      showToast('Could not load hostel details for booking', 'error');
    }
  };

  // Count active filters
  const activeFiltersCount = [
    filters.areaId !== 'all',
    filters.minPrice !== '',
    filters.maxPrice !== '',
    filters.maxDistance !== '',
    filters.roomType !== 'all',
    filters.genderPreference !== 'ANY',
    filters.availability !== 'all',
    filters.verifiedOnly,
    filters.facilities.length > 0,
    filters.search !== ''
  ].filter(Boolean).length;

  return (
    <div className="min-h-screen w-full max-w-full overflow-x-clip bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col font-sans antialiased selection:bg-emerald-500 selection:text-white transition-colors duration-200 relative">
      {/* 3D Branded Initial Platform Loading Animation */}
      {isInitialLoading && (
        <HostelEaseBrandedLoader
          isReady={isInitialReady}
          onFinish={() => setIsInitialLoading(false)}
        />
      )}

      {/* Toast Notification Container */}
      <div className="fixed top-4 left-4 right-4 sm:left-auto sm:right-4 z-50 flex flex-col gap-2 max-w-sm w-auto sm:w-full pointer-events-none">
        {toasts.map(toast => (
          <div
            key={toast.id}
            className={`pointer-events-auto p-4 rounded-2xl shadow-xl border flex items-center justify-between gap-3 text-xs font-medium animate-in slide-in-from-top-3 duration-200 ${
              toast.type === 'success' 
                ? 'bg-emerald-900 text-white border-emerald-700' 
                : toast.type === 'error'
                ? 'bg-rose-900 text-white border-rose-700'
                : 'bg-slate-900 text-white border-slate-700'
            }`}
          >
            <div className="flex items-center gap-2">
              {toast.type === 'success' && <CheckCircle2 className="w-4 h-4 text-emerald-400 flex-shrink-0" />}
              {toast.type === 'error' && <AlertCircle className="w-4 h-4 text-rose-400 flex-shrink-0" />}
              {toast.type === 'info' && <Building2 className="w-4 h-4 text-teal-400 flex-shrink-0" />}
              <span>{toast.message}</span>
            </div>
            <button
              onClick={() => setToasts(prev => prev.filter(t => t.id !== toast.id))}
              className="p-1 text-white/70 hover:text-white"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        ))}
      </div>


      {/* Global Real-Time Notification Toast HUD */}
      <NotificationToastHUD />

      {/* Network Resilience Status Banner */}
      <NetworkStatusBanner onRetry={loadInitialData} />

      {/* Main Navbar */}
      <Navbar
        activeView={currentView}
        onNavigate={(view) => {
          setCurrentView(view);
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
        onNavigateToDashboardTab={setStudentDashboardTab}
        onOpenAuth={handleOpenAuth}
        savedCount={savedProperties.length}
        onOpenAI={() => handleOpenAI()}
        onOpenUtilityRadar={() => setUtilityRadarOpen(true)}
        onOpenSafeWalk={() => setSafeWalkOpen(true)}
        onOpenMaintenance={() => setMaintenanceOpen(true)}
        onOpenSplitRent={() => setSplitRentOpen(true)}
        onOpenWomenSection={() => setWomensLivingOpen(true)}
      />

      {/* Content Body Router with Lazy Suspense */}
      <Suspense fallback={<DashboardSkeleton />}>
        <main className="flex-1 pb-28 md:pb-24">
        {/* VIEW 1: HOME PAGE */}
        {currentView === 'home' && (
          <div className="space-y-12">
            {/* Hero Section */}
            <HeroSection
              areas={areas}
              onSearchSubmit={handleHeroSearch}
              onSelectArea={handleSelectArea}
            />

            {/* Popular LAUTECH Accommodation Areas */}
            <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-4">
              <ScrollReveal animation="fade-up" className="flex items-end justify-between">
                <div>
                  <span className="text-[11px] font-extrabold text-emerald-700 dark:text-emerald-400 uppercase tracking-wider">
                    Neighborhood Guide
                  </span>
                  <h2 className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white">
                    Popular Areas Around LAUTECH
                  </h2>
                </div>
                <button
                  onClick={() => setCurrentView('search')}
                  className="text-xs font-bold text-emerald-700 dark:text-emerald-400 hover:text-emerald-800 dark:hover:text-emerald-300 flex items-center gap-1 transition-colors cursor-pointer"
                >
                  View all areas <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </ScrollReveal>

              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
                {areas.map((area, idx) => (
                  <ScrollReveal
                    key={area.id}
                    animation="fade-up"
                    staggerIndex={idx}
                    staggerIntervalMs={55}
                    className="h-full"
                  >
                    <div
                      onClick={() => handleSelectArea(area.id)}
                      className="group bg-white dark:bg-slate-900 p-3.5 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm hover:shadow-md hover:border-emerald-400 dark:hover:border-emerald-500 transition-all cursor-pointer space-y-2 flex flex-col justify-between h-full"
                    >
                      <div>
                        <div className="w-8 h-8 rounded-xl bg-orange-50 dark:bg-orange-950/40 text-[#FD8003] flex items-center justify-center mb-2 group-hover:scale-105 transition-transform border border-orange-200/50 dark:border-orange-900/40">
                          <MapPin className="w-4 h-4 text-[#FD8003]" />
                        </div>
                        <h3 className="font-bold text-xs sm:text-sm text-slate-900 dark:text-slate-100 group-hover:text-emerald-700 dark:group-hover:text-emerald-400 transition-colors">
                          {area.name}
                        </h3>
                        <p className="text-[10px] text-slate-500 dark:text-slate-400 font-medium flex items-center gap-1 mt-0.5">
                          <Route className="w-3 h-3 text-slate-400 shrink-0" />
                          <span>
                            {(() => {
                              const rawMin = area.approxDistanceMinKm ?? area.approx_distance_min_km;
                              const rawMax = area.approxDistanceMaxKm ?? area.approx_distance_max_km;
                              const min = rawMin != null ? Number(Number(rawMin).toFixed(1)) : undefined;
                              const max = rawMax != null ? Number(Number(rawMax).toFixed(1)) : undefined;
                              if (min != null && max != null) {
                                return min === max ? `${min} km to LAUTECH` : `${min}–${max} km to LAUTECH`;
                              }
                              if (min != null) return `${min} km to LAUTECH`;
                              return 'Campus vicinity';
                            })()}
                          </span>
                        </p>
                      </div>
                      <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-[10px]">
                        <span className="font-bold text-emerald-800 dark:text-emerald-400 flex items-center gap-1">
                          <Building2 className="w-3 h-3 shrink-0 text-emerald-600 dark:text-emerald-400" />
                          <span>
                            {(() => {
                              const count = area.propertyCount ?? area.property_count ?? 0;
                              return `${count} ${count === 1 ? 'Hostel' : 'Hostels'}`;
                            })()}
                          </span>
                        </span>
                        <ArrowRight className="w-3 h-3 text-slate-400 group-hover:text-emerald-600 transition-transform group-hover:translate-x-0.5" />
                      </div>
                    </div>
                  </ScrollReveal>
                ))}
              </div>
            </section>

            {/* Revolutionary Campus Innovations Exclusive to Hostel Ease */}
            <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-4">
              <ScrollReveal animation="fade-up" className="flex items-end justify-between">
                <div>
                  <span className="text-[11px] font-extrabold text-amber-600 dark:text-amber-400 uppercase tracking-wider flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-amber-500 fill-amber-400" />
                    <span>Hostel Ease Originals • First in Nigeria</span>
                  </span>
                  <h2 className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white">
                    Campus Innovations & Student Safety Suite
                  </h2>
                </div>
              </ScrollReveal>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                {/* Card 1: SafeWalk™ */}
                <ScrollReveal animation="fade-up" staggerIndex={0} staggerIntervalMs={80} className="h-full">
                  <div 
                    onClick={() => setSafeWalkOpen(true)}
                    className="bg-gradient-to-br from-emerald-500/10 via-white to-emerald-500/5 dark:from-emerald-950/40 dark:via-slate-900 dark:to-slate-900 p-5 rounded-3xl border border-emerald-200/80 dark:border-emerald-900/60 shadow-sm hover:shadow-md hover:border-emerald-400 transition-all cursor-pointer flex flex-col justify-between group h-full"
                  >
                    <div className="space-y-2.5">
                      <div className="w-10 h-10 rounded-2xl bg-emerald-600 text-white flex items-center justify-center font-bold shadow-md shadow-emerald-600/20 group-hover:scale-105 transition-transform">
                        <ShieldCheck className="w-5 h-5" />
                      </div>
                      <div>
                        <div className="flex items-center gap-1.5">
                          <h3 className="font-black text-sm text-slate-900 dark:text-white">SafeWalk™</h3>
                          <span className="px-1.5 py-0.2 rounded bg-emerald-200 dark:bg-emerald-900 text-emerald-900 dark:text-emerald-200 text-[9px] font-black">SOS</span>
                        </div>
                        <p className="text-xs text-slate-600 dark:text-slate-400 mt-1 leading-relaxed">
                          Active student safety companion. Live journey countdown, destination tracking, trusted emergency contacts, and direct 1-tap campus emergency dispatch.
                        </p>
                      </div>
                    </div>
                    <div className="pt-3 border-t border-emerald-100 dark:border-emerald-900/40 flex items-center justify-between text-xs font-bold text-emerald-700 dark:text-emerald-400">
                      <span>Start SafeWalk</span>
                      <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
                    </div>
                  </div>
                </ScrollReveal>

                {/* Card 2: UtilityRadar™ */}
                <ScrollReveal animation="fade-up" staggerIndex={1} staggerIntervalMs={80} className="h-full">
                  <div 
                    onClick={() => setUtilityRadarOpen(true)}
                    className="bg-gradient-to-br from-amber-500/10 via-white to-amber-500/5 dark:from-amber-950/40 dark:via-slate-900 dark:to-slate-900 p-5 rounded-3xl border border-amber-200/80 dark:border-amber-900/60 shadow-sm hover:shadow-md hover:border-amber-400 transition-all cursor-pointer flex flex-col justify-between group h-full"
                  >
                    <div className="space-y-2.5">
                      <div className="w-10 h-10 rounded-2xl bg-amber-500 text-white flex items-center justify-center font-bold shadow-md shadow-amber-500/20 group-hover:scale-105 transition-transform">
                        <Zap className="w-5 h-5 fill-amber-200" />
                      </div>
                      <div>
                        <div className="flex items-center gap-1.5">
                          <h3 className="font-black text-sm text-slate-900 dark:text-white">UtilityRadar™</h3>
                          <span className="px-1.5 py-0.2 rounded bg-amber-200 dark:bg-amber-900 text-amber-900 dark:text-amber-200 text-[9px] font-black">LIVE</span>
                        </div>
                        <p className="text-xs text-slate-600 dark:text-slate-400 mt-1 leading-relaxed">
                          Live community electricity (Power ON, Power OFF, Generator ON) and borehole water reporting across Under G, Adenike, Olubere, College Road & Abaa.
                        </p>
                      </div>
                    </div>
                    <div className="pt-3 border-t border-amber-100 dark:border-amber-900/40 flex items-center justify-between text-xs font-bold text-amber-700 dark:text-amber-400">
                      <span>Open UtilityRadar</span>
                      <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
                    </div>
                  </div>
                </ScrollReveal>

                {/* Card 3: Maintenance & Issue Reporting */}
                <ScrollReveal animation="fade-up" staggerIndex={2} staggerIntervalMs={80} className="h-full">
                  <div 
                    onClick={() => setMaintenanceOpen(true)}
                    className="bg-gradient-to-br from-blue-500/10 via-white to-blue-500/5 dark:from-blue-950/40 dark:via-slate-900 dark:to-slate-900 p-5 rounded-3xl border border-blue-200/80 dark:border-blue-900/60 shadow-sm hover:shadow-md hover:border-blue-400 transition-all cursor-pointer flex flex-col justify-between group h-full"
                  >
                    <div className="space-y-2.5">
                      <div className="w-10 h-10 rounded-2xl bg-blue-600 text-white flex items-center justify-center font-bold shadow-md shadow-blue-600/20 group-hover:scale-105 transition-transform">
                        <Wrench className="w-5 h-5" />
                      </div>
                      <div>
                        <div className="flex items-center gap-1.5">
                          <h3 className="font-black text-sm text-slate-900 dark:text-white">Maintenance & Issue Reporting</h3>
                          <span className="px-1.5 py-0.2 rounded bg-blue-200 dark:bg-blue-900 text-blue-900 dark:text-blue-200 text-[9px] font-black">SUPPORT</span>
                        </div>
                        <p className="text-xs text-slate-600 dark:text-slate-400 mt-1 leading-relaxed">
                          Report hostel repairs (electricity, water, plumbing, doors/locks, custom category) with auto-generated tracking codes and Agent progress updates.
                        </p>
                      </div>
                    </div>
                    <div className="pt-3 border-t border-blue-100 dark:border-blue-900/40 flex items-center justify-between text-xs font-bold text-blue-700 dark:text-blue-400">
                      <span>Report a Problem</span>
                      <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
                    </div>
                  </div>
                </ScrollReveal>

                {/* Card 4: Split Rent */}
                <ScrollReveal animation="fade-up" staggerIndex={3} staggerIntervalMs={80} className="h-full">
                  <div 
                    onClick={() => setSplitRentOpen(true)}
                    className="bg-gradient-to-br from-teal-500/10 via-white to-teal-500/5 dark:from-teal-950/40 dark:via-slate-900 dark:to-slate-900 p-5 rounded-3xl border border-teal-200/80 dark:border-teal-900/60 shadow-sm hover:shadow-md hover:border-teal-400 transition-all cursor-pointer flex flex-col justify-between group h-full"
                  >
                    <div className="space-y-2.5">
                      <div className="w-10 h-10 rounded-2xl bg-teal-600 text-white flex items-center justify-center font-bold shadow-md shadow-teal-600/20 group-hover:scale-105 transition-transform">
                        <Users className="w-5 h-5" />
                      </div>
                      <div>
                        <div className="flex items-center gap-1.5">
                          <h3 className="font-black text-sm text-slate-900 dark:text-white">Split Rent</h3>
                          <span className="px-1.5 py-0.2 rounded bg-teal-200 dark:bg-teal-900 text-teal-900 dark:text-teal-200 text-[9px] font-black">ROOMMATES</span>
                        </div>
                        <p className="text-xs text-slate-600 dark:text-slate-400 mt-1 leading-relaxed">
                          Fair roommate rent & cost splitting supporting 50/50, 60/40, 70/30, and custom ratios with due dates, payment status, and automated reminders.
                        </p>
                      </div>
                    </div>
                    <div className="pt-3 border-t border-teal-100 dark:border-teal-900/40 flex items-center justify-between text-xs font-bold text-teal-700 dark:text-teal-400">
                      <span>Split Rent</span>
                      <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
                    </div>
                  </div>
                </ScrollReveal>
              </div>
            </section>

            {/* Featured Verified Hostels with Smart Auto-Rolling Slider */}
            <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
                <ScrollReveal animation="fade-up">
                  <span className="text-[11px] font-extrabold text-emerald-700 dark:text-emerald-400 uppercase tracking-wider">
                    Audited Listings
                  </span>
                  <h2 className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white">
                    Featured Verified Hostels
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Inspected by the Hostel Ease verification team around LAUTECH campus.
                  </p>
                </ScrollReveal>

                <ScrollReveal animation="fade-in" baseDelayMs={100} className="flex items-center gap-2 flex-wrap sm:flex-nowrap">
                  <button
                    type="button"
                    onClick={() => setFeaturedSliderIndex(prev => (featuredRollList.length > 0 ? (prev > 0 ? prev - 1 : featuredRollList.length - 1) : 0))}
                    className="p-2 rounded-xl bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 shadow-xs transition-colors cursor-pointer"
                    title="Previous Hostels"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>

                  <button
                    type="button"
                    onClick={() => setFeaturedSliderIndex(prev => (featuredRollList.length > 0 ? (prev + 1) % featuredRollList.length : 0))}
                    className="p-2 rounded-xl bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 shadow-xs transition-colors cursor-pointer"
                    title="Next Hostels"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>

                  <button
                    onClick={() => setCurrentView('search')}
                    className="text-xs font-bold text-emerald-700 dark:text-emerald-400 hover:text-emerald-800 dark:hover:text-emerald-300 flex items-center gap-1 transition-colors ml-1 cursor-pointer"
                  >
                    See all hostels <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </ScrollReveal>
              </div>

              {/* Rolling Carousel Container with Hover-Pause & Mobile Touch Swipe */}
              <div 
                onMouseEnter={() => setIsFeaturedSliderHovered(true)}
                onMouseLeave={() => setIsFeaturedSliderHovered(false)}
                onTouchStart={(e) => setFeaturedTouchStart(e.targetTouches[0].clientX)}
                onTouchEnd={(e) => {
                  if (featuredTouchStart === null) return;
                  const touchEnd = e.changedTouches[0].clientX;
                  const diff = featuredTouchStart - touchEnd;
                  if (diff > 40) {
                    setFeaturedSliderIndex(prev => (featuredRollList.length > 0 ? (prev + 1) % featuredRollList.length : 0));
                  } else if (diff < -40) {
                    setFeaturedSliderIndex(prev => (featuredRollList.length > 0 ? (prev > 0 ? prev - 1 : featuredRollList.length - 1) : 0));
                  }
                  setFeaturedTouchStart(null);
                }}
                className="space-y-4"
              >
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
                  {featuredRollList.length > 0 ? (
                    [0, 1, 2].map((offset) => {
                      const idx = (featuredSliderIndex + offset) % featuredRollList.length;
                      const property = featuredRollList[idx];
                      if (!property) return null;

                      return (
                        <ScrollReveal
                          key={`featured-roll-${property.id}-${offset}`}
                          animation="fade-up"
                          staggerIndex={offset}
                          staggerIntervalMs={90}
                        >
                          <HostelCard
                            property={property}
                            onViewDetails={(p) => handleOpenPropertyDetails(p.id)}
                            onToggleSave={handleToggleSave}
                            onToggleCompare={handleToggleCompare}
                            onOpenConversation={handleOpenConversation}
                            onOpenBookingModal={(prop) => handleOpenBookingModal(prop)}
                            onOpenInspectionModal={(prop) => handleOpenInspectionModal(prop)}
                            onOpenVideoTour={(prop) => handleOpenVideoTour(prop)}
                            isCompared={comparedPropertyIds.includes(property.id)}
                          />
                        </ScrollReveal>
                      );
                    })
                  ) : (
                    <div className="col-span-full py-8 text-center text-slate-400">
                      <div className="w-7 h-7 border-2 border-emerald-600 border-t-transparent rounded-full animate-spin mx-auto mb-2" />
                      <p className="text-xs font-bold">Discovering verified LAUTECH hostels...</p>
                    </div>
                  )}
                </div>

                {/* Bottom Windowed Pagination Indicator */}
                <div className="pt-2">
                  <PremiumCarouselPagination
                    totalItems={featuredRollList.length}
                    currentIndex={featuredSliderIndex}
                    onSelectIndex={(idx) => setFeaturedSliderIndex(idx)}
                    maxVisible={5}
                    variant="emerald"
                    itemLabelPrefix="Jump to hostel"
                  />
                </div>
              </div>
            </section>

            {/* 🎥 Verified Hostel Video Walkthroughs Spotlight Section with Smart Rolling Slider */}
            <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
                <ScrollReveal animation="fade-up">
                  <span className="text-[11px] font-extrabold text-teal-700 dark:text-teal-400 uppercase tracking-wider flex items-center gap-1.5">
                    <Video className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 animate-pulse" />
                    <span>Virtual Campus Inspection</span>
                  </span>
                  <h2 className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white">
                    4K Verified Video Walkthroughs
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Recorded on-site by our inspection team around Under-G, Adenike & Stadium Road. Watch uncut room walkthroughs before booking!
                  </p>
                </ScrollReveal>

                {/* Slider Navigation */}
                <ScrollReveal animation="fade-in" baseDelayMs={100} className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setCurrentView('virtual-tours');
                      window.scrollTo({ top: 0, behavior: 'smooth' });
                    }}
                    className="text-xs font-bold text-emerald-400 hover:text-emerald-300 flex items-center gap-1 transition-colors cursor-pointer mr-2"
                  >
                    View all 4K tours <ArrowRight className="w-3.5 h-3.5" />
                  </button>

                  <button
                    type="button"
                    onClick={() => setVideoSliderIndex(prev => (rollingVideoList.length > 0 ? (prev > 0 ? prev - 1 : rollingVideoList.length - 1) : 0))}
                    className="p-2 rounded-xl bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 shadow-xs transition-colors cursor-pointer"
                    title="Previous Video"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>

                  <button
                    type="button"
                    onClick={() => setVideoSliderIndex(prev => (rollingVideoList.length > 0 ? (prev + 1) % rollingVideoList.length : 0))}
                    className="p-2 rounded-xl bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 shadow-xs transition-colors cursor-pointer"
                    title="Next Video"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </ScrollReveal>
              </div>

              {/* Rolling Carousel Container with Hover-Pause & Mobile Touch Swipe */}
              <div 
                onMouseEnter={() => setIsVideoSliderHovered(true)}
                onMouseLeave={() => setIsVideoSliderHovered(false)}
                onTouchStart={(e) => setVideoTouchStart(e.targetTouches[0].clientX)}
                onTouchEnd={(e) => {
                  if (videoTouchStart === null) return;
                  const touchEnd = e.changedTouches[0].clientX;
                  const diff = videoTouchStart - touchEnd;
                  if (diff > 40) {
                    setVideoSliderIndex(prev => (rollingVideoList.length > 0 ? (prev + 1) % rollingVideoList.length : 0));
                  } else if (diff < -40) {
                    setVideoSliderIndex(prev => (rollingVideoList.length > 0 ? (prev > 0 ? prev - 1 : rollingVideoList.length - 1) : 0));
                  }
                  setVideoTouchStart(null);
                }}
                className="space-y-4"
              >
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
                  {rollingVideoList.length > 0 ? (
                    [0, 1, 2].slice(0, Math.min(3, rollingVideoList.length)).map((offset) => {
                      const idx = (videoSliderIndex + offset) % rollingVideoList.length;
                      const property = rollingVideoList[idx];
                      if (!property) return null;

                      const durationText = offset === 0 ? '1:45' : offset === 1 ? '2:10' : '1:30';

                      return (
                        <ScrollReveal
                          key={`vid-roll-${property.id}-${offset}`}
                          animation="fade-up"
                          staggerIndex={offset}
                          staggerIntervalMs={100}
                        >
                          <div
                            onClick={() => handleOpenVideoTour(property)}
                            className="group relative bg-slate-900 rounded-3xl overflow-hidden shadow-lg border border-slate-800 hover:border-emerald-500/50 hover:shadow-2xl transition-all duration-300 cursor-pointer flex flex-col hover:-translate-y-1.5"
                          >
                          {/* Video Thumbnail with Hover Zoom */}
                          <div className="relative aspect-video overflow-hidden">
                            <img
                              src={property.coverImage}
                              alt={property.title}
                              className="w-full h-full object-cover group-hover:scale-110 transition-transform duration-700 ease-out brightness-90 group-hover:brightness-100"
                            />
                            <div className="absolute inset-0 bg-gradient-to-t from-slate-950 via-slate-950/40 to-transparent" />

                            {/* Center Glowing Play Button with Ripple */}
                            <div className="absolute inset-0 flex items-center justify-center">
                              <div className="relative">
                                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-40"></span>
                                <div className="w-14 h-14 rounded-full bg-emerald-600/90 group-hover:bg-emerald-500 text-white flex items-center justify-center shadow-xl backdrop-blur-sm transition-transform group-hover:scale-110">
                                  <Play className="w-6 h-6 fill-current ml-0.5" />
                                </div>
                              </div>
                            </div>

                            {/* Video Duration & Badge */}
                            <div className="absolute top-3 left-3 flex items-center gap-1.5">
                              <span className="px-2.5 py-0.5 rounded-full text-[10px] font-extrabold bg-emerald-600/90 text-white shadow flex items-center gap-1">
                                <ShieldCheck className="w-3 h-3" />
                                4K Verified Tour
                              </span>
                            </div>

                            <div className="absolute top-3 right-3">
                              <span className="px-2 py-0.5 rounded-md text-[10px] font-mono font-bold bg-slate-950/80 text-white backdrop-blur shadow">
                                {durationText} min
                              </span>
                            </div>

                            <div className="absolute bottom-3 left-3 right-3 flex items-center justify-between text-white">
                              <span className="text-[11px] font-bold truncate flex items-center gap-1">
                                <MapPin className="w-3 h-3 text-emerald-400" />
                                {property.area?.name || (property as any).areaName || 'LAUTECH Area'}
                              </span>
                              <span className="text-xs font-black text-emerald-400">
                                {formatNaira(property.priceSummary?.rentAmount)}/yr
                              </span>
                            </div>
                          </div>

                          {/* Card Footer */}
                          <div className="p-4 bg-slate-900 flex items-center justify-between gap-2 border-t border-slate-800">
                            <div className="min-w-0">
                              <h4 className="font-bold text-xs text-white truncate group-hover:text-emerald-400 transition-colors">
                                {property.title}
                              </h4>
                              <p className="text-[10px] text-slate-400 truncate flex items-center gap-1 mt-0.5">
                                <Clock className="w-3 h-3 text-emerald-400 flex-shrink-0" />
                                <span>{calculateHostelTravelTime(property.distanceFromCampusKm).primaryText}</span>
                              </p>
                            </div>

                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleOpenVideoTour(property);
                              }}
                              className="px-3 py-1.5 bg-emerald-600/80 group-hover:bg-emerald-600 text-white text-[11px] font-extrabold rounded-xl transition-all shadow-sm flex items-center gap-1 flex-shrink-0 cursor-pointer"
                            >
                              <Play className="w-3 h-3 fill-current" />
                              <span>Play 4K</span>
                            </button>
                          </div>
                        </div>
                      </ScrollReveal>
                    );
                  })) : (
                    <div className="col-span-full py-12 px-6 rounded-3xl bg-slate-900 border border-slate-800 text-center space-y-3">
                      <div className="w-12 h-12 rounded-2xl bg-slate-800 flex items-center justify-center mx-auto text-emerald-400">
                        <Video className="w-6 h-6" />
                      </div>
                      <h4 className="text-sm font-bold text-white">4K Campus Video Walkthroughs</h4>
                      <p className="text-xs text-slate-400 max-w-md mx-auto">
                        New on-site 4K video inspection walkthroughs are currently being processed by our physical inspection team.
                      </p>
                    </div>
                  )}
                </div>

                {/* Bottom Slide Windowed Pagination Indicator */}
                <div className="pt-2">
                  <PremiumCarouselPagination
                    totalItems={rollingVideoList.length}
                    currentIndex={videoSliderIndex}
                    onSelectIndex={(idx) => setVideoSliderIndex(idx)}
                    maxVisible={5}
                    variant="emerald"
                    itemLabelPrefix="Jump to video"
                  />
                </div>
              </div>
            </section>

            {/* Anti-Scam Call to Action Banner */}
            <ScrollReveal animation="fade-up" className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pb-8">
              <div className="bg-gradient-to-br from-slate-900 via-slate-800 to-emerald-950 rounded-3xl p-8 sm:p-12 text-white shadow-2xl flex flex-col md:flex-row items-center justify-between gap-6 border border-white/10">
                <div className="space-y-2 max-w-xl text-center md:text-left">
                  <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-400 text-slate-950 uppercase tracking-wide">
                    LAUTECH Student Safety Guarantee
                  </span>
                  <h2 className="text-2xl sm:text-3xl font-black">
                    Never Pay Before Inspecting
                  </h2>
                  <p className="text-xs sm:text-sm text-slate-300">
                    Hostel Ease protects students against fraud. Always verify the lodge condition and confirm with the verified agent.
                  </p>
                </div>

                <button
                  onClick={() => {
                    setCurrentView('search');
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                  className="px-8 py-4 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-sm rounded-2xl shadow-xl transition-all flex items-center gap-2 whitespace-nowrap cursor-pointer"
                >
                  <span>FIND YOUR HOSTEL NOW</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </ScrollReveal>
          </div>
        )}

        {/* VIEW 2: SEARCH, MAP & FILTER RESULTS */}
        {currentView === 'search' && (
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
            {/* Top Smart Search & Mode Switcher Header */}
            <div className="space-y-3">
              <SmartSearchBar
                value={filters.search}
                onChange={(val) => setFilters({ ...filters, search: val, page: 1 })}
                onSearch={(q) => setFilters({ ...filters, search: q, page: 1 })}
                onApplyParsedFilters={handleApplySmartFilters}
                isAuthenticated={isAuthenticated}
                activeExplanation={activeSearchExplanation}
                onClearExplanation={() => {
                  setActiveSearchExplanation([]);
                  setFilters(initialFilters);
                }}
              />

              {/* View Mode (List vs Interactive Map) & Sorting Controls */}
              <div className="bg-white dark:bg-slate-900 rounded-2xl p-3.5 border border-slate-200 dark:border-slate-800 shadow-sm flex flex-col sm:flex-row items-center justify-between gap-3">
                {/* List vs Map Switcher */}
                <div className="flex items-center gap-1.5 p-1 bg-slate-100 dark:bg-slate-800 rounded-2xl w-full sm:w-auto">
                  <button
                    onClick={() => setSearchViewMode('list')}
                    className={`flex-1 sm:flex-initial px-4 py-2 rounded-xl text-xs font-black transition-all flex items-center justify-center gap-1.5 ${
                      searchViewMode === 'list'
                        ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-sm'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    <List className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                    List View
                  </button>

                  <button
                    onClick={() => setSearchViewMode('map')}
                    className={`flex-1 sm:flex-initial px-4 py-2 rounded-xl text-xs font-black transition-all flex items-center justify-center gap-1.5 ${
                      searchViewMode === 'map'
                        ? 'bg-emerald-600 text-white shadow-sm'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    <MapIcon className="w-4 h-4" />
                    Interactive Map
                  </button>
                </div>

                {/* Mobile Filter Toggle & Sort Select */}
                <div className="flex items-center justify-between w-full sm:w-auto gap-2 text-xs">
                  <button
                    onClick={() => setMobileFiltersOpen(true)}
                    className="lg:hidden px-3.5 py-2 bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 font-bold rounded-xl flex items-center gap-1.5 shadow-sm"
                  >
                    <SlidersHorizontal className="w-3.5 h-3.5" />
                    Filters {activeFiltersCount > 0 && `(${activeFiltersCount})`}
                  </button>

                  <div className="flex items-center gap-1.5">
                    <span className="text-slate-500 dark:text-slate-400 font-bold hidden sm:inline">Sort:</span>
                    <select
                      value={filters.sortBy}
                      onChange={(e) => setFilters({ ...filters, sortBy: e.target.value, page: 1 })}
                      className="bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-xs font-bold text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500 cursor-pointer"
                    >
                      <option value="recommended">Recommended (Verified & Closest)</option>
                      <option value="price_asc">Lowest Price (Budget Friendly)</option>
                      <option value="price_desc">Highest Price</option>
                      <option value="distance_asc">Closest to LAUTECH</option>
                      <option value="newest">Recently Added</option>
                    </select>
                  </div>
                </div>
              </div>

              {/* Active Filter Chips Bar */}
              <ActiveFilterChips
                filters={filters}
                areas={areas}
                onRemoveFilter={handleRemoveSingleFilter}
                onClearAll={() => {
                  setFilters(initialFilters);
                  setActiveSearchExplanation([]);
                }}
                totalCount={properties.length}
              />
            </div>

            {/* Render MAP VIEW or LIST VIEW */}
            {searchViewMode === 'map' ? (
              <div className="space-y-4">
                <CampusMapExplorer
                  filters={filters}
                  areas={areas}
                  onSelectProperty={(id) => handleOpenPropertyDetails(id)}
                  onToggleCompare={handleToggleCompare}
                  onOpenConversation={handleOpenConversation}
                  comparedIds={comparedPropertyIds}
                  onShowToast={showToast}
                  targetAddress={targetMapAddress}
                />
              </div>
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-4 gap-6 items-start">
                {/* Left Column: Filters Sidebar */}
                <div className="lg:col-span-1">
                  <HostelSearchFilters
                    filters={filters}
                    areas={areas}
                    onChange={setFilters}
                    onReset={() => {
                      setFilters(initialFilters);
                      setActiveSearchExplanation([]);
                    }}
                    isMobileOpen={mobileFiltersOpen}
                    onCloseMobile={() => setMobileFiltersOpen(false)}
                    totalResultsCount={properties.length}
                    onOpenAI={() => handleOpenAI()}
                  />
                </div>

                {/* Right Column: Search Results Grid */}
                <div className="lg:col-span-3 space-y-4">
                  {searchLoading ? (
                    <div className="space-y-4">
                      <div className="flex items-center gap-2 text-xs text-slate-500 font-bold px-1">
                        <div className="w-4 h-4 border-2 border-emerald-600 border-t-transparent rounded-full animate-spin" />
                        <span>Finding matching verified hostels in Ogbomoso...</span>
                      </div>
                      <HostelListSkeleton count={6} />
                    </div>
                  ) : properties.length === 0 ? (
                    <div className="bg-white border border-slate-200 rounded-3xl p-8 sm:p-12 text-center space-y-4 shadow-sm">
                      <div className="w-14 h-14 bg-emerald-50 text-emerald-600 rounded-2xl flex items-center justify-center mx-auto">
                        <Search className="w-7 h-7" />
                      </div>
                      <div className="space-y-1">
                        <h3 className="text-lg font-black text-slate-900">No Hostels Match All Your Filters</h3>
                        <p className="text-xs sm:text-sm text-slate-500 max-w-md mx-auto">
                          We couldn't find any accommodation matching all active search conditions. Try adjusting a filter below:
                        </p>
                      </div>

                      {/* Search Filter Quick Fix Action Buttons */}
                      <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
                        {filters.maxPrice && (
                          <button
                            onClick={() => setFilters({ ...filters, maxPrice: 250000 })}
                            className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold rounded-xl"
                          >
                            Expand Budget to ₦250k
                          </button>
                        )}
                        {filters.maxDistance && (
                          <button
                            onClick={() => setFilters({ ...filters, maxDistance: 2.5 })}
                            className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold rounded-xl"
                          >
                            Increase Distance to 2.5km
                          </button>
                        )}
                        {filters.facilities.length > 0 && (
                          <button
                            onClick={() => setFilters({ ...filters, facilities: [] })}
                            className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold rounded-xl"
                          >
                            Clear Facility Filters
                          </button>
                        )}
                        <button
                          onClick={() => {
                            setFilters(initialFilters);
                            setActiveSearchExplanation([]);
                          }}
                          className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-xl shadow"
                        >
                          View All Hostels ({areas.length} Areas)
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
                      {properties.map((property, idx) => (
                        <ScrollReveal
                          key={property.id}
                          animation="fade-up"
                          staggerIndex={idx % 6}
                          staggerIntervalMs={60}
                        >
                          <HostelCard
                            property={property}
                            onViewDetails={(p) => handleOpenPropertyDetails(p.id)}
                            onToggleSave={handleToggleSave}
                            onToggleCompare={handleToggleCompare}
                            onOpenConversation={handleOpenConversation}
                            onOpenBookingModal={(prop) => handleOpenBookingModal(prop)}
                            onOpenInspectionModal={(prop) => handleOpenInspectionModal(prop)}
                            onOpenVideoTour={(prop) => handleOpenVideoTour(prop)}
                            isCompared={comparedPropertyIds.includes(property.id)}
                          />
                        </ScrollReveal>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        {/* VIEW: 4K VIRTUAL TOURS GALLERY */}
        {currentView === 'virtual-tours' && (
          <VirtualToursView
            properties={properties}
            areas={areas}
            onOpenVideoTour={(prop) => handleOpenVideoTour(prop)}
            onViewDetails={(prop) => handleOpenPropertyDetails(prop.id)}
            onOpenBookingModal={(prop) => handleOpenBookingModal(prop)}
            onOpenInspectionModal={(prop) => handleOpenInspectionModal(prop)}
            onNavigateHome={() => {
              setCurrentView('home');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
          />
        )}

        {/* VIEW 3: SAVED HOSTELS */}
        {currentView === 'saved' && (
          <ErrorBoundary
            isolated
            title="Saved Hostels"
            message="Unable to load your saved hostels right now. Please try again."
            onReturnHome={() => setCurrentView('home')}
          >
            <SavedHostelsView
              onViewDetails={(p) => handleOpenPropertyDetails(p.id)}
              onNavigateToSearch={() => {
                setCurrentView('search');
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              onToggleCompare={handleToggleCompare}
              comparedIds={comparedPropertyIds}
              onShowToast={showToast}
              savedHostels={savedProperties}
              loading={loadingSaved}
              onRefreshSaved={fetchSavedProperties}
              onUnsave={(propertyId) => handleToggleSave(propertyId, false)}
            />
          </ErrorBoundary>
        )}

        {/* VIEW: COMMUNITY & ROOMMATES (Phase 14) */}
        {currentView === 'community' && (
          <ErrorBoundary
            isolated
            title="Community Hub"
            message="Unable to load the student community right now. Please try again."
            onReturnHome={() => setCurrentView('home')}
          >
            <CommunityHub
              isAuthenticated={isAuthenticated}
              onShowToast={showToast}
              onOpenAuthModal={() => setAuthModalOpen(true)}
            />
          </ErrorBoundary>
        )}

        {/* VIEW 4: STUDENT INSPECTION CENTER (Phase 4) */}
        {currentView === 'inspections' && (
          <ErrorBoundary
            isolated
            title="Scheduled Inspections"
            message="Unable to load your inspection appointments right now. Please try again."
            onReturnHome={() => setCurrentView('home')}
          >
            <StudentInspectionCenter
              onOpenConversation={handleOpenConversation}
              onNavigateToSearch={() => {
                setCurrentView('search');
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              onReserveHostel={(propId) => handleReservePropertyById(propId)}
              onShowToast={showToast}
            />
          </ErrorBoundary>
        )}

        {/* VIEW 5: IN-APP MESSAGING CENTER (Phase 4) */}
        {currentView === 'messages' && (
          <ErrorBoundary
            isolated
            title="Messages"
            message="Unable to load your messages right now. Please try again."
            onReturnHome={() => setCurrentView('home')}
          >
            <MessagingCenter
              initialPropertyId={messagingTargetPropertyId}
              initialConversationId={messagingTargetConversationId}
              initialProperty={messagingTargetProperty}
              onSelectProperty={(id) => handleOpenPropertyDetails(id)}
              onRequestInspection={(id) => {
                handleOpenPropertyDetails(id);
              }}
              onShowToast={showToast}
              onViewOnMap={(address) => {
                setCurrentView('search');
                setSearchViewMode('map');
                setTargetMapAddress(address);
                setTimeout(() => {
                  const mapEl = document.querySelector('input[placeholder*="Search house address"]');
                  mapEl?.scrollIntoView({ behavior: 'smooth' });
                }, 150);
              }}
            />
          </ErrorBoundary>
        )}

        {/* VIEW: BOOKINGS & RESERVATIONS (Phase 5) */}
        {currentView === 'bookings' && (
          isProvider ? (
            <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
              <div className="bg-gradient-to-r from-slate-900 via-slate-800 to-emerald-950 text-white rounded-3xl p-6 sm:p-8 shadow-xl flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black bg-emerald-500/20 text-emerald-300 uppercase tracking-wider border border-emerald-500/30">
                      Hostel Ease Phase 5
                    </span>
                  </div>
                  <h1 className="text-xl sm:text-2xl font-black flex items-center gap-2">
                    <Receipt className="w-6 h-6 text-emerald-400" />
                    Hostel Space Reservations
                  </h1>
                  <p className="text-xs sm:text-sm text-slate-300 max-w-xl">
                    Manage incoming student room & bedspace reservation requests with 1-click confirmation.
                  </p>
                </div>
              </div>
              <ProviderBookingDashboard
                onOpenConversation={handleOpenConversation}
                onShowToast={showToast}
              />
            </div>
          ) : (
            <StudentBookingDashboard
              onSelectProperty={(id) => handleOpenPropertyDetails(id)}
              onOpenConversation={handleOpenConversation}
              onBrowseHostels={() => {
                setCurrentView('search');
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              onNavigateToMoveIn={() => {
                setCurrentView('move-in');
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              onShowToast={showToast}
            />
          )
        )}

        {/* VIEW 6: STUDENT DASHBOARD */}
        {currentView === 'student-dashboard' && (
          isProvider ? (
            <div className="max-w-md mx-auto my-20 p-8 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl shadow-xl text-center space-y-4">
              <div className="w-16 h-16 rounded-2xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 flex items-center justify-center mx-auto border border-emerald-200 dark:border-emerald-800 shadow-inner">
                <Building2 className="w-8 h-8" />
              </div>
              <h2 className="text-xl font-black text-slate-900 dark:text-white">Agent Account Detected</h2>
              <p className="text-xs text-slate-600 dark:text-slate-300">
                You are logged in as an Agent. Please visit your Agent Portal to manage your hostels, bookings, and inspections.
              </p>
              <button
                onClick={() => {
                  setCurrentView('provider-portal');
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                className="w-full py-3 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs rounded-xl shadow transition-colors"
              >
                Go to Agent Portal
              </button>
            </div>
          ) : isAdmin ? (
            <div className="max-w-md mx-auto my-20 p-8 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl shadow-xl text-center space-y-4">
              <div className="w-16 h-16 rounded-2xl bg-purple-50 dark:bg-purple-950/60 text-purple-600 dark:text-purple-400 flex items-center justify-center mx-auto border border-purple-200 dark:border-purple-800 shadow-inner">
                <ShieldCheck className="w-8 h-8" />
              </div>
              <h2 className="text-xl font-black text-slate-900 dark:text-white">Admin Account Detected</h2>
              <p className="text-xs text-slate-600 dark:text-slate-300">
                You are logged in as an Administrator. Redirecting you to the Admin Command Portal.
              </p>
              <button
                onClick={() => {
                  setCurrentView('admin-portal');
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                className="w-full py-3 bg-purple-600 hover:bg-purple-700 text-white font-bold text-xs rounded-xl shadow transition-colors"
              >
                Go to Admin Command Portal
              </button>
            </div>
          ) : isLoading && !user ? (
            <div className="flex-1 flex flex-col items-center justify-center min-h-[50vh] p-8">
              <HostelEaseBrandedLoader />
              <p className="mt-4 text-xs font-bold text-slate-500 tracking-wider uppercase animate-pulse">Loading student dashboard...</p>
            </div>
          ) : !isAuthenticated && !isLoading ? (
            <div className="max-w-md mx-auto my-20 p-8 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl shadow-xl text-center space-y-4">
              <div className="w-16 h-16 rounded-2xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 flex items-center justify-center mx-auto border border-emerald-200 dark:border-emerald-800 shadow-inner">
                <ShieldCheck className="w-8 h-8" />
              </div>
              <h2 className="text-xl font-black text-slate-900 dark:text-white">Authentication Required</h2>
              <p className="text-xs text-slate-600 dark:text-slate-300">
                Please log in to your student account to view your dashboard, bookings, and inspection schedules.
              </p>
              <button
                onClick={() => handleOpenAuth('STUDENT', 'login')}
                className="w-full py-3 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs rounded-xl shadow transition-colors cursor-pointer"
              >
                Log In to Student Account
              </button>
            </div>
          ) : (
            <ErrorBoundary
              key={`student-portal-eb-${portalErrorResetKey}`}
              resetKey={portalErrorResetKey}
              isolated
              portalRole={activePortalConfig.role}
              title={activePortalConfig.title}
              message={activePortalConfig.errorMessage}
              retryLabel={activePortalConfig.retryLabel}
              onRetry={handlePortalRetry}
              onReturnHome={() => setCurrentView('home')}
            >
              <Suspense
                fallback={
                  <div className="flex-1 flex flex-col items-center justify-center min-h-[50vh] p-8">
                    <HostelEaseBrandedLoader />
                    <p className="mt-4 text-xs font-bold text-slate-500 tracking-wider uppercase animate-pulse">{activePortalConfig.loadingLabel}</p>
                  </div>
                }
              >
                <StudentDashboard
                  key={`student-dashboard-${user?.id || 'anon'}-${portalRetryNonce}`}
                  retryKey={portalRetryNonce}
                  areas={areas}
                  initialTab={studentDashboardTab}
                  onNavigateToSearch={() => {
                    setCurrentView('search');
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                  onNavigateToSaved={() => {
                    setCurrentView('saved');
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                  onNavigateToInspections={() => {
                    setCurrentView('inspections');
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                  onNavigateToBookings={() => {
                    setCurrentView('bookings');
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                  onNavigateToPayments={() => {
                    setCurrentView('payments');
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                  onNavigateToMoveIn={() => {
                    setCurrentView('move-in');
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                  onNavigateToHistory={() => {
                    setCurrentView('history');
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                  onNavigateToMessages={() => {
                    setCurrentView('messages');
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                  onNavigateToCommunity={() => {
                    setCurrentView('community');
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                  onOpenConversation={handleOpenConversation}
                  onSelectProperty={(id) => handleOpenPropertyDetails(id)}
                  onApplyPreferencesToSearch={(prefs) => {
                    setFilters(prev => ({
                      ...prev,
                      minPrice: prefs.minBudget ? Number(prefs.minBudget) : prev.minPrice,
                      maxPrice: prefs.maxBudget ? Number(prefs.maxBudget) : prev.maxPrice,
                      maxDistance: prefs.maxDistanceKm ? Number(prefs.maxDistanceKm) : prev.maxDistance,
                      roomType: (prefs.preferredRoomTypes && prefs.preferredRoomTypes.length > 0) ? prefs.preferredRoomTypes[0] : 'all',
                      genderPreference: prefs.genderPreference || 'ANY',
                      facilities: (prefs.preferredFacilities && prefs.preferredFacilities.length > 0) ? prefs.preferredFacilities : prev.facilities,
                      areaId: (prefs.preferredAreas && prefs.preferredAreas.length > 0) ? prefs.preferredAreas[0] : 'all'
                    }));
                    setCurrentView('search');
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                    showToast('Applied your saved accommodation preferences to search filters!', 'success');
                  }}
                  onShowToast={showToast}
                  onOpenAI={handleOpenAI}
                  onOpenUtilityRadar={() => setUtilityRadarOpen(true)}
                  onOpenSafeWalk={() => setSafeWalkOpen(true)}
                  onOpenMaintenance={() => setMaintenanceOpen(true)}
                  onOpenSplitRent={() => setSplitRentOpen(true)}
                  onOpenWomenSection={() => setWomensLivingOpen(true)}
                />
              </Suspense>
            </ErrorBoundary>
          )
        )}

        {/* VIEW: STUDENT PAYMENTS & RECEIPTS (Phase 6) */}
        {currentView === 'payments' && (
          <ErrorBoundary
            isolated
            title="Payments & Receipts"
            message="Unable to load your payment history right now. Please try again."
            onReturnHome={() => setCurrentView('home')}
          >
            <StudentPaymentHistory
              onNavigateToBookings={() => {
                setCurrentView('bookings');
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              onShowToast={showToast}
            />
          </ErrorBoundary>
        )}

        {/* VIEW 7: PROVIDER / AGENT PORTAL */}
        {currentView === 'provider-portal' && (
          isProvider ? (
            <ErrorBoundary
              key={`agent-portal-eb-${portalErrorResetKey}`}
              resetKey={portalErrorResetKey}
              isolated
              portalRole={activePortalConfig.role}
              title={activePortalConfig.title}
              message={activePortalConfig.errorMessage}
              retryLabel={activePortalConfig.retryLabel}
              onRetry={handlePortalRetry}
              onReturnHome={() => setCurrentView('home')}
            >
              <Suspense
                fallback={
                  <div className="flex-1 flex flex-col items-center justify-center min-h-[50vh] p-8">
                    <HostelEaseBrandedLoader />
                    <p className="mt-4 text-xs font-bold text-slate-500 tracking-wider uppercase animate-pulse">{activePortalConfig.loadingLabel}</p>
                  </div>
                }
              >
                <ProviderPortal
                  key={`provider-portal-${user?.id || 'anon'}-${portalRetryNonce}`}
                  retryKey={portalRetryNonce}
                  areas={areas}
                  onOpenConversation={handleOpenConversation}
                  onShowToast={showToast}
                />
              </Suspense>
            </ErrorBoundary>
          ) : isLoading ? (
            <div className="flex-1 flex flex-col items-center justify-center min-h-[50vh] p-8">
              <HostelEaseBrandedLoader />
              <p className="mt-4 text-xs font-bold text-slate-500 tracking-wider uppercase animate-pulse">Verifying agent session...</p>
            </div>
          ) : (
            <div className="max-w-md mx-auto my-20 p-8 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl shadow-xl text-center space-y-4">
              <div className="w-16 h-16 rounded-2xl bg-amber-50 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400 flex items-center justify-center mx-auto border border-amber-200 dark:border-amber-800 shadow-inner">
                <ShieldAlert className="w-8 h-8" />
              </div>
              <h2 className="text-xl font-black text-slate-900 dark:text-white flex items-center justify-center gap-2">
                <Lock className="w-5 h-5 text-amber-500" />
                <span>Access Restricted</span>
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-300">
                This account is not authorized to access the Agent Portal. Please log in with a verified Agent account.
              </p>
              <button
                onClick={() => {
                  const target = isAuthenticated ? activePortalConfig.portalView : 'home';
                  setCurrentView(target);
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                className="w-full py-3 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs rounded-xl shadow transition-colors"
              >
                {isAuthenticated ? activePortalConfig.returnToPortalLabel : 'Return to Home'}
              </button>
            </div>
          )
        )}

        {/* VIEW 8: ADMIN PORTAL */}
        {currentView === 'admin-portal' && (
          isAdmin ? (
            <ErrorBoundary
              key={`admin-portal-eb-${portalErrorResetKey}`}
              resetKey={portalErrorResetKey}
              isolated
              portalRole={activePortalConfig.role}
              title={activePortalConfig.title}
              message={activePortalConfig.errorMessage}
              retryLabel={activePortalConfig.retryLabel}
              onRetry={handlePortalRetry}
              onReturnHome={() => setCurrentView('home')}
            >
              <Suspense
                fallback={
                  <div className="flex-1 flex flex-col items-center justify-center min-h-[50vh] p-8">
                    <HostelEaseBrandedLoader />
                    <p className="mt-4 text-xs font-bold text-slate-500 tracking-wider uppercase animate-pulse">{activePortalConfig.loadingLabel}</p>
                  </div>
                }
              >
                <AdminPortal
                  key={`admin-portal-${user?.id || 'anon'}-${portalRetryNonce}`}
                  retryKey={portalRetryNonce}
                  areas={areas}
                  onShowToast={showToast}
                  onNavigateView={setCurrentView}
                />
              </Suspense>
            </ErrorBoundary>
          ) : isLoading ? (
            <div className="flex-1 flex flex-col items-center justify-center min-h-[50vh] p-8">
              <HostelEaseBrandedLoader />
              <p className="mt-4 text-xs font-bold text-slate-500 tracking-wider uppercase animate-pulse">Verifying admin session...</p>
            </div>
          ) : isAuthenticated && (isStudent || isProvider) ? (
            <div className="max-w-md mx-auto my-20 p-8 bg-white dark:bg-slate-900 border border-rose-200 dark:border-rose-900 rounded-3xl shadow-xl text-center space-y-4 animate-in zoom-in-95 duration-150">
              <div className="w-16 h-16 rounded-2xl bg-rose-50 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400 flex items-center justify-center mx-auto border border-rose-200 dark:border-rose-800 shadow-inner">
                <ShieldAlert className="w-8 h-8" />
              </div>
              <h2 className="text-xl font-black text-slate-900 dark:text-white">Access Denied</h2>
              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                {isStudent
                  ? 'Student accounts are not authorized to access the Admin Portal. You have been redirected to your Student Dashboard.'
                  : 'Agent accounts are not authorized to access the Admin Portal. You have been redirected to your Agent Portal.'}
              </p>
              <button
                onClick={() => {
                  const target = isStudent ? 'student-dashboard' : 'provider-portal';
                  setCurrentView(target);
                  try {
                    window.history.replaceState({ view: target }, '', `#${target}`);
                  } catch {}
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                className="w-full py-3 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs rounded-xl shadow transition-colors"
              >
                {isStudent ? 'Return to Student Dashboard' : 'Return to Agent Portal'}
              </button>
            </div>
          ) : (
            <div className="max-w-lg mx-auto my-12 p-8 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl shadow-2xl text-center space-y-6 animate-in zoom-in-95 duration-150">
              <div className="w-16 h-16 rounded-2xl bg-purple-50 dark:bg-purple-950/60 text-purple-600 dark:text-purple-400 flex items-center justify-center mx-auto border border-purple-200 dark:border-purple-800 shadow-inner">
                <ShieldCheck className="w-8 h-8" />
              </div>
              
              <div className="space-y-2">
                <h2 className="text-2xl font-black text-slate-900 dark:text-white">Admin Login</h2>
                <p className="text-xs text-slate-600 dark:text-slate-300 max-w-md mx-auto leading-relaxed">
                  Sign in with your platform administrator credentials to access the Admin Command Portal.
                </p>
              </div>

              {adminLoginError && (
                <div className="p-3 bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-800 rounded-xl text-red-700 dark:text-red-300 text-xs flex items-center gap-2 text-left">
                  <AlertCircle className="w-4 h-4 flex-shrink-0 text-red-500" />
                  <span>{adminLoginError}</span>
                </div>
              )}

              <form 
                onSubmit={async (e) => {
                  e.preventDefault();
                  setAdminLoginError(null);
                  setAdminLoginLoading(true);
                  try {
                    const adminRes: any = await login(adminLoginUsername.trim(), adminLoginPassword, 'ADMIN');
                    const adminName = adminRes?.fullName || adminRes?.name || 'Administrator';
                    showToast(`Welcome to HostelEase, ${adminName}!`, 'success');
                  } catch (err: any) {
                    setAdminLoginError(err.message || 'Invalid Admin credentials.');
                  } finally {
                    setAdminLoginLoading(false);
                  }
                }} 
                className="space-y-4 text-left"
              >
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 uppercase mb-1">
                    Username
                  </label>
                  <input
                    type="text"
                    value={adminLoginUsername}
                    onChange={(e) => setAdminLoginUsername(e.target.value)}
                    className="w-full text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-3.5 py-2.5 text-slate-900 dark:text-white font-medium focus:ring-2 focus:ring-purple-500 focus:outline-none"
                    placeholder="Enter username"
                    autoComplete="username"
                    required
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 uppercase mb-1">
                    Password
                  </label>
                  <input
                    type="password"
                    value={adminLoginPassword}
                    onChange={(e) => setAdminLoginPassword(e.target.value)}
                    className="w-full text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-3.5 py-2.5 text-slate-900 dark:text-white font-medium focus:ring-2 focus:ring-purple-500 focus:outline-none"
                    placeholder="••••••••••••"
                    autoComplete="current-password"
                    required
                  />
                </div>

                <button
                  type="submit"
                  disabled={adminLoginLoading}
                  className="w-full py-3 bg-purple-600 hover:bg-purple-700 text-white font-black text-xs rounded-xl shadow-lg shadow-purple-600/30 transition-all flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
                >
                  {adminLoginLoading ? (
                    <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                  ) : (
                    <ShieldCheck className="w-4 h-4" />
                  )}
                  <span>Log In</span>
                </button>
              </form>

              <div className="pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setCurrentView('home');
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                  className="w-full py-2.5 px-3 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 font-bold text-[11px] rounded-xl transition-colors cursor-pointer"
                >
                  <span>← Return Home</span>
                </button>
              </div>
            </div>
          )
        )}

        {/* VIEW 9: MOVE-IN & POST-BOOKING CENTER (Phase 12) */}
        {currentView === 'move-in' && (
          <ErrorBoundary
            isolated
            title="Move-In Hub"
            message="Unable to load the move-in hub right now. Please try again."
            onReturnHome={() => setCurrentView('home')}
          >
            <MoveInCenter
              onNavigate={(v) => {
                setCurrentView(v);
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              onOpenConversation={handleOpenConversation}
              onShowToast={showToast}
              onOpenAI={handleOpenAI}
            />
          </ErrorBoundary>
        )}

        {/* VIEW 10: ACCOMMODATION HISTORY (Phase 12) */}
        {currentView === 'history' && (
          <ErrorBoundary
            isolated
            title="Accommodation History"
            message="Unable to load your past stays and history right now. Please try again."
            onReturnHome={() => setCurrentView('home')}
          >
            <AccommodationHistory
              onNavigate={(v) => {
                setCurrentView(v);
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              onOpenConversation={handleOpenConversation}
              onShowToast={showToast}
            />
          </ErrorBoundary>
        )}

        {/* VIEW 11: MORE FULL-PAGE VIEW */}
        {currentView === 'more' && (
          <ErrorBoundary
            isolated
            title="Account & Navigation Hub"
            message="Unable to load this section right now. Please try again."
            onReturnHome={() => setCurrentView('home')}
          >
            <MorePageView
              onNavigate={(v) => {
                setCurrentView(v);
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              onNavigateToDashboardTab={(tab) => {
                setStudentDashboardTab(tab);
                setCurrentView('student-dashboard');
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              onOpenAuth={handleOpenAuth}
              savedCount={savedProperties.length}
              onOpenAI={handleOpenAI}
              onOpenUtilityRadar={() => setUtilityRadarOpen(true)}
              onOpenSafeWalk={() => setSafeWalkOpen(true)}
              onOpenMaintenance={() => setMaintenanceOpen(true)}
              onOpenSplitRent={() => setSplitRentOpen(true)}
              onOpenWomenSection={() => setWomensLivingOpen(true)}
              onShowToast={showToast}
            />
          </ErrorBoundary>
        )}

        {/* VIEW 12: DEDICATED FULL-PAGE AUTHENTICATION VIEW */}
        {['login', 'signup', 'forgot-password', 'reset-password'].includes(currentView) && (
          <ErrorBoundary
            isolated
            title="Authentication Portal"
            message="Unable to load the authentication portal right now. Please try again."
            onReturnHome={() => setCurrentView('home')}
          >
            <AuthPageView
              initialMode={
                currentView === 'signup' ? 'signup' :
                currentView === 'forgot-password' ? 'forgot-password' :
                currentView === 'reset-password' ? 'reset-password' : 'login'
              }
              onNavigate={(v) => {
                setCurrentView(v);
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              onSuccess={(verifiedUser) => {
                const effectiveUser = verifiedUser || user || safeStorage.getJSON<any | null>('hostel_ease_user', null);
                setCurrentView(getDefaultPortalViewForUser(effectiveUser));
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
            />
          </ErrorBoundary>
        )}
      </main>
      </Suspense>

      {/* Floating Comparison Dock (Shown when 1 to 4 hostels are queued) */}
      <ComparisonDock
        comparedIds={comparedPropertyIds}
        onOpenModal={() => setComparisonModalOpen(true)}
        onRemoveHostel={(id) => setComparedPropertyIds(prev => prev.filter(pId => pId !== id))}
        onClearAll={() => setComparedPropertyIds([])}
      />

      {/* 4-Hostel Comparison Modal */}
      <Suspense fallback={null}>
        {comparisonModalOpen && (
          <HostelComparisonModal
            comparedIds={comparedPropertyIds}
            isOpen={comparisonModalOpen}
            onClose={() => setComparisonModalOpen(false)}
            onRemoveHostel={(id) => setComparedPropertyIds(prev => prev.filter(pId => pId !== id))}
            onClearAll={() => {
              setComparedPropertyIds([]);
              setComparisonModalOpen(false);
            }}
            onSelectProperty={(id) => handleOpenPropertyDetails(id)}
            onOpenAI={() => handleOpenAI()}
          />
        )}
      </Suspense>

      {/* Hostel Detail Modal */}
      <Suspense fallback={null}>
        {selectedPropertyId && (
          <HostelDetailModal
            propertyId={selectedPropertyId}
            initialProperty={
              properties.find(p => p.id === selectedPropertyId || p.slug === selectedPropertyId) ||
              featuredProperties.find(p => p.id === selectedPropertyId || p.slug === selectedPropertyId) ||
              recentProperties.find(p => p.id === selectedPropertyId || p.slug === selectedPropertyId) ||
              savedProperties.find(p => p.id === selectedPropertyId || p.slug === selectedPropertyId) || null
            }
            isOpen={Boolean(selectedPropertyId)}
            onClose={handleClosePropertyDetails}
            onToggleSave={handleToggleSave}
            onToggleCompare={handleToggleCompare}
            onOpenConversation={handleOpenConversation}
            onOpenBookingModal={(prop) => handleOpenBookingModal(prop)}
            onRequestInspection={(prop, type, roomId) => handleOpenInspectionModal(prop, type, roomId)}
            onOpenAuth={handleOpenAuth}
            onOpenAI={(prop) => handleOpenAI(prop)}
            isCompared={comparedPropertyIds.includes(selectedPropertyId)}
            onShowToast={showToast}
            onViewOnMap={(address) => {
              handleClosePropertyDetails();
              setCurrentView('search');
              setSearchViewMode('map');
              setTargetMapAddress(address);
              setTimeout(() => {
                const mapEl = document.querySelector('input[placeholder*="Search house address"]');
                mapEl?.scrollIntoView({ behavior: 'smooth' });
              }, 150);
            }}
          />
        )}
      </Suspense>

      {/* Room & Bedspace Booking Modal (Phase 5) */}
      {bookingTargetProperty && (
        <BookingModal
          property={bookingTargetProperty}
          isOpen={bookingModalOpen}
          onClose={() => {
            setBookingModalOpen(false);
            setBookingTargetProperty(null);
          }}
          onBookingSuccess={(bookingId, bookingRef) => {
            showToast(`Reservation #${bookingRef} created successfully!`, 'success');
            setBookingModalOpen(false);
            setBookingTargetProperty(null);
            loadInitialData();
            window.dispatchEvent(new CustomEvent('hostel_ease_properties_updated'));
            setCurrentView('bookings');
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
          onOpenConversation={handleOpenConversation}
          onShowToast={showToast}
        />
      )}

      {/* Standalone Inspection Modal */}
      {inspectionTargetProperty && (
        <InspectionModal
          property={inspectionTargetProperty}
          isOpen={standaloneInspectionModalOpen}
          initialType={inspectionInitialType}
          selectedRoomId={inspectionInitialRoomId}
          onClose={() => {
            setStandaloneInspectionModalOpen(false);
            setInspectionTargetProperty(null);
            setInspectionInitialRoomId(undefined);
          }}
          onSuccess={(msg) => showToast(msg, 'success')}
          onOpenConversation={(propId) => {
            setStandaloneInspectionModalOpen(false);
            setInspectionTargetProperty(null);
            setInspectionInitialRoomId(undefined);
            handleOpenConversation(propId);
          }}
        />
      )}

      {/* Interactive Live Virtual Walkthrough Modal */}
      {activeLiveTourInspectionId && (
        <LiveVirtualTourModal
          inspectionId={activeLiveTourInspectionId}
          isOpen={Boolean(activeLiveTourInspectionId)}
          onClose={() => setActiveLiveTourInspectionId(null)}
          onReserveProperty={handleReservePropertyById}
          onShowToast={showToast}
        />
      )}

      {/* Interactive Hostel 4K Video Tour Modal */}
      {selectedVideoTourProperty && (
        <HostelVideoTourModal
          property={selectedVideoTourProperty}
          isOpen={Boolean(selectedVideoTourProperty)}
          onClose={handleCloseVideoTour}
          onBack={handleCloseVideoTour}
          backButtonLabel={videoTourOriginRef.current?.fromView === 'home' ? 'Back to 4K Spotlight' : 'Back to 4K Tours'}
          onOpenBookingModal={(prop) => {
            handleCloseVideoTour();
            handleOpenBookingModal(prop);
          }}
          onOpenInspectionModal={(prop, type) => {
            handleCloseVideoTour();
            handleOpenInspectionModal(prop, type || 'VIRTUAL');
          }}
          onOpenConversation={(propId) => {
            handleCloseVideoTour();
            handleOpenConversation(propId);
          }}
        />
      )}

      {/* AI Accommodation Assistant Modal (Phase 8) */}
      <Suspense fallback={null}>
        {aiModalOpen && (
          isProvider ? (
            <AIAgentAssistantModal
              isOpen={aiModalOpen}
              onClose={() => {
                setAiModalOpen(false);
                setAiPropertyContext(null);
              }}
              selectedPropertyId="all"
              onNavigateTab={(tab) => {
                setAiModalOpen(false);
                setCurrentView('provider-portal');
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              onShowToast={showToast}
            />
          ) : (
            <AIAccommodationAssistantModal
              isOpen={aiModalOpen}
              onClose={() => {
                setAiModalOpen(false);
                setAiPropertyContext(null);
              }}
              initialPropertyContext={aiPropertyContext}
              onSelectProperty={(id) => {
                setAiModalOpen(false);
                handleOpenPropertyDetails(id);
              }}
              onOpenComparison={() => {
                setAiModalOpen(false);
                setComparisonModalOpen(true);
              }}
              onApplyPreferencesToSearch={(prefs) => {
                setAiModalOpen(false);
                setFilters(prev => ({
                  ...prev,
                  minPrice: prefs.minBudget ? Number(prefs.minBudget) : prev.minPrice,
                  maxPrice: prefs.maxBudget ? Number(prefs.maxBudget) : prev.maxPrice,
                  maxDistance: prefs.maxDistanceKm ? Number(prefs.maxDistanceKm) : prev.maxDistance,
                  areaId: (prefs.preferredAreas && prefs.preferredAreas.length > 0) ? prefs.preferredAreas[0] : 'all'
                }));
                setCurrentView('search');
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              onShowToast={showToast}
            />
          )
        )}
      </Suspense>

      {/* Auth Modal */}
      <AuthModal
        isOpen={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        defaultRole={authModalDefaultRole}
        initialMode={authModalInitialMode}
        initialEmail={authModalInitialEmail}
        initialResetCode={authModalInitialResetCode}
        initialResetToken={authModalInitialResetToken}
        onSuccess={(authedUser) => {
          const userName = authedUser?.fullName || authedUser?.name || (authedUser?.email ? authedUser.email.split('@')[0] : '');
          const welcomeMsg = userName ? `Welcome to HostelEase, ${userName}!` : 'Welcome to HostelEase!';
          showToast(welcomeMsg, 'success');
          const effectiveUser = authedUser || safeStorage.getJSON<any | null>('hostel_ease_user', null);
          setCurrentView(getDefaultPortalViewForUser(effectiveUser));
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
      />

      {/* Global Footer (Hidden on dedicated full-page authentication views) */}
      {!['login', 'signup', 'forgot-password', 'reset-password'].includes(currentView) && (
        <Footer 
          onNavigate={setCurrentView} 
          onOpenAuth={handleOpenAuth}
          onSelectArea={handleSelectArea}
          onOpenUtilityRadar={() => setUtilityRadarOpen(true)}
          onOpenSafeWalk={() => setSafeWalkOpen(true)}
          onOpenMaintenance={() => setMaintenanceOpen(true)}
          onOpenSplitRent={() => setSplitRentOpen(true)}
          onOpenSafetyEscrow={() => setSafetyEscrowOpen(true)}
        />
      )}

      {/* Revolutionary Innovation 1: UtilityRadar Live Index Modal */}
      <UtilityRadarModal
        isOpen={utilityRadarOpen}
        onClose={() => setUtilityRadarOpen(false)}
        currentUser={user}
        onFilterByUtility={(utilityType) => {
          setUtilityRadarOpen(false);
          setFilters(prev => ({
            ...prev,
            facilities: utilityType === 'solar' 
              ? Array.from(new Set([...prev.facilities, 'Solar Power / Inverter System']))
              : prev.facilities,
            page: 1
          }));
          setCurrentView('search');
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
        onShowToast={showToast}
      />

      {/* Revolutionary Innovation 2: SafeWalk Campus Night-Trek & SOS Modal */}
      <CampusSafeWalkModal
        isOpen={safeWalkOpen}
        onClose={() => setSafeWalkOpen(false)}
        currentUser={user}
        onShowToast={showToast}
      />

      {/* Revolutionary Innovation 3: Maintenance & Issue Reporting Modal */}
      <MaintenanceIssueModal
        isOpen={maintenanceOpen}
        onClose={() => setMaintenanceOpen(false)}
        currentUser={user}
        onShowToast={showToast}
      />

      {/* Revolutionary Innovation 4: Split Rent Agreement & Calculator Modal */}
      <SplitRentModal
        isOpen={splitRentOpen}
        onClose={() => setSplitRentOpen(false)}
        currentUser={user}
        onShowToast={showToast}
      />

      {/* Women's Living & Safety Modal */}
      <WomensLivingModal
        isOpen={womensLivingOpen}
        onClose={() => setWomensLivingOpen(false)}
        properties={properties}
        onSelectProperty={(property) => {
          handleOpenPropertyDetails(property.id);
        }}
        onOpenSafeWalk={() => {
          setSafeWalkOpen(true);
        }}
        onOpenRoommates={() => {
          setCurrentView('community');
        }}
      />

      {/* Safety Escrow & Scam Protection Modal */}
      {safetyEscrowOpen && (
        <SafetyEscrowModal
          onClose={() => setSafetyEscrowOpen(false)}
        />
      )}

      {/* Floating AI Assistant Trigger Button (Accessible on tablet & laptop) */}
      <button
        onClick={() => handleOpenAI()}
        aria-label="Open AI Assistant"
        className="hidden sm:flex fixed sm:bottom-6 sm:right-6 z-40 items-center gap-2 px-4 py-3 bg-gradient-to-r from-emerald-600 via-emerald-700 to-teal-800 hover:from-emerald-700 hover:to-teal-900 text-white rounded-full shadow-2xl shadow-emerald-950/30 hover:scale-105 active:scale-95 transition-all cursor-pointer group border border-emerald-500/30"
      >
        <Sparkles className="w-5 h-5 text-amber-300 animate-spin-slow group-hover:rotate-12 transition-transform" />
        <span className="text-xs font-black tracking-wide">
          {isProvider ? 'Ask Agent AI' : 'Hostel Ease AI'}
        </span>
      </button>

      {/* Mobile Floating AI Thumb Button (Positioned safely above MobileBottomNav on phones) */}
      <button
        onClick={() => handleOpenAI()}
        aria-label="Open AI Assistant"
        className="sm:hidden fixed bottom-20 right-4 z-30 w-12 h-12 rounded-full bg-gradient-to-tr from-emerald-600 via-emerald-700 to-teal-800 active:scale-95 text-white shadow-xl shadow-emerald-950/40 flex items-center justify-center border border-emerald-400/40 transition-all cursor-pointer group"
        title={isProvider ? 'Ask Agent AI' : 'Hostel Ease AI Assistant'}
      >
        <Sparkles className="w-5 h-5 text-amber-300 animate-pulse group-active:rotate-12 transition-transform" />
      </button>

      {/* Mobile-First Floating Bottom Navigation Bar */}
      <MobileBottomNav
        activeView={currentView}
        onNavigate={(view) => {
          setCurrentView(view);
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
        onOpenAuth={handleOpenAuth}
        onOpenAI={handleOpenAI}
        savedCount={savedProperties.length}
      />

      {/* Global Real-Time Incoming Voice & Video Call Manager (Rings Real Agent / Student Anywhere in App) */}
      <IncomingCallManager onShowToast={showToast} />
    </div>
  );
}

function RoleAwareRootBoundary({ children }: { children: React.ReactNode }) {
  const { user, refreshSession } = useAuth();
  const effectiveUser = user || safeStorage.getJSON<any | null>('hostel_ease_user', null);
  const portalConfig = getPortalConfigForRole(effectiveUser);

  const handleRootRetry = async () => {
    clearApiSessionCaches();
    const refreshed = await refreshSession();
    const resolvedUser = refreshed || user || safeStorage.getJSON<any | null>('hostel_ease_user', null);
    const resolved = getPortalConfigForRole(resolvedUser);
    if (typeof window !== 'undefined') {
      try {
        localStorage.setItem('hostel_ease_current_view', resolved.portalView);
        window.history.replaceState({ view: resolved.portalView }, '', resolved.portalView === 'home' ? '/' : `#${resolved.portalView}`);
      } catch {}
      window.location.reload();
    }
  };

  return (
    <ErrorBoundary
      resetKey={`${effectiveUser?.id || 'guest'}-${portalConfig.role}`}
      portalRole={portalConfig.role}
      title={portalConfig.title}
      message={portalConfig.errorMessage}
      retryLabel={portalConfig.retryLabel}
      onRetry={handleRootRetry}
    >
      {children}
    </ErrorBoundary>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <RoleAwareRootBoundary>
        <MainApp />
      </RoleAwareRootBoundary>
    </AuthProvider>
  );
}
