import {
  createContext,
  ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  AdminApiError,
  isAdminRateLimitError,
  isAdminTransientSessionError,
  isDevFixtureModeEnabled,
  setAdminRateLimitHandler,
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
  sessionError: string | null;
  retryAfterSeconds: number | null;
  dismissSessionError: () => void;
  refreshSession: () => Promise<void>;
  retrySessionCheck: () => Promise<void>;
  permissions: AdminPermission[];
  hasPermission: (permission: AdminPermission) => boolean;
  hasAnyPermission: (required: AdminPermission[]) => boolean;
  signInWithBackend: (payload: AdminLoginPayload) => Promise<AdminSessionPayload>;
  signOut: () => Promise<void>;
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

export interface AdminSessionCheckState {
  backendSession: AdminSessionPayload | null;
  sessionIssue: 'rate_limited' | 'unavailable' | null;
  sessionError: string | null;
  retryAfterSeconds: number | null;
}

export function formatAdminRateLimitWarning(retryAfterSeconds: number | null): string {
  if (retryAfterSeconds && retryAfterSeconds > 0) {
    return `Too many requests (HTTP 429). Your admin session was preserved — please wait ${retryAfterSeconds}s before retrying.`;
  }
  return 'Too many requests (HTTP 429). Your admin session was preserved — please wait a moment before retrying.';
}

/**
 * Computes next auth session state after GET /admin/auth/session, never clearing an
 * existing session or conflating 429/transient errors with HTTP 401 unauthenticated.
 */
export function applyAdminSessionCheckOutcome(
  currentSession: AdminSessionPayload | null,
  outcome:
    | { ok: true; session: AdminSessionPayload | null }
    | { ok: false; error: unknown }
): AdminSessionCheckState {
  if (outcome.ok) {
    return {
      backendSession: outcome.session,
      sessionIssue: null,
      sessionError: null,
      retryAfterSeconds: null,
    };
  }

  const err = outcome.error;
  if (isAdminRateLimitError(err)) {
    return {
      backendSession: currentSession,
      sessionIssue: currentSession ? null : 'rate_limited',
      sessionError: formatAdminRateLimitWarning(err.retryAfterSeconds),
      retryAfterSeconds: err.retryAfterSeconds,
    };
  }

  if (isAdminTransientSessionError(err)) {
    return {
      backendSession: currentSession,
      sessionIssue: currentSession ? null : 'unavailable',
      sessionError:
        err instanceof AdminApiError && err.status === 408
          ? 'Session check timed out. Your admin session was preserved — please retry.'
          : 'Unable to reach the admin authentication service right now. Please retry.',
      retryAfterSeconds: null,
    };
  }

  return {
    backendSession: currentSession,
    sessionIssue: currentSession ? null : 'unavailable',
    sessionError:
      err instanceof Error && err.message
        ? err.message
        : 'Unable to verify your admin session right now.',
    retryAfterSeconds: null,
  };
}

export function shouldApplyAdminSessionCheckOutcome(
  currentEpoch: number,
  capturedEpoch: number,
  isMounted: boolean
): boolean {
  return isMounted && currentEpoch === capturedEpoch;
}

export function deriveAdminAuthStatus(params: {
  backendSession: AdminSessionPayload | null;
  canUseDevPreview: boolean;
  devPreviewActive: boolean;
  sessionIssue: 'rate_limited' | 'unavailable' | null;
}): AdminAuthStatus {
  if (params.backendSession) return 'authenticated';
  if (params.canUseDevPreview && params.devPreviewActive) return 'dev_fixture_preview';
  if (params.sessionIssue === 'rate_limited') return 'rate_limited';
  if (params.sessionIssue === 'unavailable') return 'unavailable';
  return 'unauthenticated';
}

export function AdminAuthProvider({
  children,
  initialSessionState,
  initialCheckingSession = true,
}: {
  children: ReactNode;
  initialSessionState?: Partial<AdminSessionCheckState>;
  initialCheckingSession?: boolean;
}) {
  const canUseDevPreview =
    (import.meta.env.DEV || __VIDEYA_PREVIEW_DEMO__) && isDevFixtureModeEnabled();

  const [devRole, setDevRole] = useState<AdminRole>('OWNER');
  const [sessionState, setSessionState] = useState<AdminSessionCheckState>(() => ({
    backendSession: initialSessionState?.backendSession ?? null,
    sessionIssue: initialSessionState?.sessionIssue ?? null,
    sessionError: initialSessionState?.sessionError ?? null,
    retryAfterSeconds: initialSessionState?.retryAfterSeconds ?? null,
  }));
  const [devPreviewActive, setDevPreviewActive] = useState<boolean>(canUseDevPreview);
  const [isCheckingSession, setIsCheckingSession] = useState<boolean>(initialCheckingSession);
  const isMountedRef = useRef<boolean>(true);
  const inFlightCheckRef = useRef<Promise<void> | null>(null);
  const sessionEpochRef = useRef<number>(0);
  const hasSignedOutRef = useRef<boolean>(false);

  const runSessionCheck = useCallback(async (): Promise<void> => {
    if (inFlightCheckRef.current) {
      return inFlightCheckRef.current;
    }

    const checkEpoch = sessionEpochRef.current;
    let task: Promise<void> | null = null;
    task = (async () => {
      if (shouldApplyAdminSessionCheckOutcome(sessionEpochRef.current, checkEpoch, isMountedRef.current)) {
        setIsCheckingSession(true);
      }
      try {
        const verified = await fetchAdminSession();
        if (!shouldApplyAdminSessionCheckOutcome(sessionEpochRef.current, checkEpoch, isMountedRef.current)) {
          return;
        }
        hasSignedOutRef.current = false;
        setSessionState((prev) =>
          applyAdminSessionCheckOutcome(prev.backendSession, { ok: true, session: verified })
        );
      } catch (err) {
        if (!shouldApplyAdminSessionCheckOutcome(sessionEpochRef.current, checkEpoch, isMountedRef.current)) {
          return;
        }
        setSessionState((prev) =>
          applyAdminSessionCheckOutcome(prev.backendSession, { ok: false, error: err })
        );
      } finally {
        if (inFlightCheckRef.current === task) {
          inFlightCheckRef.current = null;
        }
        if (shouldApplyAdminSessionCheckOutcome(sessionEpochRef.current, checkEpoch, isMountedRef.current)) {
          setIsCheckingSession(false);
        }
      }
    })();

    inFlightCheckRef.current = task;
    return task;
  }, []);

  useEffect(() => {
    isMountedRef.current = true;
    void runSessionCheck();
    return () => {
      isMountedRef.current = false;
    };
  }, [runSessionCheck]);

  useEffect(() => {
    setAdminUnauthorizedHandler(() => {
      sessionEpochRef.current += 1;
      inFlightCheckRef.current = null;
      setSessionState({
        backendSession: null,
        sessionIssue: null,
        sessionError: null,
        retryAfterSeconds: null,
      });
      setDevPreviewActive(false);
    });
    setAdminRateLimitHandler((err) => {
      if (hasSignedOutRef.current) return;
      setSessionState((prev) => ({
        backendSession: prev.backendSession,
        sessionIssue: prev.backendSession ? null : 'rate_limited',
        sessionError: formatAdminRateLimitWarning(err.retryAfterSeconds),
        retryAfterSeconds: err.retryAfterSeconds,
      }));
    });
    return () => {
      setAdminUnauthorizedHandler(null);
      setAdminRateLimitHandler(null);
    };
  }, []);

  const authStatus: AdminAuthStatus = useMemo(
    () =>
      deriveAdminAuthStatus({
        backendSession: sessionState.backendSession,
        canUseDevPreview,
        devPreviewActive,
        sessionIssue: sessionState.sessionIssue,
      }),
    [canUseDevPreview, devPreviewActive, sessionState.backendSession, sessionState.sessionIssue]
  );

  const dismissSessionError = useCallback(() => {
    setSessionState((prev) => ({
      ...prev,
      sessionError: null,
    }));
  }, []);

  const signInWithBackend = useCallback(async (payload: AdminLoginPayload) => {
    const verified = await loginAdmin(payload);
    sessionEpochRef.current += 1;
    hasSignedOutRef.current = false;
    inFlightCheckRef.current = null;
    setSessionState({
      backendSession: verified,
      sessionIssue: null,
      sessionError: null,
      retryAfterSeconds: null,
    });
    setDevPreviewActive(false);
    return verified;
  }, []);

  const signOut = useCallback(async () => {
    sessionEpochRef.current += 1;
    hasSignedOutRef.current = true;
    inFlightCheckRef.current = null;
    try {
      await logoutAdmin();
    } catch {
      // Clear runtime session state cleanly even if backend logout route is offline
    } finally {
      setSessionState({
        backendSession: null,
        sessionIssue: null,
        sessionError: null,
        retryAfterSeconds: null,
      });
      setDevPreviewActive(false);
    }
  }, []);

  const switchDevRole = useCallback(
    (nextRole: AdminRole) => {
      if (!canUseDevPreview || sessionState.backendSession) return;
      setDevRole(nextRole);
    },
    [canUseDevPreview, sessionState.backendSession]
  );

  const enterDevFixturePreview = useCallback(() => {
    if (!canUseDevPreview) return;
    sessionEpochRef.current += 1;
    hasSignedOutRef.current = false;
    inFlightCheckRef.current = null;
    setSessionState({
      backendSession: null,
      sessionIssue: null,
      sessionError: null,
      retryAfterSeconds: null,
    });
    setDevPreviewActive(true);
  }, [canUseDevPreview]);

  const activeRole: AdminRole | null = sessionState.backendSession
    ? sessionState.backendSession.role
    : authStatus === 'dev_fixture_preview' && DEV_ACCOUNTS_BY_ROLE
      ? devRole
      : null;

  const permissions = useMemo<AdminPermission[]>(
    () => (activeRole ? (ROLE_PERMISSIONS[activeRole] ?? []) : []),
    [activeRole]
  );

  const permSet = useMemo(() => new Set(permissions), [permissions]);

  const hasPermission = useCallback(
    (permission: AdminPermission) => permSet.has(permission),
    [permSet]
  );

  const hasAnyPermission = useCallback(
    (required: AdminPermission[]) =>
      required.length === 0 || required.some((perm) => permSet.has(perm)),
    [permSet]
  );

  const value = useMemo<AdminAuthContextValue>(() => {
    let session: ActiveAdminSession = UNAUTHENTICATED_FALLBACK_SESSION;

    if (sessionState.backendSession) {
      session = {
        adminId: sessionState.backendSession.adminId,
        name: sessionState.backendSession.name,
        email: sessionState.backendSession.email,
        role: sessionState.backendSession.role,
        isDevSimulatedSession: false,
      };
    } else if (authStatus === 'dev_fixture_preview' && DEV_ACCOUNTS_BY_ROLE) {
      session = DEV_ACCOUNTS_BY_ROLE[devRole];
    }

    return {
      session,
      authStatus,
      isAuthenticatedOrDevPreview:
        authStatus === 'authenticated' || authStatus === 'dev_fixture_preview',
      isCheckingSession,
      sessionError: sessionState.sessionError,
      retryAfterSeconds: sessionState.retryAfterSeconds,
      dismissSessionError,
      refreshSession: runSessionCheck,
      retrySessionCheck: runSessionCheck,
      permissions,
      hasPermission,
      hasAnyPermission,
      signInWithBackend,
      signOut,
      switchDevRole,
      enterDevFixturePreview,
    };
  }, [
    authStatus,
    devRole,
    dismissSessionError,
    enterDevFixturePreview,
    hasAnyPermission,
    hasPermission,
    isCheckingSession,
    permissions,
    runSessionCheck,
    sessionState.backendSession,
    sessionState.retryAfterSeconds,
    sessionState.sessionError,
    signInWithBackend,
    signOut,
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
