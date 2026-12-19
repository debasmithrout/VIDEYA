# VIDEYA — Cloudinary Backend Contract Fix Report

**Date:** 2026-12-19

**Branch:** `fix/be-catalog-media-url-contract` (branched cleanly off `testing` @ `6752ac36dcd3c9ba9fe61c40b78ea93b3325a998`)

**Scope:** Backend-only (`backend/`). Zero modifications to `apps/customer/` or `apps/admin/`.

**Cloudinary E2E Status:** **NOT yet marked complete** — awaiting Vishal's frontend mapping update ([VIDEYA_CATALOG_MEDIA_FRONTEND_HANDOFF.md](VIDEYA_CATALOG_MEDIA_FRONTEND_HANDOFF.md)) and combined live E2E verification on `testing`.

**Other Providers Status:** Shiprocket, COD, Resend, MSG91, and Cashfree remained disabled; Cloudinary API key delete permission unchanged.

---

## 1. Root Cause & Fix Summary

- **Root Cause:** `backend/src/modules/catalog/` omitted `product_images.url` from the public `ProductImageDto` (and did not order `product_images` by `is_primary DESC, sort_order ASC`).
- **Fix Applied (Backward-Compatible, Additive `url`):**
  1. `backend/src/modules/catalog/types.ts`: added optional `url?: string;` to `ProductImageDto`.
  2. `backend/src/modules/catalog/routes.ts`: added `url: z.string().url().optional()` to `ProductImageDtoSchema`.
  3. `backend/src/modules/catalog/service.ts`: added exported `sanitizePublicMediaUrl()` (enforces `https:`, `<= 2048` chars, no credentials, no private/loopback hosts, no `/private/` or `/authenticated/` delivery segments) and emits `url` in `toProductDto()` while preserving `id`, `public_id`, `alt`, `is_primary`, `tone`, `silhouette`, and `variant`.
  4. `backend/src/modules/catalog/supabaseRepository.ts`: selects `url, sort_order` in `SAFE_IMAGE_COLUMNS`, orders by `is_primary DESC, sort_order ASC, id ASC` (matching `idx_product_images_product_primary`), and sanitizes `url` through `sanitizePublicMediaUrl()`.
  5. `backend/tests/catalogMediaContract.test.ts`: unit + HTTP integration + repository tests using synthetic data only (zero live Cloudinary uploads).
  6. `backend/docs/VIDEYA_CATALOG_MEDIA_FRONTEND_HANDOFF.md`: exact contract & acceptance criteria for Vishal.

---

## 2. Actual Observed Verification Results

| Check | Result | Evidence |
| :--- | :---: | :--- |
| Backend `typecheck` | **PASS** | `tsc --noEmit -p tsconfig.json` exit `0` |
| Backend Vitest suite | **PASS** | **`33 / 33` test files, `144 / 144` tests PASS** (duration `12.40s`, incl. 3 new tests in `catalogMediaContract.test.ts`) |
| Backend production build | **PASS** | `tsc -p tsconfig.json` exit `0` |
| `git diff --check` | **PASS** | Exit `0` |
| Live Cloudinary uploads performed | **0** | Avoided per instruction until existing 3 synthetic assets are cleaned up |
| Secret exposure | **0** | Zero secrets or credential values in code, logs, or reports |

---

## 3. Changed Files (Backend Only)

- `backend/src/modules/catalog/types.ts`
- `backend/src/modules/catalog/routes.ts`
- `backend/src/modules/catalog/service.ts`
- `backend/src/modules/catalog/supabaseRepository.ts`
- `backend/tests/catalogMediaContract.test.ts`
- `backend/docs/VIDEYA_CATALOG_MEDIA_FRONTEND_HANDOFF.md`
- `backend/docs/VIDEYA_CLOUDINARY_BACKEND_CONTRACT_FIX_REPORT.md`

---

## 4. Remaining Blockers

1. **Frontend Mapping Update (Vishal):** Customer storefront (`apps/customer/src/types/catalog.ts` & `catalogService.ts`) must read `img.url ?? img.public_id` before Cloudinary PDP rendering can be verified end-to-end.
2. **Manual Cleanup of 3 Existing Synthetic Cloudinary Assets:** The current Cloudinary API key lacks `delete` permission (`403 Forbidden`), so these 3 tiny 1x1 PNGs still require deletion in Cloudinary Media Library -> `videya/products/`:
   - `videya/products/qa-syn-1-cba68c24e5c9`
   - `videya/products/qa-syn-2-0689b28d2c56`
   - `videya/products/qa-syn-rep-8f1c9e5aa010`
3. **Cloudinary Secret Rotation (User Action):** Ensure the exposed secret is rotated in Cloudinary Console if not already replaced in `backend/.env`.
4. **PR Creation:** `gh` CLI is not installed on this workstation; open the PR targeting `testing` via the GitHub compare URL. Do not self-merge.
