import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('Canonical Product Media Persistence Contract', () => {
  it('SupabaseAdminCatalogRepository synchronizes products.media after add/reorder/setPrimary/remove', () => {
    const src = readFileSync(
      resolve(process.cwd(), 'src/modules/admin-catalog/supabaseRepository.ts'),
      'utf8'
    );
    const matches = src.match(/syncProductMediaFromImages\(/g) ?? [];
    // Definition + 4 mutation calls (addImage, reorderImages, setPrimaryImage, removeImage)
    expect(matches.length).toBeGreaterThanOrEqual(5);
  });

  it('SupabaseCatalogRepository orders product_images deterministically by is_primary DESC, sort_order ASC', () => {
    const src = readFileSync(
      resolve(process.cwd(), 'src/modules/catalog/supabaseRepository.ts'),
      'utf8'
    );
    expect(src).toMatch(/\.order\('is_primary',\s*\{\s*ascending:\s*false\s*\}\)/);
    expect(src).toMatch(/\.order\('sort_order',\s*\{\s*ascending:\s*true\s*\}\)/);
  });

  it('Admin ProductEditorDrawer awaits attachAdminProductImage and does not swallow errors', () => {
    const src = readFileSync(
      resolve(process.cwd(), '../apps/admin/src/components/products/ProductEditorDrawer.tsx'),
      'utf8'
    );
    expect(src).toMatch(/await attachAdminProductImage\(/);
    expect(src).not.toMatch(/attachAdminProductImage\([\s\S]*?\.catch\(\(\) => \{\}\)/);
  });
});
