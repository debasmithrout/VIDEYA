import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { getCustomerLoginUrl } from '@/services/adminAuthService';

const ROOT = process.cwd().endsWith(path.join('apps', 'admin'))
  ? process.cwd()
  : path.resolve(process.cwd(), 'apps/admin');

test('Stage C Admin 1: getCustomerLoginUrl has zero hardcoded obsolete deployment URL', () => {
  const src = fs.readFileSync(path.join(ROOT, 'src/services/adminAuthService.ts'), 'utf8');
  assert.equal(src.includes('erzyfaio6'), false);
  assert.equal(src.includes("parsed.protocol !== 'https:'"), true);
  // Without VITE_CUSTOMER_APP_URL set in test runtime, returns null (never fake/obsolete URL)
  assert.equal(getCustomerLoginUrl(), null);
});

test('Stage C Admin 2: Master Backlog preserves CMS-001..032 and adds Customization + Gemini AI Studio IDs', () => {
  const backlog = fs.readFileSync(
    path.join(ROOT, 'docs/VIDEYA_FRONTEND_MASTER_BACKLOG.md'),
    'utf8'
  );
  for (const id of [
    'HOSTED-001',
    'HOSTED-002',
    'CMS-001',
    'CMS-032',
    'CUSTOM-001',
    'CUSTOM-002',
    'CUSTOM-003',
    'AI-001',
    'AI-002',
    'AI-003',
    'AI-004',
    'AI-005',
    'AI-006',
    'AI-007',
    'AI-008',
    'AI-009',
  ]) {
    assert.equal(backlog.includes(`\`${id}\``), true, `Expected backlog ID ${id}`);
  }
  assert.equal(backlog.includes('111'), true);
});
