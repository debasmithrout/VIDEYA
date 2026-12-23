import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { DEV_CUSTOMER_PROFILE_FIXTURE } from '@/data/accountDevFixtures';
import { ApiClientError, setCustomerUnauthorizedHandler } from '@/lib/apiClient';
import { isCustomerQaFixtureModeEnabled } from '@/lib/qaFixtureMode';
import {
  fetchCustomerSession,
  loginCustomer,
  logoutCustomer,
  registerCustomer,
} from '@/services/authService';
import type {
  CustomerLoginPayload,
  CustomerRegisterPayload,
  CustomerUser,
} from '@/types/auth';

interface CustomerAuthContextValue {
  user: CustomerUser | null;
  isAuthenticated: boolean;
  isDevPreview: boolean;
  simulateEmpty: boolean;
  isCheckingSession: boolean;
  isSigningOut: boolean;
  signOutError: string | null;
  authEndReason?: 'logout' | 'expired' | null;
  signIn: (payload: CustomerLoginPayload) => Promise<CustomerUser>;
  register: (payload: CustomerRegisterPayload) => Promise<{
    user: CustomerUser;
    verificationRequired?: boolean;
  }>;
  signOut: () => Promise<boolean>;
  clearSignOutError: () => void;
  refreshSession: () => Promise<void>;
  enterDevCustomerPreview: () => void;
  toggleSimulateEmpty: () => void;
}

const CustomerAuthContext = createContext<CustomerAuthContextValue | undefined>(undefined);

/**
 * Stores only verified customer session state in React memory.
 * Passwords are never saved to localStorage, sessionStorage, URL params, analytics, or logs.
 * Isolated QA fixture preview requires BOTH non-production build AND explicit VITE_CUSTOMER_QA_FIXTURES=true.
 */
export function CustomerAuthProvider({ children }: { children: React.ReactNode }) {
  const qaFixturesAllowed = isCustomerQaFixtureModeEnabled();
  const [user, setUser] = useState<CustomerUser | null>(null);
  const [isDevPreview, setIsDevPreview] = useState<boolean>(false);
  const [simulateEmpty, setSimulateEmpty] = useState<boolean>(false);
  const [isCheckingSession, setIsCheckingSession] = useState<boolean>(true);
  const [isSigningOut, setIsSigningOut] = useState<boolean>(false);
  const [signOutError, setSignOutError] = useState<string | null>(null);
  const [authEndReason, setAuthEndReason] = useState<'logout' | 'expired' | null>(null);

  const refreshSession = useCallback(async () => {
    setIsCheckingSession(true);
    try {
      const session = await fetchCustomerSession();
      if (session?.user) {
        setUser(session.user);
        setIsDevPreview(false);
        setAuthEndReason(null);
        setSignOutError(null);
      } else {
        setUser(null);
      }
    } finally {
      setIsCheckingSession(false);
    }
  }, []);

  useEffect(() => {
    void refreshSession();
  }, [refreshSession]);

  useEffect(() => {
    setCustomerUnauthorizedHandler(() => {
      if (isDevPreview && qaFixturesAllowed) return;
      setAuthEndReason('expired');
      setUser(null);
      setIsDevPreview(false);
      setSignOutError(null);
    });
    return () => setCustomerUnauthorizedHandler(null);
  }, [isDevPreview, qaFixturesAllowed]);

  const signIn = useCallback(async (payload: CustomerLoginPayload): Promise<CustomerUser> => {
    const res = await loginCustomer(payload);
    setUser(res.user);
    setIsDevPreview(false);
    setAuthEndReason(null);
    setSignOutError(null);
    return res.user;
  }, []);

  const register = useCallback(async (payload: CustomerRegisterPayload) => {
    const res = await registerCustomer(payload);
    if (!res.verificationRequired) {
      setUser(res.user);
      setIsDevPreview(false);
      setAuthEndReason(null);
      setSignOutError(null);
    }
    return {
      user: res.user,
      verificationRequired: res.verificationRequired,
    };
  }, []);

  /**
   * Logs out through the real backend session endpoint with double-submit protection.
   * Never reports logout success if server termination fails with an unknown/network error.
   * HTTP 401 confirms the server session is already terminated, so clearing client state is safe.
   */
  const signOut = useCallback(async (): Promise<boolean> => {
    if (isSigningOut) return false;
    setIsSigningOut(true);
    setSignOutError(null);

    try {
      if (!isDevPreview) {
        await logoutCustomer();
      }
      setAuthEndReason('logout');
      setUser(null);
      setIsDevPreview(false);
      setSimulateEmpty(false);
      return true;
    } catch (err) {
      if (err instanceof ApiClientError && err.status === 401) {
        setAuthEndReason('logout');
        setUser(null);
        setIsDevPreview(false);
        setSimulateEmpty(false);
        return true;
      }
      setSignOutError(
        err instanceof Error && err.message
          ? `Unable to confirm logout with server: ${err.message}`
          : 'Unable to confirm logout with the authentication service. Please retry.'
      );
      return false;
    } finally {
      setIsSigningOut(false);
    }
  }, [isDevPreview, isSigningOut]);

  const clearSignOutError = useCallback(() => {
    setSignOutError(null);
  }, []);

  const enterDevCustomerPreview = useCallback(() => {
    if (!qaFixturesAllowed) return;
    setIsDevPreview(true);
    setSimulateEmpty(false);
    setSignOutError(null);
    setUser({
      id: DEV_CUSTOMER_PROFILE_FIXTURE.id,
      fullName: DEV_CUSTOMER_PROFILE_FIXTURE.fullName,
      email: DEV_CUSTOMER_PROFILE_FIXTURE.email,
      mobile: DEV_CUSTOMER_PROFILE_FIXTURE.mobile,
      avatarUrl: null,
      vipTier: 'Not Enrolled',
      emailVerified: DEV_CUSTOMER_PROFILE_FIXTURE.emailVerified,
      mobileVerified: DEV_CUSTOMER_PROFILE_FIXTURE.mobileVerified,
      role: 'customer',
    });
  }, [qaFixturesAllowed]);

  const toggleSimulateEmpty = useCallback(() => {
    if (!qaFixturesAllowed || !isDevPreview) return;
    setSimulateEmpty((prev) => !prev);
  }, [isDevPreview, qaFixturesAllowed]);

  const value = useMemo<CustomerAuthContextValue>(
    () => ({
      user,
      isAuthenticated: user !== null,
      isDevPreview: qaFixturesAllowed && isDevPreview,
      simulateEmpty,
      isCheckingSession,
      isSigningOut,
      signOutError,
      authEndReason,
      signIn,
      register,
      signOut,
      clearSignOutError,
      refreshSession,
      enterDevCustomerPreview,
      toggleSimulateEmpty,
    }),
    [
      user,
      qaFixturesAllowed,
      isDevPreview,
      simulateEmpty,
      isCheckingSession,
      isSigningOut,
      signOutError,
      authEndReason,
      signIn,
      register,
      signOut,
      clearSignOutError,
      refreshSession,
      enterDevCustomerPreview,
      toggleSimulateEmpty,
    ]
  );

  return <CustomerAuthContext.Provider value={value}>{children}</CustomerAuthContext.Provider>;
}

export function useCustomerAuth(): CustomerAuthContextValue {
  const ctx = useContext(CustomerAuthContext);
  if (!ctx) {
    throw new Error('useCustomerAuth must be used inside CustomerAuthProvider');
  }
  return ctx;
}

export function useOptionalCustomerAuth(): CustomerAuthContextValue | null {
  return useContext(CustomerAuthContext) ?? null;
}
