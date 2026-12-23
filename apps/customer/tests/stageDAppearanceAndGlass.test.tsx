import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import {
  CUSTOMER_GLASS_STORAGE_KEY,
  CUSTOMER_THEME_STORAGE_KEY,
  ThemeProvider,
  isValidThemePreference,
  readStoredCustomerLiquidGlass,
  readStoredCustomerTheme,
  resolveThemePreference,
} from '../src/context/ThemeContext';
import { CustomerAuthProvider } from '../src/context/CustomerAuthContext';
import { CustomerSettingsPage } from '../src/pages/account/AccountSubSectionPage';

const TEST_DIR = path.dirname(fileURLToPath(import.meta.url));
const readSrc = (rel: string) => fs.readFileSync(path.resolve(TEST_DIR, '..', rel), 'utf8');

test('Stage D Customer 1: Default theme is Light even when OS prefers dark', () => {
  assert.equal(CUSTOMER_THEME_STORAGE_KEY, 'videya_customer_theme');
  assert.equal(CUSTOMER_GLASS_STORAGE_KEY, 'videya_customer_liquid_glass');
  assert.notEqual(CUSTOMER_THEME_STORAGE_KEY, 'videya_admin_theme');
  assert.equal(resolveThemePreference('light', true), 'light');
  assert.equal(resolveThemePreference('light', false), 'light');
  assert.equal(resolveThemePreference('dark', false), 'dark');
  assert.equal(resolveThemePreference('dark', true), 'dark');
  assert.equal(resolveThemePreference('system', false), 'light');
  assert.equal(resolveThemePreference('system', true), 'dark');
});

test('Stage D Customer 2: Storage recovery handles missing, invalid, and throwing localStorage', () => {
  assert.equal(isValidThemePreference('light'), true);
  assert.equal(isValidThemePreference('dark'), true);
  assert.equal(isValidThemePreference('system'), true);
  assert.equal(isValidThemePreference('midnight'), false);
  assert.equal(isValidThemePreference(null), false);

  const origWindow = (globalThis as { window?: unknown }).window;
  try {
    (globalThis as { window?: unknown }).window = {
      localStorage: {
        getItem: (k: string) => (k === CUSTOMER_THEME_STORAGE_KEY ? 'invalid-mode' : 'yes'),
      },
    };
    assert.equal(readStoredCustomerTheme(), 'light');
    assert.equal(readStoredCustomerLiquidGlass(), false);

    (globalThis as { window?: unknown }).window = {
      localStorage: {
        getItem: () => {
          throw new Error('SecurityError');
        },
      },
    };
    assert.equal(readStoredCustomerTheme(), 'light');
    assert.equal(readStoredCustomerLiquidGlass(), false);
  } finally {
    (globalThis as { window?: unknown }).window = origWindow;
  }
});

test('Stage D Customer 3: Account Settings exposes Light/Dark/System + OFF-default Liquid Glass, Navbar has NO theme toggle', () => {
  const html = renderToStaticMarkup(
    React.createElement(
      MemoryRouter,
      { initialEntries: ['/account/settings'] },
      React.createElement(
        ThemeProvider,
        null,
        React.createElement(
          CustomerAuthProvider,
          null,
          React.createElement(CustomerSettingsPage)
        )
      )
    )
  );
  assert.equal(html.includes('General · Appearance'), true);
  assert.equal(html.includes('data-theme-option="light"'), true);
  assert.equal(html.includes('data-theme-option="dark"'), true);
  assert.equal(html.includes('data-theme-option="system"'), true);
  assert.equal(html.includes('data-testid="liquid-glass-toggle"'), true);
  assert.equal(html.includes('OFF (Default)'), true);
  assert.equal(html.includes('aria-checked="false"'), true);

  const navbarSrc = readSrc('src/components/layout/Navbar.tsx');
  assert.equal(navbarSrc.includes('setThemePreference'), false);
  assert.equal(navbarSrc.includes('setLiquidGlass'), false);
  assert.equal(navbarSrc.includes('theme-toggle'), false);
});

test('Stage D Customer 4: Boot script prevents FOUC, defaults Light, keeps Liquid Glass OFF & lazy-loads capability probe', () => {
  const indexHtml = readSrc('index.html');
  assert.equal(indexHtml.includes('videya_customer_theme'), true);
  assert.equal(indexHtml.includes('videya_customer_liquid_glass'), true);
  assert.equal(indexHtml.includes("var resolved = 'light';"), true);
  assert.equal(indexHtml.includes("dataset.glass = 'true'"), true);

  const themeCtx = readSrc('src/context/ThemeContext.tsx');
  assert.equal(themeCtx.includes("import('@/lib/liquidGlass')"), true);
  assert.equal(themeCtx.includes('removeEventListener'), true);

  const glassLib = readSrc('src/lib/liquidGlass.ts').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
  assert.equal(glassLib.includes('cancelAnimationFrame'), true);
  assert.equal(glassLib.includes('invalidateRect'), true);
  assert.equal(glassLib.includes('webglcontextlost'), true);
  assert.equal(glassLib.includes('WEBGL_lose_context'), true);
  assert.equal(glassLib.includes('prefers-reduced-motion: reduce'), true);
});

test('Stage D Customer 5: White 3D Runway, AFTER DARK Hero, Invoice paper, and mandatory 4-section order stay protected', () => {
  const themeCss = readSrc('src/styles/theme.css');
  assert.equal(themeCss.includes('html[data-theme="dark"] #lookbook-studio'), true);
  assert.equal(themeCss.includes('background: #f8fafc !important;'), true);
  assert.equal(themeCss.includes('color-scheme: light !important;'), true);
  assert.equal(themeCss.includes('data-invoice-paper="true"'), true);
  assert.equal(themeCss.includes('invert('), false);

  const glassCss = readSrc('src/styles/liquid-glass.css').replace(/\/\*[\s\S]*?\*\//g, '');
  assert.equal(glassCss.includes('solid-fallback'), true);
  assert.equal(glassCss.includes('@supports not (backdrop-filter'), true);
  assert.equal(glassCss.includes('prefers-reduced-motion: reduce'), true);
  assert.equal(glassCss.includes('#lookbook-studio'), false);

  const homeSrc = readSrc('src/pages/HomePage.tsx');
  const iHero = homeSrc.indexOf('<HeroBannerBand');
  const iLookbook = homeSrc.indexOf('<LookbookStudio');
  const iDeals = homeSrc.indexOf('<DealsPedestalStrip');
  const iWindows = homeSrc.indexOf('<FlipWindowDeck');
  assert.ok(iHero > -1 && iHero < iLookbook && iLookbook < iDeals && iDeals < iWindows);
});

test('Stage D Customer 6: Tailwind darkMode selector and zero major dependency upgrades verified', () => {
  const tw = readSrc('tailwind.config.js');
  assert.equal(tw.includes('darkMode:'), true);
  assert.equal(tw.includes('[data-theme="dark"]'), true);

  const pkg = JSON.parse(readSrc('package.json'));
  assert.equal(pkg.dependencies.react.startsWith('^18.'), true);
  assert.equal(pkg.devDependencies.tailwindcss.startsWith('^3.4'), true);
  assert.equal(pkg.devDependencies.vite.startsWith('^6.'), true);
  assert.equal(Boolean(pkg.dependencies['liquid-glass']), false);
});
