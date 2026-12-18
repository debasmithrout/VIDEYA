import fs from 'node:fs';
import path from 'node:path';
import { register } from 'node:module';

if (!fs.existsSync(path.join(process.cwd(), 'apps/admin')) && fs.existsSync(path.join(process.cwd(), 'src/App.tsx'))) {
  const repoRoot = path.resolve(import.meta.dirname, '../../..');
  if (fs.existsSync(path.join(repoRoot, 'apps/admin'))) {
    process.chdir(repoRoot);
  }
}

if (typeof globalThis.__VIDEYA_PREVIEW_DEMO__ === 'undefined') {
  globalThis.__VIDEYA_PREVIEW_DEMO__ = false;
}

if (!globalThis.__VIDEYA_ADMIN_TEST_ENV__) {
  globalThis.__VIDEYA_ADMIN_TEST_ENV__ = {
    DEV: false,
    PROD: true,
    MODE: 'test',
    SSR: false,
    BASE_URL: '/',
    VITE_API_BASE_URL: '',
  };
}

register(new URL('./tsHooks.mjs', import.meta.url));
