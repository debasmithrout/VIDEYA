import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { V1_ADMIN_SCOPE } from '@/config/v1Scope';
import { isDevFixtureModeEnabled } from '@/services/adminApiClient';

const ROOT = process.cwd().endsWith(path.join('apps', 'admin'))
  ? process.cwd()
  : path.resolve(process.cwd(), 'apps/admin');

function readSrc(rel: string): string {
  return fs.readFileSync(path.join(ROOT, rel), 'utf8');
}

test('Stage B Admin 1: Production fixture mode is strictly disabled and opt-in only', () => {
  assert.equal(isDevFixtureModeEnabled(), false);

  const apiClientSrc = readSrc('src/services/adminApiClient.ts');
  assert.equal(apiClientSrc.includes("return explicit === 'true';"), true);
  // Ensure we no longer default-enable fixtures in development when flag is omitted
  assert.equal(apiClientSrc.includes('return true;'), false);
});

test('Stage B Admin 2: Admin login hides public demo label and preserves honest QA opt-in', () => {
  const loginSrc = readSrc('src/pages/AdminLoginPage.tsx');
  assert.equal(loginSrc.includes('Preview Admin Fixtures (Demo / Mock)'), false);
  assert.equal(loginSrc.includes('Open Isolated QA Fixtures (Not Live Auth)'), true);
  assert.equal(loginSrc.includes('canEnterDevPreview'), true);
});

test('Stage B Admin 3: Admin logout reports unknown failure honestly and preserves red treatment', () => {
  const authCtxSrc = readSrc('src/context/AdminAuthContext.tsx');
  const layoutSrc = readSrc('src/components/layout/AdminLayout.tsx');

  assert.equal(authCtxSrc.includes('isSigningOut'), true);
  assert.equal(authCtxSrc.includes('signOutError'), true);
  assert.equal(authCtxSrc.includes('err.status === 401'), true);
  assert.equal(authCtxSrc.includes('Unable to confirm Admin logout'), true);

  assert.equal(layoutSrc.includes('text-red-300'), true);
  assert.equal(layoutSrc.includes('bg-red-600/20'), true);
  assert.equal(layoutSrc.includes('text-[#DC2626]'), true);
  assert.equal(layoutSrc.includes('signOutError'), true);
  assert.equal(layoutSrc.includes('(!loadingLiveModules && !liveSyncError)'), true);
});

test('Stage B Admin 4: V1_ADMIN_SCOPE production gates remain locked cleanly', () => {
  assert.equal(V1_ADMIN_SCOPE.enableCustomersCrm, false);
  assert.equal(V1_ADMIN_SCOPE.enableVipLoyaltyCenter, false);
  assert.equal(V1_ADMIN_SCOPE.enableDiscountsCrud, false);
  assert.equal(V1_ADMIN_SCOPE.enableHomepageCms, false);
  assert.equal(V1_ADMIN_SCOPE.enableLookbookCms, false);
  assert.equal(V1_ADMIN_SCOPE.enableBrowserSettingsCrud, false);
  assert.equal(V1_ADMIN_SCOPE.enableStaffRoleReassignment, false);
});
