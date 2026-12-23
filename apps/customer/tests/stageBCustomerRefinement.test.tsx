import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { AccountShellLayout } from '@/components/account/AccountShellLayout';
import { CustomerAuthProvider } from '@/context/CustomerAuthContext';
import {
  getCustomerInitials,
  isCustomerQaFixtureModeEnabled,
  isCustomerQaQueryPreviewActive,
} from '@/lib/qaFixtureMode';
import { CustomerVipPlaceholderPage } from '@/pages/account/AccountSubSectionPage';
import { normalizeCustomerOverview } from '@/services/customerProfileService';

const ROOT = process.cwd().endsWith(path.join('apps', 'customer'))
  ? process.cwd()
  : path.resolve(process.cwd(), 'apps/customer');

function readSrc(rel: string): string {
  return fs.readFileSync(path.join(ROOT, rel), 'utf8');
}

test('Stage B 1: Production QA fixture isolation blocks ?preview=qa and demo mode', () => {
  assert.equal(isCustomerQaFixtureModeEnabled(), false);
  assert.equal(isCustomerQaQueryPreviewActive(''), false);
  assert.equal(isCustomerQaQueryPreviewActive('?preview=qa'), false);
  assert.equal(isCustomerQaQueryPreviewActive('?demo=true&preview=qa'), false);
});

test('Stage B 2: Customer initials helper derives real initials without fabricating identities', () => {
  assert.equal(getCustomerInitials('Vishal Kumar'), 'VK');
  assert.equal(getCustomerInitials('Riya'), 'RI');
  assert.equal(getCustomerInitials('  Aarav   Mehta  '), 'AM');
  assert.equal(getCustomerInitials(''), '');
  assert.equal(getCustomerInitials(null), '');
});

test('Stage B 3: Customer overview never fabricates VIP membership tier client-side', () => {
  const withoutBackendVip = normalizeCustomerOverview({
    profile: {
      id: 'cust-real-1',
      fullName: 'Real Shopper',
      email: 'shopper@example.com',
      mobile: '+91 9876543210',
      avatarUrl: null,
      emailVerified: true,
      mobileVerified: false,
      joinedAt: '2026-12-01T00:00:00Z',
    },
    ordersSummary: {
      totalOrders: 22,
      activeOrders: 1,
      deliveredOrders: 20,
      cancelledOrReturnedOrders: 1,
    },
    recentOrders: [],
    savedAddressesCount: 1,
    defaultAddress: null,
  });

  assert.equal(withoutBackendVip.vipTier, 'Not Enrolled');
  assert.equal(withoutBackendVip.qualifyingOrdersCount, null);
  assert.equal(withoutBackendVip.completedOrders, 20);

  const withBackendVip = normalizeCustomerOverview({
    profile: {
      id: 'cust-real-2',
      fullName: 'Verified VIP',
      email: 'vip@example.com',
      mobile: '+91 9876543211',
      emailVerified: true,
      mobileVerified: true,
      joinedAt: '2026-01-01T00:00:00Z',
    },
    ordersSummary: {
      totalOrders: 12,
      activeOrders: 0,
      deliveredOrders: 12,
      cancelledOrReturnedOrders: 0,
    },
    vipTier: 'Elite',
    qualifyingOrdersCount: 12,
    recentOrders: [],
    savedAddressesCount: 2,
    defaultAddress: null,
  });

  assert.equal(withBackendVip.vipTier, 'Elite');
  assert.equal(withBackendVip.qualifyingOrdersCount, 12);
});

test('Stage B 4: All Customer-facing Admin gateways and public demo triggers are removed', () => {
  const appSource = readSrc('src/App.tsx');
  const authPageSource = readSrc('src/pages/AuthPage.tsx');
  const authServiceSource = readSrc('src/services/authService.ts');
  const drawersSource = readSrc('src/components/layout/StorefrontDrawers.tsx');
  const footerSource = readSrc('src/components/layout/Footer.tsx');
  const secondaryNavSource = readSrc('src/components/layout/SecondaryNavigationMenu.tsx');

  // App routing must not expose /admin-access
  assert.equal(appSource.includes('/admin-access'), false);
  assert.equal(appSource.includes('admin-gateway'), false);

  // AuthPage must be Customer-only with zero public demo entry
  for (const forbidden of [
    'admin-gateway',
    'Admin Access',
    'Switch to Admin Access',
    'VIDEYA Admin Gateway',
    'Open Standalone Admin Portal',
    'loginAdminFromGateway',
    'Preview Customer Account (Demo)',
  ]) {
    assert.equal(
      authPageSource.includes(forbidden),
      false,
      `AuthPage.tsx must not include "${forbidden}"`
    );
  }

  // authService must not transport Customer portal Admin logins
  assert.equal(authServiceSource.includes('loginAdminFromGateway'), false);
  assert.equal(authServiceSource.includes('getAdminPortalLoginUrl'), false);

  // StorefrontDrawers must preserve right Member Access drawer without Admin gateway or Atelier jargon
  for (const forbidden of [
    'Admin Access Gateway',
    '/admin-access',
    'Customer & Admin Access',
    'VIDEYA ATELIER PORTAL',
  ]) {
    assert.equal(
      drawersSource.includes(forbidden),
      false,
      `StorefrontDrawers.tsx must not include "${forbidden}"`
    );
  }
  assert.equal(drawersSource.includes('Sign In'), true);
  assert.equal(drawersSource.includes('Create Account'), true);
  assert.equal(drawersSource.includes('bg-red-600'), true);
  assert.equal(drawersSource.includes('/account/orders?filter=active'), true);

  // Footer and mobile menu must have zero Admin links
  assert.equal(footerSource.includes('/admin'), false);
  assert.equal(secondaryNavSource.includes('/admin'), false);
});

test('Stage B 5: Customer logout requires server confirmation and handles errors honestly', () => {
  const ctxSource = readSrc('src/context/CustomerAuthContext.tsx');
  assert.equal(ctxSource.includes('isSigningOut'), true);
  assert.equal(ctxSource.includes('signOutError'), true);
  assert.equal(ctxSource.includes('err.status === 401'), true);
  assert.equal(ctxSource.includes('Unable to confirm logout'), true);
  assert.equal(ctxSource.includes('isCustomerQaFixtureModeEnabled()'), true);
  assert.equal(ctxSource.includes('return false;'), true);
});

test('Stage B 6: AccountShellLayout and VIP page render collapsible sidebar, red Logout, and zero Stage D toggles', () => {
  const shellHtml = renderToStaticMarkup(
    React.createElement(
      MemoryRouter,
      { initialEntries: ['/account'] },
      React.createElement(
        CustomerAuthProvider,
        null,
        React.createElement(
          AccountShellLayout,
          { eyebrow: 'ACCOUNT OVERVIEW', title: 'My Profile' },
          React.createElement('p', null, 'Real account content slot')
        )
      )
    )
  );

  assert.equal(shellHtml.includes('aria-label="Collapse account sidebar"'), true);
  assert.equal(shellHtml.includes('aria-label="Open account navigation menu"'), true);
  assert.equal(shellHtml.includes('Logout'), true);
  assert.equal(shellHtml.includes('bg-red-600'), true);
  assert.equal(shellHtml.includes('DEV PREVIEW'), false);
  assert.equal(shellHtml.includes('ISOLATED QA FIXTURES'), false);

  const vipHtml = renderToStaticMarkup(
    React.createElement(
      MemoryRouter,
      { initialEntries: ['/account/vip'] },
      React.createElement(
        CustomerAuthProvider,
        null,
        React.createElement(CustomerVipPlaceholderPage)
      )
    )
  );
  assert.equal(vipHtml.includes('Standard Member Experience'), true);
  assert.equal(vipHtml.includes('1–4 delivered non-refunded orders'), true);
  assert.equal(vipHtml.includes('20+ delivered non-refunded orders'), true);

  // Stage B guarded against premature toggles; Stage D activates real accessible Appearance controls (Light default, Glass OFF).
  const settingsSource = readSrc('src/pages/account/AccountSubSectionPage.tsx');
  assert.equal(settingsSource.includes('role="radiogroup"'), true);
  assert.equal(settingsSource.includes('data-testid="liquid-glass-toggle"'), true);
  assert.equal(settingsSource.includes('role="switch"'), true);
});
