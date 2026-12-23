import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  buildCampaignSourceList,
  resolveHeroFilmSources,
  type CampaignFilmSources,
} from '@/components/home/CampaignFilm';

const CUSTOMER_ROOT = path.resolve(import.meta.dirname, '..');

test('Phase 8.3: CampaignFilm selects wide sources on desktop and portrait sources on mobile without relying on <source media>', () => {
  const film: CampaignFilmSources = {
    wide: { webm: '/video/hero-wide.webm', mp4: '/video/hero-wide.mp4' },
    portrait: { webm: '/video/hero-mob.webm', mp4: '/video/hero-mob.mp4' },
  };

  const desktopSources = buildCampaignSourceList(resolveHeroFilmSources(film, false));
  assert.deepEqual(desktopSources, [
    { src: '/video/hero-wide.webm', type: 'video/webm' },
    { src: '/video/hero-wide.mp4', type: 'video/mp4' },
  ]);

  const mobileSources = buildCampaignSourceList(resolveHeroFilmSources(film, true));
  assert.deepEqual(mobileSources, [
    { src: '/video/hero-mob.webm', type: 'video/webm' },
    { src: '/video/hero-mob.mp4', type: 'video/mp4' },
  ]);

  const wideOnly: CampaignFilmSources = { wide: { mp4: '/video/only.mp4' } };
  assert.deepEqual(buildCampaignSourceList(resolveHeroFilmSources(wideOnly, true)), [
    { src: '/video/only.mp4', type: 'video/mp4' },
  ]);
});

test('Phase 8.3: CampaignFilm scopes error fallback to last <source> and non-AbortError play failures', () => {
  const filmTsx = fs.readFileSync(
    path.join(CUSTOMER_ROOT, 'src/components/home/CampaignFilm.tsx'),
    'utf8'
  );
  assert.match(filmTsx, /err\?\.name !== 'AbortError'/);
  assert.match(filmTsx, /e\.target === e\.currentTarget/);
  assert.match(filmTsx, /idx === sourceList\.length - 1/);
  assert.doesNotMatch(filmTsx, /<source[^>]*\bmedia=/);
});

test('Phase 8.3: Hero video CSS crop breakpoint aligns with 760px hero still crop and index.html splash uses dark inline approved VIDEYA emblem', () => {
  const css = fs.readFileSync(path.join(CUSTOMER_ROOT, 'src/styles/after-dark.css'), 'utf8');
  assert.match(css, /@media\(max-width:760px\)\s*\{\s*\.campaign-film video\s*\{top:var\(--vd-head\);height:66%\}/);

  const html = fs.readFileSync(path.join(CUSTOMER_ROOT, 'index.html'), 'utf8');
  assert.match(html, /role="status"[^>]*background:#08090c/);
  assert.match(html, /src="data:image\/webp;base64,/);
  assert.match(html, /alt="Loading VIDEYA"/);
  assert.doesNotMatch(html, /<svg\b/);
  assert.doesNotMatch(html, /src="\/videya-mark\.png"/);
});

test('Phase 8.3: Navbar interactive icons/CTA meet 44px minimum height target and reproducible test runner is local to apps/customer', () => {
  const navbar = fs.readFileSync(path.join(CUSTOMER_ROOT, 'src/components/layout/Navbar.tsx'), 'utf8');
  const min44Matches = navbar.match(/min-h-\[44px\]/g) ?? [];
  assert.ok(min44Matches.length >= 6, `Expected >= 6 min-h-[44px] targets in Navbar.tsx, found ${min44Matches.length}`);

  assert.equal(fs.existsSync(path.join(CUSTOMER_ROOT, 'tests/tsLoader.mjs')), true);
  assert.equal(fs.existsSync(path.join(CUSTOMER_ROOT, 'tests/tsHooks.mjs')), true);
});
