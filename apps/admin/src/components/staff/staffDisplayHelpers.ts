import { parseIstOrIsoTimestamp } from '@/components/orders/orderDisplayHelpers';
import { ROLE_LABELS, ROLE_PERMISSIONS } from '@/context/AdminAuthContext';
import type { AdminPermission, AdminRole, StaffMember } from '@/types/admin';

export const ALL_STAFF_ROLES: readonly AdminRole[] = [
  'OWNER',
  'MANAGER',
  'ORDER_STAFF',
  'CONTENT_STAFF',
  'INVENTORY_STAFF',
] as const;

/** Backend AdminStaffInviteBodySchema explicitly forbids inviting OWNER. */
export const INVITABLE_STAFF_ROLES: readonly Exclude<AdminRole, 'OWNER'>[] = [
  'MANAGER',
  'ORDER_STAFF',
  'CONTENT_STAFF',
  'INVENTORY_STAFF',
] as const;

export interface CapabilityGroupSpec {
  id: string;
  moduleLabel: string;
  permissions: Array<{
    key: AdminPermission;
    label: string;
    accessLevel: 'read' | 'write' | 'sensitive';
  }>;
}

export const CAPABILITY_GROUPS: readonly CapabilityGroupSpec[] = [
  {
    id: 'dashboard',
    moduleLabel: 'Dashboard & Overview',
    permissions: [{ key: 'dashboard:view', label: 'View Admin Dashboard', accessLevel: 'read' }],
  },
  {
    id: 'orders',
    moduleLabel: 'Orders Management',
    permissions: [
      { key: 'orders:read', label: 'Read Orders', accessLevel: 'read' },
      { key: 'orders:write', label: 'Fulfill / Update / Cancel / Issue OTP', accessLevel: 'write' },
    ],
  },
  {
    id: 'products',
    moduleLabel: 'Products Catalog',
    permissions: [
      { key: 'products:read', label: 'Read Products', accessLevel: 'read' },
      { key: 'products:write', label: 'Create / Edit / Delete Products', accessLevel: 'write' },
      { key: 'products:cost_read', label: 'View Product Cost / COGS', accessLevel: 'sensitive' },
    ],
  },
  {
    id: 'inventory',
    moduleLabel: 'Inventory & Stock',
    permissions: [
      { key: 'inventory:read', label: 'Read Stock Levels & Movements', accessLevel: 'read' },
      { key: 'inventory:write', label: 'Adjust Stock & Restock Returns', accessLevel: 'write' },
    ],
  },
  {
    id: 'collections',
    moduleLabel: 'Collections, Pre-orders & Homepage',
    permissions: [
      { key: 'preorders:read', label: 'Read Pre-Order Campaigns', accessLevel: 'read' },
      { key: 'preorders:write', label: 'Manage Pre-Orders', accessLevel: 'write' },
      { key: 'collections:read', label: 'Read Collections & Drops', accessLevel: 'read' },
      { key: 'collections:write', label: 'Manage Collections & Drops', accessLevel: 'write' },
      { key: 'homepage:read', label: 'Read Homepage Schema (v1.1)', accessLevel: 'read' },
      { key: 'homepage:write', label: 'Publish Homepage Schema (v1.1)', accessLevel: 'write' },
    ],
  },
  {
    id: 'customers',
    moduleLabel: 'Customers & Discounts (v1.1 Gated)',
    permissions: [
      { key: 'customers:read', label: 'Read Customer Profiles', accessLevel: 'read' },
      { key: 'discounts:read', label: 'Read Discounts', accessLevel: 'read' },
      { key: 'discounts:write', label: 'Manage Discounts', accessLevel: 'write' },
    ],
  },
  {
    id: 'shipping',
    moduleLabel: 'Shipping & Delivery',
    permissions: [
      { key: 'shipping:read', label: 'Read Shipments & Courier Tracking', accessLevel: 'read' },
      { key: 'shipping:write', label: 'Manifest Shiprocket & Pickups', accessLevel: 'write' },
    ],
  },
  {
    id: 'returns',
    moduleLabel: 'Returns & Exchanges',
    permissions: [
      { key: 'returns:read', label: 'Read Return Requests & Evidence', accessLevel: 'read' },
      { key: 'returns:write', label: 'Approve / Reject / Receive / QC Returns', accessLevel: 'write' },
    ],
  },
  {
    id: 'reviews',
    moduleLabel: 'Reviews & Social Proof',
    permissions: [
      { key: 'reviews:read', label: 'Read Customer Reviews', accessLevel: 'read' },
      { key: 'reviews:moderate', label: 'Approve / Reject / Hide Reviews', accessLevel: 'write' },
      { key: 'reviews:respond', label: 'Post Official Atelier Responses', accessLevel: 'write' },
      { key: 'reviews:analytics', label: 'View Product Rating Insights', accessLevel: 'read' },
      { key: 'reviews:customer_pii', label: 'View Full Reviewer Email', accessLevel: 'sensitive' },
      { key: 'reviews:permissions_manage', label: 'Review RBAC Policy Matrix (OWNER)', accessLevel: 'sensitive' },
    ],
  },
  {
    id: 'finance',
    moduleLabel: 'Finance, Analytics & GST',
    permissions: [
      { key: 'analytics:read', label: 'Read Sales Analytics', accessLevel: 'read' },
      { key: 'analytics:financial_details', label: 'Net Profit, Margin & Expense Writes (OWNER)', accessLevel: 'sensitive' },
      { key: 'finance:read', label: 'Read Selling & GST Summary', accessLevel: 'read' },
      { key: 'finance:export', label: 'Export CSV Financial Reports', accessLevel: 'write' },
    ],
  },
  {
    id: 'security',
    moduleLabel: 'Staff, Audit Logs & Settings',
    permissions: [
      { key: 'staff:read', label: 'Read Staff Roster & Roles', accessLevel: 'sensitive' },
      { key: 'staff:write', label: 'Invite & Suspend/Activate Staff (OWNER)', accessLevel: 'sensitive' },
      { key: 'logs:read', label: 'Read Immutable Audit Logs', accessLevel: 'read' },
      { key: 'settings:read', label: 'Read Policy & Settings Status', accessLevel: 'sensitive' },
      { key: 'settings:write', label: 'Modify Store Settings (v1.1 OWNER)', accessLevel: 'sensitive' },
    ],
  },
];

export function getStaffInitials(name?: string | null): string {
  const parts = (name ?? '')
    .replace(/\(.*?\)/g, '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return 'ST';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

export interface StaffOverviewMetrics {
  totalStaff: number;
  activeStaff: number;
  inactiveStaff: number;
  activeRolesCount: number;
  activeOwnerCount: number;
  mfaEnabledCount: number;
}

export function computeStaffOverviewMetrics(staff: StaffMember[]): StaffOverviewMetrics {
  const activeStaff = staff.filter((m) => m.active).length;
  const inactiveStaff = staff.length - activeStaff;
  const activeRoles = new Set(staff.filter((m) => m.active).map((m) => m.role));
  const activeOwnerCount = staff.filter((m) => m.role === 'OWNER' && m.active).length;
  const mfaEnabledCount = staff.filter((m) => m.mfaEnabled).length;

  return {
    totalStaff: staff.length,
    activeStaff,
    inactiveStaff,
    activeRolesCount: activeRoles.size,
    activeOwnerCount,
    mfaEnabledCount,
  };
}

export type StaffSortOption = 'role' | 'name' | 'lastActive' | 'status';

export interface StaffFilterCriteria {
  query: string;
  role: 'all' | AdminRole;
  status: 'all' | 'active' | 'inactive';
  sort: StaffSortOption;
}

const ROLE_ORDER: Record<AdminRole, number> = {
  OWNER: 1,
  MANAGER: 2,
  ORDER_STAFF: 3,
  CONTENT_STAFF: 4,
  INVENTORY_STAFF: 5,
  CUSTOMER_SUPPORT: 6,
};

export function filterAndSortStaff(
  staff: StaffMember[],
  criteria: StaffFilterCriteria
): StaffMember[] {
  const q = criteria.query.trim().toLowerCase();
  const filtered = staff.filter((m) => {
    if (criteria.role !== 'all' && m.role !== criteria.role) return false;
    if (criteria.status === 'active' && !m.active) return false;
    if (criteria.status === 'inactive' && m.active) return false;
    if (q) {
      const hay = `${m.id} ${m.name} ${m.email} ${m.role} ${ROLE_LABELS[m.role]}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  return [...filtered].sort((a, b) => {
    if (criteria.sort === 'name') return a.name.localeCompare(b.name);
    if (criteria.sort === 'status') return Number(b.active) - Number(a.active) || a.name.localeCompare(b.name);
    if (criteria.sort === 'lastActive') {
      return parseIstOrIsoTimestamp(b.lastActiveAt || b.lastActiveIst) -
        parseIstOrIsoTimestamp(a.lastActiveAt || a.lastActiveIst);
    }
    return ROLE_ORDER[a.role] - ROLE_ORDER[b.role] || a.name.localeCompare(b.name);
  });
}

export function computeRolePermissionDiff(
  currentRole: AdminRole,
  nextRole: AdminRole
): { gained: AdminPermission[]; lost: AdminPermission[] } {
  const cur = new Set(ROLE_PERMISSIONS[currentRole]);
  const nxt = new Set(ROLE_PERMISSIONS[nextRole]);
  return {
    gained: ROLE_PERMISSIONS[nextRole].filter((p) => !cur.has(p)),
    lost: ROLE_PERMISSIONS[currentRole].filter((p) => !nxt.has(p)),
  };
}
