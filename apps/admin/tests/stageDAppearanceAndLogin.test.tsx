import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import {
  ADMIN_THEME_STORAGE_KEY,
  AdminThemeProvider,
  isValidAdminThemePreference,
  readStoredAdminTheme,
  resolveAdminTheme,
} from '../src/context/AdminThemeContext';
import { AdminAuthProvider } from '../src/context/AdminAuthContext';
import { AdminStoreProvider } from '../src/context/AdminStoreContext';
import { AdminLoginPage } from '../src/pages/AdminLoginPage';
import { SettingsReadOnlyPolicyView } from '../src/pages/SettingsPage';

const TEST_DIR = path.dirname(fileURLToPath(import.meta.url));
const readSrc = (rel: string) => fs.readFileSync(path.resolve(TEST_DIR, '..', rel), 'utf8');

test('Stage D Admin 1: Default theme is Light, independent storage key, zero Liquid Glass key/toggle', () => {
  assert.equal(ADMIN_THEME_STORAGE_KEY, 'videya_admin_theme');
  assert.notEqual(ADMIN_THEME_STORAGE_KEY, 'videya_customer_theme');
  assert.equal(resolveAdminTheme('light', true), 'light');
  assert.equal(resolveAdminTheme('dark', false), 'dark');
  assert.equal(resolveAdminTheme('system', false), 'light');
  assert.equal(resolveAdminTheme('system', true), 'dark');
  assert.equal(isValidAdminThemePreference('bad-value'), false);

  const origWindow = (globalThis as { window?: unknown }).window;
  try {
    (globalThis as { window?: unknown }).window = {
      localStorage: {
        getItem: () => 'corrupted',
      },
    };
    assert.equal(readStoredAdminTheme(), 'light');
  } finally {
    (globalThis as { window?: unknown }).window = origWindow;
  }

  const adminLayoutSrc = readSrc('src/components/layout/AdminLayout.tsx');
  assert.equal(adminLayoutSrc.includes('admin-header-theme-toggle'), true);
  assert.equal(adminLayoutSrc.includes('liquid-glass-toggle'), false);
});

test('Stage D Admin 2: SettingsReadOnlyPolicyView includes Appearance radio controls and preserves ZERO type="submit"', () => {
  const html = renderToStaticMarkup(
    React.createElement(
      MemoryRouter,
      { initialEntries: ['/settings'] },
      React.createElement(
        AdminThemeProvider,
        null,
        React.createElement(
          AdminAuthProvider,
          null,
          React.createElement(
            AdminStoreProvider,
            null,
            React.createElement(SettingsReadOnlyPolicyView)
          )
        )
      )
    )
  );
  assert.equal(html.includes('Read-Only in v1.0'), true);
  assert.equal(html.includes('type="submit"'), false);
  assert.equal(html.includes('data-admin-theme-option="light"'), true);
  assert.equal(html.includes('data-admin-theme-option="dark"'), true);
  assert.equal(html.includes('data-admin-theme-option="system"'), true);
  assert.equal(html.includes('videya_admin_theme'), true);
  assert.equal(html.includes('Admin Liquid Glass is intentionally deferred'), true);
});

test('Stage D Admin 3: Redesigned AdminLoginPage preserves auth, recovery, branding, toggle, zero registration/demo', () => {
  const html = renderToStaticMarkup(
    React.createElement(
      MemoryRouter,
      { initialEntries: ['/login'] },
      React.createElement(
        AdminThemeProvider,
        null,
        React.createElement(
          AdminAuthProvider,
          null,
          React.createElement(AdminLoginPage)
        )
      )
    )
  );
  assert.equal(html.includes('Sign in to Admin Console'), true);
  assert.equal(html.includes('videya-mark-ivory.png'), true);
  assert.equal(html.includes('videya-wordmark-ivory.png'), true);
  assert.equal(html.includes('data-testid="admin-login-theme-toggle"'), true);
  assert.equal(html.includes('Forgot password?'), true);
  assert.equal(html.toLowerCase().includes('no public admin registration'), true);
  assert.equal(html.includes('DB0D75'), false);
  assert.equal(html.includes('Preview Admin Fixtures'), false);
  assert.equal(html.includes('Create Admin Account'), false);
  assert.equal(html.includes('Open Isolated QA Fixtures'), false);
});

test('Stage D Admin 4: Boot script, Tailwind darkMode, and dark-theme CSS avoid global inversion filters', () => {
  const indexHtml = readSrc('index.html');
  assert.equal(indexHtml.includes('videya_admin_theme'), true);
  assert.equal(indexHtml.includes("var resolved = 'light';"), true);

  const tw = readSrc('tailwind.config.js');
  assert.equal(tw.includes('[data-theme="dark"]'), true);

  const darkCss = readSrc('src/styles/dark-theme.css');
  assert.equal(darkCss.includes('invert('), false);
  assert.equal(darkCss.includes('recharts-cartesian-grid'), true);
});

test('Stage D Admin 5: Master Backlog preserves all 111 prior IDs and adds LOGIN, ROLE, and SUPPORT namespaces (142 total)', () => {
  const backlog = readSrc('docs/VIDEYA_FRONTEND_MASTER_BACKLOG.md');
  const matches = backlog.match(
    /\b(DEMO|AUTH|ACCOUNT|MAPS|REVIEWS|RETURNS|VIP|PAYMENT|THEME|GLASS|MERCH|RESP|QA|ADMIN|CMS|HOSTED|CUSTOM|AI|LOGIN|ROLE|SUPPORT)-\d{3}\b/g
  ) || [];
  const uniqueIds = new Set(matches);
  assert.equal(uniqueIds.size, 142);

  for (let i = 1; i <= 7; i++) {
    assert.equal(uniqueIds.has(`LOGIN-${String(i).padStart(3, '0')}`), true);
  }
  for (let i = 1; i <= 6; i++) {
    assert.equal(uniqueIds.has(`ROLE-${String(i).padStart(3, '0')}`), true);
  }
  for (let i = 1; i <= 18; i++) {
    assert.equal(uniqueIds.has(`SUPPORT-${String(i).padStart(3, '0')}`), true);
  }
  assert.equal(uniqueIds.has('CMS-032'), true);
  assert.equal(uniqueIds.has('AI-009'), true);
  assert.equal(uniqueIds.has('CUSTOM-003'), true);
  assert.equal(backlog.includes('DR-001`–`DR-042'), true);
  assert.equal(backlog.includes('`6 + 19 + 7 + 10 = 42`'), true);
});
