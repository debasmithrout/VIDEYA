import assert from 'node:assert/strict';
import test from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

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

import { AdminProtectedShell } from '@/App';
import {
  AdminAuthProvider,
  applyAdminSessionCheckOutcome,
  deriveAdminAuthStatus,
  shouldApplyAdminSessionCheckOutcome,
} from '@/context/AdminAuthContext';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { AdminStoreProvider } from '@/context/AdminStoreContext';
import {
  AdminApiError,
  adminApiClient,
  isAdminRateLimitError,
  isAdminTransientSessionError,
  parseRetryAfterSeconds,
  setAdminRateLimitHandler,
  setAdminUnauthorizedHandler,
} from '@/services/adminApiClient';
import {
  fetchAdminSession,
  formatAdminAuthError,
  loginAdmin,
} from '@/services/adminAuthService';
import type { AdminSessionPayload } from '@/types/auth';

const sampleAdminSession: AdminSessionPayload = {
  adminId: 'adm-dev-01',
  name: 'Dev Local Manager',
  email: 'dev.local@videya.test',
  role: 'MANAGER',
};

function jsonRes(
  status: number,
  body: unknown,
  extraHeaders: Record<string, string> = {}
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', ...extraHeaders },
  });
}

test('Admin429 1: parseRetryAfterSeconds and AdminApiError capture numeric and HTTP-date Retry-After safely', async () => {
  assert.equal(parseRetryAfterSeconds('45'), 45);
  assert.equal(parseRetryAfterSeconds(' 12.2 '), 13);
  assert.equal(parseRetryAfterSeconds(null), null);
  assert.equal(parseRetryAfterSeconds(''), null);
  assert.equal(parseRetryAfterSeconds('0'), null);
  assert.equal(parseRetryAfterSeconds('-5'), null);
  assert.equal(parseRetryAfterSeconds('invalid-date'), null);

  const futureHttpDate = new Date(Date.now() + 25_000).toUTCString();
  const parsedDateSeconds = parseRetryAfterSeconds(futureHttpDate);
  assert.ok(parsedDateSeconds !== null && parsedDateSeconds >= 20 && parsedDateSeconds <= 30);

  const originalFetch = globalThis.fetch;
  try {
    globalThis.fetch = (async () =>
      jsonRes(
        429,
        {
          success: false,
          data: null,
          error: {
            code: 'RATE_LIMITED',
            message: 'Rate limit exceeded. Retry after 45s',
            details: null,
          },
        },
        { 'retry-after': '45', 'x-ratelimit-remaining': '0' }
      )) as typeof fetch;

    await assert.rejects(
      () => adminApiClient.get('/admin/orders'),
      (err: unknown) =>
        err instanceof AdminApiError &&
        err.status === 429 &&
        err.code === 'RATE_LIMITED' &&
        err.retryAfterSeconds === 45 &&
        isAdminRateLimitError(err) &&
        isAdminTransientSessionError(err)
    );

    globalThis.fetch = (async () =>
      jsonRes(
        429,
        {
          success: false,
          data: null,
          error: { code: 'RATE_LIMITED', message: 'Rate limit exceeded', details: null },
        },
        { 'retry-after': 'not-a-number' }
      )) as typeof fetch;

    await assert.rejects(
      () => adminApiClient.getText('/admin/finance/reports/export'),
      (err: unknown) =>
        err instanceof AdminApiError &&
        err.status === 429 &&
        err.code === 'RATE_LIMITED' &&
        err.retryAfterSeconds === null
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('Admin429 2: adminUnauthorizedHandler fires ONLY on HTTP 401 and never on 429, 403, or 500', async () => {
  const originalFetch = globalThis.fetch;
  let unauthorizedCount = 0;
  let rateLimitCalls: number[] = [];

  setAdminUnauthorizedHandler(() => {
    unauthorizedCount += 1;
  });
  setAdminRateLimitHandler((err) => {
    rateLimitCalls.push(err.status);
  });

  try {
    globalThis.fetch = (async () =>
      jsonRes(
        429,
        { success: false, data: null, error: { code: 'RATE_LIMITED', message: 'Slow down' } },
        { 'retry-after': '60' }
      )) as typeof fetch;
    await assert.rejects(() => adminApiClient.get('/admin/dashboard/summary'));
    assert.equal(unauthorizedCount, 0);
    assert.deepEqual(rateLimitCalls, [429]);

    // Login endpoint 429 must still expose retryAfterSeconds without mutating global rate-limit banner state
    await assert.rejects(
      () => loginAdmin({ identifier: 'adm-dev-01', password: 'ignored-password' }),
      (err: unknown) => {
        const msg = formatAdminAuthError(err, 'POST /api/v1/admin/auth/login');
        assert.ok(msg.includes('60s'));
        return err instanceof AdminApiError && err.status === 429 && err.retryAfterSeconds === 60;
      }
    );
    assert.deepEqual(rateLimitCalls, [429]);

    globalThis.fetch = (async () =>
      jsonRes(403, {
        success: false,
        data: null,
        error: { code: 'FORBIDDEN_ROLE', message: 'Owner required' },
      })) as typeof fetch;
    await assert.rejects(() => adminApiClient.get('/admin/staff'));
    assert.equal(unauthorizedCount, 0);

    globalThis.fetch = (async () =>
      jsonRes(500, {
        success: false,
        data: null,
        error: { code: 'INTERNAL_ERROR', message: 'Server error' },
      })) as typeof fetch;
    await assert.rejects(() => adminApiClient.get('/admin/orders'));
    assert.equal(unauthorizedCount, 0);

    globalThis.fetch = (async () =>
      jsonRes(401, {
        success: false,
        data: null,
        error: { code: 'UNAUTHORIZED', message: 'Admin authentication required' },
      })) as typeof fetch;
    await assert.rejects(() => adminApiClient.get('/admin/orders'));
    assert.equal(unauthorizedCount, 1);
  } finally {
    setAdminUnauthorizedHandler(null);
    setAdminRateLimitHandler(null);
    globalThis.fetch = originalFetch;
  }
});

test('Admin429 3: fetchAdminSession resolves null ONLY on 401 and propagates 429/408/500/network errors', async () => {
  const originalFetch = globalThis.fetch;

  try {
    globalThis.fetch = (async () =>
      jsonRes(401, {
        success: false,
        data: null,
        error: { code: 'UNAUTHORIZED', message: 'Session expired' },
      })) as typeof fetch;
    const unauthSession = await fetchAdminSession();
    assert.equal(unauthSession, null);

    globalThis.fetch = (async () =>
      jsonRes(
        429,
        {
          success: false,
          data: null,
          error: { code: 'RATE_LIMITED', message: 'Rate limit exceeded. Retry after 30s' },
        },
        { 'retry-after': '30' }
      )) as typeof fetch;
    await assert.rejects(
      () => fetchAdminSession(),
      (err: unknown) =>
        err instanceof AdminApiError && err.status === 429 && err.retryAfterSeconds === 30
    );

    globalThis.fetch = (async () =>
      jsonRes(500, {
        success: false,
        data: null,
        error: { code: 'INTERNAL_ERROR', message: 'Upstream failure' },
      })) as typeof fetch;
    await assert.rejects(
      () => fetchAdminSession(),
      (err: unknown) => err instanceof AdminApiError && err.status === 500
    );

    globalThis.fetch = (async () => {
      throw new DOMException('The operation was aborted', 'AbortError');
    }) as typeof fetch;
    await assert.rejects(
      () => fetchAdminSession(),
      (err: unknown) =>
        err instanceof AdminApiError && err.status === 408 && err.code === 'REQUEST_TIMEOUT'
    );

    globalThis.fetch = (async () => {
      throw new TypeError('Failed to fetch');
    }) as typeof fetch;
    await assert.rejects(
      () => fetchAdminSession(),
      (err: unknown) =>
        err instanceof AdminApiError && err.status === 0 && err.code === 'NETWORK_UNREACHABLE'
    );

    globalThis.fetch = (async () =>
      jsonRes(200, { success: true, data: sampleAdminSession, error: null })) as typeof fetch;
    const okSession = await fetchAdminSession();
    assert.deepEqual(okSession, sampleAdminSession);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('Admin429 4: Initial boot 429 and transient errors keep AdminProtectedShell off /login and recover on retry', () => {
  const rateLimitErr = new AdminApiError(
    'Rate limit exceeded. Retry after 30s',
    429,
    'RATE_LIMITED',
    30
  );
  const boot429State = applyAdminSessionCheckOutcome(null, { ok: false, error: rateLimitErr });
  assert.equal(boot429State.backendSession, null);
  assert.equal(boot429State.sessionIssue, 'rate_limited');
  assert.equal(boot429State.retryAfterSeconds, 30);
  assert.ok(boot429State.sessionError?.includes('30s'));
  assert.equal(
    deriveAdminAuthStatus({
      backendSession: boot429State.backendSession,
      canUseDevPreview: false,
      devPreviewActive: false,
      sessionIssue: boot429State.sessionIssue,
    }),
    'rate_limited'
  );

  // Recover cleanly when retry returns 200 session
  const recoveredState = applyAdminSessionCheckOutcome(boot429State.backendSession, {
    ok: true,
    session: sampleAdminSession,
  });
  assert.deepEqual(recoveredState.backendSession, sampleAdminSession);
  assert.equal(recoveredState.sessionIssue, null);
  assert.equal(recoveredState.sessionError, null);
  assert.equal(recoveredState.retryAfterSeconds, null);
  assert.equal(
    deriveAdminAuthStatus({
      backendSession: recoveredState.backendSession,
      canUseDevPreview: false,
      devPreviewActive: false,
      sessionIssue: recoveredState.sessionIssue,
    }),
    'authenticated'
  );

  // Render AdminProtectedShell for initial 429: must render recoverable alert, NOT protected children or login form
  const rateLimitedHtml = renderToStaticMarkup(
    React.createElement(
      MemoryRouter,
      { initialEntries: ['/orders'] },
      React.createElement(
        AdminAuthProvider,
        { initialSessionState: boot429State, initialCheckingSession: false },
        React.createElement(
          AdminStoreProvider,
          null,
          React.createElement(
            Routes,
            null,
            React.createElement(Route, {
              path: '/login',
              element: React.createElement('div', null, 'ADMIN_LOGIN_SCREEN'),
            }),
            React.createElement(Route, {
              path: '/*',
              element: React.createElement(
                AdminProtectedShell,
                null,
                React.createElement('div', null, 'PROTECTED_ADMIN_CONTENT')
              ),
            })
          )
        )
      )
    )
  );
  assert.ok(rateLimitedHtml.includes('Too Many Requests — Session Preserved'));
  assert.ok(rateLimitedHtml.includes('30s'));
  assert.ok(rateLimitedHtml.includes('Retry Session Check'));
  assert.ok(rateLimitedHtml.includes('Go to Sign In'));
  assert.equal(rateLimitedHtml.includes('PROTECTED_ADMIN_CONTENT'), false);

  // Render AdminProtectedShell for 500/408/network unavailable boot state
  const boot500State = applyAdminSessionCheckOutcome(null, {
    ok: false,
    error: new AdminApiError('Timed out', 408, 'REQUEST_TIMEOUT'),
  });
  assert.equal(boot500State.sessionIssue, 'unavailable');
  const unavailableHtml = renderToStaticMarkup(
    React.createElement(
      MemoryRouter,
      { initialEntries: ['/'] },
      React.createElement(
        AdminAuthProvider,
        { initialSessionState: boot500State, initialCheckingSession: false },
        React.createElement(
          AdminStoreProvider,
          null,
          React.createElement(
            AdminProtectedShell,
            null,
            React.createElement('div', null, 'PROTECTED_ADMIN_CONTENT')
          )
        )
      )
    )
  );
  assert.ok(unavailableHtml.includes('Unable to Verify Admin Session'));
  assert.ok(unavailableHtml.includes('Retry Session Check'));
  assert.equal(unavailableHtml.includes('PROTECTED_ADMIN_CONTENT'), false);

  // Genuine 401 -> session: null -> unauthenticated (redirects to /login)
  const unauthState = applyAdminSessionCheckOutcome(null, { ok: true, session: null });
  assert.equal(
    deriveAdminAuthStatus({
      backendSession: unauthState.backendSession,
      canUseDevPreview: false,
      devPreviewActive: false,
      sessionIssue: unauthState.sessionIssue,
    }),
    'unauthenticated'
  );
});

test('Admin429 5: Already-authenticated session stays intact on 429 and clears cleanly on genuine 401', () => {
  const rateLimitErr = new AdminApiError('Rate limited', 429, 'RATE_LIMITED', 18);
  const preserved = applyAdminSessionCheckOutcome(sampleAdminSession, {
    ok: false,
    error: rateLimitErr,
  });
  assert.deepEqual(preserved.backendSession, sampleAdminSession);
  assert.equal(preserved.sessionIssue, null);
  assert.equal(preserved.retryAfterSeconds, 18);
  assert.ok(preserved.sessionError?.includes('18s'));
  assert.equal(
    deriveAdminAuthStatus({
      backendSession: preserved.backendSession,
      canUseDevPreview: false,
      devPreviewActive: false,
      sessionIssue: preserved.sessionIssue,
    }),
    'authenticated'
  );

  // Authenticated shell stays mounted while showing non-destructive status warning
  const authenticatedWarningHtml = renderToStaticMarkup(
    React.createElement(
      MemoryRouter,
      { initialEntries: ['/orders'] },
      React.createElement(
        AdminAuthProvider,
        { initialSessionState: preserved, initialCheckingSession: false },
        React.createElement(
          AdminStoreProvider,
          null,
          React.createElement(
            AdminProtectedShell,
            null,
            React.createElement('div', null, 'PROTECTED_ADMIN_CONTENT')
          )
        )
      )
    )
  );
  assert.ok(authenticatedWarningHtml.includes('PROTECTED_ADMIN_CONTENT'));
  assert.ok(authenticatedWarningHtml.includes('Your admin session was preserved'));
  assert.ok(authenticatedWarningHtml.includes('18s'));

  // Genuine 401 during session refresh clears backendSession -> unauthenticated
  const cleared = applyAdminSessionCheckOutcome(preserved.backendSession, {
    ok: true,
    session: null,
  });
  assert.equal(cleared.backendSession, null);
  assert.equal(cleared.sessionIssue, null);
  assert.equal(cleared.sessionError, null);
  assert.equal(
    deriveAdminAuthStatus({
      backendSession: cleared.backendSession,
      canUseDevPreview: false,
      devPreviewActive: false,
      sessionIssue: cleared.sessionIssue,
    }),
    'unauthenticated'
  );
});

test('Admin429 6: hasPermission, hasAnyPermission, and permissions stay memoized outside sessionError/isCheckingSession', () => {
  const source = readFileSync(
    resolve(process.cwd(), 'apps/admin/src/context/AdminAuthContext.tsx'),
    'utf8'
  );

  // Guard against inline permission callback recreation on 429 banner state changes
  assert.ok(source.includes('const activeRole: AdminRole | null ='));
  assert.ok(
    source.includes(
      'const permissions = useMemo<AdminPermission[]>(\n    () => (activeRole ? (ROLE_PERMISSIONS[activeRole] ?? []) : []),\n    [activeRole]\n  );'
    ) ||
      source.includes(
        'const permissions = useMemo<AdminPermission[]>(\r\n    () => (activeRole ? (ROLE_PERMISSIONS[activeRole] ?? []) : []),\r\n    [activeRole]\r\n  );'
      )
  );
  assert.ok(source.includes('const permSet = useMemo(() => new Set(permissions), [permissions]);'));
  assert.ok(source.includes('const hasPermission = useCallback('));
  assert.ok(source.includes('const hasAnyPermission = useCallback('));
  assert.equal(
    source.includes('hasPermission: (permission) => permSet.has(permission)'),
    false
  );
  assert.equal(
    source.includes('hasAnyPermission: (required) =>'),
    false
  );
});

test('Admin429 7: session epoch guard discards stale in-flight session checks and post-sign-out 429 callbacks', () => {
  // Pure epoch/mount predicate checks
  assert.equal(shouldApplyAdminSessionCheckOutcome(0, 0, true), true);
  assert.equal(shouldApplyAdminSessionCheckOutcome(1, 0, true), false); // signOut/login/401 bumped epoch
  assert.equal(shouldApplyAdminSessionCheckOutcome(2, 1, true), false);
  assert.equal(shouldApplyAdminSessionCheckOutcome(1, 1, false), false); // unmounted

  const source = readFileSync(
    resolve(process.cwd(), 'apps/admin/src/context/AdminAuthContext.tsx'),
    'utf8'
  );
  assert.ok(source.includes('const sessionEpochRef = useRef<number>(0);'));
  assert.ok(source.includes('const hasSignedOutRef = useRef<boolean>(false);'));
  assert.ok(source.includes('const checkEpoch = sessionEpochRef.current;'));
  assert.ok(source.includes('if (hasSignedOutRef.current) return;'));
  assert.ok(source.includes('if (inFlightCheckRef.current === task)'));
});
