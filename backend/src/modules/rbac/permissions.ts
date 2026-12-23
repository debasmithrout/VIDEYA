import type { AdminPermission, AdminRole } from '../auth/types.js';

export const ALL_ADMIN_ROLES: readonly AdminRole[] = [
  'OWNER',
  'MANAGER',
  'INVENTORY_STAFF',
  'ORDER_STAFF',
  'CONTENT_STAFF',
  'CUSTOMER_SUPPORT',
] as const;

export const ALL_ADMIN_PERMISSIONS: readonly AdminPermission[] = [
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
] as const;

/**
 * Authoritative server-side Admin RBAC permission mapping aligned with `apps/admin/src/context/AdminAuthContext.tsx`.
 * Server endpoints enforce these permissions strictly from DB-verified `admin_staff.role`.
 */
export const ROLE_PERMISSIONS: Readonly<Record<AdminRole, readonly AdminPermission[]>> = {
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

const ROLE_PERMISSION_SETS: Record<AdminRole, ReadonlySet<AdminPermission>> = {
  OWNER: new Set(ROLE_PERMISSIONS.OWNER),
  MANAGER: new Set(ROLE_PERMISSIONS.MANAGER),
  INVENTORY_STAFF: new Set(ROLE_PERMISSIONS.INVENTORY_STAFF),
  ORDER_STAFF: new Set(ROLE_PERMISSIONS.ORDER_STAFF),
  CONTENT_STAFF: new Set(ROLE_PERMISSIONS.CONTENT_STAFF),
  CUSTOMER_SUPPORT: new Set(ROLE_PERMISSIONS.CUSTOMER_SUPPORT),
};

export function isValidAdminRole(value: unknown): value is AdminRole {
  return typeof value === 'string' && ALL_ADMIN_ROLES.includes(value as AdminRole);
}

export function getPermissionsForRole(role: AdminRole): AdminPermission[] {
  return [...ROLE_PERMISSIONS[role]];
}

export function hasPermission(role: AdminRole, permission: AdminPermission): boolean {
  return ROLE_PERMISSION_SETS[role].has(permission);
}

export function hasAllPermissions(
  role: AdminRole,
  requiredPermissions: readonly AdminPermission[]
): boolean {
  const permSet = ROLE_PERMISSION_SETS[role];
  return requiredPermissions.every((perm) => permSet.has(perm));
}

export function hasAnyPermission(
  role: AdminRole,
  requiredPermissions: readonly AdminPermission[]
): boolean {
  if (requiredPermissions.length === 0) return true;
  const permSet = ROLE_PERMISSION_SETS[role];
  return requiredPermissions.some((perm) => permSet.has(perm));
}
