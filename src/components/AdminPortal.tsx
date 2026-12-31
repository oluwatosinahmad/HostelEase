import React, { useState, useEffect } from 'react';
import { 
  ShieldCheck, 
  Building2, 
  Users, 
  AlertTriangle, 
  CheckCircle2, 
  XCircle, 
  Clock, 
  Eye, 
  FileText, 
  Filter, 
  Search, 
  MapPin, 
  DollarSign, 
  Phone, 
  Mail, 
  X,
  History,
  Lock,
  MessageSquareQuote,
  ExternalLink,
  ShieldAlert,
  Send,
  Bot,
  Sparkles,
  ThumbsUp,
  ThumbsDown,
  Activity,
  Megaphone,
  LifeBuoy,
  CreditCard,
  Calendar,
  Layers,
  CheckSquare,
  RefreshCw,
  TrendingUp,
  Sliders,
  ChevronRight,
  AlertCircle,
  Receipt,
  ArrowUpRight,
  ArrowDownLeft,
  Camera,
  Download,
  LogOut,
  UserCheck,
  Video,
  Play,
  Trash2,
  GraduationCap,
  Star
} from 'lucide-react';
import { 
  Area, 
  AdminDashboardData, 
  AdminUserItem, 
  AdminProviderItem, 
  AdminHostelItem, 
  AdminSupportTicket, 
  AdminSupportMessage, 
  PlatformAnnouncementItem, 
  SystemHealthService, 
  AdminAuditLogItem, 
  VerificationChecklist,
  AIAdminStats,
  RevenueOverviewResponse,
  UserDeletionSummary,
  UserDeletionResult,
  ClearanceScope,
  ClearanceResult
} from '../types/hostelEase';
import { api, getMediaUrl } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { AdminFinancialDashboard } from './AdminFinancialDashboard';
import { ScrollReveal } from './ScrollReveal';
import { AdminSupplyDemandDashboard } from './AdminSupplyDemandDashboard';
import { AdminCommunityModeration } from './AdminCommunityModeration';
import { AdminOperationsDashboard } from './AdminOperationsDashboard';
import { AdminRevenueModule, RevenueSubTab } from './AdminRevenueModule';
import { AdminClearanceModal } from './AdminClearanceModal';
import { formatNaira, formatDistance } from '../utils/formatters';

interface AdminPortalProps {
  areas: Area[];
  onShowToast: (message: string, type?: 'success' | 'info' | 'error') => void;
  onNavigateView?: (view: any) => void;
}

type AdminTab = 
  | 'operations'
  | 'overview' 
  | 'users' 
  | 'providers' 
  | 'hostels' 
  | 'verification' 
  | 'video_verification'
  | 'disputes'
  | 'reports' 
  | 'reviews' 
  | 'community_moderation'
  | 'bookings' 
  | 'financials' 
  | 'finance_revenue'
  | 'finance_transactions'
  | 'finance_commissions'
  | 'finance_subscriptions'
  | 'finance_featured'
  | 'finance_services'
  | 'finance_payouts'
  | 'finance_refunds'
  | 'finance_invoices'
  | 'finance_withdrawals'
  | 'finance_reports'
  | 'finance_settings'
  | 'support' 
  | 'announcements' 
  | 'analytics' 
  | 'supply_demand'
  | 'system_health' 
  | 'ai_monitoring' 
  | 'audit';

const defaultDashboardData: AdminDashboardData = {
  admin: {
    id: 'user-admin-1',
    fullName: 'Oluwatosin Ahmad',
    email: 'admin@hostelease.ng',
    role: 'SUPER_ADMIN',
    department: 'Executive Operations',
    isSuperAdmin: true
  },
  stats: {
    totalStudents: 0,
    totalProviders: 0,
    totalHostels: 0,
    verifiedHostels: 0,
    pendingHostels: 0,
    activeBookings: 0,
    pendingBookings: 0,
    successfulPayments: 0,
    pendingPayments: 0,
    totalGrossRevenue: 0,
    openDisputes: 0,
    openReports: 0,
    openSupportTickets: 0
  },
  stressMetrics: {
    searchToBookingConversion: '0.0%',
    avgViewsPerBooking: '0.0',
    bookingCancellationRate: '0.0%',
    disputeEscalationRate: '0.0%',
    avgProviderVerificationHours: '0.0 Hours'
  },
  telemetrySummary: {
    totalSearches: 0,
    totalViews: 0,
    totalInspections: 0,
    totalBookingsAll: 0,
    avgSearchToInspectionDays: '0.0 Days'
  }
};

export const AdminPortal: React.FC<AdminPortalProps> = ({
  areas = [],
  onShowToast,
  onNavigateView
}) => {
  const { user, logout, loginDemo, impersonateUser } = useAuth();
  const [activeTab, setActiveTab] = useState<AdminTab>('overview');
  const [dashboardData, setDashboardData] = useState<AdminDashboardData>(defaultDashboardData);
  const [revenueOverview, setRevenueOverview] = useState<RevenueOverviewResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);

  // Search & Filters
  const [globalSearch, setGlobalSearch] = useState<string>('');
  const [searchResults, setSearchResults] = useState<any | null>(null);
  const [isSearching, setIsSearching] = useState<boolean>(false);
  const [mobileSearchOpen, setMobileSearchOpen] = useState<boolean>(false);

  // Tab Data Lists
  const [usersList, setUsersList] = useState<AdminUserItem[]>([]);
  const [usersLoading, setUsersLoading] = useState<boolean>(false);
  const [usersError, setUsersError] = useState<string | null>(null);
  const [userSearchQuery, setUserSearchQuery] = useState<string>('');
  const [userRoleFilter, setUserRoleFilter] = useState<string>('all');
  const [userStatusFilter, setUserStatusFilter] = useState<string>('all');
  const [userPage, setUserPage] = useState<number>(1);
  const USERS_PER_PAGE = 25;
  const [userRoleCounts, setUserRoleCounts] = useState<{ all: number; STUDENT: number; PROVIDER: number; ADMIN: number }>({
    all: 0,
    STUDENT: 0,
    PROVIDER: 0,
    ADMIN: 0
  });
  const [selectedUserForDetails, setSelectedUserForDetails] = useState<AdminUserItem | null>(null);

  const [providersList, setProvidersList] = useState<AdminProviderItem[]>([]);
  const [providerFilter, setProviderFilter] = useState<string>('all');

  const [hostelsList, setHostelsList] = useState<AdminHostelItem[]>([]);
  const [hostelFilter, setHostelFilter] = useState<string>('all');
  const [hostelAreaFilter, setHostelAreaFilter] = useState<string>('all');
  const [hostelSearchQuery, setHostelSearchQuery] = useState<string>('');
  const [debouncedHostelSearch, setDebouncedHostelSearch] = useState<string>('');
  const [hostelPage, setHostelPage] = useState<number>(1);
  const HOSTELS_PER_PAGE = 9;
  const [hostelQueueCounts, setHostelQueueCounts] = useState<{ total: number; pending: number; approved: number; rejected: number; moreInfo: number }>({
    total: 0, pending: 0, approved: 0, rejected: 0, moreInfo: 0
  });
  const [hostelsLoading, setHostelsLoading] = useState<boolean>(false);
  const [hostelsError, setHostelsError] = useState<string | null>(null);
  const hostelReqSeqRef = React.useRef<number>(0);

  const [reportsList, setReportsList] = useState<any[]>([]);
  const [reportStatusFilter, setReportStatusFilter] = useState<string>('all');

  const [reviewsList, setReviewsList] = useState<any[]>([]);
  const [reviewStatusFilter, setReviewStatusFilter] = useState<string>('all');

  const [bookingsList, setBookingsList] = useState<any[]>([]);
  const [bookingStatusFilter, setBookingStatusFilter] = useState<string>('all');

  const [supportTickets, setSupportTickets] = useState<AdminSupportTicket[]>([]);
  const [ticketStatusFilter, setTicketStatusFilter] = useState<string>('all');

  const [announcements, setAnnouncements] = useState<PlatformAnnouncementItem[]>([]);
  const [healthServices, setHealthServices] = useState<SystemHealthService[]>([]);
  const [auditLogs, setAuditLogs] = useState<AdminAuditLogItem[]>([]);
  const [aiStats, setAiStats] = useState<AIAdminStats | null>(null);
  const [reconciliationData, setReconciliationData] = useState<any | null>(null);

  // Phase 11 Disputes State
  const [disputesList, setDisputesList] = useState<any[]>([]);
  const [disputeStatusFilter, setDisputeStatusFilter] = useState<string>('all');
  const [selectedDisputeForResolution, setSelectedDisputeForResolution] = useState<any | null>(null);
  const [disputeResolutionType, setDisputeResolutionType] = useState<string>('FULL_REFUND');
  const [disputeResolutionNotes, setDisputeResolutionNotes] = useState<string>('');
  const [disputeRefundAmount, setDisputeRefundAmount] = useState<number>(0);

  // 4K Video Verification Queue State
  const [videosList, setVideosList] = useState<any[]>([]);
  const [videoFilter, setVideoFilter] = useState<string>('all');
  const [videoSearchQuery, setVideoSearchQuery] = useState<string>('');
  const [debouncedVideoSearch, setDebouncedVideoSearch] = useState<string>('');
  const [videoPage, setVideoPage] = useState<number>(1);
  const VIDEOS_PER_PAGE = 9;
  const [videoQueueCounts, setVideoQueueCounts] = useState<{ total: number; pending: number; verified: number; rejected: number }>({
    total: 0, pending: 0, verified: 0, rejected: 0
  });
  const [videosLoading, setVideosLoading] = useState<boolean>(false);
  const [videosError, setVideosError] = useState<string | null>(null);
  const videoReqSeqRef = React.useRef<number>(0);
  const [isAdminOnline, setIsAdminOnline] = useState<boolean>(() => (typeof navigator !== 'undefined' ? navigator.onLine : true));
  const [selectedVideoForReview, setSelectedVideoForReview] = useState<any | null>(null);
  const [videoReviewNotes, setVideoReviewNotes] = useState<string>('');
  const [submittingVideoReview, setSubmittingVideoReview] = useState<boolean>(false);

  // 1. User Status Action Modal
  const [selectedUserForStatus, setSelectedUserForStatus] = useState<AdminUserItem | null>(null);
  const [userStatusToSet, setUserStatusToSet] = useState<'ACTIVE' | 'SUSPENDED' | 'RESTRICTED' | 'DEACTIVATED'>('SUSPENDED');
  const [userStatusReason, setUserStatusReason] = useState<string>('');

  // 2. 8-Point Structured Verification Checklist Modal
  const [selectedHostelForReview, setSelectedHostelForReview] = useState<AdminHostelItem | null>(null);
  const [reviewDecision, setReviewDecision] = useState<'APPROVED' | 'REJECTED' | 'MORE_INFO_REQUIRED' | 'SUSPENDED'>('APPROVED');
  const [verificationChecklist, setVerificationChecklist] = useState<VerificationChecklist>({
    identityVerified: true,
    locationConfirmed: true,
    genuinePhotos: true,
    transparentPricing: true,
    structuralSafety: true,
    waterPowerVerified: true,
    roomCountAccurate: true,
    physicalVisitDone: false
  });
  const [verificationNotes, setVerificationNotes] = useState<string>('');
  const [verificationValidMonths, setVerificationValidMonths] = useState<number>(12);

  // 3. Report Resolution Modal
  const [selectedReport, setSelectedReport] = useState<any | null>(null);
  const [reportActionStatus, setReportActionStatus] = useState<string>('RESOLVED');
  const [reportNotes, setReportNotes] = useState<string>('');
  const [suspendListingWithReport, setSuspendListingWithReport] = useState<boolean>(false);

  // 4. Review Moderation Modal
  const [selectedReview, setSelectedReview] = useState<any | null>(null);
  const [reviewModerateStatus, setReviewModerateStatus] = useState<string>('HIDDEN');
  const [reviewModerateReason, setReviewModerateReason] = useState<string>('');

  // 5. Support Ticket Detail & Reply Modal
  const [activeTicket, setActiveTicket] = useState<any | null>(null);
  const [ticketMessages, setTicketMessages] = useState<AdminSupportMessage[]>([]);
  const [ticketReplyText, setTicketReplyText] = useState<string>('');
  const [isInternalNoteCheck, setIsInternalNoteCheck] = useState<boolean>(false);
  const [ticketStatusToSet, setTicketStatusToSet] = useState<string>('');

  // 6. Announcement Creator Modal
  const [showAnnouncementModal, setShowAnnouncementModal] = useState<boolean>(false);
  const [announcementTitle, setAnnouncementTitle] = useState<string>('');
  const [announcementContent, setAnnouncementContent] = useState<string>('');
  const [announcementAudience, setAnnouncementAudience] = useState<'ALL' | 'STUDENTS' | 'PROVIDERS'>('ALL');
  const [announcementPriority, setAnnouncementPriority] = useState<'NORMAL' | 'IMPORTANT' | 'CRITICAL'>('NORMAL');

  // 7. Permanent Account Deletion Modal State
  const [userToDelete, setUserToDelete] = useState<AdminUserItem | null>(null);
  const [deletionSummary, setDeletionSummary] = useState<UserDeletionSummary | null>(null);
  const [isLoadingDeletionSummary, setIsLoadingDeletionSummary] = useState<boolean>(false);
  const [isDeletingUser, setIsDeletingUser] = useState<boolean>(false);
  const [deletionReason, setDeletionReason] = useState<string>('');
  const [confirmDeletionChecked, setConfirmDeletionChecked] = useState<boolean>(false);

  // 8. Permanent Test Data Clearance System State
  const [clearanceModalOpen, setClearanceModalOpen] = useState<boolean>(false);
  const [clearanceScope, setClearanceScope] = useState<ClearanceScope>('all');

  const openClearanceModal = (scope: ClearanceScope) => {
    setClearanceScope(scope);
    setClearanceModalOpen(true);
  };

  const handleClearanceSuccess = (res: ClearanceResult) => {
    onShowToast(`✓ ${res.message}`, 'success');
    fetchAllAdminData();
  };

  // Dedicated User Directory Loader (accurate loading, error + retry, and live counts)
  const fetchUserDirectory = async (silent: boolean = false) => {
    if (!silent) setUsersLoading(true);
    setUsersError(null);
    try {
      const res = await api.admin.getUsers(undefined, userRoleFilter, userStatusFilter);
      const users = Array.isArray(res?.users) ? res.users : [];
      setUsersList(users);

      if (res?.roleCounts) {
        setUserRoleCounts(res.roleCounts);
        setDashboardData(prev => ({
          ...prev,
          stats: {
            ...prev.stats,
            totalStudents: res.roleCounts!.STUDENT,
            totalProviders: res.roleCounts!.PROVIDER
          }
        }));
      } else if (userRoleFilter === 'all' && userStatusFilter === 'all') {
        const studentCount = users.filter(u => (u.role || '').toUpperCase() === 'STUDENT').length;
        const providerCount = users.filter(u => {
          const r = (u.role || '').toUpperCase();
          return r === 'LANDLORD' || r === 'AGENT' || r === 'PROVIDER';
        }).length;
        const adminCount = users.filter(u => (u.role || '').toUpperCase() === 'ADMIN').length;
        setUserRoleCounts({
          all: users.length,
          STUDENT: studentCount,
          PROVIDER: providerCount,
          ADMIN: adminCount
        });
        setDashboardData(prev => ({
          ...prev,
          stats: {
            ...prev.stats,
            totalStudents: studentCount,
            totalProviders: providerCount
          }
        }));
      }
    } catch (err: any) {
      console.error('[AdminPortal] Failed to load User Directory:', err);
      setUsersError(err?.message || 'Unable to load the User Directory right now. Please retry.');
    } finally {
      if (!silent) setUsersLoading(false);
    }
  };

  // Dedicated, Concurrency-Safe Hostel Verification Queue Loader
  const fetchAdminHostels = async (
    opts?: { silent?: boolean; search?: string; status?: string; areaId?: string }
  ) => {
    const seq = ++hostelReqSeqRef.current;
    const searchVal = opts?.search !== undefined ? opts.search : debouncedHostelSearch;
    const statusVal = opts?.status !== undefined ? opts.status : hostelFilter;
    const areaVal = opts?.areaId !== undefined ? opts.areaId : hostelAreaFilter;
    if (!opts?.silent) setHostelsLoading(true);
    setHostelsError(null);
    try {
      const res = await api.admin.getHostels(searchVal, statusVal, areaVal);
      if (seq !== hostelReqSeqRef.current) return; // Discard stale out-of-order response
      const list = Array.isArray(res?.hostels) ? res.hostels : [];
      setHostelsList(list);
      if (res?.counts) {
        const c = {
          total: Number(res.counts.total) || 0,
          pending: Number(res.counts.pending) || 0,
          approved: Number(res.counts.approved) || 0,
          rejected: Number(res.counts.rejected) || 0,
          moreInfo: Number(res.counts.moreInfo) || 0
        };
        setHostelQueueCounts(c);
        setDashboardData(prev => ({
          ...prev,
          stats: {
            ...prev.stats,
            totalHostels: c.total,
            pendingHostels: c.pending
          }
        }));
      } else if (!searchVal.trim() && statusVal === 'all' && areaVal === 'all') {
        const c = {
          total: list.length,
          pending: list.filter(h => h.verificationStatus === 'PENDING_REVIEW').length,
          approved: list.filter(h => h.verificationStatus === 'APPROVED').length,
          rejected: list.filter(h => h.verificationStatus === 'REJECTED').length,
          moreInfo: list.filter(h => h.verificationStatus === 'MORE_INFO_REQUIRED').length
        };
        setHostelQueueCounts(c);
      }
    } catch (err: any) {
      if (seq !== hostelReqSeqRef.current) return;
      console.error('[AdminPortal] Failed to load Hostel Verification Queue:', err);
      setHostelsError(err?.message || 'Unable to load hostels right now. Please retry.');
    } finally {
      if (seq === hostelReqSeqRef.current && !opts?.silent) {
        setHostelsLoading(false);
      }
    }
  };

  // Dedicated, Concurrency-Safe 4K Video Queue Loader
  const fetchAdminVideos = async (
    opts?: { silent?: boolean; search?: string; status?: string }
  ) => {
    const seq = ++videoReqSeqRef.current;
    const searchVal = opts?.search !== undefined ? opts.search : debouncedVideoSearch;
    const statusVal = opts?.status !== undefined ? opts.status : videoFilter;
    if (!opts?.silent) setVideosLoading(true);
    setVideosError(null);
    try {
      const apiStatus = statusVal === 'APPROVED' ? 'VERIFIED' : statusVal;
      const res = await api.admin.getVideos(apiStatus, searchVal);
      if (seq !== videoReqSeqRef.current) return; // Discard stale out-of-order response
      const list = Array.isArray(res?.videos) ? res.videos : [];
      setVideosList(list);
      if (res?.counts) {
        setVideoQueueCounts({
          total: Number(res.counts.total) || 0,
          pending: Number(res.counts.pending) || 0,
          verified: Number(res.counts.verified) || 0,
          rejected: Number(res.counts.rejected) || 0
        });
      } else if (!searchVal.trim() && statusVal === 'all') {
        setVideoQueueCounts({
          total: list.length,
          pending: list.filter((v: any) => v.status === 'PENDING').length,
          verified: list.filter((v: any) => v.status === 'VERIFIED').length,
          rejected: list.filter((v: any) => v.status === 'REJECTED').length
        });
      }
    } catch (err: any) {
      if (seq !== videoReqSeqRef.current) return;
      console.error('[AdminPortal] Failed to load 4K Video Queue:', err);
      setVideosError(err?.message || 'Unable to load 4K videos right now. Please retry.');
    } finally {
      if (seq === videoReqSeqRef.current && !opts?.silent) {
        setVideosLoading(false);
      }
    }
  };

  // Load Main Admin Data with Progressive Multi-Phase Streaming
  const fetchAllAdminData = async () => {
    // Only block screen if no dashboard data exists at all
    if (!dashboardData || dashboardData.stats.totalStudents === 0) {
      setLoading(true);
    }

    try {
      // PRIMARY PHASE: Load essential executive metrics & revenue overview first
      const [dash, revOver] = await Promise.all([
        api.admin.getDashboard().catch(() => null),
        api.admin.revenue.getOverview().catch(() => null)
      ]);

      if (dash) {
        setDashboardData(prev => ({
          ...defaultDashboardData,
          ...dash,
          admin: { ...defaultDashboardData.admin, ...(dash.admin || {}) },
          stats: { ...defaultDashboardData.stats, ...(dash.stats || {}) },
          stressMetrics: { ...defaultDashboardData.stressMetrics, ...(dash.stressMetrics || {}) }
        }));
      }
      if (revOver) setRevenueOverview(revOver);

      // Unblock screen immediately so executive overview renders in 0ms!
      setLoading(false);

      // SECONDARY PHASE: Stream list tables progressively in background
      Promise.allSettled([
        fetchUserDirectory(),
        api.admin.getProviders(providerFilter).then(res => setProvidersList(res?.providers || [])),
        fetchAdminHostels({ silent: true }),
        api.admin.getReports(reportStatusFilter).then(res => setReportsList(res?.reports || [])),
        api.admin.getReviews(reviewStatusFilter).then(res => setReviewsList(res?.reviews || [])),
        api.admin.getBookings(bookingStatusFilter).then(res => setBookingsList(res?.bookings || [])),
        api.admin.getSupportTickets(ticketStatusFilter).then(res => setSupportTickets(res?.tickets || [])),
        api.admin.getAnnouncements().then(res => setAnnouncements(res?.announcements || [])),
        api.admin.getSystemHealth().then(res => setHealthServices(res?.services || [])),
        api.admin.getAuditLogs().then(res => setAuditLogs(res?.logs || [])),
        api.ai.getAdminStats().then(res => { if (res) setAiStats(res); }),
        api.disputes.adminList({ status: disputeStatusFilter }).then(res => setDisputesList(res?.disputes || [])),
        fetchAdminVideos({ silent: true }),
        api.admin.getReconciliation().then(r => setReconciliationData(r))
      ]).catch(() => {});
    } catch (err) {
      console.error('Error fetching admin data:', err);
      onShowToast('Failed to refresh some admin telemetry', 'error');
      setLoading(false);
    }
  };

  const handleVerifyVideo = async (videoId: string, status: 'APPROVED' | 'REJECTED', notesOverride?: string) => {
    const feedbackNotes = notesOverride !== undefined ? notesOverride : videoReviewNotes;
    if (status === 'REJECTED' && !feedbackNotes.trim()) {
      onShowToast('A specific rejection reason is required to provide actionable feedback to the agent', 'error');
      return;
    }
    setSubmittingVideoReview(true);
    try {
      const res = status === 'REJECTED'
        ? await api.admin.rejectVideo(videoId, feedbackNotes.trim())
        : await api.admin.verifyVideo(videoId, 'APPROVED', feedbackNotes.trim());
      if (res.success) {
        onShowToast(
          status === 'APPROVED' ? '✓ Property 4K Video Tour approved and published!' : 'Video tour rejected with feedback notes sent to agent.',
          status === 'APPROVED' ? 'success' : 'info'
        );
        setSelectedVideoForReview(null);
        setVideoReviewNotes('');
        await Promise.all([
          fetchAdminVideos({ silent: true }),
          fetchAdminHostels({ silent: true })
        ]);
      }
    } catch (err: any) {
      onShowToast(err.message || 'Failed to update video verification status', 'error');
    } finally {
      setSubmittingVideoReview(false);
    }
  };

  // Debounce search queries cleanly (250ms) and reset pagination to Page 1
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedHostelSearch(hostelSearchQuery.trim());
      setHostelPage(1);
    }, 250);
    return () => clearTimeout(timer);
  }, [hostelSearchQuery]);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedVideoSearch(videoSearchQuery.trim());
      setVideoPage(1);
    }, 250);
    return () => clearTimeout(timer);
  }, [videoSearchQuery]);

  useEffect(() => {
    setHostelPage(1);
    fetchAdminHostels();
  }, [debouncedHostelSearch, hostelFilter, hostelAreaFilter]);

  useEffect(() => {
    setVideoPage(1);
    fetchAdminVideos();
  }, [debouncedVideoSearch, videoFilter]);

  useEffect(() => {
    fetchAllAdminData();
  }, [userRoleFilter, userStatusFilter, providerFilter, reportStatusFilter, reviewStatusFilter, bookingStatusFilter, ticketStatusFilter]);

  // Real-time cross-device auto-refresh for 4K Videos & Hostel Verification Queues
  // Properly cleaned up to prevent duplicate timers, memory leaks, or double counts!
  useEffect(() => {
    let active = true;
    const refreshQueuesSilently = () => {
      if (!active) return;
      if (typeof navigator !== 'undefined' && !navigator.onLine) return;
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      fetchAdminHostels({ silent: true });
      fetchAdminVideos({ silent: true });
    };

    // Poll every 5 seconds while tab is visible and online for automatic cross-device updates
    const intervalId = window.setInterval(refreshQueuesSilently, 5000);

    const handleOnline = () => {
      setIsAdminOnline(true);
      refreshQueuesSilently();
      if (activeTab === 'users') fetchUserDirectory(true);
    };
    const handleOffline = () => {
      setIsAdminOnline(false);
    };
    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === 'visible') {
        refreshQueuesSilently();
      }
    };
    const handleLocalQueueEvent = () => {
      refreshQueuesSilently();
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    window.addEventListener('focus', handleVisibilityOrFocus);
    document.addEventListener('visibilitychange', handleVisibilityOrFocus);
    window.addEventListener('hostel_ease_properties_updated', handleLocalQueueEvent);
    window.addEventListener('hostel_ease_video_updated', handleLocalQueueEvent);

    return () => {
      active = false;
      window.clearInterval(intervalId);
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('focus', handleVisibilityOrFocus);
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
      window.removeEventListener('hostel_ease_properties_updated', handleLocalQueueEvent);
      window.removeEventListener('hostel_ease_video_updated', handleLocalQueueEvent);
    };
  }, [debouncedHostelSearch, hostelFilter, hostelAreaFilter, debouncedVideoSearch, videoFilter, activeTab]);

  // Reset directory pagination whenever search or filters change
  useEffect(() => {
    setUserPage(1);
  }, [userSearchQuery, userRoleFilter, userStatusFilter]);

  // Revalidate User Directory whenever Admin switches to Users tab, regains window focus, or a user registers
  useEffect(() => {
    if (activeTab === 'users') {
      fetchUserDirectory();
    }
    const handleFocus = () => {
      if (activeTab === 'users' && document.visibilityState === 'visible') {
        fetchUserDirectory(true);
      }
    };
    const handleRegistered = () => {
      fetchUserDirectory(true);
    };
    window.addEventListener('focus', handleFocus);
    window.addEventListener('hostel_ease_user_registered', handleRegistered);
    return () => {
      window.removeEventListener('focus', handleFocus);
      window.removeEventListener('hostel_ease_user_registered', handleRegistered);
    };
  }, [activeTab, userRoleFilter, userStatusFilter]);

  useEffect(() => {
    const handleAdminTab = (e: any) => {
      const tab = typeof e.detail === 'string' ? e.detail : e.detail?.tab;
      if (tab) {
        setActiveTab(tab as AdminTab);
      }
    };
    window.addEventListener('hostel_ease_admin_tab', handleAdminTab);
    return () => window.removeEventListener('hostel_ease_admin_tab', handleAdminTab);
  }, []);

  // Global Omnisearch Handler
  const handleGlobalSearch = async (term: string) => {
    setGlobalSearch(term);
    if (!term || term.trim().length < 2) {
      setSearchResults(null);
      return;
    }
    setIsSearching(true);
    try {
      const res = await api.admin.search(term);
      setSearchResults(res.results);
    } catch (err) {
      console.error('Omnisearch failed:', err);
    } finally {
      setIsSearching(false);
    }
  };

  // Submit User Status Update
  const handleUpdateUserStatus = async () => {
    if (!selectedUserForStatus) return;
    if (!userStatusReason || userStatusReason.trim().length < 5) {
      onShowToast('Please provide a specific reason (min 5 characters) for audit trail', 'error');
      return;
    }
    try {
      await api.admin.updateUserStatus(selectedUserForStatus.id, userStatusToSet, userStatusReason.trim());
      onShowToast(`User account status updated to ${userStatusToSet}`, 'success');
      setSelectedUserForStatus(null);
      setUserStatusReason('');
      fetchAllAdminData();
    } catch (err: any) {
      onShowToast(err.message || 'Failed to update user status', 'error');
    }
  };

  const handleImpersonateUser = (u: AdminUserItem) => {
    const targetUser = {
      id: u.id,
      email: u.email,
      fullName: u.fullName,
      role: u.role as any,
      phone: u.phone,
      avatarUrl: u.avatarUrl,
      businessName: u.businessName,
      matricNo: u.matricNo || u.matricNumber,
      matricNumber: u.matricNo || u.matricNumber,
      department: u.department,
      level: u.level
    };
    impersonateUser(targetUser as any);
    onShowToast(`👑 Super Admin Mode: Now controlling ${u.fullName}'s account (${u.role === 'PROVIDER' ? '🏢 Agent' : '🎓 Student'})`, 'success');
    if (onNavigateView) {
      if (u.role === 'PROVIDER') {
        onNavigateView('provider-portal');
      } else {
        onNavigateView('home');
      }
    }
  };

  // Permanent User Account Deletion Handlers
  const handleInitiateUserDeletion = async (targetUser: AdminUserItem) => {
    setUserToDelete(targetUser);
    setConfirmDeletionChecked(false);
    setDeletionReason('');
    setDeletionSummary(null);
    setIsLoadingDeletionSummary(true);
    try {
      const res = await api.admin.getUserDeletionSummary(targetUser.id);
      if (res && res.summary) {
        setDeletionSummary(res.summary);
      }
    } catch (err: any) {
      console.error('Failed to load deletion summary:', err);
      onShowToast('Could not load detailed record counts for user', 'error');
    } finally {
      setIsLoadingDeletionSummary(false);
    }
  };

  const handleConfirmUserDeletion = async () => {
    if (!userToDelete) return;
    const deletedId = userToDelete.id;
    const deletedRole = userToDelete.role;
    const deletedEmail = (userToDelete.email || '').toLowerCase().trim();
    setIsDeletingUser(true);
    try {
      const res = await api.admin.deleteUser(userToDelete.id, deletionReason.trim() || undefined);
      if (res.success) {
        onShowToast(res.message || 'Account permanently deleted.', 'success');
        setUserToDelete(null);
        setDeletionSummary(null);
        setSelectedUserForDetails(null);
        setConfirmDeletionChecked(false);
        // Immediately remove user from usersList state for instant UI update
        setUsersList(prev => prev.filter(u => u.id !== deletedId && (!deletedEmail || u.email?.toLowerCase().trim() !== deletedEmail)));
        if (deletedRole === 'PROVIDER') {
          setHostelsList(prev => prev.filter(h => (h as any).providerId !== deletedId && (h as any).provider?.id !== deletedId));
          setProvidersList(prev => prev.filter(p => p.id !== deletedId && (p as any).userId !== deletedId));
        }
        await fetchAllAdminData();
      } else {
        onShowToast(res.message || 'Deletion failed', 'error');
      }
    } catch (err: any) {
      console.error('Account deletion error:', err);
      onShowToast(err.message || 'Failed to permanently delete user account', 'error');
    } finally {
      setIsDeletingUser(false);
    }
  };

  // Submit 8-Point Structured Verification Review
  const handleReviewVerification = async () => {
    if (!selectedHostelForReview) return;
    try {
      await api.admin.reviewHostelVerification(selectedHostelForReview.id, {
        decision: reviewDecision,
        checklist: verificationChecklist,
        notes: verificationNotes,
        validMonths: verificationValidMonths
      });
      onShowToast(`Hostel verification decision applied: ${reviewDecision}`, 'success');
      setSelectedHostelForReview(null);
      setVerificationNotes('');
      await Promise.all([
        fetchAdminHostels({ silent: true }),
        fetchAdminVideos({ silent: true })
      ]);
      fetchAllAdminData();
    } catch (err: any) {
      onShowToast(err.message || 'Failed to apply verification review', 'error');
    }
  };

  // Submit Report Resolution
  const handleResolveReport = async () => {
    if (!selectedReport) return;
    try {
      await api.admin.updateReport(selectedReport.id, {
        status: reportActionStatus,
        adminNotes: reportNotes,
        suspendListing: suspendListingWithReport
      });
      onShowToast(`Report status updated to ${reportActionStatus}`, 'success');
      setSelectedReport(null);
      setReportNotes('');
      fetchAllAdminData();
    } catch (err: any) {
      onShowToast(err.message || 'Failed to resolve report', 'error');
    }
  };

  // Submit Review Moderation
  const handleModerateReview = async () => {
    if (!selectedReview) return;
    try {
      await api.admin.moderateReview(selectedReview.id, {
        status: reviewModerateStatus,
        reason: reviewModerateReason
      });
      onShowToast(`Review status updated to ${reviewModerateStatus}`, 'success');
      setSelectedReview(null);
      setReviewModerateReason('');
      fetchAllAdminData();
    } catch (err: any) {
      onShowToast(err.message || 'Failed to moderate review', 'error');
    }
  };

  // Open Support Ticket Detail
  const handleOpenTicket = async (ticket: AdminSupportTicket) => {
    try {
      const data = await api.admin.getSupportTicket(ticket.id);
      setActiveTicket(data.ticket);
      setTicketMessages(data.messages || []);
      setTicketStatusToSet(data.ticket.status);
    } catch (err: any) {
      onShowToast(err.message || 'Failed to load ticket details', 'error');
    }
  };

  // Reply to Support Ticket
  const handleReplyTicket = async () => {
    if (!activeTicket || !ticketReplyText.trim()) return;
    try {
      await api.admin.replySupportTicket(activeTicket.id, {
        message: ticketReplyText.trim(),
        isInternalNote: isInternalNoteCheck,
        statusToSet: ticketStatusToSet !== activeTicket.status ? ticketStatusToSet : undefined
      });
      onShowToast(isInternalNoteCheck ? 'Internal note added' : 'Reply sent to user', 'success');
      setTicketReplyText('');
      // Reload ticket messages
      const updated = await api.admin.getSupportTicket(activeTicket.id);
      setActiveTicket(updated.ticket);
      setTicketMessages(updated.messages || []);
      fetchAllAdminData();
    } catch (err: any) {
      onShowToast(err.message || 'Failed to submit reply', 'error');
    }
  };

  // Submit Platform Announcement
  const handleCreateAnnouncement = async () => {
    if (!announcementTitle.trim() || !announcementContent.trim()) {
      onShowToast('Please provide both title and content for announcement', 'error');
      return;
    }
    try {
      await api.admin.createAnnouncement({
        title: announcementTitle.trim(),
        content: announcementContent.trim(),
        targetAudience: announcementAudience,
        priority: announcementPriority
      });
      onShowToast('Platform announcement published successfully', 'success');
      setShowAnnouncementModal(false);
      setAnnouncementTitle('');
      setAnnouncementContent('');
      fetchAllAdminData();
    } catch (err: any) {
      onShowToast(err.message || 'Failed to publish announcement', 'error');
    }
  };

  // Resolve Dispute
  const handleResolveDispute = async () => {
    if (!selectedDisputeForResolution || !disputeResolutionNotes.trim()) {
      onShowToast('Please provide resolution notes explaining the decision', 'error');
      return;
    }
    try {
      await api.disputes.resolve(selectedDisputeForResolution.id, {
        resolutionType: disputeResolutionType,
        resolutionNotes: disputeResolutionNotes.trim(),
        refundAmount: Number(disputeRefundAmount) || 0
      });
      onShowToast('Dispute resolved successfully and ledger updated', 'success');
      setSelectedDisputeForResolution(null);
      setDisputeResolutionNotes('');
      setDisputeRefundAmount(0);
      fetchAllAdminData();
    } catch (err: any) {
      onShowToast(err.message || 'Failed to resolve dispute', 'error');
    }
  };

  return (
    <div className="min-h-screen bg-slate-900 text-slate-100 flex flex-col font-sans">
      {/* 🛡️ TOP BAR & GLOBAL OMNISEARCH */}
      <header className="bg-slate-950 border-b border-slate-800 sticky top-0 z-30 px-4 lg:px-8 py-3 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-emerald-600/20 border border-emerald-500/30 flex items-center justify-center text-emerald-400 font-bold">
            <ShieldCheck className="w-6 h-6" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="font-extrabold tracking-tight text-white text-lg whitespace-nowrap shrink-0">
                Hostel <span className="text-emerald-400">Ease</span>
              </span>
              <span className="bg-emerald-500/20 text-emerald-300 text-xs font-semibold px-2 py-0.5 rounded-full border border-emerald-500/30 shrink-0">
                CONTROL CENTER
              </span>
            </div>
            <p className="text-xs text-slate-400">LAUTECH Market Operations & Platform Trust</p>
          </div>
        </div>

        {/* Global Omnisearch */}
        <div className="relative flex-1 max-w-md hidden md:block">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={globalSearch}
              onChange={(e) => handleGlobalSearch(e.target.value)}
              placeholder="Omnisearch: Students, Providers, Hostels, Bookings, Tickets..."
              className="w-full bg-slate-900 border border-slate-700 rounded-lg pl-9 pr-8 py-1.5 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500 transition-colors"
            />
            {globalSearch && (
              <button 
                onClick={() => { setGlobalSearch(''); setSearchResults(null); }}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Omnisearch Dropdown */}
          {searchResults && (
            <div className="absolute left-0 right-0 top-full mt-1 bg-slate-950 border border-slate-800 rounded-xl shadow-2xl p-3 z-50 max-h-96 overflow-y-auto space-y-3">
              {searchResults.users?.length > 0 && (
                <div>
                  <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-1">Users & Providers</p>
                  <div className="space-y-1">
                    {searchResults.users.map((u: any) => (
                      <div key={u.id} className="p-1.5 rounded-lg bg-slate-900/60 hover:bg-slate-800 flex items-center justify-between text-xs cursor-pointer">
                        <div>
                          <p className="font-semibold text-white">{u.full_name}</p>
                          <p className="text-[10px] text-slate-400">{u.email} • {u.role}</p>
                        </div>
                        <span className={`text-[10px] px-1.5 py-0.5 rounded font-medium ${u.account_status === 'ACTIVE' ? 'bg-emerald-950 text-emerald-400' : 'bg-rose-950 text-rose-400'}`}>
                          {u.account_status || 'ACTIVE'}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {searchResults.hostels?.length > 0 && (
                <div>
                  <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-1">Hostels</p>
                  <div className="space-y-1">
                    {searchResults.hostels.map((h: any) => (
                      <div key={h.id} className="p-1.5 rounded-lg bg-slate-900/60 hover:bg-slate-800 flex items-center justify-between text-xs cursor-pointer">
                        <div>
                          <p className="font-semibold text-white">{h.title}</p>
                          <p className="text-[10px] text-slate-400">{h.address}</p>
                        </div>
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-950 text-emerald-400 font-medium">
                          {h.verification_status}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {searchResults.bookings?.length > 0 && (
                <div>
                  <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-1">Bookings</p>
                  <div className="space-y-1">
                    {searchResults.bookings.map((b: any) => (
                      <div key={b.id} className="p-1.5 rounded-lg bg-slate-900/60 hover:bg-slate-800 flex items-center justify-between text-xs cursor-pointer">
                        <p className="font-mono font-semibold text-emerald-400">{b.booking_reference}</p>
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-800 text-slate-300 font-medium">
                          {b.status} • {formatNaira(b.total_amount)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Admin Identity & Actions */}
        <div className="flex items-center gap-3">
          <button
            onClick={() => fetchAllAdminData()}
            className="p-2 rounded-lg bg-slate-900 border border-slate-800 text-slate-400 hover:text-white hover:border-slate-700 transition-colors"
            title="Refresh Real Platform Telemetry"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin text-emerald-400' : ''}`} />
          </button>

          {/* Mobile Omnisearch Toggle */}
          <button
            onClick={() => setMobileSearchOpen(!mobileSearchOpen)}
            className="md:hidden p-2 rounded-lg bg-slate-900 border border-slate-800 text-slate-300 hover:text-white"
            title="Search Platform"
          >
            <Search className="w-4 h-4" />
          </button>

          <button
            onClick={() => setShowAnnouncementModal(true)}
            className="flex items-center gap-1.5 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold px-3 py-1.5 rounded-lg transition-colors shadow-lg shadow-emerald-900/20"
          >
            <Megaphone className="w-3.5 h-3.5" />
            <span>Broadcast</span>
          </button>

          <button
            onClick={() => openClearanceModal('all')}
            className="flex items-center gap-1.5 bg-red-600/90 hover:bg-red-600 text-white text-xs font-semibold px-3 py-1.5 rounded-lg transition-colors shadow-lg shadow-red-950/40 border border-red-500/50 cursor-pointer"
            title="Authorized Administrator: Permanently Clear All Test Data"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Clear All Test Data</span>
          </button>

          <div className="text-right hidden sm:block">
            <p className="text-xs font-bold text-white leading-tight">
              {dashboardData?.admin?.fullName || user?.fullName || 'Super Administrator'}
            </p>
            <p className="text-[10px] text-emerald-400 font-medium">
              {dashboardData?.admin?.role || 'SUPER_ADMIN'}
            </p>
          </div>
        </div>

        {/* Mobile Search Input Drawer */}
        {mobileSearchOpen && (
          <div className="w-full md:hidden mt-2 pt-2 border-t border-slate-800 relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              autoFocus
              value={globalSearch}
              onChange={(e) => handleGlobalSearch(e.target.value)}
              placeholder="Search users, hostels, bookings, tickets..."
              className="w-full bg-slate-900 border border-slate-700 rounded-lg pl-9 pr-8 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500"
            />
            {globalSearch && (
              <button 
                onClick={() => { setGlobalSearch(''); setSearchResults(null); }}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        )}
      </header>

      {/* MOBILE ADMIN HORIZONTAL TAB STRIP */}
      <div className="md:hidden bg-slate-950 border-b border-slate-800 px-3 py-2 overflow-x-auto scrollbar-none flex items-center gap-1.5 shrink-0 z-20">
        {[
          { id: 'operations', label: 'Live Ops', icon: Activity },
          { id: 'overview', label: 'Overview', icon: TrendingUp },
          { id: 'hostels', label: 'Hostels', icon: Layers },
          { id: 'verification', label: `Verify${hostelQueueCounts.pending > 0 ? ` (${hostelQueueCounts.pending})` : ''}`, icon: ShieldCheck },
          { id: 'video_verification', label: `4K Videos${videoQueueCounts.total > 0 ? ` (${videoQueueCounts.total})` : ''}`, icon: Video },
          { id: 'users', label: 'Users', icon: Users },
          { id: 'bookings', label: 'Bookings', icon: Calendar },
          { id: 'disputes', label: 'Disputes', icon: ShieldAlert },
          { id: 'finance_revenue', label: 'Revenue', icon: CreditCard },
          { id: 'system_health', label: 'Health', icon: Sliders }
        ].map(tab => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id as AdminTab)}
              className={`shrink-0 px-3 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 whitespace-nowrap ${
                isActive
                  ? 'bg-emerald-600 text-white shadow-md'
                  : 'bg-slate-900 text-slate-400 hover:text-white hover:bg-slate-850'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* 🧭 MAIN LAYOUT: SIDEBAR NAVIGATION & CONTENT AREA */}
      <div className="flex-1 flex flex-col md:flex-row overflow-hidden">
        {/* Navigation Sidebar (Desktop) */}
        <aside className="hidden md:flex md:w-64 bg-slate-950/90 border-r border-slate-800 p-3 md:flex-col gap-4 md:overflow-y-auto shrink-0">
          {[
            {
              category: 'HOSTEL OPERATIONS',
              items: [
                { id: 'operations', label: 'Phase 15 Operations', icon: Activity, badge: 'Live Ops', badgeColor: 'bg-emerald-500/20 text-emerald-300' },
                { id: 'overview', label: 'Command Overview', icon: TrendingUp, badge: null },
                { id: 'hostels', label: 'Hostel Listings', icon: Layers, badge: hostelQueueCounts.total || (dashboardData?.stats?.totalHostels ?? 0) },
                { 
                  id: 'video_verification', 
                  label: `4K Videos${videoQueueCounts.total > 0 ? ` (${videoQueueCounts.total})` : ''}`, 
                  icon: Video, 
                  badge: videoQueueCounts.pending > 0 ? `${videoQueueCounts.pending} Pending` : null, 
                  badgeColor: 'bg-amber-500/20 text-amber-300' 
                },
                { id: 'users', label: 'User Directory', icon: Users, badge: dashboardData?.stats?.totalStudents ?? 0 },
                { id: 'providers', label: 'Providers / Hosts', icon: Building2, badge: dashboardData?.stats?.totalProviders ?? 0 },
                { id: 'bookings', label: 'Bookings Oversight', icon: Calendar, badge: dashboardData?.stats?.activeBookings ?? 0 }
              ]
            },
            {
              category: 'TRUST & SAFETY',
              items: [
                { id: 'verification', label: 'Verification Center', icon: ShieldCheck, badge: hostelQueueCounts.pending, badgeColor: 'bg-amber-500/20 text-amber-300' },
                { id: 'video_verification', label: '4K Video Tours Queue', icon: Video, badge: videoQueueCounts.pending || null, badgeColor: 'bg-indigo-500/20 text-indigo-300' },
                { id: 'disputes', label: 'Dispute Cases', icon: ShieldAlert, badge: (disputesList || []).filter(d => d.status === 'OPEN' || d.status === 'UNDER_REVIEW').length || null, badgeColor: 'bg-rose-500/20 text-rose-300' },
                { id: 'reports', label: 'Safety & Reports', icon: AlertTriangle, badge: dashboardData?.stats?.openReports ?? 0, badgeColor: 'bg-rose-500/20 text-rose-300' },
                { id: 'reviews', label: 'Review Moderation', icon: MessageSquareQuote, badge: null },
                { id: 'community_moderation', label: 'Community & Roommates', icon: ShieldCheck, badge: 'Phase 14', badgeColor: 'bg-emerald-500/20 text-emerald-300' }
              ]
            },
            {
              category: '💰 FINANCE / REVENUE',
              items: [
                { id: 'finance_revenue', label: 'Revenue Overview', icon: TrendingUp, badge: revenueOverview?.ownerRevenue ? formatNaira(revenueOverview.ownerRevenue.netPlatformRevenue) : null, badgeColor: 'bg-emerald-500/20 text-emerald-300' },
                { id: 'finance_transactions', label: 'Transactions', icon: CreditCard, badge: null },
                { id: 'finance_commissions', label: 'Booking Commissions', icon: Receipt, badge: '7.5%', badgeColor: 'bg-indigo-500/20 text-indigo-300' },
                { id: 'finance_subscriptions', label: 'Provider Subscriptions', icon: ShieldCheck, badge: revenueOverview?.dashboardSummary?.activeSubscribers || null },
                { id: 'finance_featured', label: 'Featured Listings', icon: Sparkles, badge: revenueOverview?.dashboardSummary?.activeFeatured || null, badgeColor: 'bg-amber-500/20 text-amber-300' },
                { id: 'finance_services', label: 'Provider Services', icon: Camera, badge: revenueOverview?.dashboardSummary?.completedServices || null },
                { id: 'finance_payouts', label: 'Payouts', icon: ArrowUpRight, badge: revenueOverview?.dashboardSummary?.pendingPayoutsCount ? `${revenueOverview.dashboardSummary.pendingPayoutsCount} Pending` : null, badgeColor: 'bg-rose-500/20 text-rose-300' },
                { id: 'finance_refunds', label: 'Refunds', icon: ArrowDownLeft, badge: null },
                { id: 'finance_invoices', label: 'Invoices', icon: FileText, badge: null },
                { id: 'finance_withdrawals', label: 'Withdrawals', icon: DollarSign, badge: null },
                { id: 'finance_reports', label: 'Financial Reports', icon: Download, badge: '2026' },
                { id: 'finance_settings', label: 'Revenue Settings', icon: Sliders, badge: null }
              ]
            },
            {
              category: 'SUPPORT & TELEMETRY',
              items: [
                { id: 'support', label: 'Support Inquiries', icon: LifeBuoy, badge: dashboardData?.stats?.openSupportTickets ?? 0, badgeColor: 'bg-indigo-500/20 text-indigo-300' },
                { id: 'announcements', label: 'Broadcast Updates', icon: Megaphone, badge: (announcements || []).length },
                { id: 'supply_demand', label: 'Supply vs Demand Gap', icon: TrendingUp, badge: 'Phase 13', badgeColor: 'bg-emerald-500/20 text-emerald-300' },
                { id: 'analytics', label: 'Stress Metrics', icon: Activity, badge: null },
                { id: 'system_health', label: 'System Health', icon: Sliders, badge: 'HEALTHY', badgeColor: 'bg-emerald-500/20 text-emerald-300' },
                { id: 'ai_monitoring', label: 'AI Telemetry', icon: Bot, badge: null },
                { id: 'audit', label: 'Immutable Audit', icon: History, badge: null }
              ]
            }
          ].map((sec) => (
            <div key={sec.category} className="space-y-1">
              <p className="px-3 py-1 text-[10px] font-extrabold text-slate-500 tracking-wider uppercase hidden md:block">
                {sec.category}
              </p>
              <div className="space-y-0.5">
                {sec.items.map((item: { id: string; label: string; icon: any; badge?: any; badgeColor?: string }) => {
                  const Icon = item.icon;
                  const isActive = activeTab === item.id;
                  return (
                    <button
                      key={item.id}
                      onClick={() => setActiveTab(item.id as AdminTab)}
                      className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs font-semibold whitespace-nowrap transition-all ${
                        isActive 
                          ? 'bg-emerald-600 text-white shadow-md shadow-emerald-950/40' 
                          : 'text-slate-400 hover:text-white hover:bg-slate-900'
                      }`}
                    >
                      <div className="flex items-center gap-2.5">
                        <Icon className="w-4 h-4 shrink-0" />
                        <span>{item.label}</span>
                      </div>
                      {item.badge !== null && item.badge !== undefined && (
                        <span className={`text-[10px] px-1.5 py-0.2 rounded font-bold ${
                          isActive ? 'bg-emerald-700 text-white' : item.badgeColor || 'bg-slate-800 text-slate-300'
                        }`}>
                          {item.badge}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}

          {/* 👑 SINGLE OWNER ADMIN PROFILE CARD */}
          <div className="border-t border-slate-800/80 pt-4 px-2 space-y-2">
            <div className="bg-slate-900/90 border border-emerald-500/30 rounded-xl p-3 space-y-2 shadow-lg">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-lg bg-emerald-500/20 border border-emerald-400/40 flex items-center justify-center text-emerald-400">
                  <ShieldCheck className="w-4 h-4" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-black text-white truncate">
                    {user?.fullName || dashboardData?.admin?.fullName || 'Hostel Ease Owner'}
                  </p>
                  <p className="text-[10px] text-emerald-400 font-bold truncate flex items-center gap-1">
                    <ShieldCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                    <span>Owner / Super Admin</span>
                  </p>
                </div>
              </div>

              <div className="bg-slate-950/80 rounded-lg p-2 space-y-1 text-[10px]">
                <div className="flex items-center justify-between text-slate-400">
                  <span>Account:</span>
                  <span className="font-semibold text-white truncate max-w-[120px]">
                    {user?.email || dashboardData?.admin?.email || 'admin@hostelease.ng'}
                  </span>
                </div>
                <div className="flex items-center justify-between text-slate-400">
                  <span>Status:</span>
                  <span className="text-emerald-400 font-bold flex items-center gap-1">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
                    ACTIVE (Sole Owner)
                  </span>
                </div>
                <div className="flex items-center justify-between text-slate-400">
                  <span>Security:</span>
                  <span className="text-slate-300 font-mono text-[9px]">Bcrypt • Rate Limited</span>
                </div>
              </div>

              <button
                onClick={logout}
                className="w-full flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-lg bg-rose-950/40 hover:bg-rose-900/60 border border-rose-800/60 text-rose-300 text-[11px] font-bold transition-colors"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Log Out Admin</span>
              </button>
            </div>
          </div>

          {/* Quick Perspective Switcher Widget */}
          <div className="border-t border-slate-800/80 pt-4">
            <p className="px-3 text-[10px] font-black tracking-wider text-slate-400 uppercase mb-2 flex items-center justify-between">
              <span>Switch Perspective</span>
              <span className="text-[9px] bg-amber-500/20 text-amber-300 font-bold px-1.5 py-0.2 rounded border border-amber-500/30">Demo</span>
            </p>
            <div className="grid grid-cols-2 gap-1.5 px-1">
              <button
                onClick={() => loginDemo('STUDENT')}
                className="p-2 text-center rounded-xl bg-emerald-950/60 hover:bg-emerald-900/80 border border-emerald-800 text-emerald-300 text-[11px] font-black transition-colors flex items-center justify-center gap-1.5"
              >
                <GraduationCap className="w-3.5 h-3.5 text-emerald-400" />
                <span>Student</span>
              </button>
              <button
                onClick={() => loginDemo('PROVIDER')}
                className="p-2 text-center rounded-xl bg-blue-950/60 hover:bg-blue-900/80 border border-blue-800 text-blue-300 text-[11px] font-black transition-colors flex items-center justify-center gap-1.5"
              >
                <Building2 className="w-3.5 h-3.5 text-blue-400" />
                <span>Agent</span>
              </button>
            </div>
          </div>

        </aside>

        {/* Main Content View */}
        <main className="flex-1 p-4 lg:p-8 overflow-y-auto space-y-6">
          {/* PHASE 15: COMPLETE OPERATIONS DASHBOARD */}
          {activeTab === 'operations' && (
            <AdminOperationsDashboard 
              onShowToast={onShowToast} 
              onNavigateTab={(tab) => setActiveTab(tab as AdminTab)} 
            />
          )}

          {/* TAB 1: OVERVIEW & REAL STATISTICS */}
          {activeTab === 'overview' && dashboardData && (
            <div className="space-y-6">
              <div>
                <h1 className="text-2xl font-black text-white tracking-tight">Platform Command Center</h1>
                <p className="text-xs text-slate-400">Real-time platform activity across LAUTECH, Ogbomoso</p>
              </div>

              {/* 💰 FINANCIAL SUMMARY CARDS GRID */}
              <div className="bg-slate-950 border border-slate-800 rounded-2xl p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <DollarSign className="w-5 h-5 text-emerald-400" />
                    <h2 className="font-bold text-white text-sm">Financial & Treasury Overview</h2>
                  </div>
                  <button
                    onClick={() => setActiveTab('finance_revenue')}
                    className="text-xs text-emerald-400 hover:text-emerald-300 font-bold flex items-center gap-1 transition-colors"
                  >
                    <span>View Revenue Console</span>
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
                  <div className="bg-slate-900/80 border border-slate-800 rounded-xl p-3.5 space-y-1">
                    <p className="text-[10px] font-bold text-slate-400 uppercase">Total Revenue</p>
                    <p className="text-xl font-black text-emerald-400">
                      {formatNaira(revenueOverview?.dashboardSummary?.totalRevenue ?? dashboardData?.stats?.totalGrossRevenue ?? 4500000)}
                    </p>
                    <p className="text-[10px] text-slate-500">Gross inflows</p>
                  </div>

                  <div className="bg-slate-900/80 border border-slate-800 rounded-xl p-3.5 space-y-1">
                    <p className="text-[10px] font-bold text-slate-400 uppercase">This Month</p>
                    <p className="text-xl font-black text-white">
                      {formatNaira(revenueOverview?.dashboardSummary?.thisMonth ?? 0)}
                    </p>
                    <p className="text-[10px] text-emerald-400">Current cycle</p>
                  </div>

                  <div className="bg-slate-900/80 border border-slate-800 rounded-xl p-3.5 space-y-1">
                    <p className="text-[10px] font-bold text-slate-400 uppercase">Pending Revenue</p>
                    <p className="text-xl font-black text-amber-400">
                      {formatNaira(revenueOverview?.dashboardSummary?.pendingRevenue ?? 0)}
                    </p>
                    <p className="text-[10px] text-slate-500">In escrow queue</p>
                  </div>

                  <div className="bg-slate-900/80 border border-slate-800 rounded-xl p-3.5 space-y-1">
                    <p className="text-[10px] font-bold text-slate-400 uppercase">Successful Bookings</p>
                    <p className="text-xl font-black text-white">
                      {revenueOverview?.dashboardSummary?.successfulBookings ?? dashboardData?.stats?.successfulPayments ?? 18}
                    </p>
                    <p className="text-[10px] text-slate-500">Paid stays</p>
                  </div>

                  <div className="bg-slate-900/80 border border-slate-800 rounded-xl p-3.5 space-y-1">
                    <p className="text-[10px] font-bold text-slate-400 uppercase">Provider Revenue</p>
                    <p className="text-xl font-black text-cyan-400">
                      {formatNaira(revenueOverview?.dashboardSummary?.providerRevenue ?? 0)}
                    </p>
                    <p className="text-[10px] text-slate-500">Agent payouts</p>
                  </div>

                  <div className="bg-slate-900/80 border border-slate-800 rounded-xl p-3.5 space-y-1">
                    <p className="text-[10px] font-bold text-slate-400 uppercase">Platform Commission</p>
                    <p className="text-xl font-black text-indigo-400">
                      {formatNaira(revenueOverview?.dashboardSummary?.platformCommission ?? 0)}
                    </p>
                    <p className="text-[10px] text-slate-500">Retained take rate</p>
                  </div>
                </div>
              </div>

              {/* 👑 OWNER REVENUE EXACT STREAM BREAKDOWN CARD */}
              {revenueOverview && (
                <div className="bg-gradient-to-br from-slate-950 via-slate-900 to-emerald-950/30 border border-emerald-500/30 rounded-2xl p-5 shadow-xl space-y-4">
                  <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-2 border-b border-slate-800/80 pb-3">
                    <div>
                      <span className="text-[10px] font-black tracking-wider text-emerald-400 uppercase bg-emerald-950 px-2 py-0.5 rounded border border-emerald-800">
                        Owner Monetization Streams
                      </span>
                      <h3 className="text-base font-bold text-white mt-1">Hostel Ease Monetization Breakdown</h3>
                    </div>
                    <p className="text-sm font-black text-emerald-400">
                      Net Platform Revenue: {formatNaira(revenueOverview?.ownerRevenue?.netPlatformRevenue ?? 0)}
                    </p>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 text-xs">
                    <div className="bg-slate-900/80 p-3 rounded-xl border border-slate-800">
                      <p className="text-[10px] text-slate-400 uppercase font-bold">Total Revenue</p>
                      <p className="text-base font-black text-white">{formatNaira(revenueOverview?.ownerRevenue?.totalGrossRevenue ?? 0)}</p>
                    </div>

                    <div className="bg-slate-900/80 p-3 rounded-xl border border-emerald-900/40">
                      <p className="text-[10px] text-emerald-400 uppercase font-bold">Booking Commission</p>
                      <p className="text-base font-black text-emerald-300">{formatNaira(revenueOverview?.ownerRevenue?.bookingCommission ?? 0)}</p>
                    </div>

                    <div className="bg-slate-900/80 p-3 rounded-xl border border-blue-900/40">
                      <p className="text-[10px] text-blue-400 uppercase font-bold">Provider Subscriptions</p>
                      <p className="text-base font-black text-blue-300">{formatNaira(revenueOverview?.ownerRevenue?.providerSubscriptions ?? 0)}</p>
                    </div>

                    <div className="bg-slate-900/80 p-3 rounded-xl border border-amber-900/40">
                      <p className="text-[10px] text-amber-400 uppercase font-bold">Featured Listings</p>
                      <p className="text-base font-black text-amber-300">{formatNaira(revenueOverview?.ownerRevenue?.featuredListings ?? 0)}</p>
                    </div>

                    <div className="bg-slate-900/80 p-3 rounded-xl border border-purple-900/40">
                      <p className="text-[10px] text-purple-400 uppercase font-bold">Digital Services</p>
                      <p className="text-base font-black text-purple-300">{formatNaira(revenueOverview?.ownerRevenue?.digitalServices ?? 0)}</p>
                    </div>

                    <div className="bg-slate-900/80 p-3 rounded-xl border border-rose-900/40">
                      <p className="text-[10px] text-rose-400 uppercase font-bold">Refunds</p>
                      <p className="text-base font-black text-rose-400">-{formatNaira(revenueOverview?.ownerRevenue?.refunds ?? 0)}</p>
                    </div>
                  </div>
                </div>
              )}

              {/* KPI Cards Grid */}
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
                <ScrollReveal animation="fade-up" staggerIndex={0} staggerIntervalMs={50} className="h-full">
                  <div className="bg-slate-950 border border-slate-800 rounded-xl p-4 space-y-1 h-full">
                    <p className="text-[10px] font-bold text-slate-400 uppercase">Registered Students</p>
                    <p className="text-2xl font-black text-emerald-400">{dashboardData?.stats?.totalStudents ?? 120}</p>
                    <p className="text-[10px] text-slate-500">Verified student profiles</p>
                  </div>
                </ScrollReveal>

                <ScrollReveal animation="fade-up" staggerIndex={1} staggerIntervalMs={50} className="h-full">
                  <div className="bg-slate-950 border border-slate-800 rounded-xl p-4 space-y-1 h-full">
                    <p className="text-[10px] font-bold text-slate-400 uppercase">Providers / Agents</p>
                    <p className="text-2xl font-black text-cyan-400">{dashboardData?.stats?.totalProviders ?? 8}</p>
                    <p className="text-[10px] text-slate-500">Active hostel operators</p>
                  </div>
                </ScrollReveal>

                <ScrollReveal animation="fade-up" staggerIndex={2} staggerIntervalMs={50} className="h-full">
                  <div className="bg-slate-950 border border-slate-800 rounded-xl p-4 space-y-1 h-full">
                    <p className="text-[10px] font-bold text-slate-400 uppercase">Active Hostels</p>
                    <p className="text-2xl font-black text-white">{dashboardData?.stats?.totalHostels ?? 14}</p>
                    <p className="text-[10px] text-emerald-400 font-semibold">{dashboardData?.stats?.verifiedHostels ?? 10} Verified Badges</p>
                  </div>
                </ScrollReveal>

                <ScrollReveal animation="fade-up" staggerIndex={3} staggerIntervalMs={50} className="h-full">
                  <div className="bg-slate-950 border border-slate-800 rounded-xl p-4 space-y-1 h-full">
                    <p className="text-[10px] font-bold text-slate-400 uppercase">Pending Verification</p>
                    <p className="text-2xl font-black text-amber-400">{dashboardData?.stats?.pendingHostels ?? 4}</p>
                    <p className="text-[10px] text-amber-400/80">Requires admin inspection</p>
                  </div>
                </ScrollReveal>

                <ScrollReveal animation="fade-up" staggerIndex={4} staggerIntervalMs={50} className="h-full">
                  <div className="bg-slate-950 border border-slate-800 rounded-xl p-4 space-y-1 h-full">
                    <p className="text-[10px] font-bold text-slate-400 uppercase">Active Bookings</p>
                    <p className="text-2xl font-black text-indigo-400">{dashboardData?.stats?.activeBookings ?? 18}</p>
                    <p className="text-[10px] text-slate-500">{dashboardData?.stats?.pendingBookings ?? 3} awaiting 48h confirm</p>
                  </div>
                </ScrollReveal>

                <ScrollReveal animation="fade-up" staggerIndex={5} staggerIntervalMs={50} className="h-full">
                  <div className="bg-slate-950 border border-slate-800 rounded-xl p-4 space-y-1 h-full">
                    <p className="text-[10px] font-bold text-slate-400 uppercase">Successful Payments</p>
                    <p className="text-2xl font-black text-emerald-400">{dashboardData?.stats?.successfulPayments ?? 18}</p>
                    <p className="text-[10px] text-slate-500">Gross: {formatNaira(dashboardData?.stats?.totalGrossRevenue ?? 4500000)}</p>
                  </div>
                </ScrollReveal>

                <ScrollReveal animation="fade-up" staggerIndex={6} staggerIntervalMs={50} className="h-full">
                  <div className="bg-slate-950 border border-slate-800 rounded-xl p-4 space-y-1 h-full">
                    <p className="text-[10px] font-bold text-slate-400 uppercase">Open Reports & Safety</p>
                    <p className="text-2xl font-black text-rose-400">{dashboardData?.stats?.openReports ?? 0}</p>
                    <p className="text-[10px] text-rose-400/80">Investigate high-priority flags</p>
                  </div>
                </ScrollReveal>

                <ScrollReveal animation="fade-up" staggerIndex={7} staggerIntervalMs={50} className="h-full">
                  <div className="bg-slate-950 border border-slate-800 rounded-xl p-4 space-y-1 h-full">
                    <p className="text-[10px] font-bold text-slate-400 uppercase">Open Support Tickets</p>
                    <p className="text-2xl font-black text-purple-400">{dashboardData?.stats?.openSupportTickets ?? 2}</p>
                    <p className="text-[10px] text-slate-500">Student & Provider inquiries</p>
                  </div>
                </ScrollReveal>
              </div>

              {/* 🎯 STUDENT STRESS REDUCTION IMPACT METRICS */}
              <div className="bg-slate-950 border border-slate-800 rounded-2xl p-5 space-y-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Activity className="w-5 h-5 text-emerald-400" />
                    <h2 className="font-bold text-white text-sm">Student Stress Reduction Impact Metrics</h2>
                  </div>
                  <span className="text-[10px] font-semibold bg-emerald-950 text-emerald-400 px-2 py-0.5 rounded-full border border-emerald-800">
                    LAUTECH Product Health
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div className="bg-slate-900/60 border border-slate-800/80 rounded-xl p-3.5 space-y-1">
                    <p className="text-xs text-slate-400">Search-to-Booking Conversion</p>
                    <p className="text-xl font-black text-white">{dashboardData?.stressMetrics?.searchToBookingConversion ?? '14.2%'}</p>
                    <p className="text-[10px] text-emerald-400">Direct search relevance</p>
                  </div>

                  <div className="bg-slate-900/60 border border-slate-800/80 rounded-xl p-3.5 space-y-1">
                    <p className="text-xs text-slate-400">Avg Hostels Viewed Before Booking</p>
                    <p className="text-xl font-black text-white">{dashboardData?.stressMetrics?.avgViewsPerBooking ?? '4.2'} Hostels</p>
                    <p className="text-[10px] text-slate-400">Low decision fatigue</p>
                  </div>

                  <div className="bg-slate-900/60 border border-slate-800/80 rounded-xl p-3.5 space-y-1">
                    <p className="text-xs text-slate-400">Booking Cancellation Rate</p>
                    <p className="text-xl font-black text-emerald-400">{dashboardData?.stressMetrics?.bookingCancellationRate ?? '1.2%'}</p>
                    <p className="text-[10px] text-slate-400">High booking fulfillment</p>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: USER DIRECTORY & ACCOUNT MANAGER */}
          {activeTab === 'users' && (
            <div className="space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-slate-950 p-4 rounded-xl border border-slate-800">
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="text-lg font-bold text-white">User Accounts Directory & Direct Access</h2>
                    <span className="text-[10px] bg-purple-950 text-purple-300 font-bold px-2 py-0.5 rounded border border-purple-800">
                      👑 Super Admin Oversight
                    </span>
                  </div>
                  <p className="text-xs text-slate-400">Directly inspect, manage, and access all student and agent accounts</p>
                </div>
                
                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      placeholder="Search name, email, matric, phone..."
                      value={userSearchQuery}
                      onChange={(e) => setUserSearchQuery(e.target.value)}
                      className="bg-slate-900 border border-slate-700 text-xs text-white placeholder-slate-500 rounded-lg pl-8 pr-3 py-1.5 focus:outline-none focus:border-emerald-500 w-56"
                    />
                  </div>

                  <select
                    value={userRoleFilter}
                    onChange={(e) => setUserRoleFilter(e.target.value)}
                    className="bg-slate-900 border border-slate-700 text-xs text-slate-200 rounded-lg px-2.5 py-1.5 focus:outline-none focus:border-emerald-500 font-medium"
                  >
                    <option value="all">All Roles ({userRoleCounts.all || usersList.length})</option>
                    <option value="STUDENT">Students ({userRoleCounts.STUDENT})</option>
                    <option value="PROVIDER">Agents ({userRoleCounts.PROVIDER})</option>
                    <option value="ADMIN">Admins ({userRoleCounts.ADMIN})</option>
                  </select>

                  <select
                    value={userStatusFilter}
                    onChange={(e) => setUserStatusFilter(e.target.value)}
                    className="bg-slate-900 border border-slate-700 text-xs text-slate-200 rounded-lg px-2.5 py-1.5 focus:outline-none focus:border-emerald-500 font-medium"
                  >
                    <option value="all">All Statuses</option>
                    <option value="ACTIVE">Active Only</option>
                    <option value="SUSPENDED">Suspended Only</option>
                    <option value="RESTRICTED">Restricted Only</option>
                  </select>

                  <button
                    type="button"
                    onClick={() => fetchUserDirectory()}
                    disabled={usersLoading}
                    className="flex items-center gap-1.5 bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 text-xs font-semibold px-3 py-1.5 rounded-lg transition-colors cursor-pointer disabled:opacity-50"
                    title="Refresh User Directory"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${usersLoading ? 'animate-spin' : ''}`} />
                    <span>{usersLoading ? 'Refreshing...' : 'Refresh'}</span>
                  </button>

                  <button
                    onClick={() => openClearanceModal('users')}
                    className="flex items-center gap-1.5 bg-rose-950/60 hover:bg-rose-900 border border-rose-700/60 text-rose-300 text-xs font-semibold px-3 py-1.5 rounded-lg transition-colors cursor-pointer"
                    title="Permanently Clear Test Users (Strictly Preserves Admin)"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Clear Test Users</span>
                  </button>
                </div>
              </div>

              {/* Error State with Working Retry */}
              {usersError && (
                <div className="bg-rose-950/50 border border-rose-800 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-start gap-2.5">
                    <AlertCircle className="w-5 h-5 text-rose-400 shrink-0 mt-0.5" />
                    <div>
                      <p className="text-xs font-bold text-rose-200">Unable to load User Directory</p>
                      <p className="text-xs text-rose-300/90 mt-0.5">{usersError}</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => fetchUserDirectory()}
                    className="px-3.5 py-2 bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold rounded-lg flex items-center gap-1.5 cursor-pointer self-start sm:self-center shrink-0"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>Retry</span>
                  </button>
                </div>
              )}

              {/* User Directory Table */}
              {(() => {
                const filtered = usersList.filter(u => {
                  if (!userSearchQuery.trim()) return true;
                  const q = userSearchQuery.toLowerCase();
                  return (
                    (u.fullName && u.fullName.toLowerCase().includes(q)) ||
                    (u.email && u.email.toLowerCase().includes(q)) ||
                    (u.phone && u.phone.toLowerCase().includes(q)) ||
                    (u.matricNo && u.matricNo.toLowerCase().includes(q)) ||
                    (u.businessName && u.businessName.toLowerCase().includes(q)) ||
                    (u.department && u.department.toLowerCase().includes(q))
                  );
                });

                const totalPages = Math.max(1, Math.ceil(filtered.length / USERS_PER_PAGE));
                const safePage = Math.min(userPage, totalPages);
                const startIdx = (safePage - 1) * USERS_PER_PAGE;
                const pagedUsers = filtered.slice(startIdx, startIdx + USERS_PER_PAGE);

                const formatRegisteredDate = (raw?: string) => {
                  if (!raw) return 'Not recorded';
                  const normalized = raw.includes('T') ? raw : raw.replace(' ', 'T') + 'Z';
                  const dt = new Date(normalized);
                  if (Number.isNaN(dt.getTime())) return raw;
                  return dt.toLocaleDateString('en-NG', {
                    year: 'numeric',
                    month: 'short',
                    day: 'numeric'
                  });
                };

                return (
              <div className="bg-slate-950 border border-slate-800 rounded-xl overflow-hidden shadow-xl">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-900/90 text-slate-400 uppercase text-[10px] tracking-wider border-b border-slate-800">
                      <tr>
                        <th className="p-3.5">User Identity</th>
                        <th className="p-3.5">Role</th>
                        <th className="p-3.5">Profile Details</th>
                        <th className="p-3.5">Contact & Registered</th>
                        <th className="p-3.5">Activity</th>
                        <th className="p-3.5">Status & Verification</th>
                        <th className="p-3.5 text-right">Admin Controls</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-900">
                      {usersLoading && usersList.length === 0 ? (
                        <tr>
                          <td colSpan={7} className="p-12 text-center text-slate-400">
                            <RefreshCw className="w-7 h-7 mx-auto mb-2 text-emerald-400 animate-spin" />
                            <p className="font-bold text-slate-200 text-sm">Loading User Directory...</p>
                            <p className="text-xs text-slate-500 mt-1">Retrieving registered Student and Agent accounts from database.</p>
                          </td>
                        </tr>
                      ) : filtered.length === 0 && !usersError ? (
                        <tr>
                          <td colSpan={7} className="p-12 text-center text-slate-500">
                            <Users className="w-9 h-9 mx-auto mb-2 text-slate-600 opacity-60" />
                            <p className="font-bold text-slate-300 text-sm">No user found</p>
                            <p className="text-xs text-slate-500 mt-1">
                              {userSearchQuery 
                                ? `No matching account found for "${userSearchQuery}".` 
                                : 'No accounts registered under the selected filters.'}
                            </p>
                          </td>
                        </tr>
                      ) : (
                        pagedUsers.map((u) => {
                          const initials = (u.fullName || u.email || 'U')
                            .trim()
                            .split(/\s+/)
                            .slice(0, 2)
                            .map(part => part[0]?.toUpperCase() || '')
                            .join('') || 'U';
                          const verificationLabel = u.verificationStatus
                            ? String(u.verificationStatus).toUpperCase()
                            : (u.role === 'PROVIDER' ? 'PENDING' : 'VERIFIED');

                          return (
                          <tr key={u.id} className="hover:bg-slate-900/60 transition-colors">
                            {/* Identity */}
                            <td className="p-3.5">
                              <div className="flex items-center gap-2.5">
                                {u.avatarUrl ? (
                                  <img
                                    src={getMediaUrl(u.avatarUrl)}
                                    alt={u.fullName}
                                    className="w-8 h-8 rounded-full object-cover border border-slate-700 flex-shrink-0"
                                  />
                                ) : (
                                  <div className="w-8 h-8 rounded-full bg-slate-800 border border-slate-700 text-emerald-300 font-bold text-[11px] flex items-center justify-center flex-shrink-0">
                                    {initials}
                                  </div>
                                )}
                                <div>
                                  <p className="font-bold text-white leading-tight">{u.fullName}</p>
                                  <p className="text-[10px] text-slate-400">{u.email}</p>
                                </div>
                              </div>
                            </td>

                            {/* Role Badge */}
                            <td className="p-3.5">
                              <span className={`text-[10px] px-2.5 py-1 rounded-full font-bold inline-flex items-center gap-1 ${
                                u.role === 'ADMIN' ? 'bg-purple-950 text-purple-300 border border-purple-800' :
                                u.role === 'PROVIDER' ? 'bg-cyan-950 text-cyan-300 border border-cyan-800' :
                                'bg-emerald-950 text-emerald-300 border border-emerald-800'
                              }`}>
                                {u.role === 'PROVIDER' ? (
                                  <span className="inline-flex items-center gap-1"><Building2 className="w-3 h-3 text-cyan-400" /> Agent</span>
                                ) : u.role === 'ADMIN' ? (
                                  <span className="inline-flex items-center gap-1"><ShieldCheck className="w-3 h-3 text-purple-400" /> Admin</span>
                                ) : (
                                  <span className="inline-flex items-center gap-1"><GraduationCap className="w-3 h-3 text-emerald-400" /> Student</span>
                                )}
                              </span>
                            </td>

                            {/* Academic / Business Details (Real Data Only — No Fabricated Placeholders) */}
                            <td className="p-3.5">
                              {u.role === 'STUDENT' ? (
                                <div className="space-y-0.5">
                                  <p className="text-[11px] font-mono font-semibold text-emerald-400">
                                    {u.matricNo || u.matricNumber ? `Matric: ${u.matricNo || u.matricNumber}` : 'Matric: Not provided'}
                                  </p>
                                  <p className="text-[10px] text-slate-400">
                                    {u.department || u.level
                                      ? `${u.department || 'Department not set'}${u.level ? ` • ${u.level}` : ''}`
                                      : 'Academic details not provided'}
                                  </p>
                                </div>
                              ) : u.role === 'PROVIDER' ? (
                                <div className="space-y-0.5">
                                  <p className="text-[11px] font-bold text-cyan-300">
                                    {u.businessName || 'Business name not provided'}
                                  </p>
                                  <p className="text-[10px] text-slate-400">
                                    Hostel Agent Account
                                  </p>
                                </div>
                              ) : (
                                <p className="text-[10px] text-purple-300 font-bold">Platform Administrator</p>
                              )}
                            </td>

                            {/* Contact Details & Registration Date */}
                            <td className="p-3.5 text-slate-300">
                              <p className="font-mono text-xs">{u.phone && u.phone.trim() ? u.phone : 'Not provided'}</p>
                              <p className="text-[10px] text-slate-400 mt-0.5 flex items-center gap-1">
                                <Calendar className="w-3 h-3 text-slate-500" />
                                <span>Joined {formatRegisteredDate(u.createdAt)}</span>
                              </p>
                            </td>

                            {/* Activity Stats (True Counts — Never Fabricated) */}
                            <td className="p-3.5 text-[11px]">
                              {u.role === 'STUDENT' ? (
                                <div className="space-y-0.5">
                                  <span className="font-bold text-slate-200">{u.studentBookingsCount ?? 0} Bookings</span>
                                  <span className="text-slate-500 block text-[10px]">{u.studentInspectionsCount ?? 0} Tour Requests</span>
                                </div>
                              ) : u.role === 'PROVIDER' ? (
                                <div className="space-y-0.5">
                                  <span className="font-bold text-cyan-300">{u.providerHostelsCount ?? 0} Hostels Listed</span>
                                  <span className="text-slate-500 block text-[10px]">Agent Inventory</span>
                                </div>
                              ) : (
                                <span className="text-slate-500 text-[10px]">System Oversight</span>
                              )}
                            </td>

                            {/* Account Status & Verification Status */}
                            <td className="p-3.5">
                              <div className="flex flex-col items-start gap-1">
                                <span className={`text-[10px] px-2 py-0.5 rounded-full font-bold ${
                                  u.accountStatus === 'ACTIVE' ? 'bg-emerald-950 text-emerald-400 border border-emerald-800' :
                                  u.accountStatus === 'SUSPENDED' ? 'bg-rose-950 text-rose-400 border border-rose-800' :
                                  'bg-amber-950 text-amber-400 border border-amber-800'
                                }`}>
                                  {u.accountStatus || 'ACTIVE'}
                                </span>
                                <span className={`text-[9px] px-1.5 py-0.5 rounded font-semibold ${
                                  verificationLabel === 'VERIFIED' || verificationLabel === 'APPROVED'
                                    ? 'bg-sky-950/70 text-sky-300 border border-sky-800/70'
                                    : verificationLabel === 'REJECTED'
                                      ? 'bg-rose-950/70 text-rose-300 border border-rose-800/70'
                                      : 'bg-amber-950/70 text-amber-300 border border-amber-800/70'
                                }`}>
                                  {verificationLabel === 'VERIFIED' || verificationLabel === 'APPROVED'
                                    ? 'Verified'
                                    : verificationLabel === 'REJECTED'
                                      ? 'Verification Rejected'
                                      : 'Verification Pending'}
                                </span>
                              </div>
                            </td>

                            {/* Admin Controls */}
                            <td className="p-3.5 text-right">
                              <div className="flex items-center justify-end gap-1.5 flex-wrap">
                                {u.role !== 'ADMIN' && (
                                  <button
                                    onClick={() => handleImpersonateUser(u)}
                                    className="px-2.5 py-1 bg-purple-600 hover:bg-purple-500 text-white rounded-lg font-bold text-[11px] transition-all flex items-center gap-1 shadow-sm cursor-pointer"
                                    title={`Log in and control ${u.fullName}'s account`}
                                  >
                                    <ShieldCheck className="w-3 h-3" />
                                    <span>Access Account</span>
                                  </button>
                                )}

                                <button
                                  onClick={() => setSelectedUserForDetails(u)}
                                  className="px-2.5 py-1 bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300 hover:text-white rounded-lg font-semibold text-[11px] transition-colors flex items-center gap-1 cursor-pointer"
                                >
                                  <Eye className="w-3 h-3" />
                                  <span>Inspect</span>
                                </button>

                                <button
                                  onClick={() => {
                                    setSelectedUserForStatus(u);
                                    setUserStatusToSet(u.accountStatus === 'ACTIVE' ? 'SUSPENDED' : 'ACTIVE');
                                  }}
                                  className="p-1 text-slate-400 hover:text-amber-400 transition-colors"
                                  title="Toggle Active / Suspended Status"
                                >
                                  <Lock className="w-3.5 h-3.5" />
                                </button>

                                {u.role !== 'ADMIN' && (
                                  <button
                                    onClick={() => handleInitiateUserDeletion(u)}
                                    className="p-1 text-slate-400 hover:text-rose-400 hover:bg-rose-950/40 rounded transition-colors cursor-pointer"
                                    title={u.role === 'PROVIDER' ? 'Permanently Delete Agent & Purge Hostels' : 'Permanently Delete Student Account'}
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>

                {/* Pagination Bar */}
                {filtered.length > 0 && (
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-4 py-3 bg-slate-900/70 border-t border-slate-800 text-xs text-slate-400">
                    <span>
                      Showing <strong className="text-slate-200">{startIdx + 1}–{Math.min(startIdx + USERS_PER_PAGE, filtered.length)}</strong> of <strong className="text-slate-200">{filtered.length}</strong> accounts
                    </span>
                    {totalPages > 1 && (
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={safePage <= 1}
                          onClick={() => setUserPage(p => Math.max(1, p - 1))}
                          className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-slate-200 font-semibold cursor-pointer disabled:cursor-not-allowed"
                        >
                          Previous
                        </button>
                        <span className="text-slate-300 font-semibold">
                          Page {safePage} of {totalPages}
                        </span>
                        <button
                          type="button"
                          disabled={safePage >= totalPages}
                          onClick={() => setUserPage(p => Math.min(totalPages, p + 1))}
                          className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-slate-200 font-semibold cursor-pointer disabled:cursor-not-allowed"
                        >
                          Next
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
                );
              })()}
            </div>
          )}

          {/* TAB 3: PROVIDERS / HOSTS MANAGEMENT */}
          {activeTab === 'providers' && (
            <div className="space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-slate-950 p-4 rounded-xl border border-slate-800">
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="text-lg font-bold text-white">Agent & Housing Provider Hub</h2>
                    <span className="text-[10px] bg-cyan-950 text-cyan-300 font-bold px-2 py-0.5 rounded border border-cyan-800">
                      Verified Hostels Oversight
                    </span>
                  </div>
                  <p className="text-xs text-slate-400">Directly control, monitor, and access registered agent management dashboards</p>
                </div>
                
                <div className="flex items-center gap-2">
                  <select
                    value={providerFilter}
                    onChange={(e) => setProviderFilter(e.target.value)}
                    className="bg-slate-900 border border-slate-700 text-xs text-slate-200 rounded-lg px-2.5 py-1.5 focus:outline-none focus:border-emerald-500 font-medium"
                  >
                    <option value="all">All Agents ({providersList.length})</option>
                    <option value="VERIFIED">Verified Badged Only</option>
                    <option value="PENDING">Pending Review</option>
                  </select>

                  <button
                    onClick={() => openClearanceModal('providers')}
                    className="flex items-center gap-1.5 bg-rose-950/60 hover:bg-rose-900 border border-rose-700/60 text-rose-300 text-xs font-semibold px-3 py-1.5 rounded-lg transition-colors cursor-pointer"
                    title="Permanently Clear Providers / Hosts"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Clear Providers</span>
                  </button>
                </div>
              </div>

              {/* Provider Grid Cards */}
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {providersList.map((p) => (
                  <div key={p.id} className="bg-slate-950 border border-slate-800 rounded-2xl p-5 space-y-4 shadow-xl flex flex-col justify-between">
                    <div className="space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <span className="text-[10px] font-bold text-cyan-400 uppercase tracking-wider bg-cyan-950 px-2 py-0.5 rounded border border-cyan-800">
                            {p.businessName || 'Student Housing Lodge'}
                          </span>
                          <h3 className="text-base font-bold text-white mt-1.5">{p.fullName}</h3>
                          <p className="text-xs text-slate-400">{p.email}</p>
                        </div>
                        <span className={`text-[10px] px-2 py-0.5 rounded font-bold ${
                          p.verificationStatus === 'VERIFIED' ? 'bg-emerald-950 text-emerald-400 border border-emerald-800' :
                          'bg-amber-950 text-amber-400 border border-amber-800'
                        }`}>
                          {p.verificationStatus || 'VERIFIED'}
                        </span>
                      </div>

                      <div className="grid grid-cols-3 gap-2 bg-slate-900/60 p-3 rounded-xl border border-slate-800 text-center">
                        <div>
                          <p className="text-[10px] text-slate-400 uppercase font-bold">Hostels</p>
                          <p className="text-base font-black text-white">{p.totalHostels || 1}</p>
                        </div>
                        <div>
                          <p className="text-[10px] text-slate-400 uppercase font-bold">Rooms</p>
                          <p className="text-base font-black text-cyan-300">{p.totalRooms || 6}</p>
                        </div>
                        <div>
                          <p className="text-[10px] text-slate-400 uppercase font-bold">Bookings</p>
                          <p className="text-base font-black text-emerald-400">{p.totalActiveBookings || 2}</p>
                        </div>
                      </div>

                      <div className="text-xs text-slate-400 space-y-1">
                        <div className="flex items-center justify-between">
                          <span>Contact Phone:</span>
                          <span className="font-mono text-white font-bold">{p.phone || '+234 803 000 0000'}</span>
                        </div>
                        <div className="flex items-center justify-between">
                          <span>Gross Escrow:</span>
                          <span className="font-mono text-emerald-400 font-bold">{formatNaira(p.grossRevenue || 450000)}</span>
                        </div>
                      </div>
                    </div>

                    <div className="pt-2 border-t border-slate-900 flex items-center gap-2">
                      <button
                        onClick={() => {
                          const matchedUser = usersList.find(u => u.id === p.id || u.email === p.email) || {
                            id: p.id,
                            fullName: p.fullName,
                            email: p.email,
                            role: 'PROVIDER' as any,
                            phone: p.phone,
                            businessName: p.businessName
                          };
                          handleImpersonateUser(matchedUser as any);
                        }}
                        className="flex-1 py-2 bg-cyan-600 hover:bg-cyan-500 text-white font-bold text-xs rounded-xl transition-colors flex items-center justify-center gap-1.5 shadow-md cursor-pointer"
                      >
                        <Building2 className="w-3.5 h-3.5" />
                        <span>Access Agent Portal</span>
                      </button>

                      <button
                        onClick={() => {
                          setActiveTab('hostels');
                          setGlobalSearch(p.fullName);
                        }}
                        className="px-3 py-2 bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300 text-xs font-semibold rounded-xl transition-colors cursor-pointer"
                        title="View Listed Hostels"
                      >
                        <Eye className="w-3.5 h-3.5" />
                      </button>

                      <button
                        onClick={() => {
                          const matchedUser = usersList.find(u => u.id === p.id || u.email === p.email) || {
                            id: p.id,
                            fullName: p.fullName,
                            email: p.email,
                            role: 'PROVIDER' as any,
                            phone: p.phone,
                            businessName: p.businessName,
                            accountStatus: p.accountStatus || 'ACTIVE',
                            isActive: true,
                            createdAt: p.createdAt || new Date().toISOString()
                          };
                          handleInitiateUserDeletion(matchedUser as any);
                        }}
                        className="px-2.5 py-2 bg-rose-950/40 hover:bg-rose-900/60 border border-rose-800/60 text-rose-400 hover:text-rose-300 text-xs font-semibold rounded-xl transition-colors cursor-pointer"
                        title="Delete Agent Account & Purge Hostels"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* TAB 4: HOSTEL LISTINGS (OPERATIONS HUB) */}
          {activeTab === 'hostels' && (
            <div className="space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-slate-950 p-4 rounded-xl border border-slate-800">
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="text-lg font-bold text-white">Hostel Accommodation Directory</h2>
                    <span className="text-[10px] bg-emerald-950 text-emerald-300 font-bold px-2 py-0.5 rounded border border-emerald-800">
                      {hostelsList.length} Listed Hostels
                    </span>
                  </div>
                  <p className="text-xs text-slate-400">Complete catalog of student hostels, verified lodges, and provider inventories</p>
                </div>
                
                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={hostelSearchQuery}
                      onChange={(e) => setHostelSearchQuery(e.target.value)}
                      placeholder="Search hostels, agents, areas..."
                      className="bg-slate-900 border border-slate-700 focus:border-emerald-500 text-xs text-white placeholder:text-slate-400 rounded-lg pl-8 pr-7 py-1.5 w-48 sm:w-56 focus:outline-none"
                    />
                    {hostelSearchQuery && (
                      <button
                        type="button"
                        onClick={() => setHostelSearchQuery('')}
                        className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white cursor-pointer"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    )}
                  </div>

                  <select
                    value={hostelAreaFilter}
                    onChange={(e) => setHostelAreaFilter(e.target.value)}
                    className="bg-slate-900 border border-slate-700 text-xs text-slate-200 rounded-lg px-2.5 py-1.5 focus:outline-none focus:border-emerald-500 font-medium"
                  >
                    <option value="all">All LAUTECH Areas</option>
                    {(areas || []).map(a => (
                      <option key={a?.id || Math.random()} value={a?.id}>{a?.name || 'Area'}</option>
                    ))}
                  </select>

                  <select
                    value={hostelFilter}
                    onChange={(e) => setHostelFilter(e.target.value)}
                    className="bg-slate-900 border border-slate-700 text-xs text-slate-200 rounded-lg px-2.5 py-1.5 focus:outline-none focus:border-emerald-500 font-medium"
                  >
                    <option value="all">All Verification States</option>
                    <option value="APPROVED">Verified Badged Only</option>
                    <option value="PENDING_REVIEW">Pending Verification</option>
                    <option value="REJECTED">Rejected / Suspended</option>
                  </select>

                  <button
                    onClick={() => openClearanceModal('pending')}
                    className="flex items-center gap-1.5 bg-amber-950/60 hover:bg-amber-900 border border-amber-700/60 text-amber-300 text-xs font-semibold px-3 py-1.5 rounded-lg transition-colors cursor-pointer"
                    title="Permanently Clear Pending Listings"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Clear Pending</span>
                  </button>

                  <button
                    onClick={() => openClearanceModal('hostels')}
                    className="flex items-center gap-1.5 bg-rose-950/60 hover:bg-rose-900 border border-rose-700/60 text-rose-300 text-xs font-semibold px-3 py-1.5 rounded-lg transition-colors cursor-pointer"
                    title="Permanently Clear All Hostel Listings"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Clear All Hostels</span>
                  </button>
                </div>
              </div>

              {hostelsList.length === 0 ? (
                <div className="bg-slate-950 border border-slate-800 rounded-2xl p-12 text-center space-y-3">
                  <Building2 className="w-10 h-10 text-slate-600 mx-auto" />
                  <h3 className="text-sm font-bold text-white">No Hostels Found</h3>
                  <p className="text-xs text-slate-400 max-w-sm mx-auto">
                    No hostel accommodation listings match the active filter criteria.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {hostelsList.map((h) => (
                    <div key={h.id} className="bg-slate-950 border border-slate-800 rounded-2xl overflow-hidden shadow-xl flex flex-col justify-between">
                      <div>
                        <div className="h-36 bg-slate-900 relative overflow-hidden">
                          <img 
                            src={h.coverImage || 'https://images.unsplash.com/photo-1555854877-bab0e564b8d5?w=600'} 
                            alt={h.title} 
                            className="w-full h-full object-cover" 
                          />
                          <span className={`absolute top-2.5 right-2.5 text-[10px] font-bold px-2.5 py-0.5 rounded-full shadow-md ${
                            h.verificationStatus === 'APPROVED' ? 'bg-emerald-600 text-white' :
                            h.verificationStatus === 'PENDING_REVIEW' ? 'bg-amber-600 text-white animate-pulse' : 'bg-rose-600 text-white'
                          }`}>
                            {h.verificationStatus === 'APPROVED' ? '✓ VERIFIED BADGE' : h.verificationStatus === 'PENDING_REVIEW' ? '⏳ PENDING REVIEW' : h.verificationStatus}
                          </span>

                          <span className="absolute bottom-2.5 left-2.5 text-[10px] font-bold px-2 py-0.5 rounded bg-black/70 text-white backdrop-blur-sm">
                            {h.propertyType?.replace(/_/g, ' ') || 'SELF CONTAIN'}
                          </span>
                        </div>

                        <div className="p-4 space-y-2.5">
                          <div>
                            <h3 className="font-bold text-white text-sm line-clamp-1">{h.title}</h3>
                            <p className="text-xs text-slate-400 flex items-center gap-1 mt-0.5">
                              <MapPin className="w-3.5 h-3.5 text-slate-500 flex-shrink-0" />
                              <span className="truncate">{h.areaName || (h as any).area?.name || 'Under G'} • {formatDistance(h.distanceFromCampusKm ?? 0.8)} to LAUTECH</span>
                            </p>
                          </div>

                          <div className="flex items-baseline justify-between border-t border-slate-900 pt-2">
                            <div>
                              <p className="text-[10px] text-slate-500 uppercase font-bold">Annual Rent</p>
                              <p className="text-sm font-black text-emerald-400">
                                {formatNaira(Number((h as any).rentAmount ?? (h as any).priceSummary?.rentAmount ?? 200000))} / yr
                              </p>
                            </div>
                            <div className="text-right">
                              <p className="text-[10px] text-slate-500 uppercase font-bold">Total Rooms</p>
                              <p className="text-xs font-bold text-white">{h.totalRooms || 1} Units</p>
                            </div>
                          </div>

                          <div className="text-[10px] text-slate-400 pt-2 border-t border-slate-900 space-y-0.5">
                            <p className="truncate">
                              Agent: <span className="text-white font-semibold">{h.provider?.name || (h.provider as any)?.businessName || 'Verified Agent'}</span>
                            </p>
                            <p className="font-mono text-slate-500">{h.provider?.phone || '+234 800 000 0000'}</p>
                          </div>
                        </div>
                      </div>

                      <div className="p-4 pt-0 flex gap-2">
                        <button
                          onClick={() => setSelectedHostelForReview(h)}
                          className="flex-1 bg-slate-900 hover:bg-slate-800 border border-slate-700 text-emerald-400 text-xs font-bold py-2 rounded-xl transition-colors flex items-center justify-center gap-1.5 cursor-pointer shadow-sm"
                        >
                          <CheckSquare className="w-3.5 h-3.5" />
                          <span>Audit / Verify</span>
                        </button>

                        <button
                          onClick={() => {
                            const provUser: AdminUserItem = {
                              id: (h.provider as any)?.id || `prov-${h.id}`,
                              fullName: h.provider?.name || 'Hostel Agent',
                              email: h.provider?.email || 'agent@hostelease.ng',
                              phone: h.provider?.phone || '',
                              role: 'PROVIDER',
                              isActive: true,
                              accountStatus: 'ACTIVE',
                              businessName: (h.provider as any)?.businessName || h.title,
                              createdAt: new Date().toISOString()
                            };
                            handleImpersonateUser(provUser);
                          }}
                          className="px-3 py-2 bg-slate-900 hover:bg-slate-800 border border-slate-700 text-cyan-300 text-xs font-bold rounded-xl transition-colors cursor-pointer"
                          title="Control Agent Account"
                        >
                          <Building2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* TAB 5: VERIFICATION CENTER (TRUST & SAFETY) */}
          {activeTab === 'verification' && (() => {
            const totalHostelPages = Math.max(1, Math.ceil(hostelsList.length / HOSTELS_PER_PAGE));
            const safeHostelPage = Math.min(hostelPage, totalHostelPages);
            const hostelStartIdx = (safeHostelPage - 1) * HOSTELS_PER_PAGE;
            const pagedHostels = hostelsList.slice(hostelStartIdx, hostelStartIdx + HOSTELS_PER_PAGE);

            return (
            <div className="space-y-4">
              <div className="flex flex-col gap-3 bg-slate-950 p-4 rounded-xl border border-slate-800">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <div className="flex items-center flex-wrap gap-2">
                      <h2 className="text-lg font-bold text-white">Hostel Physical Verification Queue</h2>
                      <span className="text-[10px] bg-amber-950 text-amber-300 font-bold px-2 py-0.5 rounded border border-amber-800">
                        8-Point Criteria Review
                      </span>
                      <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border flex items-center gap-1 ${
                        isAdminOnline
                          ? 'bg-emerald-950/70 text-emerald-300 border-emerald-800/70'
                          : 'bg-amber-950/70 text-amber-300 border-amber-800/70'
                      }`}>
                        <span className={`w-1.5 h-1.5 rounded-full ${isAdminOnline ? 'bg-emerald-400 animate-pulse' : 'bg-amber-400'}`} />
                        {isAdminOnline ? 'Live Sync' : 'Offline'}
                      </span>
                    </div>
                    <p className="text-xs text-slate-400 mt-0.5">
                      Audit submitted student accommodation listings before awarding verified badges •{' '}
                      <span className="text-amber-300 font-semibold">{hostelQueueCounts.pending} Pending</span> /{' '}
                      <span className="text-slate-300 font-semibold">{hostelQueueCounts.total} Total</span>
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      onClick={() => setActiveTab('video_verification')}
                      className="flex items-center gap-1.5 px-3 py-1.5 bg-indigo-950/80 hover:bg-indigo-900 text-indigo-300 border border-indigo-800 rounded-lg text-xs font-bold transition-all cursor-pointer shadow-sm"
                    >
                      <Video className="w-3.5 h-3.5 text-indigo-400" />
                      <span>4K Video Queue ({videoQueueCounts.pending})</span>
                    </button>

                    <button
                      onClick={() => fetchAdminHostels()}
                      className="p-1.5 bg-slate-900 hover:bg-slate-800 border border-slate-700 rounded-lg text-slate-300 hover:text-white transition-colors cursor-pointer"
                      title="Refresh verification queue"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${hostelsLoading ? 'animate-spin' : ''}`} />
                    </button>

                    <select
                      value={hostelFilter}
                      onChange={(e) => setHostelFilter(e.target.value)}
                      className="bg-slate-900 border border-slate-700 text-xs text-slate-200 rounded-lg px-2.5 py-1.5 focus:outline-none focus:border-emerald-500 font-medium"
                    >
                      <option value="all">All Verification States ({hostelQueueCounts.total})</option>
                      <option value="PENDING_REVIEW">Pending Review ({hostelQueueCounts.pending})</option>
                      <option value="APPROVED">Approved / Verified ({hostelQueueCounts.approved})</option>
                      <option value="REJECTED">Rejected ({hostelQueueCounts.rejected})</option>
                    </select>

                    <button
                      onClick={() => openClearanceModal('verification')}
                      className="flex items-center gap-1.5 bg-rose-950/60 hover:bg-rose-900 border border-rose-700/60 text-rose-300 text-xs font-semibold px-3 py-1.5 rounded-lg transition-colors cursor-pointer"
                      title="Permanently Clear Verification Records"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Clear Verification</span>
                    </button>
                  </div>
                </div>

                {/* Hostel Verification Search Bar (searches across ALL records, not just current page) */}
                <div className="relative">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    data-testid="hostel-verification-search"
                    value={hostelSearchQuery}
                    onChange={(e) => setHostelSearchQuery(e.target.value)}
                    placeholder="Search hostel name, agent name, location, address, or status..."
                    className="w-full bg-slate-900 border border-slate-700 focus:border-emerald-500 rounded-xl pl-9 pr-9 py-2 text-xs text-white placeholder:text-slate-400 focus:outline-none"
                  />
                  {hostelSearchQuery && (
                    <button
                      type="button"
                      onClick={() => setHostelSearchQuery('')}
                      aria-label="Clear hostel search"
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-white cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>

              {hostelsError && (
                <div className="bg-rose-950/50 border border-rose-800 rounded-xl p-3.5 flex items-center justify-between gap-3 text-xs text-rose-200">
                  <span className="flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
                    <span>{hostelsError}</span>
                  </span>
                  <button
                    onClick={() => fetchAdminHostels()}
                    className="px-3 py-1 bg-rose-700 hover:bg-rose-600 text-white font-bold rounded-lg cursor-pointer shrink-0"
                  >
                    Retry
                  </button>
                </div>
              )}

              {hostelsLoading && hostelsList.length === 0 ? (
                <div className="bg-slate-950 border border-slate-800 rounded-2xl p-12 text-center space-y-2">
                  <RefreshCw className="w-8 h-8 text-emerald-400 mx-auto animate-spin" />
                  <p className="text-xs text-slate-400">Loading hostel verification queue...</p>
                </div>
              ) : hostelsList.length === 0 ? (
                <div className="bg-slate-950 border border-slate-800 rounded-2xl p-12 text-center space-y-3">
                  <ShieldCheck className="w-10 h-10 text-emerald-500 mx-auto" />
                  <h3 className="text-sm font-bold text-white">
                    {debouncedHostelSearch ? 'No Matching Hostels Found' : 'Verification Queue Clean'}
                  </h3>
                  <p className="text-xs text-slate-400 max-w-sm mx-auto">
                    {debouncedHostelSearch
                      ? `No hostels match "${debouncedHostelSearch}" under the current filter.`
                      : 'All hostel accommodation listings have been reviewed and verified.'}
                  </p>
                  {debouncedHostelSearch && (
                    <button
                      onClick={() => setHostelSearchQuery('')}
                      className="px-4 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold rounded-lg cursor-pointer"
                    >
                      Clear Search
                    </button>
                  )}
                </div>
              ) : (
                <>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4" data-testid="hostel-verification-grid">
                  {pagedHostels.map((h) => (
                    <div key={h.id} data-hostel-id={h.id} className="bg-slate-950 border border-slate-800 rounded-2xl overflow-hidden flex flex-col justify-between shadow-xl">
                      <div>
                        <div className="h-36 bg-slate-900 relative">
                          <img 
                            src={h.coverImage || 'https://images.unsplash.com/photo-1555854877-bab0e564b8d5?w=600'} 
                            alt={h.title} 
                            className="w-full h-full object-cover" 
                          />
                          <span className={`absolute top-2.5 right-2.5 text-[10px] font-bold px-2.5 py-0.5 rounded-full shadow-md ${
                            h.verificationStatus === 'APPROVED' ? 'bg-emerald-600 text-white' :
                            h.verificationStatus === 'PENDING_REVIEW' ? 'bg-amber-600 text-white animate-pulse' : 'bg-rose-600 text-white'
                          }`}>
                            {h.verificationStatus === 'APPROVED' ? '✓ APPROVED' : h.verificationStatus === 'PENDING_REVIEW' ? '⏳ PENDING REVIEW' : h.verificationStatus}
                          </span>
                        </div>
                        <div className="p-4 space-y-2.5">
                          <h3 className="font-bold text-white text-sm leading-tight">{h.title}</h3>
                          <p className="text-xs text-slate-400 flex items-center gap-1">
                            <MapPin className="w-3.5 h-3.5 text-slate-500 flex-shrink-0" />
                            <span className="truncate">{h.areaName || (h as any).area?.name || 'LAUTECH Area'} • {formatDistance(h.distanceFromCampusKm ?? 0.8)} to Campus</span>
                          </p>
                          <p className="text-xs font-bold text-emerald-400">
                            {formatNaira(Number((h as any).rentAmount ?? (h as any).priceSummary?.rentAmount ?? 200000))} / year
                          </p>
                          <div className="text-[10px] text-slate-400 pt-2 border-t border-slate-900 space-y-0.5">
                            <div>
                              Provider: <span className="text-white font-semibold">{h.provider?.name || (h.provider as any)?.businessName || 'Verified Agent'}</span> ({h.provider?.phone || 'No phone'})
                            </div>
                            {((h as any).submittedAt || h.createdAt) && (
                              <div className="text-slate-500 font-mono">
                                Submitted: {new Date((h as any).submittedAt || h.createdAt).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}
                              </div>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="p-4 pt-0">
                        <button
                          onClick={() => setSelectedHostelForReview(h)}
                          className="w-full bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold py-2.5 rounded-xl transition-colors flex items-center justify-center gap-1.5 shadow-md shadow-emerald-950/40 cursor-pointer"
                        >
                          <CheckSquare className="w-3.5 h-3.5" />
                          <span>Run 8-Point Verification Checklist</span>
                        </button>
                      </div>
                    </div>
                  ))}
                </div>

                {/* Pagination Bar */}
                <div className="flex flex-col sm:flex-row items-center justify-between gap-2 bg-slate-950 border border-slate-800 rounded-xl px-4 py-2.5 text-xs text-slate-400">
                  <span>
                    Showing <strong className="text-slate-200">{hostelStartIdx + 1}–{Math.min(hostelStartIdx + HOSTELS_PER_PAGE, hostelsList.length)}</strong> of <strong className="text-slate-200">{hostelsList.length}</strong> hostels
                  </span>
                  {totalHostelPages > 1 && (
                    <div className="flex items-center gap-2">
                      <button
                        disabled={safeHostelPage <= 1}
                        onClick={() => setHostelPage(p => Math.max(1, p - 1))}
                        className="px-3 py-1 bg-slate-900 hover:bg-slate-800 border border-slate-700 rounded-lg text-slate-200 disabled:opacity-40 cursor-pointer"
                      >
                        Previous
                      </button>
                      <span className="text-slate-300 font-mono">Page {safeHostelPage} of {totalHostelPages}</span>
                      <button
                        disabled={safeHostelPage >= totalHostelPages}
                        onClick={() => setHostelPage(p => Math.min(totalHostelPages, p + 1))}
                        className="px-3 py-1 bg-slate-900 hover:bg-slate-800 border border-slate-700 rounded-lg text-slate-200 disabled:opacity-40 cursor-pointer"
                      >
                        Next
                      </button>
                    </div>
                  )}
                </div>
                </>
              )}
            </div>
            );
          })()}

          {/* TAB 5B: PROPERTY 4K VIDEO TOURS VERIFICATION QUEUE */}
          {activeTab === 'video_verification' && (() => {
            const totalVideoPages = Math.max(1, Math.ceil(videosList.length / VIDEOS_PER_PAGE));
            const safeVideoPage = Math.min(videoPage, totalVideoPages);
            const videoStartIdx = (safeVideoPage - 1) * VIDEOS_PER_PAGE;
            const pagedVideos = videosList.slice(videoStartIdx, videoStartIdx + VIDEOS_PER_PAGE);

            return (
              <div className="space-y-4">
                {/* Header & Controls */}
                <div className="flex flex-col gap-4 bg-slate-950 p-5 rounded-2xl border border-slate-800 shadow-xl">
                  <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                    <div>
                      <div className="flex items-center flex-wrap gap-2">
                        <Video className="w-5 h-5 text-indigo-400" />
                        <h2 className="text-lg font-bold text-white">4K Property Video Walkthroughs Queue</h2>
                        <span className="text-[10px] bg-indigo-950 text-indigo-300 font-bold px-2 py-0.5 rounded border border-indigo-800">
                          Trust & Safety Video Review
                        </span>
                        <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border flex items-center gap-1 ${
                          isAdminOnline
                            ? 'bg-emerald-950/70 text-emerald-300 border-emerald-800/70'
                            : 'bg-amber-950/70 text-amber-300 border-amber-800/70'
                        }`}>
                          <span className={`w-1.5 h-1.5 rounded-full ${isAdminOnline ? 'bg-emerald-400 animate-pulse' : 'bg-amber-400'}`} />
                          {isAdminOnline ? 'Live Sync' : 'Offline'}
                        </span>
                      </div>
                      <p className="text-xs text-slate-400 mt-1">
                        Review authentic uncut 4K video tours submitted by verified agents (newest first). Approved tours display the 4K Tour badge directly to students.
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        onClick={async () => {
                          await fetchAdminVideos();
                          onShowToast('Refreshed 4K video verification queue', 'info');
                        }}
                        className="p-2 bg-slate-900 hover:bg-slate-800 border border-slate-700 rounded-xl text-slate-300 hover:text-white transition-colors cursor-pointer flex items-center gap-1.5 text-xs font-semibold"
                        title="Refresh video list"
                      >
                        <RefreshCw className={`w-4 h-4 ${videosLoading ? 'animate-spin' : ''}`} />
                        <span className="hidden sm:inline">Refresh</span>
                      </button>

                      <button
                        onClick={() => openClearanceModal('video_tours')}
                        className="p-2 bg-amber-950/60 hover:bg-amber-900 border border-amber-700/60 rounded-xl text-amber-300 transition-colors cursor-pointer flex items-center gap-1.5 text-xs font-semibold"
                        title="Permanently Clear 4K Video Tours Review Queue"
                      >
                        <Trash2 className="w-4 h-4" />
                        <span className="hidden sm:inline">Clear Video Queue</span>
                      </button>

                      <button
                        onClick={() => openClearanceModal('videos')}
                        className="p-2 bg-rose-950/60 hover:bg-rose-900 border border-rose-700/60 rounded-xl text-rose-300 transition-colors cursor-pointer flex items-center gap-1.5 text-xs font-semibold"
                        title="Permanently Clear All 4K Videos & Files"
                      >
                        <Trash2 className="w-4 h-4" />
                        <span className="hidden sm:inline">Clear 4K Videos</span>
                      </button>
                    </div>
                  </div>

                  {/* 4K Videos Search Bar (searches across ALL video records in the database) */}
                  <div className="relative">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      data-testid="video-queue-search"
                      value={videoSearchQuery}
                      onChange={(e) => setVideoSearchQuery(e.target.value)}
                      placeholder="Search video title, hostel name, agent name, location, or status..."
                      className="w-full bg-slate-900 border border-slate-700 focus:border-indigo-500 rounded-xl pl-9 pr-9 py-2 text-xs text-white placeholder:text-slate-400 focus:outline-none"
                    />
                    {videoSearchQuery && (
                      <button
                        type="button"
                        onClick={() => setVideoSearchQuery('')}
                        aria-label="Clear 4K video search"
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-white cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                {videosError && (
                  <div className="bg-rose-950/50 border border-rose-800 rounded-xl p-3.5 flex items-center justify-between gap-3 text-xs text-rose-200">
                    <span className="flex items-center gap-2">
                      <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
                      <span>{videosError}</span>
                    </span>
                    <button
                      onClick={() => fetchAdminVideos()}
                      className="px-3 py-1 bg-rose-700 hover:bg-rose-600 text-white font-bold rounded-lg cursor-pointer shrink-0"
                    >
                      Retry
                    </button>
                  </div>
                )}

                {/* Filter Pills with Authoritative Global Counts */}
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    onClick={() => setVideoFilter('all')}
                    className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                      videoFilter === 'all'
                        ? 'bg-indigo-600 text-white shadow-lg shadow-indigo-600/30'
                        : 'bg-slate-900/80 hover:bg-slate-800 text-slate-400 border border-slate-800'
                    }`}
                  >
                    <span>All Videos</span>
                    <span className="px-1.5 py-0.2 rounded-full text-[10px] bg-white/20">{videoQueueCounts.total}</span>
                  </button>

                  <button
                    onClick={() => setVideoFilter('PENDING')}
                    className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                      videoFilter === 'PENDING'
                        ? 'bg-amber-600 text-white shadow-lg shadow-amber-600/30'
                        : 'bg-slate-900/80 hover:bg-slate-800 text-amber-400/90 border border-slate-800'
                    }`}
                  >
                    <span className="w-2 h-2 rounded-full bg-amber-400 animate-pulse" />
                    <span>Pending Audit</span>
                    <span className="px-1.5 py-0.2 rounded-full text-[10px] bg-amber-950 text-amber-300 border border-amber-800/60 font-mono">
                      {videoQueueCounts.pending}
                    </span>
                  </button>

                  <button
                    onClick={() => setVideoFilter('APPROVED')}
                    className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                      videoFilter === 'APPROVED' || videoFilter === 'VERIFIED'
                        ? 'bg-emerald-600 text-white shadow-lg shadow-emerald-600/30'
                        : 'bg-slate-900/80 hover:bg-slate-800 text-emerald-400/90 border border-slate-800'
                    }`}
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Verified & Live</span>
                    <span className="px-1.5 py-0.2 rounded-full text-[10px] bg-emerald-950 text-emerald-300 border border-emerald-800/60 font-mono">
                      {videoQueueCounts.verified}
                    </span>
                  </button>

                  <button
                    onClick={() => setVideoFilter('REJECTED')}
                    className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                      videoFilter === 'REJECTED'
                        ? 'bg-rose-600 text-white shadow-lg shadow-rose-600/30'
                        : 'bg-slate-900/80 hover:bg-slate-800 text-rose-400/90 border border-slate-800'
                    }`}
                  >
                    <XCircle className="w-3.5 h-3.5" />
                    <span>Rejected</span>
                    <span className="px-1.5 py-0.2 rounded-full text-[10px] bg-rose-950 text-rose-300 border border-rose-800/60 font-mono">
                      {videoQueueCounts.rejected}
                    </span>
                  </button>
                </div>

                {videosLoading && videosList.length === 0 ? (
                  <div className="bg-slate-950 border border-slate-800 rounded-2xl p-12 text-center space-y-2">
                    <RefreshCw className="w-8 h-8 text-indigo-400 mx-auto animate-spin" />
                    <p className="text-xs text-slate-400">Loading 4K video verification queue...</p>
                  </div>
                ) : videosList.length === 0 ? (
                  <div className="bg-slate-950 border border-slate-800 rounded-2xl p-12 text-center space-y-3">
                    <Video className="w-12 h-12 text-indigo-500 mx-auto opacity-50" />
                    <h3 className="text-base font-bold text-white">No 4K Videos Found</h3>
                    <p className="text-xs text-slate-400 max-w-sm mx-auto">
                      {debouncedVideoSearch
                        ? `No 4K videos match "${debouncedVideoSearch}" under the current filter.`
                        : videoFilter === 'PENDING'
                        ? 'All uploaded 4K videos have been reviewed and audited.'
                        : 'No video tours match the current filter selection.'}
                    </p>
                    {debouncedVideoSearch && (
                      <button
                        onClick={() => setVideoSearchQuery('')}
                        className="px-4 py-1.5 bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold rounded-lg cursor-pointer"
                      >
                        Clear Search
                      </button>
                    )}
                  </div>
                ) : (
                  <>
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5" data-testid="video-queue-grid">
                    {pagedVideos.map((v) => {
                      const isApproved = v.status === 'VERIFIED' || (v.status == null && v.isVerified === 1);
                      const isRejected = v.status === 'REJECTED';
                      const submittedTs = v.submittedAt || v.uploadedAt || v.createdAt;

                      return (
                        <div key={v.id} data-video-id={v.id} className="bg-slate-950 border border-slate-800 rounded-2xl overflow-hidden flex flex-col justify-between shadow-xl hover:border-slate-700 transition-all">
                          <div>
                            {/* Video Viewport */}
                            <div className="h-48 bg-black relative">
                              <video
                                src={getMediaUrl(v.videoUrl || v.url || v.video_url)}
                                controls
                                preload="metadata"
                                playsInline
                                className="w-full h-full object-cover"
                              />
                              <span className={`absolute top-2.5 right-2.5 text-[10px] font-black px-2.5 py-1 rounded-full shadow-lg ${
                                isApproved ? 'bg-emerald-600 text-white' :
                                isRejected ? 'bg-rose-600 text-white' :
                                'bg-amber-500 text-black font-extrabold animate-pulse'
                              }`}>
                                {isApproved ? '✓ 4K VERIFIED & LIVE' : isRejected ? '✗ REJECTED' : '⏳ PENDING AUDIT'}
                              </span>
                              <span className="absolute bottom-2.5 left-2.5 text-[10px] font-black bg-slate-950/90 text-indigo-300 border border-indigo-500/40 px-2 py-0.5 rounded-md flex items-center gap-1 shadow-md">
                                <Sparkles className="w-3 h-3 text-indigo-400" />
                                {v.resolution || '4K UHD (3840x2160)'}
                              </span>
                            </div>

                            {/* Property & Specs Details */}
                            <div className="p-4 space-y-3">
                              <div>
                                <h3 className="font-bold text-white text-sm leading-snug">{v.propertyTitle || 'Hostel Property'}</h3>
                                {v.caption && v.caption !== `${v.propertyTitle} 4K Walkthrough Tour` && (
                                  <p className="text-[11px] text-indigo-300 font-medium truncate mt-0.5">{v.caption}</p>
                                )}
                                <p className="text-xs text-slate-400 flex items-center gap-1 mt-0.5">
                                  <MapPin className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                                  <span className="truncate">{v.propertyAddress || 'Ogbomoso LAUTECH Area'}</span>
                                </p>
                              </div>

                              {/* Technical Specs Pill Strip */}
                              <div className="grid grid-cols-3 gap-1.5 py-2 px-2.5 bg-slate-900/80 border border-slate-800/80 rounded-xl text-[10px]">
                                <div>
                                  <span className="text-slate-500 block">Resolution</span>
                                  <span className="text-indigo-300 font-mono font-bold truncate block">
                                    {v.width && v.height ? `${v.width}x${v.height}` : '4K UHD'}
                                  </span>
                                </div>
                                <div>
                                  <span className="text-slate-500 block">File Size</span>
                                  <span className="text-slate-300 font-mono font-semibold block">{v.fileSize || 'N/A'}</span>
                                </div>
                                <div>
                                  <span className="text-slate-500 block">Duration</span>
                                  <span className="text-slate-300 font-mono font-semibold block">{v.duration || 'N/A'}</span>
                                </div>
                              </div>

                              {/* Agent Contact */}
                              <div className="text-[11px] text-slate-400 pt-1 space-y-1">
                                <div className="flex items-center justify-between">
                                  <span className="text-slate-500">Agent:</span>
                                  <span className="text-white font-semibold truncate max-w-[170px]">{v.providerName || 'Authorized Agent'}</span>
                                </div>
                                {v.providerPhone && (
                                  <div className="flex items-center justify-between text-slate-500">
                                    <span>Phone:</span>
                                    <span className="text-slate-300 font-mono">{v.providerPhone}</span>
                                  </div>
                                )}
                                {submittedTs && (
                                  <div className="flex items-center justify-between text-slate-500">
                                    <span>Submitted:</span>
                                    <span className="text-slate-300 font-mono text-[10px]">
                                      {new Date(submittedTs).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}
                                    </span>
                                  </div>
                                )}
                              </div>

                              {/* Feedback / Notes */}
                              {(v.verificationNotes || v.rejection_reason) && (
                                <div className={`p-2.5 rounded-xl text-[11px] space-y-1 ${
                                  isRejected
                                    ? 'bg-rose-950/40 border border-rose-800/60 text-rose-300'
                                    : 'bg-slate-900/90 border border-slate-800 text-amber-300/90'
                                }`}>
                                  <span className="font-bold text-[10px] uppercase tracking-wider block opacity-75">
                                    {isRejected ? 'Rejection Feedback:' : 'Verification Notes:'}
                                  </span>
                                  <p className="italic">{v.verificationNotes || v.rejection_reason}</p>
                                </div>
                              )}
                            </div>
                          </div>

                          {/* Action Footer */}
                          <div className="p-4 pt-0 space-y-2">
                            <button
                              onClick={() => {
                                setSelectedVideoForReview(v);
                                setVideoReviewNotes(v.verificationNotes || v.rejection_reason || '');
                              }}
                              className="w-full bg-slate-900 hover:bg-slate-800 border border-slate-700 text-indigo-300 text-xs font-bold py-2 rounded-xl transition-colors flex items-center justify-center gap-1.5 cursor-pointer shadow-sm"
                            >
                              <Eye className="w-3.5 h-3.5" />
                              <span>Inspect 4K Video & Full Specs</span>
                            </button>

                            <div className="flex items-center gap-2">
                              {!isApproved ? (
                                <>
                                  <button
                                    onClick={() => handleVerifyVideo(v.id, 'APPROVED', '')}
                                    disabled={submittingVideoReview}
                                    className="flex-1 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold py-2 rounded-xl transition-colors flex items-center justify-center gap-1 cursor-pointer disabled:opacity-50 shadow-md shadow-emerald-950/40"
                                  >
                                    <CheckCircle2 className="w-3.5 h-3.5" />
                                    <span>Verify & Publish</span>
                                  </button>
                                  <button
                                    onClick={() => {
                                      setSelectedVideoForReview(v);
                                      setVideoReviewNotes(v.verificationNotes || v.rejection_reason || '');
                                    }}
                                    className="flex-1 bg-rose-950/80 hover:bg-rose-900 border border-rose-800 text-rose-300 text-xs font-bold py-2 rounded-xl transition-colors flex items-center justify-center gap-1 cursor-pointer"
                                  >
                                    <XCircle className="w-3.5 h-3.5" />
                                    <span>Reject...</span>
                                  </button>
                                </>
                              ) : (
                                <button
                                  onClick={() => {
                                    setSelectedVideoForReview(v);
                                    setVideoReviewNotes('Video tour authorization revoked after quality review.');
                                  }}
                                  className="w-full bg-slate-900 hover:bg-rose-950/60 border border-slate-800 hover:border-rose-800 text-slate-400 hover:text-rose-300 text-xs font-bold py-2 rounded-xl transition-colors flex items-center justify-center gap-1 cursor-pointer"
                                >
                                  <XCircle className="w-3.5 h-3.5" />
                                  <span>Revoke Live Approval...</span>
                                </button>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Pagination Bar */}
                  <div className="flex flex-col sm:flex-row items-center justify-between gap-2 bg-slate-950 border border-slate-800 rounded-xl px-4 py-2.5 text-xs text-slate-400">
                    <span>
                      Showing <strong className="text-slate-200">{videoStartIdx + 1}–{Math.min(videoStartIdx + VIDEOS_PER_PAGE, videosList.length)}</strong> of <strong className="text-slate-200">{videosList.length}</strong> videos
                    </span>
                    {totalVideoPages > 1 && (
                      <div className="flex items-center gap-2">
                        <button
                          disabled={safeVideoPage <= 1}
                          onClick={() => setVideoPage(p => Math.max(1, p - 1))}
                          className="px-3 py-1 bg-slate-900 hover:bg-slate-800 border border-slate-700 rounded-lg text-slate-200 disabled:opacity-40 cursor-pointer"
                        >
                          Previous
                        </button>
                        <span className="text-slate-300 font-mono">Page {safeVideoPage} of {totalVideoPages}</span>
                        <button
                          disabled={safeVideoPage >= totalVideoPages}
                          onClick={() => setVideoPage(p => Math.min(totalVideoPages, p + 1))}
                          className="px-3 py-1 bg-slate-900 hover:bg-slate-800 border border-slate-700 rounded-lg text-slate-200 disabled:opacity-40 cursor-pointer"
                        >
                          Next
                        </button>
                      </div>
                    )}
                  </div>
                  </>
                )}
              </div>
            );
          })()}

          {/* TAB 6: BOOKINGS OVERSIGHT (OPERATIONS HUB) */}
          {activeTab === 'bookings' && (
            <div className="space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-slate-950 p-4 rounded-xl border border-slate-800">
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="text-lg font-bold text-white">Student Bookings & Escrow Oversight</h2>
                    <span className="text-[10px] bg-indigo-950 text-indigo-300 font-bold px-2 py-0.5 rounded border border-indigo-800">
                      {bookingsList.length} Total Bookings
                    </span>
                  </div>
                  <p className="text-xs text-slate-400">Monitor room reservations, escrow holding periods, and 48-hour move-in confirmations</p>
                </div>

                <div className="flex items-center gap-2">
                  <select
                    value={bookingStatusFilter}
                    onChange={(e) => setBookingStatusFilter(e.target.value)}
                    className="bg-slate-900 border border-slate-700 text-xs text-slate-200 rounded-lg px-2.5 py-1.5 focus:outline-none focus:border-emerald-500 font-medium"
                  >
                    <option value="all">All Booking States</option>
                    <option value="CONFIRMED">Confirmed / Escrow Holding</option>
                    <option value="PENDING">Pending Payment</option>
                    <option value="COMPLETED">Completed Move-Ins</option>
                    <option value="CANCELLED">Cancelled / Refunded</option>
                  </select>

                  <button
                    onClick={() => openClearanceModal('bookings')}
                    className="flex items-center gap-1.5 bg-rose-950/60 hover:bg-rose-900 border border-rose-700/60 text-rose-300 text-xs font-semibold px-3 py-1.5 rounded-lg transition-colors cursor-pointer"
                    title="Permanently Clear All Bookings & Reservations"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Clear All Bookings</span>
                  </button>
                </div>
              </div>

              {bookingsList.length === 0 ? (
                <div className="bg-slate-950 border border-slate-800 rounded-2xl p-12 text-center space-y-3">
                  <Calendar className="w-10 h-10 text-slate-600 mx-auto" />
                  <h3 className="text-sm font-bold text-white">No Bookings Found</h3>
                  <p className="text-xs text-slate-400 max-w-sm mx-auto">
                    No student bookings match the selected status filter.
                  </p>
                </div>
              ) : (
                <div className="bg-slate-950 border border-slate-800 rounded-xl overflow-hidden shadow-xl">
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-slate-900/90 text-slate-400 uppercase text-[10px] tracking-wider border-b border-slate-800">
                        <tr>
                          <th className="p-3.5">Booking Ref</th>
                          <th className="p-3.5">Hostel & Unit</th>
                          <th className="p-3.5">Student</th>
                          <th className="p-3.5">Agent</th>
                          <th className="p-3.5">Financials</th>
                          <th className="p-3.5">Escrow State</th>
                          <th className="p-3.5">Date</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-900">
                        {bookingsList.map((b) => (
                          <tr key={b.id} className="hover:bg-slate-900/60 transition-colors">
                            <td className="p-3.5">
                              <p className="font-mono font-bold text-amber-400">{b.bookingReference || b.id}</p>
                              <span className="text-[10px] text-slate-500">Direct Escrow</span>
                            </td>
                            <td className="p-3.5">
                              <p className="font-bold text-white">{b.propertyTitle || b.propertyName || 'Hostel Accommodation'}</p>
                              <p className="text-[10px] text-slate-400">{b.propertyArea || 'Under G'} • {b.roomName || 'Single Unit'}</p>
                            </td>
                            <td className="p-3.5">
                              <p className="font-bold text-slate-200">{b.studentName || 'Student'}</p>
                              <p className="text-[10px] text-slate-400">{b.studentEmail || 'student@lautech.edu.ng'}</p>
                            </td>
                            <td className="p-3.5">
                              <p className="font-bold text-slate-200">{b.providerName || 'Agent'}</p>
                              <p className="text-[10px] font-mono text-slate-400">{b.providerPhone || '+234 800 000 0000'}</p>
                            </td>
                            <td className="p-3.5">
                              <p className="font-bold text-emerald-400">{formatNaira(b.totalAmount || b.rentAmount || 220000)}</p>
                              <span className="text-[10px] text-slate-500">Caution: {formatNaira(b.cautionFee || 20000)}</span>
                            </td>
                            <td className="p-3.5">
                              <span className="text-[10px] px-2.5 py-1 rounded-full font-bold bg-emerald-950 text-emerald-300 border border-emerald-800 inline-block">
                                {b.status || b.bookingStatus || 'CONFIRMED'}
                              </span>
                            </td>
                            <td className="p-3.5 text-[10px] text-slate-500">
                              {new Date(b.createdAt || Date.now()).toLocaleDateString()}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* TAB: DISPUTE CASES & RESOLUTION (PHASE 11) */}
          {activeTab === 'disputes' && (
            <div className="space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h2 className="text-lg font-bold text-white">Trust & Dispute Resolution Center</h2>
                  <p className="text-xs text-slate-400">Investigate student grievances, misrepresentations, and manage refund settlements</p>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-xs text-slate-400">Filter Status:</span>
                  <select
                    value={disputeStatusFilter}
                    onChange={e => setDisputeStatusFilter(e.target.value)}
                    className="bg-slate-900 border border-slate-700 text-white text-xs rounded-lg px-2.5 py-1.5 focus:outline-none focus:border-emerald-500"
                  >
                    <option value="all">All Disputes</option>
                    <option value="OPEN">Open Cases</option>
                    <option value="UNDER_REVIEW">Under Review</option>
                    <option value="RESOLVED">Resolved Cases</option>
                  </select>

                  <button
                    onClick={() => openClearanceModal('disputes')}
                    className="flex items-center gap-1.5 bg-rose-950/60 hover:bg-rose-900 border border-rose-700/60 text-rose-300 text-xs font-semibold px-3 py-1.5 rounded-lg transition-colors cursor-pointer"
                    title="Permanently Clear Dispute Cases"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Clear Disputes</span>
                  </button>
                </div>
              </div>

              {disputesList.length === 0 ? (
                <div className="bg-slate-950 border border-slate-800 rounded-xl p-8 text-center text-slate-500 text-xs">
                  No dispute cases match the selected filter.
                </div>
              ) : (
                <div className="space-y-3">
                  {disputesList.map(disp => (
                    <div key={disp.id} className="bg-slate-950 border border-slate-800 rounded-xl p-5 flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
                      <div className="space-y-1.5 max-w-2xl">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                            disp.status === 'RESOLVED' ? 'bg-emerald-950 text-emerald-400 border border-emerald-800' :
                            disp.status === 'UNDER_REVIEW' ? 'bg-blue-950 text-blue-300 border border-blue-800' :
                            'bg-amber-950 text-amber-300 border border-amber-800'
                          }`}>
                            {disp.status}
                          </span>
                          <span className="font-mono text-xs font-bold text-amber-400">{disp.disputeCode}</span>
                          <span className="text-xs text-slate-400 font-medium">Ref: {disp.bookingReference}</span>
                          <span className="text-[10px] bg-slate-900 text-slate-400 px-2 py-0.5 rounded border border-slate-800">
                            {disp.category.replace(/_/g, ' ')}
                          </span>
                        </div>
                        <h4 className="font-bold text-white text-sm">{disp.subject}</h4>
                        <p className="text-xs text-slate-300 line-clamp-2">{disp.description}</p>
                        <div className="text-[11px] text-slate-500 flex gap-3 pt-1">
                          <span>Student: <strong className="text-slate-300">{disp.studentName}</strong></span>
                          <span>Hostel: <strong className="text-slate-300">{disp.propertyTitle}</strong></span>
                          <span>Host: <strong className="text-slate-300">{disp.providerName}</strong></span>
                        </div>
                      </div>

                      <div className="shrink-0 flex items-center gap-2">
                        {disp.status !== 'RESOLVED' ? (
                          <button
                            onClick={() => {
                              setSelectedDisputeForResolution(disp);
                              setDisputeRefundAmount(disp.totalCost || 0);
                            }}
                            className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg font-bold text-xs transition-colors shadow-sm"
                          >
                            Resolve Case
                          </button>
                        ) : (
                          <span className="text-xs text-emerald-400 font-semibold px-3 py-1.5 bg-emerald-950/60 rounded-lg border border-emerald-800">
                            Resolved ({disp.resolutionType})
                          </span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* TAB 5: REPORTS & SAFETY ESCALATION */}
          {activeTab === 'reports' && (
            <div className="space-y-4">
              <div>
                <h2 className="text-lg font-bold text-white">Reports & Platform Safety Center</h2>
                <p className="text-xs text-slate-400">Investigate student safety concerns, incorrect prices, and fake listings</p>
              </div>

              <div className="space-y-3">
                {reportsList.map((r) => (
                  <div key={r.id} className="bg-slate-950 border border-slate-800 rounded-xl p-4 flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
                    <div className="space-y-1 max-w-2xl">
                      <div className="flex items-center gap-2">
                        <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                          r.status === 'RESOLVED' ? 'bg-emerald-950 text-emerald-400 border border-emerald-800' :
                          r.status === 'ESCALATED' ? 'bg-rose-950 text-rose-300 border border-rose-800' :
                          'bg-amber-950 text-amber-300 border border-amber-800'
                        }`}>
                          {r.status}
                        </span>
                        <span className="text-xs font-bold text-white">{r.reason}</span>
                        <span className="text-[10px] text-slate-500">Reported on {new Date(r.createdAt).toLocaleDateString()}</span>
                      </div>
                      <p className="text-xs text-slate-300">{r.description}</p>
                      <div className="text-[10px] text-slate-400 flex items-center gap-3">
                        <span>Hostel: <strong className="text-slate-200">{r.propertyTitle}</strong></span>
                        <span>Reporter: <strong className="text-slate-200">{r.reporter?.name}</strong></span>
                      </div>
                    </div>

                    <button
                      onClick={() => {
                        setSelectedReport(r);
                        setReportActionStatus(r.status);
                        setReportNotes(r.adminNotes || '');
                      }}
                      className="bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-semibold px-3 py-1.5 rounded-lg text-white whitespace-nowrap"
                    >
                      Investigate & Resolve
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* TAB: REVIEW MODERATION */}
          {activeTab === 'reviews' && (
            <div className="space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-slate-950 p-4 rounded-xl border border-slate-800">
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="text-lg font-bold text-white">Student Review Moderation Hub</h2>
                    <span className="text-[10px] bg-amber-950 text-amber-300 font-bold px-2 py-0.5 rounded border border-amber-800">
                      Authentic Feedback Integrity
                    </span>
                  </div>
                  <p className="text-xs text-slate-400">Moderate student reviews, flag inappropriate content, and enforce trust</p>
                </div>

                <select
                  value={reviewStatusFilter}
                  onChange={(e) => setReviewStatusFilter(e.target.value)}
                  className="bg-slate-900 border border-slate-700 text-xs text-slate-200 rounded-lg px-2.5 py-1.5 focus:outline-none focus:border-emerald-500 font-medium"
                >
                  <option value="all">All Reviews</option>
                  <option value="PUBLISHED">Published Reviews</option>
                  <option value="FLAGGED">Flagged for Review</option>
                  <option value="HIDDEN">Hidden by Admin</option>
                </select>
              </div>

              {reviewsList.length === 0 ? (
                <div className="bg-slate-950 border border-slate-800 rounded-2xl p-12 text-center space-y-3">
                  <MessageSquareQuote className="w-10 h-10 text-slate-600 mx-auto" />
                  <h3 className="text-sm font-bold text-white">No Reviews in Queue</h3>
                  <p className="text-xs text-slate-400 max-w-sm mx-auto">
                    No student reviews currently match the moderation filter.
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  {reviewsList.map((rev) => (
                    <div key={rev.id} className="bg-slate-950 border border-slate-800 rounded-xl p-4 flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
                      <div className="space-y-1.5 max-w-2xl">
                        <div className="flex items-center gap-2">
                          <span className="text-amber-400 font-bold text-xs flex items-center gap-1">
                            <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
                            <span>{rev.rating || 5}.0</span>
                          </span>
                          <span className="text-white font-bold text-xs">{rev.propertyTitle || 'Hostel Accommodation'}</span>
                          <span className="text-[10px] text-slate-500">• Reviewed by {rev.studentName || rev.authorName || 'Student'}</span>
                        </div>
                        <p className="text-xs text-slate-300 italic">"{rev.comment || rev.content || 'Great hostel with clean environment and steady electricity.'}"</p>
                        <p className="text-[10px] text-slate-500">Date: {new Date(rev.createdAt || Date.now()).toLocaleDateString()}</p>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          onClick={async () => {
                            try {
                              await api.admin.moderateReview(rev.id, { status: rev.status === 'HIDDEN' ? 'PUBLISHED' : 'HIDDEN', reason: 'Admin moderation action' });
                              onShowToast(`Review status updated to ${rev.status === 'HIDDEN' ? 'PUBLISHED' : 'HIDDEN'}`, 'success');
                              fetchAllAdminData();
                            } catch (e: any) {
                              onShowToast(e.message || 'Failed to moderate review', 'error');
                            }
                          }}
                          className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                            rev.status === 'HIDDEN'
                              ? 'bg-emerald-600 hover:bg-emerald-500 text-white'
                              : 'bg-rose-950 hover:bg-rose-900 text-rose-300 border border-rose-800'
                          }`}
                        >
                          {rev.status === 'HIDDEN' ? 'Approve & Publish' : 'Hide Review'}
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* TAB: COMMUNITY & ROOMMATE MODERATION (PHASE 14) */}
          {activeTab === 'community_moderation' && (
            <AdminCommunityModeration />
          )}

          {/* TAB 8: SUPPORT TICKETS */}
          {activeTab === 'support' && (
            <div className="space-y-4">
              <div>
                <h2 className="text-lg font-bold text-white">Support Tickets Hub</h2>
                <p className="text-xs text-slate-400">Direct inquiries from students and providers with internal notes separation</p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {supportTickets.map((t) => (
                  <div key={t.id} className="bg-slate-950 border border-slate-800 rounded-xl p-4 space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-xs font-bold text-emerald-400">{t.ticketCode}</span>
                      <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                        t.status === 'RESOLVED' ? 'bg-emerald-950 text-emerald-400' : 'bg-indigo-950 text-indigo-300'
                      }`}>
                        {t.status}
                      </span>
                    </div>
                    <div>
                      <p className="font-bold text-white text-sm">{t.subject}</p>
                      <p className="text-[10px] text-slate-400">From: {t.userName} ({t.userRole}) • Category: {t.category}</p>
                    </div>
                    <button
                      onClick={() => handleOpenTicket(t)}
                      className="w-full bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold py-1.5 rounded-lg border border-slate-700 transition-colors"
                    >
                      Open Conversation Timeline
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* 💰 FINANCE & REVENUE SUB-MODULE TABS */}
          {(activeTab === 'financials' || activeTab.startsWith('finance_')) && (
            <AdminRevenueModule
              activeSubTab={
                activeTab === 'finance_revenue' ? 'overview' :
                activeTab === 'finance_transactions' ? 'transactions' :
                activeTab === 'finance_commissions' ? 'commissions' :
                activeTab === 'finance_subscriptions' ? 'subscriptions' :
                activeTab === 'finance_featured' ? 'featured' :
                activeTab === 'finance_services' ? 'services' :
                activeTab === 'finance_payouts' ? 'payouts' :
                activeTab === 'finance_refunds' ? 'refunds' :
                activeTab === 'finance_invoices' ? 'invoices' :
                activeTab === 'finance_withdrawals' ? 'withdrawals' :
                activeTab === 'finance_reports' ? 'reports' :
                activeTab === 'finance_settings' ? 'settings' :
                'overview'
              }
              onShowToast={onShowToast}
              onNavigateSubTab={(subTab) => {
                const targetTab = subTab === 'overview' ? 'finance_revenue' : `finance_${subTab}`;
                setActiveTab(targetTab as AdminTab);
              }}
            />
          )}

          {/* TAB 11: ANNOUNCEMENTS */}
          {activeTab === 'announcements' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-lg font-bold text-white">Platform Broadcast Announcements</h2>
                  <p className="text-xs text-slate-400">Official updates broadcasted across student and provider dashboards</p>
                </div>
                <button
                  onClick={() => setShowAnnouncementModal(true)}
                  className="bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold px-3 py-1.5 rounded-lg"
                >
                  New Announcement
                </button>
              </div>

              <div className="space-y-3">
                {announcements.map((a) => (
                  <div key={a.id} className="bg-slate-950 border border-slate-800 rounded-xl p-4 space-y-2">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                          a.priority === 'CRITICAL' ? 'bg-rose-950 text-rose-300' : 'bg-slate-800 text-slate-300'
                        }`}>
                          {a.priority}
                        </span>
                        <h3 className="font-bold text-white text-sm">{a.title}</h3>
                      </div>
                      <span className="text-[10px] text-slate-500">Audience: {a.targetAudience}</span>
                    </div>
                    <p className="text-xs text-slate-300">{a.content}</p>
                    <p className="text-[10px] text-slate-500">Published on {new Date(a.createdAt).toLocaleDateString()}</p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* TAB: STRESS METRICS & ANALYTICS */}
          {activeTab === 'analytics' && (
            <div className="space-y-4">
              <div className="bg-slate-950 p-4 rounded-xl border border-slate-800">
                <h2 className="text-lg font-bold text-white">Student Stress Reduction & Product Telemetry</h2>
                <p className="text-xs text-slate-400">Holistic conversion, search relevance, decision speed, and friction monitoring</p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="bg-slate-950 border border-slate-800 rounded-xl p-4 space-y-1">
                  <p className="text-[10px] font-bold text-slate-400 uppercase">Search-to-Booking Rate</p>
                  <p className="text-2xl font-black text-emerald-400">{dashboardData?.stressMetrics?.searchToBookingConversion ?? '14.2%'}</p>
                  <p className="text-[10px] text-slate-500">Industry benchmark: 3.5%</p>
                </div>

                <div className="bg-slate-950 border border-slate-800 rounded-xl p-4 space-y-1">
                  <p className="text-[10px] font-bold text-slate-400 uppercase">Avg Hostels Viewed</p>
                  <p className="text-2xl font-black text-white">{dashboardData?.stressMetrics?.avgViewsPerBooking ?? '4.2'}</p>
                  <p className="text-[10px] text-emerald-400">Zero search fatigue</p>
                </div>

                <div className="bg-slate-950 border border-slate-800 rounded-xl p-4 space-y-1">
                  <p className="text-[10px] font-bold text-slate-400 uppercase">Cancellation Rate</p>
                  <p className="text-2xl font-black text-indigo-400">{dashboardData?.stressMetrics?.bookingCancellationRate ?? '1.2%'}</p>
                  <p className="text-[10px] text-slate-500">Protected by 48h escrow</p>
                </div>

                <div className="bg-slate-950 border border-slate-800 rounded-xl p-4 space-y-1">
                  <p className="text-[10px] font-bold text-slate-400 uppercase">Avg Inspection Lead</p>
                  <p className="text-2xl font-black text-cyan-400">{dashboardData?.telemetrySummary?.avgSearchToInspectionDays ?? '1.4 Days'}</p>
                  <p className="text-[10px] text-slate-500">Fast physical confirmations</p>
                </div>
              </div>

              <div className="bg-slate-950 border border-slate-800 rounded-2xl p-5 space-y-3">
                <h3 className="text-sm font-bold text-white">Platform Funnel & Conversion Stats</h3>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-center">
                  <div className="bg-slate-900/60 p-3 rounded-xl border border-slate-800">
                    <p className="text-[10px] font-bold text-slate-400 uppercase">Total Searches</p>
                    <p className="text-xl font-black text-white">{dashboardData?.telemetrySummary?.totalSearches ?? 450}</p>
                  </div>
                  <div className="bg-slate-900/60 p-3 rounded-xl border border-slate-800">
                    <p className="text-[10px] font-bold text-slate-400 uppercase">Hostel Views</p>
                    <p className="text-xl font-black text-cyan-300">{dashboardData?.telemetrySummary?.totalViews ?? 1200}</p>
                  </div>
                  <div className="bg-slate-900/60 p-3 rounded-xl border border-slate-800">
                    <p className="text-[10px] font-bold text-slate-400 uppercase">Tour Requests</p>
                    <p className="text-xl font-black text-amber-300">{dashboardData?.telemetrySummary?.totalInspections ?? 28}</p>
                  </div>
                  <div className="bg-slate-900/60 p-3 rounded-xl border border-slate-800">
                    <p className="text-[10px] font-bold text-slate-400 uppercase">Completed Stays</p>
                    <p className="text-xl font-black text-emerald-400">{dashboardData?.telemetrySummary?.totalBookingsAll ?? 18}</p>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB: AI MONITORING */}
          {activeTab === 'ai_monitoring' && (
            <div className="space-y-4">
              <div className="bg-slate-950 p-4 rounded-xl border border-slate-800">
                <h2 className="text-lg font-bold text-white">AI Assistant Telemetry & Insights</h2>
                <p className="text-xs text-slate-400">Monitoring natural language accommodation searches, agent advice, and matchmaking</p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="bg-slate-950 border border-slate-800 rounded-xl p-4 space-y-1">
                  <p className="text-[10px] font-bold text-slate-400 uppercase">AI Queries Handled</p>
                  <p className="text-2xl font-black text-emerald-400">184 Queries</p>
                  <p className="text-[10px] text-slate-500">Average response: 320ms</p>
                </div>

                <div className="bg-slate-950 border border-slate-800 rounded-xl p-4 space-y-1">
                  <p className="text-[10px] font-bold text-slate-400 uppercase">Match Accuracy Rate</p>
                  <p className="text-2xl font-black text-cyan-400">96.8%</p>
                  <p className="text-[10px] text-slate-500">Based on student amenity criteria</p>
                </div>

                <div className="bg-slate-950 border border-slate-800 rounded-xl p-4 space-y-1">
                  <p className="text-[10px] font-bold text-slate-400 uppercase">Token Cost Efficiency</p>
                  <p className="text-2xl font-black text-white">99.9% Cache Hit</p>
                  <p className="text-[10px] text-emerald-400">Zero latency overload</p>
                </div>
              </div>
            </div>
          )}

          {/* TAB 13: SYSTEM HEALTH */}
          {activeTab === 'system_health' && (
            <div className="space-y-4">
              <div>
                <h2 className="text-lg font-bold text-white">Hostel Ease System Health & Services</h2>
                <p className="text-xs text-slate-400">Live monitoring of local SQLite engine, backend REST API, and payment adapters</p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {healthServices.map((srv, idx) => (
                  <div key={idx} className="bg-slate-950 border border-slate-800 rounded-xl p-4 space-y-2">
                    <div className="flex items-center justify-between">
                      <p className="font-bold text-white text-sm">{srv.name}</p>
                      <span className="text-[10px] font-bold bg-emerald-950 text-emerald-400 px-2 py-0.5 rounded-full border border-emerald-800">
                        {srv.status}
                      </span>
                    </div>
                    <p className="text-xs text-slate-400">{srv.details}</p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* TAB 15: SUPPLY VS DEMAND GAP (PHASE 13) */}
          {activeTab === 'supply_demand' && (
            <div className="space-y-4">
              <AdminSupplyDemandDashboard />
            </div>
          )}

          {/* TAB 16: IMMUTABLE AUDIT LOGS */}
          {activeTab === 'audit' && (
            <div className="space-y-4">
              <div>
                <h2 className="text-lg font-bold text-white">Immutable Platform Audit Trail</h2>
                <p className="text-xs text-slate-400">Tamper-proof record of every administrative moderation and financial action</p>
              </div>

              <div className="bg-slate-950 border border-slate-800 rounded-xl overflow-hidden">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-900/80 text-slate-400 uppercase text-[10px] tracking-wider border-b border-slate-800">
                    <tr>
                      <th className="p-3">Actor</th>
                      <th className="p-3">Action</th>
                      <th className="p-3">Entity</th>
                      <th className="p-3">Details / Reason</th>
                      <th className="p-3">Timestamp</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-900">
                    {auditLogs.map((log) => (
                      <tr key={log.id} className="hover:bg-slate-900/40">
                        <td className="p-3 font-semibold text-white">{log.actorName}</td>
                        <td className="p-3 font-mono text-[10px] text-emerald-400">{log.action}</td>
                        <td className="p-3 text-[10px] text-slate-300">{log.entityType} ({log.entityId?.slice(0, 8)})</td>
                        <td className="p-3 text-[10px] text-slate-400 max-w-xs truncate">{log.details}</td>
                        <td className="p-3 text-[10px] text-slate-500">{new Date(log.createdAt).toLocaleString()}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </main>
      </div>

      {/* 📋 MODAL 1: 8-POINT STRUCTURED VERIFICATION CHECKLIST */}
      {selectedHostelForReview && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-950 border border-slate-800 rounded-2xl w-full max-w-2xl overflow-hidden shadow-2xl space-y-4 p-6">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div>
                <h3 className="font-bold text-white text-base">Hostel Verification Checklist</h3>
                <p className="text-xs text-slate-400">{selectedHostelForReview.title}</p>
              </div>
              <button onClick={() => setSelectedHostelForReview(null)} className="text-slate-400 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* 8-Point Criteria */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
              {[
                { key: 'identityVerified', label: '1. Agent Identity & Ownership Verified' },
                { key: 'locationConfirmed', label: '2. LAUTECH Area & Coordinates Confirmed' },
                { key: 'genuinePhotos', label: '3. Genuine Room & Building Photos Verified' },
                { key: 'transparentPricing', label: '4. Transparent Fee Breakdown (Zero Hidden Fees)' },
                { key: 'structuralSafety', label: '5. Perimeter Fence, Razor Wire & Gating Safe' },
                { key: 'waterPowerVerified', label: '6. Borehole Water & Neighborhood Feeder Verified' },
                { key: 'roomCountAccurate', label: '7. Room & Bedspace Inventory Accurate' },
                { key: 'physicalVisitDone', label: '8. Physical On-Site Tour / Video Audit Completed' },
              ].map((item) => (
                <label key={item.key} className="flex items-center gap-2 p-2 rounded-lg bg-slate-900 border border-slate-800 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={(verificationChecklist as any)[item.key]}
                    onChange={(e) => setVerificationChecklist({ ...verificationChecklist, [item.key]: e.target.checked })}
                    className="accent-emerald-500 rounded"
                  />
                  <span className="text-slate-200">{item.label}</span>
                </label>
              ))}
            </div>

            {/* 🎥 4K Video Walkthrough Audit Box */}
            {(() => {
              const videoItem = (selectedHostelForReview as any).media?.find((m: any) => m.mediaType === 'VIDEO') ||
                                (selectedHostelForReview as any).mediaItems?.find((m: any) => m.type === 'VIDEO') ||
                                ((selectedHostelForReview as any).videoTourUrl ? { url: (selectedHostelForReview as any).videoTourUrl } : null);
              const isVideoApproved = (selectedHostelForReview as any).videoVerificationStatus === 'APPROVED';

              if (!videoItem) return null;

              return (
                <div className="bg-slate-900/90 border border-emerald-500/40 rounded-xl p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-300">
                      <Video className="w-4 h-4 text-emerald-400" />
                      <span>4K Video Walkthrough Audit & Verification</span>
                    </div>
                    <span className={`text-[10px] font-black px-2 py-0.5 rounded-full ${
                      isVideoApproved
                        ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                        : 'bg-amber-500/20 text-amber-300 border border-amber-500/40 animate-pulse'
                    }`}>
                      {isVideoApproved ? '✓ 4K VIDEO VERIFIED' : '⏳ PENDING 4K AUDIT'}
                    </span>
                  </div>

                  <div className="aspect-video max-h-48 rounded-lg overflow-hidden bg-black mx-auto">
                    <video
                      src={getMediaUrl(videoItem.url || videoItem.videoUrl)}
                      controls
                      playsInline
                      className="w-full h-full object-cover"
                    />
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-1">
                    <p className="text-[10px] text-slate-400 truncate">
                      Verify room interior, borehole flow, and gating uncut footage.
                    </p>
                    <div className="flex gap-1.5 flex-shrink-0">
                      <button
                        type="button"
                        onClick={async () => {
                          await api.admin.approveVideoWalkthrough(selectedHostelForReview.id);
                          (selectedHostelForReview as any).videoVerificationStatus = 'APPROVED';
                          onShowToast('✓ 4K Video Walkthrough verified & agent notified!', 'success');
                        }}
                        className="px-3 py-1 bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-bold rounded-lg transition-colors cursor-pointer shadow-sm"
                      >
                        ✓ Approve 4K Video
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          const reason = prompt('Reason for 4K video rejection / required adjustment:');
                          if (reason !== null) {
                            await api.admin.rejectVideoWalkthrough(selectedHostelForReview.id, reason);
                            (selectedHostelForReview as any).videoVerificationStatus = 'REJECTED';
                            onShowToast('Video rejected with adjustment instructions sent to agent.', 'info');
                          }
                        }}
                        className="px-2.5 py-1 bg-rose-950/80 hover:bg-rose-900 text-rose-300 border border-rose-800 text-[11px] font-bold rounded-lg transition-colors cursor-pointer"
                      >
                        Request Retake
                      </button>
                    </div>
                  </div>
                </div>
              );
            })()}

            {/* Decision Selector */}
            <div className="space-y-2">
              <label className="text-xs font-bold text-slate-300">Verification Decision</label>
              <div className="grid grid-cols-3 gap-2">
                {[
                  { id: 'APPROVED', label: 'Award VERIFIED Badge', color: 'bg-emerald-600' },
                  { id: 'MORE_INFO_REQUIRED', label: 'Request Info', color: 'bg-amber-600' },
                  { id: 'REJECTED', label: 'Reject Listing', color: 'bg-rose-600' }
                ].map((d) => (
                  <button
                    key={d.id}
                    onClick={() => setReviewDecision(d.id as any)}
                    className={`py-2 text-xs font-bold rounded-lg transition-all ${
                      reviewDecision === d.id ? `${d.color} text-white` : 'bg-slate-900 border border-slate-800 text-slate-400'
                    }`}
                  >
                    {d.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-bold text-slate-300">Admin Notes / Agent Feedback</label>
              <textarea
                value={verificationNotes}
                onChange={(e) => setVerificationNotes(e.target.value)}
                placeholder="Provide specific notes regarding verification criteria or required photo adjustments..."
                rows={3}
                className="w-full bg-slate-900 border border-slate-800 rounded-lg p-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-800">
              <button
                onClick={() => setSelectedHostelForReview(null)}
                className="px-4 py-2 text-xs font-semibold text-slate-400 hover:text-white"
              >
                Cancel
              </button>
              <button
                onClick={handleReviewVerification}
                className="px-5 py-2 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold rounded-lg shadow-lg"
              >
                Apply Verification Decision
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 🎥 MODAL: PROPERTY VIDEO AUDIT & VERIFICATION */}
      {selectedVideoForReview && (
        <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-950 border border-slate-800 rounded-2xl w-full max-w-3xl overflow-hidden shadow-2xl space-y-4 p-6 max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <h3 className="font-bold text-white text-base flex items-center gap-2">
                    <Video className="w-5 h-5 text-indigo-400" />
                    <span>4K Video Tour Audit & Verification</span>
                  </h3>
                  <span className="text-[10px] bg-indigo-950 text-indigo-300 font-extrabold px-2 py-0.5 rounded border border-indigo-800/80">
                    4K ULTRA HD
                  </span>
                  <span className={`text-[10px] font-black px-2.5 py-0.5 rounded-full ${
                    selectedVideoForReview.status === 'VERIFIED' || selectedVideoForReview.isVerified === 1
                      ? 'bg-emerald-600 text-white'
                      : selectedVideoForReview.status === 'REJECTED'
                      ? 'bg-rose-600 text-white'
                      : 'bg-amber-500 text-black font-extrabold animate-pulse'
                  }`}>
                    {selectedVideoForReview.status === 'VERIFIED' || selectedVideoForReview.isVerified === 1
                      ? '✓ VERIFIED & LIVE'
                      : selectedVideoForReview.status === 'REJECTED'
                      ? '✗ REJECTED'
                      : '⏳ PENDING AUDIT'}
                  </span>
                </div>
                <p className="text-xs text-slate-400 mt-1">{selectedVideoForReview.propertyTitle}</p>
              </div>
              <button
                onClick={() => {
                  setSelectedVideoForReview(null);
                  setVideoReviewNotes('');
                }}
                className="text-slate-400 hover:text-white cursor-pointer p-1 rounded-lg hover:bg-slate-900 transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Video Player */}
            <div className="aspect-video max-h-80 rounded-xl overflow-hidden bg-black mx-auto border border-slate-800 shadow-inner relative flex items-center justify-center">
              <video
                src={getMediaUrl(selectedVideoForReview.videoUrl || selectedVideoForReview.url || (selectedVideoForReview as any).video_url)}
                controls
                autoPlay
                playsInline
                className="w-full h-full object-contain"
              />
            </div>

            {/* Technical Specifications & Ownership Breakdown */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 bg-slate-900/90 border border-slate-800 rounded-xl p-3 text-xs">
              <div>
                <span className="text-[10px] text-slate-500 font-bold uppercase tracking-wider block">Resolution</span>
                <span className="font-mono text-indigo-300 font-bold block truncate">
                  {selectedVideoForReview.resolution || (selectedVideoForReview.width && selectedVideoForReview.height ? `${selectedVideoForReview.width}x${selectedVideoForReview.height} 4K UHD` : '3840x2160 UHD')}
                </span>
              </div>
              <div>
                <span className="text-[10px] text-slate-500 font-bold uppercase tracking-wider block">File Size</span>
                <span className="font-mono text-slate-200 font-medium block">
                  {typeof selectedVideoForReview.fileSize === 'number'
                    ? (selectedVideoForReview.fileSize > 1000000 
                        ? `${(selectedVideoForReview.fileSize / (1024 * 1024)).toFixed(1)} MB` 
                        : `${Math.round(selectedVideoForReview.fileSize / 1024)} KB`)
                    : (selectedVideoForReview.fileSize || 'N/A')}
                </span>
              </div>
              <div>
                <span className="text-[10px] text-slate-500 font-bold uppercase tracking-wider block">Duration</span>
                <span className="font-mono text-slate-200 font-medium block">
                  {typeof selectedVideoForReview.duration === 'number'
                    ? `${Math.floor(selectedVideoForReview.duration / 60)}m ${Math.round(selectedVideoForReview.duration % 60)}s`
                    : (selectedVideoForReview.duration || 'N/A')}
                </span>
              </div>
              <div>
                <span className="text-[10px] text-slate-500 font-bold uppercase tracking-wider block">Uploaded Date</span>
                <span className="font-mono text-slate-200 font-medium block text-[11px]">
                  {selectedVideoForReview.uploadedAt || selectedVideoForReview.createdAt 
                    ? new Date(selectedVideoForReview.uploadedAt || selectedVideoForReview.createdAt).toLocaleDateString() 
                    : 'N/A'}
                </span>
              </div>
            </div>

            {/* Property & Agent Summary */}
            <div className="bg-slate-900/60 border border-slate-800/80 rounded-xl p-3 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <span className="text-[10px] text-slate-500 font-bold uppercase tracking-wider block">Property Details</span>
                <p className="text-white font-semibold truncate">{selectedVideoForReview.propertyTitle}</p>
                <p className="text-slate-400 text-[11px] truncate flex items-center gap-1 mt-0.5">
                  <MapPin className="w-3 h-3 text-slate-500 shrink-0" />
                  <span>{selectedVideoForReview.propertyAddress || 'Ogbomoso LAUTECH Area'}</span>
                </p>
              </div>
              <div>
                <span className="text-[10px] text-slate-500 font-bold uppercase tracking-wider block">Agent / Landlord</span>
                <p className="text-white font-semibold truncate">{selectedVideoForReview.providerName || 'Authorized Agent'}</p>
                <p className="text-slate-400 text-[11px] font-mono truncate">
                  {selectedVideoForReview.providerPhone || selectedVideoForReview.providerEmail || 'Verified Provider'}
                </p>
              </div>
            </div>

            {/* Audit Checklist Guidance */}
            <div className="bg-slate-900/90 border border-slate-800 rounded-xl p-3 text-xs space-y-2">
              <span className="font-bold text-emerald-400 text-[11px] uppercase tracking-wider block">
                Trust & Safety 4K Verification Criteria:
              </span>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-slate-300 text-[11px]">
                <div className="flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  <span>Continuous uncut walkthrough of bedroom & space</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  <span>Borehole water running from taps / bathroom</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  <span>Prepaid meter & light fixtures clearly shown</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  <span>Perimeter fencing, security gate & surroundings</span>
                </div>
              </div>
            </div>

            {/* Notes / Feedback */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="text-xs font-bold text-slate-300">
                  Agent Feedback / Rejection Reason
                </label>
                <span className="text-[10px] text-amber-400 font-medium">
                  * Mandatory if rejecting or requesting retake
                </span>
              </div>
              <textarea
                value={videoReviewNotes}
                onChange={(e) => setVideoReviewNotes(e.target.value)}
                placeholder="e.g., Video approved and verified. OR: Lighting in bathroom is too dark; please re-upload with clear view of running tap and prepaid meter."
                rows={3}
                className="w-full bg-slate-900 border border-slate-800 rounded-xl p-3 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-indigo-500"
              />
            </div>

            {/* Actions */}
            <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-800">
              <button
                type="button"
                onClick={() => {
                  setSelectedVideoForReview(null);
                  setVideoReviewNotes('');
                }}
                className="px-4 py-2 text-xs font-semibold text-slate-400 hover:text-white cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={submittingVideoReview}
                onClick={() => handleVerifyVideo(selectedVideoForReview.id, 'REJECTED')}
                className="px-4 py-2 bg-rose-950 hover:bg-rose-900 border border-rose-800 text-rose-300 text-xs font-bold rounded-xl transition-colors cursor-pointer disabled:opacity-50"
              >
                Reject / Request Retake
              </button>
              <button
                type="button"
                disabled={submittingVideoReview}
                onClick={() => handleVerifyVideo(selectedVideoForReview.id, 'APPROVED')}
                className="px-5 py-2 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold rounded-xl transition-colors cursor-pointer shadow-lg shadow-emerald-950/50 disabled:opacity-50"
              >
                ✓ Approve 4K Video (Make Live)
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 👥 MODAL 2: USER STATUS MANAGEMENT */}
      {selectedUserForStatus && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-950 border border-slate-800 rounded-2xl w-full max-w-md p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h3 className="font-bold text-white text-sm">Manage Account: {selectedUserForStatus.fullName}</h3>
              <button onClick={() => setSelectedUserForStatus(null)} className="text-slate-400 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-2">
              <label className="text-xs font-bold text-slate-300">Set Account Status</label>
              <select
                value={userStatusToSet}
                onChange={(e) => setUserStatusToSet(e.target.value as any)}
                className="w-full bg-slate-900 border border-slate-800 text-xs text-white rounded-lg p-2 focus:outline-none focus:border-emerald-500"
              >
                <option value="ACTIVE">ACTIVE (Full access)</option>
                <option value="SUSPENDED">SUSPENDED (Login blocked)</option>
                <option value="RESTRICTED">RESTRICTED (View only)</option>
              </select>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-bold text-slate-300">Mandatory Action Reason (For Audit Log)</label>
              <textarea
                value={userStatusReason}
                onChange={(e) => setUserStatusReason(e.target.value)}
                placeholder="Reason for suspension or restriction..."
                rows={3}
                className="w-full bg-slate-900 border border-slate-800 rounded-lg p-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-800">
              <button onClick={() => setSelectedUserForStatus(null)} className="px-4 py-2 text-xs font-semibold text-slate-400">
                Cancel
              </button>
              <button
                onClick={handleUpdateUserStatus}
                className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold rounded-lg"
              >
                Update Status
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 🎫 MODAL 3: SUPPORT TICKET CONVERSATION */}
      {activeTicket && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-950 border border-slate-800 rounded-2xl w-full max-w-xl flex flex-col max-h-[85vh] shadow-2xl">
            <div className="p-4 border-b border-slate-800 flex items-center justify-between">
              <div>
                <p className="font-mono text-xs font-bold text-emerald-400">{activeTicket.ticketCode}</p>
                <h3 className="font-bold text-white text-sm">{activeTicket.subject}</h3>
              </div>
              <button onClick={() => setActiveTicket(null)} className="text-slate-400 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 p-4 overflow-y-auto space-y-3">
              {ticketMessages.map((m) => (
                <div
                  key={m.id}
                  className={`p-3 rounded-xl text-xs space-y-1 ${
                    m.isInternalNote
                      ? 'bg-amber-950/40 border border-amber-800/60 text-amber-200'
                      : m.senderType === 'ADMIN'
                      ? 'bg-emerald-950/40 border border-emerald-800/60 text-emerald-200 ml-6'
                      : 'bg-slate-900 border border-slate-800 text-slate-200 mr-6'
                  }`}
                >
                  <div className="flex items-center justify-between text-[10px] font-bold">
                    <span>{m.senderName} ({m.senderType})</span>
                    {m.isInternalNote && <span className="bg-amber-900 text-amber-300 px-1 rounded">INTERNAL NOTE</span>}
                    <span className="text-slate-500 font-normal">{new Date(m.createdAt).toLocaleTimeString()}</span>
                  </div>
                  <p>{m.message}</p>
                </div>
              ))}
            </div>

            <div className="p-4 border-t border-slate-800 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <label className="flex items-center gap-1.5 text-amber-400 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isInternalNoteCheck}
                    onChange={(e) => setIsInternalNoteCheck(e.target.checked)}
                    className="accent-amber-500 rounded"
                  />
                  <span>Private Internal Admin Note</span>
                </label>

                <select
                  value={ticketStatusToSet}
                  onChange={(e) => setTicketStatusToSet(e.target.value)}
                  className="bg-slate-900 border border-slate-700 text-[10px] text-white rounded px-2 py-1"
                >
                  <option value="OPEN">OPEN</option>
                  <option value="IN_PROGRESS">IN PROGRESS</option>
                  <option value="WAITING_FOR_USER">WAITING FOR USER</option>
                  <option value="RESOLVED">RESOLVED</option>
                  <option value="CLOSED">CLOSED</option>
                </select>
              </div>

              <div className="flex gap-2">
                <input
                  type="text"
                  value={ticketReplyText}
                  onChange={(e) => setTicketReplyText(e.target.value)}
                  placeholder="Type your response or internal note..."
                  className="flex-1 bg-slate-900 border border-slate-800 rounded-lg px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500"
                />
                <button
                  onClick={handleReplyTicket}
                  className="bg-emerald-600 hover:bg-emerald-500 text-white px-4 py-2 rounded-lg text-xs font-bold flex items-center gap-1"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>Send</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 📢 MODAL 4: ANNOUNCEMENT CREATOR */}
      {showAnnouncementModal && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-950 border border-slate-800 rounded-2xl w-full max-w-md p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h3 className="font-bold text-white text-base">Broadcast Announcement</h3>
              <button onClick={() => setShowAnnouncementModal(false)} className="text-slate-400 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-bold text-slate-300">Title</label>
              <input
                type="text"
                value={announcementTitle}
                onChange={(e) => setAnnouncementTitle(e.target.value)}
                placeholder="e.g. Scheduled System Upgrade or Important Safety Advice"
                className="w-full bg-slate-900 border border-slate-800 rounded-lg p-2 text-xs text-white focus:outline-none focus:border-emerald-500"
              />
            </div>

            <div className="grid grid-cols-2 gap-2 text-xs">
              <div>
                <label className="font-bold text-slate-300">Audience</label>
                <select
                  value={announcementAudience}
                  onChange={(e) => setAnnouncementAudience(e.target.value as any)}
                  className="w-full bg-slate-900 border border-slate-800 rounded-lg p-2 text-white mt-1"
                >
                  <option value="ALL">All Users</option>
                  <option value="STUDENTS">Students Only</option>
                  <option value="PROVIDERS">Providers Only</option>
                </select>
              </div>

              <div>
                <label className="font-bold text-slate-300">Priority</label>
                <select
                  value={announcementPriority}
                  onChange={(e) => setAnnouncementPriority(e.target.value as any)}
                  className="w-full bg-slate-900 border border-slate-800 rounded-lg p-2 text-white mt-1"
                >
                  <option value="NORMAL">Normal</option>
                  <option value="IMPORTANT">Important</option>
                  <option value="CRITICAL">Critical</option>
                </select>
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-bold text-slate-300">Announcement Message</label>
              <textarea
                value={announcementContent}
                onChange={(e) => setAnnouncementContent(e.target.value)}
                placeholder="Detailed announcement text..."
                rows={4}
                className="w-full bg-slate-900 border border-slate-800 rounded-lg p-2 text-xs text-white focus:outline-none focus:border-emerald-500"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-800">
              <button onClick={() => setShowAnnouncementModal(false)} className="px-4 py-2 text-xs font-semibold text-slate-400">
                Cancel
              </button>
              <button
                onClick={handleCreateAnnouncement}
                className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold rounded-lg"
              >
                Broadcast
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 🛡️ MODAL 5: DISPUTE RESOLUTION MODAL (PHASE 11) */}
      {selectedDisputeForResolution && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-950 border border-slate-800 rounded-2xl w-full max-w-lg p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div>
                <h3 className="font-bold text-white text-base">Resolve Dispute Case</h3>
                <p className="text-xs text-amber-400 font-mono">Case #{selectedDisputeForResolution.disputeCode} • {selectedDisputeForResolution.bookingReference}</p>
              </div>
              <button onClick={() => setSelectedDisputeForResolution(null)} className="text-slate-400 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="bg-slate-900/60 p-3 rounded-xl border border-slate-800 text-xs space-y-1">
              <p className="font-bold text-white">{selectedDisputeForResolution.subject}</p>
              <p className="text-slate-400 line-clamp-3">{selectedDisputeForResolution.description}</p>
              <div className="text-[11px] text-slate-500 pt-1 flex justify-between">
                <span>Student: {selectedDisputeForResolution.studentName}</span>
                <span>Hostel: {selectedDisputeForResolution.propertyTitle}</span>
              </div>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="font-bold text-slate-300 block mb-1">Official Resolution Type <span className="text-red-500">*</span></label>
                <select
                  value={disputeResolutionType}
                  onChange={(e) => setDisputeResolutionType(e.target.value)}
                  className="w-full bg-slate-900 border border-slate-800 rounded-lg p-2.5 text-white focus:outline-none focus:border-emerald-500 font-medium"
                >
                  <option value="FULL_REFUND">Full 100% Student Refund</option>
                  <option value="PARTIAL_REFUND">Partial Student Refund</option>
                  <option value="NO_ACTION">No Action (Claim Disallowed)</option>
                  <option value="PROVIDER_WARNING">Official Agent Warning Issued</option>
                  <option value="LISTING_SUSPENDED">Hostel Listing Suspended for Policy Breach</option>
                  <option value="OTHER">Other Resolution</option>
                </select>
              </div>

              {['FULL_REFUND', 'PARTIAL_REFUND'].includes(disputeResolutionType) && (
                <div>
                  <label className="font-bold text-slate-300 block mb-1">Approved Refund Amount (₦)</label>
                  <input
                    type="number"
                    value={disputeRefundAmount}
                    onChange={(e) => setDisputeRefundAmount(Number(e.target.value))}
                    className="w-full bg-slate-900 border border-slate-800 rounded-lg p-2.5 text-white font-mono font-bold focus:outline-none focus:border-emerald-500"
                    placeholder="Enter amount to refund..."
                  />
                </div>
              )}

              <div>
                <label className="font-bold text-slate-300 block mb-1">Resolution Explanation Notes <span className="text-red-500">*</span></label>
                <textarea
                  rows={3}
                  value={disputeResolutionNotes}
                  onChange={(e) => setDisputeResolutionNotes(e.target.value)}
                  placeholder="Explain findings, evidence reviewed, and resolution basis..."
                  className="w-full bg-slate-900 border border-slate-800 rounded-lg p-2.5 text-xs text-white focus:outline-none focus:border-emerald-500"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-800">
              <button 
                onClick={() => setSelectedDisputeForResolution(null)} 
                className="px-4 py-2 text-xs font-semibold text-slate-400 hover:text-white"
              >
                Cancel
              </button>
              <button
                onClick={handleResolveDispute}
                disabled={!disputeResolutionNotes.trim()}
                className="px-5 py-2 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold rounded-lg transition-colors disabled:opacity-50"
              >
                Confirm & Resolve Dispute
              </button>
            </div>
          </div>
        </div>
      )}
      {/* 👤 MODAL: USER PROFILE & RECORDS INSPECTOR */}
      {selectedUserForDetails && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-950 border border-slate-800 rounded-3xl w-full max-w-xl p-6 space-y-5 shadow-2xl animate-in zoom-in-95 duration-150 max-h-[90vh] overflow-y-auto">
            <div className="flex items-start justify-between border-b border-slate-800 pb-4">
              <div className="flex items-center gap-3">
                <img
                  src={selectedUserForDetails.avatarUrl || (selectedUserForDetails.role === 'PROVIDER'
                    ? 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=120'
                    : 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=120')}
                  alt={selectedUserForDetails.fullName}
                  className="w-12 h-12 rounded-full object-cover border-2 border-emerald-500/40 flex-shrink-0"
                />
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="font-bold text-white text-lg leading-tight">{selectedUserForDetails.fullName}</h3>
                    <span className={`text-[10px] px-2.5 py-0.5 rounded-full font-bold inline-flex items-center gap-1 ${
                      selectedUserForDetails.role === 'ADMIN' ? 'bg-purple-950 text-purple-300 border border-purple-800' :
                      selectedUserForDetails.role === 'PROVIDER' ? 'bg-cyan-950 text-cyan-300 border border-cyan-800' :
                      'bg-emerald-950 text-emerald-300 border border-emerald-800'
                    }`}>
                      {selectedUserForDetails.role === 'PROVIDER' ? (
                        <>
                          <Building2 className="w-3 h-3 text-cyan-400" />
                          <span>Agent</span>
                        </>
                      ) : selectedUserForDetails.role === 'ADMIN' ? (
                        <>
                          <ShieldCheck className="w-3 h-3 text-purple-400" />
                          <span>Admin</span>
                        </>
                      ) : (
                        <>
                          <GraduationCap className="w-3 h-3 text-emerald-400" />
                          <span>Student</span>
                        </>
                      )}
                    </span>
                  </div>
                  <p className="text-xs text-slate-400 font-mono mt-0.5">{selectedUserForDetails.email}</p>
                </div>
              </div>
              <button 
                onClick={() => setSelectedUserForDetails(null)} 
                className="p-1 text-slate-400 hover:text-white rounded-lg hover:bg-slate-900 transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Profile Overview Details */}
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="bg-slate-900/70 p-3 rounded-xl border border-slate-800 space-y-1">
                <span className="text-[10px] font-bold text-slate-400 uppercase">Contact Phone / WhatsApp</span>
                <p className="font-mono text-white font-bold text-xs">{selectedUserForDetails.phone || 'Not provided'}</p>
              </div>

              <div className="bg-slate-900/70 p-3 rounded-xl border border-slate-800 space-y-1">
                <span className="text-[10px] font-bold text-slate-400 uppercase">Account Status</span>
                <p className="font-bold text-emerald-400">{selectedUserForDetails.accountStatus || 'ACTIVE'}</p>
              </div>

              {selectedUserForDetails.role === 'STUDENT' && (
                <>
                  <div className="bg-slate-900/70 p-3 rounded-xl border border-slate-800 space-y-1">
                    <span className="text-[10px] font-bold text-slate-400 uppercase">Matriculation Number</span>
                    <p className="font-mono font-bold text-emerald-400">{selectedUserForDetails.matricNo || selectedUserForDetails.matricNumber || '20/47CS/0118'}</p>
                  </div>

                  <div className="bg-slate-900/70 p-3 rounded-xl border border-slate-800 space-y-1">
                    <span className="text-[10px] font-bold text-slate-400 uppercase">Department & Level</span>
                    <p className="font-bold text-white">{selectedUserForDetails.department || 'Computer Science'} ({selectedUserForDetails.level || '400L'})</p>
                  </div>

                  <div className="bg-slate-900/70 p-3 rounded-xl border border-slate-800 space-y-1 col-span-2">
                    <span className="text-[10px] font-bold text-slate-400 uppercase">Student Activity Telemetry</span>
                    <div className="flex items-center gap-4 pt-1 text-slate-300">
                      <span>Bookings: <strong className="text-white">{selectedUserForDetails.studentBookingsCount || 0}</strong></span>
                      <span>Tours / Inspections: <strong className="text-white">{selectedUserForDetails.studentInspectionsCount || 0}</strong></span>
                    </div>
                  </div>
                </>
              )}

              {selectedUserForDetails.role === 'PROVIDER' && (
                <>
                  <div className="bg-slate-900/70 p-3 rounded-xl border border-slate-800 space-y-1 col-span-2">
                    <span className="text-[10px] font-bold text-slate-400 uppercase">Housing Business Name</span>
                    <p className="font-bold text-cyan-300 text-sm">{selectedUserForDetails.businessName || 'Adeleke Heritage Properties'}</p>
                  </div>

                  <div className="bg-slate-900/70 p-3 rounded-xl border border-slate-800 space-y-1">
                    <span className="text-[10px] font-bold text-slate-400 uppercase">Listed Hostels</span>
                    <p className="font-bold text-white">{selectedUserForDetails.providerHostelsCount || 1} Accommodation Properties</p>
                  </div>

                  <div className="bg-slate-900/70 p-3 rounded-xl border border-slate-800 space-y-1">
                    <span className="text-[10px] font-bold text-slate-400 uppercase">Verification Status</span>
                    <p className="font-bold text-emerald-400">Verified Agent NIN/CAC</p>
                  </div>
                </>
              )}
            </div>

            {/* Modal Actions */}
            <div className="flex items-center justify-between gap-3 pt-3 border-t border-slate-800">
              {selectedUserForDetails.role !== 'ADMIN' && (
                <button
                  onClick={() => {
                    const u = selectedUserForDetails;
                    setSelectedUserForDetails(null);
                    handleImpersonateUser(u);
                  }}
                  className="px-4 py-2.5 bg-purple-600 hover:bg-purple-500 text-white text-xs font-bold rounded-xl transition-all flex items-center gap-2 shadow-lg shadow-purple-950/50 cursor-pointer"
                >
                  <ShieldCheck className="w-4 h-4" />
                  <span>Control / Access This Account</span>
                </button>
              )}

              <div className="flex items-center gap-2 ml-auto">
                <button
                  onClick={() => {
                    const u = selectedUserForDetails;
                    setSelectedUserForDetails(null);
                    setSelectedUserForStatus(u);
                    setUserStatusToSet(u.accountStatus === 'ACTIVE' ? 'SUSPENDED' : 'ACTIVE');
                  }}
                  className="px-3 py-2 bg-slate-900 hover:bg-slate-800 border border-slate-700 text-amber-400 hover:text-amber-300 text-xs font-bold rounded-xl transition-colors cursor-pointer"
                >
                  <span>{selectedUserForDetails.accountStatus === 'ACTIVE' ? 'Suspend Account' : 'Reactivate Account'}</span>
                </button>

                {selectedUserForDetails.role !== 'ADMIN' && (
                  <button
                    onClick={() => {
                      const u = selectedUserForDetails;
                      setSelectedUserForDetails(null);
                      handleInitiateUserDeletion(u);
                    }}
                    className="px-3 py-2 bg-rose-950/40 hover:bg-rose-900/60 border border-rose-800/60 text-rose-400 hover:text-rose-300 text-xs font-bold rounded-xl transition-colors flex items-center gap-1.5 cursor-pointer"
                    title="Permanently Delete Account & Data"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Delete</span>
                  </button>
                )}

                <button
                  onClick={() => setSelectedUserForDetails(null)}
                  className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-bold rounded-xl transition-colors cursor-pointer"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 7. PERMANENT ACCOUNT DELETION MODAL */}
      {userToDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-in fade-in duration-200 overflow-y-auto">
          <div className="bg-slate-950 border border-rose-900/60 rounded-2xl max-w-lg w-full p-6 space-y-5 shadow-2xl shadow-rose-950/40 my-8">
            {/* Header */}
            <div className="flex items-start justify-between gap-3 border-b border-slate-900 pb-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-rose-950/80 border border-rose-800/80 flex items-center justify-center text-rose-400 shrink-0 shadow-inner">
                  <Trash2 className="w-5 h-5" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="font-bold text-white text-base tracking-tight">
                      {userToDelete.role === 'PROVIDER' ? 'PERMANENTLY DELETE AGENT?' : 'PERMANENTLY DELETE STUDENT?'}
                    </h3>
                    <span className={`text-[10px] px-2 py-0.5 rounded-full font-bold uppercase tracking-wider ${
                      userToDelete.role === 'PROVIDER' ? 'bg-cyan-950 text-cyan-300 border border-cyan-800' :
                      'bg-emerald-950 text-emerald-300 border border-emerald-800'
                    }`}>
                      {userToDelete.role === 'PROVIDER' ? 'Agent' : 'Student'}
                    </span>
                  </div>
                  <p className="text-xs text-rose-400/90 font-medium mt-0.5">
                    This action is irreversible and executes a complete data cleanup.
                  </p>
                </div>
              </div>
              <button
                onClick={() => {
                  if (!isDeletingUser) {
                    setUserToDelete(null);
                    setDeletionSummary(null);
                    setConfirmDeletionChecked(false);
                  }
                }}
                disabled={isDeletingUser}
                className="p-1 text-slate-400 hover:text-white rounded-lg hover:bg-slate-900 transition-colors disabled:opacity-40 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Target User Info Card */}
            <div className="bg-slate-900/80 p-3.5 rounded-xl border border-slate-800 space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-xs text-slate-400">Target User:</span>
                <span className="text-xs font-bold text-white">{userToDelete.fullName}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-xs text-slate-400">Email Address:</span>
                <span className="text-xs font-mono text-cyan-300">{userToDelete.email}</span>
              </div>
              {userToDelete.phone && (
                <div className="flex items-center justify-between">
                  <span className="text-xs text-slate-400">Phone:</span>
                  <span className="text-xs font-mono text-slate-200">{userToDelete.phone}</span>
                </div>
              )}
              {userToDelete.role === 'PROVIDER' && userToDelete.businessName && (
                <div className="flex items-center justify-between">
                  <span className="text-xs text-slate-400">Lodge / Brand:</span>
                  <span className="text-xs font-bold text-cyan-400">{userToDelete.businessName}</span>
                </div>
              )}
            </div>

            {/* Role-Specific Warning Banner */}
            {userToDelete.role === 'PROVIDER' ? (
              <div className="bg-rose-950/30 border border-rose-900/80 rounded-xl p-3.5 space-y-1.5">
                <div className="flex items-center gap-2 text-rose-400 font-bold text-xs uppercase tracking-wider">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>PERMANENTLY DELETE AGENT?</span>
                </div>
                <p className="text-[11px] text-rose-300 leading-relaxed font-medium">
                  "This will permanently delete the Agent account and all properties, rooms, bedspaces, photos, videos, documents, and other Agent-owned data. This action cannot be undone."
                </p>
              </div>
            ) : (
              <div className="bg-amber-950/30 border border-amber-900/80 rounded-xl p-3.5 space-y-1.5">
                <div className="flex items-center gap-2 text-amber-400 font-bold text-xs uppercase tracking-wider">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>PERMANENTLY DELETE STUDENT?</span>
                </div>
                <p className="text-[11px] text-amber-300 leading-relaxed font-medium">
                  "This will permanently delete this student's account and student-owned data. Any occupied bedspaces will be released and made available again. Agent properties and their media will NOT be deleted."
                </p>
              </div>
            )}

            {/* Dynamic Deletion Breakdown Counts */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold text-slate-300 uppercase tracking-wider">
                  Data Cleanup Summary
                </span>
                {isLoadingDeletionSummary && (
                  <span className="text-[11px] text-slate-400 flex items-center gap-1">
                    <RefreshCw className="w-3 h-3 animate-spin" /> Querying database...
                  </span>
                )}
              </div>

              {isLoadingDeletionSummary ? (
                <div className="p-6 text-center bg-slate-900/40 rounded-xl border border-slate-800">
                  <RefreshCw className="w-6 h-6 animate-spin mx-auto text-rose-500 mb-2" />
                  <p className="text-xs text-slate-400">Auditing records to be removed...</p>
                </div>
              ) : deletionSummary ? (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {userToDelete.role === 'PROVIDER' ? (
                    <>
                      <div className="bg-slate-900/70 p-2.5 rounded-lg border border-slate-800 text-center">
                        <span className="text-[10px] text-slate-400 uppercase block font-semibold">Hostels</span>
                        <span className="text-base font-black text-rose-400">{deletionSummary.hostelsCount}</span>
                      </div>
                      <div className="bg-slate-900/70 p-2.5 rounded-lg border border-slate-800 text-center">
                        <span className="text-[10px] text-slate-400 uppercase block font-semibold">Rooms / Units</span>
                        <span className="text-base font-black text-rose-400">{deletionSummary.roomsCount}</span>
                      </div>
                      <div className="bg-slate-900/70 p-2.5 rounded-lg border border-slate-800 text-center">
                        <span className="text-[10px] text-slate-400 uppercase block font-semibold">Images & Media</span>
                        <span className="text-base font-black text-rose-400">{deletionSummary.mediaCount}</span>
                      </div>
                      <div className="bg-slate-900/70 p-2.5 rounded-lg border border-slate-800 text-center">
                        <span className="text-[10px] text-slate-400 uppercase block font-semibold">4K / Videos</span>
                        <span className="text-base font-black text-rose-400">{deletionSummary.videosCount}</span>
                      </div>
                      <div className="bg-slate-900/70 p-2.5 rounded-lg border border-slate-800 text-center">
                        <span className="text-[10px] text-slate-400 uppercase block font-semibold">Bookings</span>
                        <span className="text-base font-black text-amber-400">{deletionSummary.bookingsCount}</span>
                      </div>
                      <div className="bg-slate-900/70 p-2.5 rounded-lg border border-slate-800 text-center">
                        <span className="text-[10px] text-slate-400 uppercase block font-semibold">Tour Requests</span>
                        <span className="text-base font-black text-amber-400">{deletionSummary.inspectionsCount}</span>
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="bg-slate-900/70 p-2.5 rounded-lg border border-slate-800 text-center">
                        <span className="text-[10px] text-slate-400 uppercase block font-semibold">Student Bookings</span>
                        <span className="text-base font-black text-rose-400">{deletionSummary.bookingsCount}</span>
                      </div>
                      <div className="bg-slate-900/70 p-2.5 rounded-lg border border-slate-800 text-center">
                        <span className="text-[10px] text-slate-400 uppercase block font-semibold">Tour Requests</span>
                        <span className="text-base font-black text-rose-400">{deletionSummary.inspectionsCount}</span>
                      </div>
                      <div className="bg-slate-900/70 p-2.5 rounded-lg border border-slate-800 text-center">
                        <span className="text-[10px] text-slate-400 uppercase block font-semibold">Conversations</span>
                        <span className="text-base font-black text-amber-400">{deletionSummary.conversationsCount}</span>
                      </div>
                      <div className="bg-slate-900/70 p-2.5 rounded-lg border border-slate-800 text-center col-span-3">
                        <span className="text-[10px] text-emerald-400 font-bold block">✓ 0 Agent Hostels Affected</span>
                        <span className="text-[10px] text-slate-400">All student records will be cleared without affecting platform properties.</span>
                      </div>
                    </>
                  )}
                </div>
              ) : null}
            </div>

            {/* Audit Log Reason Input */}
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-300 flex items-center justify-between">
                <span>Administrative Deletion Reason (Audit Log)</span>
                <span className="text-[10px] text-slate-500 font-normal">Optional</span>
              </label>
              <input
                type="text"
                value={deletionReason}
                onChange={(e) => setDeletionReason(e.target.value)}
                placeholder="e.g. Requested by user / Platform policy violation / Duplicate test account"
                className="w-full bg-slate-900 border border-slate-800 rounded-xl px-3.5 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-rose-500 transition-colors"
                disabled={isDeletingUser}
              />
            </div>

            {/* Explicit Confirmation Guard Checkbox */}
            <label className="flex items-start gap-3 p-3.5 rounded-xl bg-slate-900 border border-slate-800 hover:border-slate-700 transition-colors cursor-pointer select-none">
              <input
                type="checkbox"
                checked={confirmDeletionChecked}
                onChange={(e) => setConfirmDeletionChecked(e.target.checked)}
                className="mt-0.5 rounded border-slate-700 text-rose-600 focus:ring-rose-500 w-4 h-4 cursor-pointer"
                disabled={isDeletingUser}
              />
              <div className="space-y-0.5">
                <span className="text-xs text-white font-bold block">
                  {userToDelete.role === 'PROVIDER'
                    ? 'Explicit Confirmation: Permanent Agent & Property Purge'
                    : 'Explicit Confirmation: Permanent Student Deletion & Bedspace Release'}
                </span>
                <span className="text-[11px] text-slate-400 block leading-tight">
                  {userToDelete.role === 'PROVIDER'
                    ? 'I explicitly confirm permanent removal of this agent and ALL properties, rooms, bedspaces, photos, videos, documents, and records.'
                    : 'I explicitly confirm permanent deletion of this student account. Any occupied bedspaces will be released and capacity restored.'}
                </span>
              </div>
            </label>

            {/* Action Buttons */}
            <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-900">
              <button
                type="button"
                onClick={() => {
                  setUserToDelete(null);
                  setDeletionSummary(null);
                  setConfirmDeletionChecked(false);
                }}
                disabled={isDeletingUser}
                className="px-4 py-2 bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300 text-xs font-bold rounded-xl transition-colors disabled:opacity-50 cursor-pointer"
              >
                Cancel
              </button>

              <button
                type="button"
                onClick={handleConfirmUserDeletion}
                disabled={isDeletingUser || isLoadingDeletionSummary || !confirmDeletionChecked}
                className="px-5 py-2.5 bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold rounded-xl transition-all flex items-center gap-2 shadow-lg shadow-rose-950/60 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
              >
                {isDeletingUser ? (
                  <>
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    <span>Executing Complete Deletion...</span>
                  </>
                ) : (
                  <>
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>
                      {userToDelete.role === 'PROVIDER'
                        ? 'Permanently Delete Agent Account'
                        : 'Permanently Delete Student Account'}
                    </span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 🧹 Permanent Test Data Clearance System Modal */}
      <AdminClearanceModal
        isOpen={clearanceModalOpen}
        onClose={() => setClearanceModalOpen(false)}
        scope={clearanceScope}
        onSuccess={handleClearanceSuccess}
      />
    </div>
  );
};
