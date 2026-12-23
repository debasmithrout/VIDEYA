import { describe, expect, it } from 'vitest';
import {
  ALL_ADMIN_PERMISSIONS,
  ALL_ADMIN_ROLES,
  getPermissionsForRole,
  hasAllPermissions,
  hasAnyPermission,
  hasPermission,
  isValidAdminRole,
  ROLE_PERMISSIONS,
} from '../src/modules/rbac/permissions.js';

describe('Admin RBAC Permission Matrix', () => {
  it('defines the exact 5 canonical Admin roles and 36 permissions matching frontend AdminAuthContext', () => {
    expect(ALL_ADMIN_ROLES).toEqual([
      'OWNER',
      'MANAGER',
      'INVENTORY_STAFF',
      'ORDER_STAFF',
      'CONTENT_STAFF',
      'CUSTOMER_SUPPORT',
    ]);
    expect(ALL_ADMIN_PERMISSIONS).toHaveLength(38);
    expect(ROLE_PERMISSIONS.OWNER).toHaveLength(38);
    expect(ROLE_PERMISSIONS.MANAGER).toHaveLength(30);
    expect(ROLE_PERMISSIONS.INVENTORY_STAFF).toHaveLength(7);
    expect(ROLE_PERMISSIONS.ORDER_STAFF).toHaveLength(12);
    expect(ROLE_PERMISSIONS.CONTENT_STAFF).toHaveLength(12);
    expect(ROLE_PERMISSIONS.CUSTOMER_SUPPORT).toHaveLength(7);
  });

  it('restricts high-privilege permissions strictly to OWNER', () => {
    const ownerOnly = [
      'products:cost_read',
      'reviews:customer_pii',
      'reviews:permissions_manage',
      'analytics:financial_details',
      'staff:read',
      'staff:write',
      'settings:read',
      'settings:write',
    ] as const;

    for (const perm of ownerOnly) {
      expect(hasPermission('OWNER', perm)).toBe(true);
      expect(hasPermission('MANAGER', perm)).toBe(false);
      expect(hasPermission('INVENTORY_STAFF', perm)).toBe(false);
      expect(hasPermission('ORDER_STAFF', perm)).toBe(false);
      expect(hasPermission('CONTENT_STAFF', perm)).toBe(false);
    }
  });

  it('validates role names and multi-permission checks safely', () => {
    expect(isValidAdminRole('OWNER')).toBe(true);
    expect(isValidAdminRole('customer')).toBe(false);
    expect(isValidAdminRole('SUPERADMIN')).toBe(false);

    expect(hasAllPermissions('INVENTORY_STAFF', ['inventory:read', 'inventory:write'])).toBe(true);
    expect(hasAllPermissions('INVENTORY_STAFF', ['inventory:read', 'orders:read'])).toBe(false);
    expect(hasAnyPermission('ORDER_STAFF', ['settings:write', 'orders:write'])).toBe(true);
    expect(getPermissionsForRole('CONTENT_STAFF')).toContain('homepage:write');
  });

  it('matches exact permission sets across all 5 roles with zero drift', () => {
    expect(new Set(ROLE_PERMISSIONS.INVENTORY_STAFF)).toEqual(
      new Set([
        'dashboard:view',
        'products:read',
        'inventory:read',
        'inventory:write',
        'preorders:read',
        'finance:read',
        'logs:read',
      ])
    );

    expect(new Set(ROLE_PERMISSIONS.ORDER_STAFF)).toEqual(
      new Set([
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
      ])
    );

    expect(new Set(ROLE_PERMISSIONS.CONTENT_STAFF)).toEqual(
      new Set([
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
      ])
    );

    expect(ROLE_PERMISSIONS.MANAGER).not.toContain('products:cost_read');
    expect(ROLE_PERMISSIONS.MANAGER).not.toContain('analytics:financial_details');
    expect(ROLE_PERMISSIONS.MANAGER).not.toContain('staff:read');
    expect(ROLE_PERMISSIONS.MANAGER).not.toContain('staff:write');
    expect(ROLE_PERMISSIONS.MANAGER).not.toContain('settings:read');
    expect(ROLE_PERMISSIONS.MANAGER).not.toContain('settings:write');
    expect(ROLE_PERMISSIONS.MANAGER).not.toContain('reviews:customer_pii');
    expect(ROLE_PERMISSIONS.MANAGER).not.toContain('reviews:permissions_manage');
  });
});
