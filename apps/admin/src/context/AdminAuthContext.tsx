import {
  createContext,
  ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import {
  AdminApiError,
  isDevFixtureModeEnabled,
  setAdminUnauthorizedHandler,
} from '@/services/adminApiClient';
import {
  fetchAdminSession,
  loginAdmin,
  logoutAdmin,
} from '@/services/adminAuthService';
import type { AdminPermission, AdminRole } from '@/types/admin';
import type { AdminAuthStatus, AdminLoginPayload, AdminSessionPayload } from '@/types/auth';

export const ROLE_LABELS: Record<AdminRole, string> = {
  OWNER: 'Owner (Full Access)',
  MANAGER: 'Operations Manager',
  INVENTORY_STAFF: 'Inventory Specialist',
  ORDER_STAFF: 'Orders & Fulfillment Staff',
  CONTENT_STAFF: 'Content & Drop Merchandiser',
  CUSTOMER_SUPPORT: 'Customer Support Specialist',
};

export const ROLE_PERMISSIONS: Record<AdminRole, AdminPermission[]> = {
  OWNER: [
    'dashboard:view',
    'orders:read',
    'orders:write',
    'products:read',
    'products:write',
    'products:cost_read',
    'inventory:read',
    'inventory:write',
    'preorders:read',
    'preorders:write',
    'collections:read',
    'collections:write',
    'homepage:read',
    'homepage:write',
    'customers:read',
    'discounts:read',
    'discounts:write',
    'shipping:read',
    'shipping:write',
    'returns:read',
    'returns:write',
    'reviews:read',
    'reviews:moderate',
    'reviews:respond',
    'reviews:customer_pii',
    'reviews:analytics',
    'reviews:permissions_manage',
    'analytics:read',
    'analytics:financial_details',
    'finance:read',
    'finance:export',
    'staff:read',
    'staff:write',
    'logs:read',
    'settings:read',
    'settings:write',
    'support:read',
    'support:write',
  ],
  MANAGER: [
    'dashboard:view',
    'orders:read',
    'orders:write',
    'products:read',
    'products:write',
    'inventory:read',
    'inventory:write',
    'preorders:read',
    'preorders:write',
    'collections:read',
    'collections:write',
    'homepage:read',
    'homepage:write',
    'customers:read',
    'discounts:read',
    'discounts:write',
    'shipping:read',
    'shipping:write',
    'returns:read',
    'returns:write',
    'reviews:read',
    'reviews:moderate',
    'reviews:respond',
    'reviews:analytics',
    'analytics:read',
    'finance:read',
    'finance:export',
    'logs:read',
    'support:read',
    'support:write',
  ],
  INVENTORY_STAFF: [
    'dashboard:view',
    'products:read',
    'inventory:read',
    'inventory:write',
    'preorders:read',
    'finance:read',
    'logs:read',
  ],
  ORDER_STAFF: [
    'dashboard:view',
    'orders:read',
    'orders:write',
    'shipping:read',
    'shipping:write',
    'returns:read',
    'returns:write',
    'customers:read',
    'preorders:read',
    'finance:read',
    'reviews:read',
    'reviews:analytics',
  ],
  CONTENT_STAFF: [
    'dashboard:view',
    'products:read',
    'products:write',
    'collections:read',
    'collections:write',
    'preorders:read',
    'homepage:read',
    'homepage:write',
    'reviews:read',
    'reviews:moderate',
    'reviews:respond',
    'reviews:analytics',
  ],
  CUSTOMER_SUPPORT: [
    'dashboard:view',
    'orders:read',
    'customers:read',
    'returns:read',
    'shipping:read',
    'support:read',
    'support:write',
  ],
};

export interface ActiveAdminSession {
  adminId: string;
  name: string;
  email: string;
  role: AdminRole;
  isDevSimulatedSession: boolean;
}

interface AdminAuthContextValue {
  session: ActiveAdminSession;
  authStatus: AdminAuthStatus;
  isAuthenticatedOrDevPreview: boolean;
  isCheckingSession: boolean;
  isSigningOut: boolean;
  signOutError: string | null;
  permissions: AdminPermission[];
  hasPermission: (permission: AdminPermission) => boolean;
  hasAnyPermission: (required: AdminPermission[]) => boolean;
  signInWithBackend: (payload: AdminLoginPayload) => Promise<AdminSessionPayload>;
  signOut: () => Promise<boolean>;
  clearSignOutError: () => void;
  switchDevRole: (role: AdminRole) => void;
  enterDevFixturePreview: () => void;
}

const DEV_ACCOUNTS_BY_ROLE: Record<AdminRole, ActiveAdminSession> | null = (
  import.meta.env.DEV || __VIDEYA_PREVIEW_DEMO__
)
  ? {
      OWNER: {
        adminId: 'adm-owner-01',
        name: 'Aarav Mehta (Owner — Dev Fixture)',
        email: 'owner@videya.in',
        role: 'OWNER',
        isDevSimulatedSession: true,
      },
      MANAGER: {
        adminId: 'adm-mgr-02',
        name: 'Riya Kapoor (Manager — Dev Fixture)',
        email: 'manager@videya.in',
        role: 'MANAGER',
        isDevSimulatedSession: true,
      },
      INVENTORY_STAFF: {
        adminId: 'adm-inv-03',
        name: 'Kabir Nair (Inventory — Dev Fixture)',
        email: 'inventory@videya.in',
        role: 'INVENTORY_STAFF',
        isDevSimulatedSession: true,
      },
      ORDER_STAFF: {
        adminId: 'adm-ord-04',
        name: 'Diya Kulkarni (Orders — Dev Fixture)',
        email: 'orders@videya.in',
        role: 'ORDER_STAFF',
        isDevSimulatedSession: true,
      },
      CONTENT_STAFF: {
        adminId: 'adm-cnt-05',
        name: 'Vikram Rao (Content — Dev Fixture)',
        email: 'content@videya.in',
        role: 'CONTENT_STAFF',
        isDevSimulatedSession: true,
      },
      CUSTOMER_SUPPORT: {
        adminId: 'adm-sup-06',
        name: 'Ananya Sen (Support — Dev Fixture)',
        email: 'support@videya.in',
        role: 'CUSTOMER_SUPPORT',
        isDevSimulatedSession: true,
      },
    }
  : null;

const UNAUTHENTICATED_FALLBACK_SESSION: ActiveAdminSession = {
  adminId: '',
  name: 'Unauthenticated Visitor',
  email: '',
  role: 'ORDER_STAFF',
  isDevSimulatedSession: false,
};

const AdminAuthContext = createContext<AdminAuthContextValue | null>(null);

export function AdminAuthProvider({ children }: { children: ReactNode }) {
  const canUseDevPreview =
    (import.meta.env.DEV || __VIDEYA_PREVIEW_DEMO__) && isDevFixtureModeEnabled();

  const [devRole, setDevRole] = useState<AdminRole>('OWNER');
  const [backendSession, setBackendSession] = useState<AdminSessionPayload | null>(null);
  const [devPreviewActive, setDevPreviewActive] = useState<boolean>(canUseDevPreview);
  const [isCheckingSession, setIsCheckingSession] = useState<boolean>(true);
  const [isSigningOut, setIsSigningOut] = useState<boolean>(false);
  const [signOutError, setSignOutError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetchAdminSession().then((verified) => {
      if (!active) return;
      if (verified) {
        setBackendSession(verified);
      }
      setIsCheckingSession(false);
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    setAdminUnauthorizedHandler(() => {
      setBackendSession(null);
      setDevPreviewActive(false);
    });
    return () => setAdminUnauthorizedHandler(null);
  }, []);

  const authStatus: AdminAuthStatus = useMemo(() => {
    if (backendSession) return 'authenticated';
    if (canUseDevPreview && devPreviewActive) return 'dev_fixture_preview';
    return 'unauthenticated';
  }, [backendSession, canUseDevPreview, devPreviewActive]);

  const signInWithBackend = useCallback(async (payload: AdminLoginPayload) => {
    const verified = await loginAdmin(payload);
    setBackendSession(verified);
    setDevPreviewActive(false);
    return verified;
  }, []);

  const signOut = useCallback(async (): Promise<boolean> => {
    if (isSigningOut) return false;
    setIsSigningOut(true);
    setSignOutError(null);
    try {
      if (authStatus === 'authenticated') {
        await logoutAdmin();
      }
      setBackendSession(null);
      setDevPreviewActive(false);
      return true;
    } catch (err) {
      if (err instanceof AdminApiError && err.status === 401) {
        setBackendSession(null);
        setDevPreviewActive(false);
        return true;
      }
      setSignOutError(
        err instanceof Error && err.message
          ? `Unable to confirm Admin logout: ${err.message}`
          : 'Unable to confirm Admin logout with backend. Please retry.'
      );
      return false;
    } finally {
      setIsSigningOut(false);
    }
  }, [authStatus, isSigningOut]);

  const clearSignOutError = useCallback(() => {
    setSignOutError(null);
  }, []);

  const switchDevRole = useCallback(
    (nextRole: AdminRole) => {
      if (!canUseDevPreview || backendSession) return;
      setDevRole(nextRole);
    },
    [backendSession, canUseDevPreview]
  );

  const enterDevFixturePreview = useCallback(() => {
    if (!canUseDevPreview) return;
    setBackendSession(null);
    setDevPreviewActive(true);
  }, [canUseDevPreview]);

  const value = useMemo<AdminAuthContextValue>(() => {
    let session: ActiveAdminSession = UNAUTHENTICATED_FALLBACK_SESSION;
    let permissions: AdminPermission[] = [];

    if (backendSession) {
      session = {
        adminId: backendSession.adminId,
        name: backendSession.name,
        email: backendSession.email,
        role: backendSession.role,
        isDevSimulatedSession: false,
      };
      permissions = ROLE_PERMISSIONS[backendSession.role] ?? [];
    } else if (authStatus === 'dev_fixture_preview' && DEV_ACCOUNTS_BY_ROLE) {
      session = DEV_ACCOUNTS_BY_ROLE[devRole];
      permissions = ROLE_PERMISSIONS[devRole];
    }

    const permSet = new Set(permissions);

    return {
      session,
      authStatus,
      isAuthenticatedOrDevPreview: authStatus !== 'unauthenticated',
      isCheckingSession,
      isSigningOut,
      signOutError,
      permissions,
      hasPermission: (permission) => permSet.has(permission),
      hasAnyPermission: (required) =>
        required.length === 0 || required.some((perm) => permSet.has(perm)),
      signInWithBackend,
      signOut,
      clearSignOutError,
      switchDevRole,
      enterDevFixturePreview,
    };
  }, [
    authStatus,
    backendSession,
    clearSignOutError,
    devRole,
    enterDevFixturePreview,
    isCheckingSession,
    isSigningOut,
    signInWithBackend,
    signOut,
    signOutError,
    switchDevRole,
  ]);

  return <AdminAuthContext.Provider value={value}>{children}</AdminAuthContext.Provider>;
}

export function useAdminAuth(): AdminAuthContextValue {
  const ctx = useContext(AdminAuthContext);
  if (!ctx) {
    throw new Error('useAdminAuth must be used inside AdminAuthProvider');
  }
  return ctx;
}
