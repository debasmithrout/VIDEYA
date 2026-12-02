import { createContext, ReactNode, useContext, useMemo, useState } from 'react';
import type { AdminPermission, AdminRole } from '@/types/admin';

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
    'analytics:read',
    'analytics:financial_details',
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
    'analytics:read',
    'logs:read',
  ],
  INVENTORY_STAFF: [
    'dashboard:view',
    'products:read',
    'inventory:read',
    'inventory:write',
    'preorders:read',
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
  permissions: AdminPermission[];
  hasPermission: (permission: AdminPermission) => boolean;
  hasAnyPermission: (required: AdminPermission[]) => boolean;
  switchDevRole: (role: AdminRole) => void;
}

const DEV_ACCOUNTS_BY_ROLE: Record<AdminRole, ActiveAdminSession> = {
  OWNER: {
    adminId: 'adm-owner-01',
    name: 'Aarav Mehta (Owner)',
    email: 'owner@videya.in',
    role: 'OWNER',
    isDevSimulatedSession: true,
  },
  MANAGER: {
    adminId: 'adm-mgr-02',
    name: 'Riya Kapoor (Manager)',
    email: 'manager@videya.in',
    role: 'MANAGER',
    isDevSimulatedSession: true,
  },
  INVENTORY_STAFF: {
    adminId: 'adm-inv-03',
    name: 'Kabir Nair (Inventory)',
    email: 'inventory@videya.in',
    role: 'INVENTORY_STAFF',
    isDevSimulatedSession: true,
  },
  ORDER_STAFF: {
    adminId: 'adm-ord-04',
    name: 'Diya Kulkarni (Orders)',
    email: 'orders@videya.in',
    role: 'ORDER_STAFF',
    isDevSimulatedSession: true,
  },
  CONTENT_STAFF: {
    adminId: 'adm-cnt-05',
    name: 'Vikram Rao (Content)',
    email: 'content@videya.in',
    role: 'CONTENT_STAFF',
    isDevSimulatedSession: true,
  },
};

const AdminAuthContext = createContext<AdminAuthContextValue | null>(null);

export function AdminAuthProvider({ children }: { children: ReactNode }) {
  const [role, setRole] = useState<AdminRole>('OWNER');

  const value = useMemo<AdminAuthContextValue>(() => {
    const session = DEV_ACCOUNTS_BY_ROLE[role];
    const permissions = ROLE_PERMISSIONS[role];
    const permSet = new Set(permissions);

    return {
      session,
      permissions,
      hasPermission: (permission) => permSet.has(permission),
      hasAnyPermission: (required) =>
        required.length === 0 || required.some((perm) => permSet.has(perm)),
      switchDevRole: (nextRole) => setRole(nextRole),
    };
  }, [role]);

  return <AdminAuthContext.Provider value={value}>{children}</AdminAuthContext.Provider>;
}

export function useAdminAuth(): AdminAuthContextValue {
  const ctx = useContext(AdminAuthContext);
  if (!ctx) {
    throw new Error('useAdminAuth must be used inside AdminAuthProvider');
  }
  return ctx;
}
