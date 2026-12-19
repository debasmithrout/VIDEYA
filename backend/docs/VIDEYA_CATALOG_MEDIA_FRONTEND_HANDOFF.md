# VIDEYA — Catalog Media URL Frontend Handoff (For Vishal)

**Date:** 2026-12-19

**Backend Fix Branch:** `fix/be-catalog-media-url-contract` (base: `testing` @ `6752ac36dcd3c9ba9fe61c40b78ea93b3325a998`)

**Status:** Backend contract fixed & tested; **frontend change NOT implemented in this PR** (owned by Vishal).

**Important:** Do **not** mark Cloudinary E2E complete until Vishal's frontend change passes combined live E2E verification on `testing`.

---

## 1. Root Cause

During live Cloudinary integration verification against `prod-local-test-tee`:
1. Admin signed uploads succeeded (`200`, `https://res.cloudinary.com/...`) and persisted in `public.product_images.url` (`201`).
2. However, the public catalog API (`backend/src/modules/catalog/`) omitted `product_images.url` from `ProductImageDto` (and did not order images by `is_primary DESC, sort_order ASC`).
3. The Customer storefront (`apps/customer/src/types/catalog.ts:131-139` and `apps/customer/src/services/catalogService.ts:607`) reads `primaryImg?.public_id` instead of a full `https://res.cloudinary.com/...` URL, so Chrome `159` rendered **`0`** Cloudinary images on `/products/local-test-tee`.

---

## 2. Previous vs. Updated API Response Examples

Applies uniformly to:
- `GET /api/v1/products` (catalog listing)
- `GET /api/v1/products/:idOrSlug` (product detail / PDP)
- `GET /api/v1/products?collection=<slug>` (collections)
- `GET /api/v1/products?q=<query>` (search)

### Previous `images[]` Entry
```json
{
  "id": "img-primary",
  "public_id": "videya/products/awc-front",
  "alt": "Atelier Wool Coat Front",
  "is_primary": true,
  "variant": "front"
}
```

### Updated `images[]` Entry (Backward-Compatible, Additive `url`)
```json
{
  "id": "img-primary",
  "public_id": "videya/products/awc-front",
  "url": "https://res.cloudinary.com/<cloud>/image/upload/v1/videya/products/awc-front.webp",
  "alt": "Atelier Wool Coat Front",
  "is_primary": true,
  "variant": "front"
}
```

- **Legacy / Missing / Unsafe URLs:** `url` is **omitted** (`undefined`), while `id`, `public_id`, `alt`, and `is_primary` remain preserved verbatim.
- **Ordering:** `images[]` is now ordered by `is_primary DESC, sort_order ASC, id ASC` (matching `idx_product_images_product_primary`).
- **Validation Policy:** `sanitizePublicMediaUrl()` allows only `https:` URLs (`<= 2048` chars) with no embedded credentials, no private/loopback hosts (`localhost`, `127.*`, `10.*`, `192.168.*`, `172.16–31.*`, `.local`, `.internal`), and no `/private/` or `/authenticated/` delivery segments.

---

## 3. Exact Frontend Mapping Changes Required (Vishal)

1. **`apps/customer/src/types/catalog.ts`**
   - Add optional `url?: string;` to the frontend `ProductImage` type.
   - Update `adaptProductTo3DAssets(product)` (lines `131-139`) to prefer `url` over `public_id`:
     ```ts
     const primaryImg = product.images.find((img) => img.is_primary) ?? product.images[0];
     const secondaryImg = product.images.find((img) => !img.is_primary);
     const resolveImageSrc = (img?: { url?: string; public_id: string }) =>
       img?.url || img?.public_id;

     return {
       ...
       productFrontImage: resolveImageSrc(primaryImg),
       productBackImage: resolveImageSrc(secondaryImg),
       productGallery: product.images.map((img) => resolveImageSrc(img)).filter(Boolean) as string[],
       ...
     };
     ```
2. **`apps/customer/src/services/catalogService.ts` (around line `607`)**
   - Ensure the catalog image mapper preserves `url` from the backend API response and uses `primaryImg?.url ?? primaryImg?.public_id` wherever thumbnail / hero `src` is resolved.
3. **Affected Frontend Routes**
   - `/` (Homepage featured cards)
   - `/collections/:slug` (Collection grid cards & Quick View modal)
   - `/search` / Search overlay results
   - `/products/:slug` (PDP hero gallery, secondary thumbnails, variant image display)

---

## 4. Expected Fallback Behavior

- If `img.url` is present (validated HTTPS CDN URL): render `img.url` directly in `<img src>`.
- If `img.url` is absent (legacy record or stripped unsafe URL): fall back cleanly to the existing `public_id` / placeholder garment renderer (never throw or render broken `undefined` `src`).
- If `product.images` is empty (`[]`): render the existing empty/placeholder visual cleanly without console errors.

---

## 5. Acceptance Criteria for Vishal

1. `apps/customer` types accept optional `url?: string` on `ProductImage` with zero TypeScript errors.
2. Product cards, Quick View, Search results, and PDP (`/products/:slug`) render `img.url` (`https://res.cloudinary.com/...`) when returned by the backend, with `naturalWidth > 0`.
3. Reordered / promoted primary image in Admin appears first in PDP gallery after reload.
4. Legacy records without `url` and products with `images: []` still render cleanly with fallback visuals and zero `pageerror`s.
5. Combined live E2E test passes on `testing` with real Cloudinary upload -> DB persistence -> Customer PDP rendering (`cloudinaryImgsLoaded >= 1`) -> cleanup.
