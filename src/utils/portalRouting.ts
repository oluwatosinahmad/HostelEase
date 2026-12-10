import { AppView } from '../types/hostelEase';

export type CanonicalPortalRole = 'ADMIN' | 'PROVIDER' | 'STUDENT' | 'GUEST';

export interface PortalErrorConfig {
  role: CanonicalPortalRole;
  portalView: AppView;
  title: string;
  loadingLabel: string;
  errorMessage: string;
  retryLabel: string;
  accessDeniedMessage: string;
  returnToPortalLabel: string;
}

export function normalizeUserRole(userOrRole?: any): CanonicalPortalRole {
  if (!userOrRole) return 'GUEST';
  const rawRole = typeof userOrRole === 'string'
    ? userOrRole
    : (userOrRole.isSuperAdmin === true ? 'ADMIN' : userOrRole.role);

  const upper = String(rawRole || '').trim().toUpperCase();
  if (upper === 'ADMIN' || upper === 'SUPER_ADMIN' || upper === 'OWNER') {
    return 'ADMIN';
  }
  if (upper === 'PROVIDER' || upper === 'AGENT' || upper === 'LANDLORD') {
    return 'PROVIDER';
  }
  if (upper === 'STUDENT') {
    return 'STUDENT';
  }
  return 'GUEST';
}

export function getPortalConfigForRole(userOrRole?: any): PortalErrorConfig {
  const role = normalizeUserRole(userOrRole);

  if (role === 'ADMIN') {
    return {
      role: 'ADMIN',
      portalView: 'admin-portal',
      title: 'Admin Command Portal',
      loadingLabel: 'Loading admin command portal...',
      errorMessage: 'Unable to load the admin portal right now. Please try again.',
      retryLabel: 'Try Again',
      accessDeniedMessage: 'Administrator credentials are required to access the Admin Command Portal.',
      returnToPortalLabel: 'Go to Admin Command Portal'
    };
  }

  if (role === 'PROVIDER') {
    return {
      role: 'PROVIDER',
      portalView: 'provider-portal',
      title: 'Agent Management Center',
      loadingLabel: 'Loading agent portal...',
      errorMessage: 'Unable to load your agent portal right now. Please try again.',
      retryLabel: 'Try Again',
      accessDeniedMessage: 'Agent accounts are not authorized to access the Admin Command Portal. Redirecting to your Agent Portal.',
      returnToPortalLabel: 'Return to Agent Portal'
    };
  }

  if (role === 'STUDENT') {
    return {
      role: 'STUDENT',
      portalView: 'student-dashboard',
      title: 'Student Portal',
      loadingLabel: 'Loading student dashboard...',
      errorMessage: 'Unable to load your student portal right now. Please try again.',
      retryLabel: 'Try Again',
      accessDeniedMessage: 'Student accounts are not authorized to access the Admin Command Portal. Redirecting to your Student Portal.',
      returnToPortalLabel: 'Return to Student Portal'
    };
  }

  return {
    role: 'GUEST',
    portalView: 'home',
    title: 'Hostel Ease',
    loadingLabel: 'Loading Hostel Ease...',
    errorMessage: 'Unable to load this page right now. Please try again.',
    retryLabel: 'Try Again',
    accessDeniedMessage: 'Please sign in to access this portal.',
    returnToPortalLabel: 'Return Home'
  };
}

export function getDefaultPortalViewForUser(user?: any): AppView {
  return getPortalConfigForRole(user).portalView;
}

export function isPortalViewAuthorizedForRole(view: AppView, userOrRole?: any): boolean {
  const role = normalizeUserRole(userOrRole);
  if (view === 'admin-portal') return role === 'ADMIN';
  if (view === 'provider-portal') return role === 'PROVIDER';
  if (view === 'student-dashboard') return role === 'STUDENT';
  return true;
}
