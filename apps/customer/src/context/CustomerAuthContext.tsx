import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { DEV_CUSTOMER_PROFILE_FIXTURE } from '@/data/accountDevFixtures';
import { setCustomerUnauthorizedHandler } from '@/lib/apiClient';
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
  authEndReason?: 'logout' | 'expired' | null;
  signIn: (payload: CustomerLoginPayload) => Promise<CustomerUser>;
  register: (payload: CustomerRegisterPayload) => Promise<{
    user: CustomerUser;
    verificationRequired?: boolean;
  }>;
  signOut: () => Promise<void>;
  refreshSession: () => Promise<void>;
  enterDevCustomerPreview: () => void;
  toggleSimulateEmpty: () => void;
}

const CustomerAuthContext = createContext<CustomerAuthContextValue | undefined>(undefined);

/**
 * Stores only verified customer session state in React memory.
 * Passwords are never saved to localStorage, sessionStorage, URL params, analytics, or logs.
 */
export function CustomerAuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<CustomerUser | null>(null);
  const [isDevPreview, setIsDevPreview] = useState<boolean>(false);
  const [simulateEmpty, setSimulateEmpty] = useState<boolean>(false);
  const [isCheckingSession, setIsCheckingSession] = useState<boolean>(true);
  const [authEndReason, setAuthEndReason] = useState<'logout' | 'expired' | null>(null);

  const refreshSession = useCallback(async () => {
    setIsCheckingSession(true);
    try {
      const session = await fetchCustomerSession();
      if (session?.user) {
        setUser(session.user);
        setIsDevPreview(false);
        setAuthEndReason(null);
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
      if (isDevPreview) return;
      setAuthEndReason('expired');
      setUser(null);
      setIsDevPreview(false);
    });
    return () => setCustomerUnauthorizedHandler(null);
  }, [isDevPreview]);

  const signIn = useCallback(async (payload: CustomerLoginPayload): Promise<CustomerUser> => {
    const res = await loginCustomer(payload);
    setUser(res.user);
    setIsDevPreview(false);
    setAuthEndReason(null);
    return res.user;
  }, []);

  const register = useCallback(async (payload: CustomerRegisterPayload) => {
    const res = await registerCustomer(payload);
    if (!res.verificationRequired) {
      setUser(res.user);
      setIsDevPreview(false);
      setAuthEndReason(null);
    }
    return {
      user: res.user,
      verificationRequired: res.verificationRequired,
    };
  }, []);

  const signOut = useCallback(async () => {
    try {
      if (!isDevPreview) {
        await logoutCustomer();
      }
    } catch {
      // Clear local session state cleanly even if logout API is unreachable
    } finally {
      setAuthEndReason('logout');
      setUser(null);
      setIsDevPreview(false);
      setSimulateEmpty(false);
    }
  }, [isDevPreview]);

  const enterDevCustomerPreview = useCallback(() => {
    if (!(import.meta.env.DEV || __VIDEYA_PREVIEW_DEMO__)) return;
    setIsDevPreview(true);
    setSimulateEmpty(false);
    setUser({
      id: DEV_CUSTOMER_PROFILE_FIXTURE.id,
      fullName: DEV_CUSTOMER_PROFILE_FIXTURE.fullName,
      email: DEV_CUSTOMER_PROFILE_FIXTURE.email,
      mobile: DEV_CUSTOMER_PROFILE_FIXTURE.mobile,
      emailVerified: DEV_CUSTOMER_PROFILE_FIXTURE.emailVerified,
      mobileVerified: DEV_CUSTOMER_PROFILE_FIXTURE.mobileVerified,
      role: 'customer',
    });
  }, []);

  const toggleSimulateEmpty = useCallback(() => {
    if (!(import.meta.env.DEV || __VIDEYA_PREVIEW_DEMO__) || !isDevPreview) return;
    setSimulateEmpty((prev) => !prev);
  }, [isDevPreview]);

  const value = useMemo<CustomerAuthContextValue>(
    () => ({
      user,
      isAuthenticated: user !== null,
      isDevPreview: (import.meta.env.DEV || __VIDEYA_PREVIEW_DEMO__) && isDevPreview,
      simulateEmpty,
      isCheckingSession,
      authEndReason,
      signIn,
      register,
      signOut,
      refreshSession,
      enterDevCustomerPreview,
      toggleSimulateEmpty,
    }),
    [
      user,
      isDevPreview,
      simulateEmpty,
      isCheckingSession,
      authEndReason,
      signIn,
      register,
      signOut,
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
