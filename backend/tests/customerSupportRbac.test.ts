import { describe, expect, it } from 'vitest';
import { getPermissionsForRole, hasPermission, isValidAdminRole } from '../src/modules/rbac/permissions.js';

describe('CUSTOMER_SUPPORT RBAC Least-Privilege Verification', () => {
  it('supports CUSTOMER_SUPPORT with support-only permissions and denies finance, inventory, staff, and settings', () => {
    expect(isValidAdminRole('CUSTOMER_SUPPORT')).toBe(true);
    const perms = getPermissionsForRole('CUSTOMER_SUPPORT');
    expect(perms).toContain('support:read');
    expect(perms).toContain('support:write');
    expect(perms).toContain('orders:read');
    expect(perms).toContain('customers:read');
    expect(perms).toContain('returns:read');
    expect(perms).toContain('shipping:read');

    expect(hasPermission('CUSTOMER_SUPPORT', 'finance:read')).toBe(false);
    expect(hasPermission('CUSTOMER_SUPPORT', 'finance:export')).toBe(false);
    expect(hasPermission('CUSTOMER_SUPPORT', 'analytics:financial_details')).toBe(false);
    expect(hasPermission('CUSTOMER_SUPPORT', 'inventory:write')).toBe(false);
    expect(hasPermission('CUSTOMER_SUPPORT', 'staff:read')).toBe(false);
    expect(hasPermission('CUSTOMER_SUPPORT', 'staff:write')).toBe(false);
    expect(hasPermission('CUSTOMER_SUPPORT', 'settings:write')).toBe(false);
    expect(hasPermission('CUSTOMER_SUPPORT', 'products:cost_read')).toBe(false);

    expect(hasPermission('OWNER', 'support:read')).toBe(true);
    expect(hasPermission('OWNER', 'support:write')).toBe(true);
    expect(hasPermission('MANAGER', 'support:read')).toBe(true);
    expect(hasPermission('MANAGER', 'support:write')).toBe(true);
    expect(hasPermission('CONTENT_STAFF', 'support:read')).toBe(false);
    expect(hasPermission('INVENTORY_STAFF', 'support:read')).toBe(false);
  });
});
