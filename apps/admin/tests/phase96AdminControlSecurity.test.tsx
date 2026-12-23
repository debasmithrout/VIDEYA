import assert from 'node:assert/strict';
import test from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';

const memStorage = new Map<string, string>();
const mockStorage = {
  getItem: (k: string) => memStorage.get(k) ?? null,
  setItem: (k: string, v: string) => memStorage.set(k, v),
  removeItem: (k: string) => memStorage.delete(k),
  clear: () => memStorage.clear(),
  key: () => null,
  length: 0,
};

Object.defineProperty(globalThis, 'localStorage', { value: mockStorage, configurable: true });
Object.defineProperty(globalThis, 'window', {
  value: {
    localStorage: mockStorage,
    setTimeout,
    clearTimeout,
    setInterval,
    clearInterval,
    addEventListener: () => {},
    removeEventListener: () => {},
    location: { origin: 'http://localhost:5174', pathname: '/', search: '' },
  },
  configurable: true,
});

import {
  classifyActivityCategory,
  computeActivityAnalytics,
  filterAndSortActivityLogs,
  isRecordedFailureEvent,
  redactSensitiveLogText,
} from '@/components/activity/activityDisplayHelpers';
import { validateStoreSettingsDraft } from '@/components/settings/GeneralSettingsSection';
import {
  ALL_STAFF_ROLES,
  INVITABLE_STAFF_ROLES,
  computeRolePermissionDiff,
  computeStaffOverviewMetrics,
  filterAndSortStaff,
  getStaffInitials,
} from '@/components/staff/staffDisplayHelpers';
import { AdminAuthProvider, ROLE_PERMISSIONS } from '@/context/AdminAuthContext';
import { AdminStoreProvider } from '@/context/AdminStoreContext';
import { ActivityLogsContent } from '@/pages/ActivityLogsPage';
import { CustomersPage } from '@/pages/CustomersPage';
import { SettingsReadOnlyPolicyView } from '@/pages/SettingsPage';
import { StaffRolesContent } from '@/pages/StaffRolesPage';
import { isDevFixtureModeEnabled } from '@/services/adminApiClient';
import {
  normalizeActivityLogDto,
  normalizeStaffMemberDto,
} from '@/services/adminOperationsService';
import type { ActivityLogEntry, StaffMember, StoreSettings } from '@/types/admin';

function renderAdmin(element: React.ReactElement, route = '/') {
  return renderToStaticMarkup(
    React.createElement(
      MemoryRouter,
      { initialEntries: [route] },
      React.createElement(
        AdminAuthProvider,
        null,
        React.createElement(AdminStoreProvider, null, element)
      )
    )
  );
}

test('Phase 9.6 Staff helpers: initials, role scope, metrics, filter/sort, and permission diff', () => {
  assert.equal(getStaffInitials('Aarav Mehta (Owner — Dev Fixture)'), 'AM');
  assert.equal(getStaffInitials(''), 'ST');
  assert.deepEqual(ALL_STAFF_ROLES, [
    'OWNER',
    'MANAGER',
    'ORDER_STAFF',
    'CONTENT_STAFF',
    'INVENTORY_STAFF',
  ]);
  assert.equal(INVITABLE_STAFF_ROLES.includes('OWNER' as never), false);

  const staffSample: StaffMember[] = [
    normalizeStaffMemberDto({
      id: 'st-1',
      name: 'Owner One',
      email: 'owner@videya.test',
      role: 'OWNER',
      active: true,
      mfaEnabled: true,
      lastActiveAt: '2026-12-21T08:00:00.000Z',
      lastActiveIst: '',
    }),
    normalizeStaffMemberDto({
      id: 'st-2',
      name: 'Suspended Order Staff',
      email: 'orders@videya.test',
      role: 'ORDER_STAFF',
      active: false,
      mfaEnabled: false,
      lastActiveAt: null,
      lastActiveIst: '',
    }),
  ];

  assert.equal(staffSample[1].lastActiveIst, 'Never');
  assert.notEqual(staffSample[0].lastActiveIst, 'Never');

  const metrics = computeStaffOverviewMetrics(staffSample);
  assert.equal(metrics.totalStaff, 2);
  assert.equal(metrics.activeStaff, 1);
  assert.equal(metrics.inactiveStaff, 1);
  assert.equal(metrics.activeOwnerCount, 1);
  assert.equal(metrics.mfaEnabledCount, 1);

  const sortedByName = filterAndSortStaff(staffSample, {
    query: '',
    role: 'all',
    status: 'all',
    sort: 'name',
  });
  assert.deepEqual(
    sortedByName.map((s) => s.id),
    ['st-1', 'st-2']
  );

  const diff = computeRolePermissionDiff('ORDER_STAFF', 'MANAGER');
  assert.ok(diff.gained.includes('analytics:read'));
  assert.ok(ROLE_PERMISSIONS.OWNER.includes('staff:write'));
});

test('Phase 9.6 Activity Logs helpers: DTO snapshot serialization, redaction, categorization, and filtering', () => {
  const normalized = normalizeActivityLogDto({
    id: 'log-1',
    adminId: 'adm-1',
    adminName: 'Owner',
    adminRole: 'OWNER',
    action: 'ADMIN_LOGIN_FAILED',
    resourceType: 'admin_session',
    resourceLabel: 'owner@videya.test',
    beforeValue: { token: 'secret-jwt-123', password: 'pw', safeField: 'keep-me' } as unknown as string,
    afterValue: 'Bearer abc.def.ghi' as unknown as string,
    metadataJson: { otp: '999999', ip: '127.0.0.1' },
    createdAt: '2026-12-21T09:00:00.000Z',
    timestampIst: '',
  });

  assert.equal(classifyActivityCategory(normalized), 'staff_auth');
  assert.equal(isRecordedFailureEvent(normalized), true);
  assert.ok(typeof normalized.beforeValue === 'string');
  assert.ok(normalized.beforeValue.includes('[REDACTED]'));
  assert.equal(normalized.beforeValue.includes('secret-jwt-123'), false);
  assert.equal(normalized.afterValue, '[REDACTED_BEARER]');
  assert.equal(normalized.metadataJson?.otp, '[REDACTED]');
  assert.equal(normalized.metadataJson?.ip, '127.0.0.1');

  const safeText = redactSensitiveLogText(
    'Bearer supersecretToken {"password":"hidden","hash":"abc"}'
  );
  assert.equal(safeText.includes('supersecretToken'), false);
  assert.equal(safeText.includes('hidden'), false);

  const logs: ActivityLogEntry[] = [
    normalized,
    normalizeActivityLogDto({
      id: 'log-2',
      adminId: 'adm-2',
      adminName: 'Manager',
      adminRole: 'MANAGER',
      action: 'ORDER_STATUS_UPDATED',
      resourceType: 'order',
      resourceLabel: 'ORD-2026-001',
      beforeValue: 'CONFIRMED',
      afterValue: 'PACKED',
      timestampIst: '21 Dec 2026, 03:30 PM IST',
    }),
  ];

  const { metrics } = computeActivityAnalytics(logs);
  assert.equal(metrics.totalEvents, 2);
  assert.equal(metrics.staffAuthEvents, 1);
  assert.equal(metrics.commerceEvents, 1);
  assert.equal(metrics.failedEvents, 1);

  const failedOnly = filterAndSortActivityLogs(logs, {
    query: '',
    category: 'all',
    resourceType: 'all',
    role: 'all',
    failedOnly: true,
    dateFrom: '',
    dateTo: '',
    sort: 'newest',
  });
  assert.equal(failedOnly.length, 1);
  assert.equal(failedOnly[0].id, 'log-1');
});

test('Phase 9.6 Settings validation & SSR contract: honest v1.0 policy lock, zero fake connectivity, Stage D theme active', () => {
  const settingsHtml = renderAdmin(React.createElement(SettingsReadOnlyPolicyView), '/settings');
  assert.ok(settingsHtml.includes('Read-Only in v1.0'));
  assert.equal(settingsHtml.includes('type="submit"'), false);
  assert.equal(settingsHtml.includes('Connected'), false);
  assert.ok(settingsHtml.includes('Appearance: light (light)'));

  const validDraft: StoreSettings = {
    storeName: 'VIDEYA Atelier',
    legalEntity: 'VIDEYA Retail Pvt Ltd',
    supportEmail: 'care@videya.in',
    supportPhone: '+91 9876543210',
    complimentaryShippingThresholdInr: 2500,
    defaultGstPercent: 12,
    notifyLowStockEmail: true,
    notifyNewPreOrderEmail: true,
    notifyReturnRequestEmail: true,
  };
  assert.deepEqual(validateStoreSettingsDraft(validDraft), {});

  const invalidErrors = validateStoreSettingsDraft({
    ...validDraft,
    storeName: 'V',
    supportEmail: 'bad-email',
    defaultGstPercent: 45,
  });
  assert.ok(invalidErrors.storeName);
  assert.ok(invalidErrors.supportEmail);
  assert.ok(invalidErrors.defaultGstPercent);
});

test('Phase 9.6 Staff & Activity SSR pages contain zero fake avatar portraits and preserve Light Command Center', () => {
  const staffHtml = renderAdmin(React.createElement(StaffRolesContent), '/staff');
  assert.ok(staffHtml.includes('Staff &amp; Access Roles') || staffHtml.includes('Staff & Access Roles'));
  assert.equal(staffHtml.includes('Assign role for'), false);
  assert.equal(staffHtml.includes('<img'), false);

  const activityHtml = renderAdmin(React.createElement(ActivityLogsContent), '/activity-logs');
  assert.ok(activityHtml.includes('Admin Activity Logs'));
  assert.ok(activityHtml.includes('Audit Event Volume (IST)'));
});

test('Phase 9.6 Production QA preview guard: ?preview=qa stays disabled in production env', () => {
  assert.equal(isDevFixtureModeEnabled(), false);
  const prodCustomersHtml = renderAdmin(
    React.createElement(CustomersPage),
    '/customers?preview=qa'
  );
  assert.equal(prodCustomersHtml.includes('Open QA Preview Only'), false);
  assert.equal(prodCustomersHtml.includes('Customer Directory Deferred to v1.1'), false);
});
