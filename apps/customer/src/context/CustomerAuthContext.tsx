import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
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
  isCheckingSession: boolean;
  signIn: (payload: CustomerLoginPayload) => Promise<CustomerUser>;
  register: (payload: CustomerRegisterPayload) => Promise<{
    user: CustomerUser;
    verificationRequired?: boolean;
  }>;
  signOut: () => Promise<void>;
  refreshSession: () => Promise<void>;
}

const CustomerAuthContext = createContext<CustomerAuthContextValue | undefined>(undefined);

/**
 * Stores only verified customer session state in React memory.
 * Passwords are never saved to localStorage, sessionStorage, URL params, analytics, or logs.
 */
export function CustomerAuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<CustomerUser | null>(null);
  const [isCheckingSession, setIsCheckingSession] = useState<boolean>(true);

  const refreshSession = useCallback(async () => {
    setIsCheckingSession(true);
    try {
      const session = await fetchCustomerSession();
      setUser(session?.user ?? null);
    } finally {
      setIsCheckingSession(false);
    }
  }, []);

  useEffect(() => {
    void refreshSession();
  }, [refreshSession]);

  const signIn = useCallback(async (payload: CustomerLoginPayload): Promise<CustomerUser> => {
    const res = await loginCustomer(payload);
    setUser(res.user);
    return res.user;
  }, []);

  const register = useCallback(async (payload: CustomerRegisterPayload) => {
    const res = await registerCustomer(payload);
    if (!res.verificationRequired) {
      setUser(res.user);
    }
    return {
      user: res.user,
      verificationRequired: res.verificationRequired,
    };
  }, []);

  const signOut = useCallback(async () => {
    try {
      await logoutCustomer();
    } finally {
      setUser(null);
    }
  }, []);

  const value = useMemo<CustomerAuthContextValue>(
    () => ({
      user,
      isAuthenticated: user !== null,
      isCheckingSession,
      signIn,
      register,
      signOut,
      refreshSession,
    }),
    [user, isCheckingSession, signIn, register, signOut, refreshSession]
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
