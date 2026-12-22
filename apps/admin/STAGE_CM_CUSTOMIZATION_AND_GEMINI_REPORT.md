# VIDEYA — Stage CM: Admin Customization Center & Gemini AI Studio (Readiness Audit — Blocked on Backend)

**Date:** 2026-12-22
**Branch:** `feature/fe-stylish-3d-winterwear`
**Requirements Tracked:** `CUSTOM-001..003`, `CMS-001..032`, `AI-001..009`
**Status:** **`BLOCKED_BACKEND` / `DEFERRED_TO_APPROVED_STAGE`** (Post-Stage E). **ZERO production CMS flags flipped, ZERO duplicate homepage editors created, ZERO fake `localStorage` publishing, ZERO Gemini browser keys.**

---

## 1. Existing Architecture Verified (Reuse — Do Not Duplicate)

- **Admin Editor Base:** `apps/admin/src/pages/HomepageEditorPage.tsx` (reuses `CampaignMediaEditor.tsx`, `CampaignPreview.tsx`, `HomepageContentEditor.tsx`, `HomepageSectionNavigation.tsx`).
- **Active V1 Locks Preserved (`apps/admin/src/config/v1Scope.ts`):**
  - `enableHomepageCms = false`
  - `enableLookbookCms = false`
  - `enableDiscountsCrud = false`
- **Backend Module Verification (`VIDEYA-testing-worktree/backend/src/modules/`):** Confirmed **absent** — NO `homepage`, `cms`, `lookbook`, `discounts`, or `ai`/`gemini` backend modules exist yet.
- **Mandatory Customer Homepage Order Preserved:** `1. HeroBannerBand → 2. LookbookStudio (White 3D Runway) → 3. DealsPedestalStrip → 4. FlipWindowDeck`.

---

## 2. Customization Center Readiness (`CUSTOM-001..003`, `CMS-001..032`)

| Capability Group | Existing UI | Missing Backend / DB Dependency | Current Status |
|---|---|---|---|
| Hero & Banners (slides, desktop/mobile media, video/poster, copy, CTA allowlist, IST schedule) | Editor stub in `HomepageEditorPage.tsx` | `/api/v1/admin/homepage/campaigns`, Cloudinary video/image signing, IST scheduling | `BLOCKED_BACKEND` |
| Deals & Offers (curation, discounts, IST expiry, server pricing) | `DiscountsPage.tsx` gated | `/api/v1/admin/discounts`, `/api/v1/admin/deals` | `BLOCKED_BACKEND` |
| Collections & Drops | Live-ready Admin module (`CollectionsDropsPage.tsx`) | Homepage slot mapping relation | `UI_IMPLEMENTED_LIVE_VERIFICATION_PENDING` |
| Lookbook (White 3D Runway outfits & pins) | Customer 3D Runway intact | `/api/v1/lookbook`, `/api/v1/admin/lookbook`, pin coordinate schema | `BLOCKED_BACKEND` |
| Editorial Copy (no arbitrary HTML/JS/CSS) | Stub | Structured KV CMS schema | `BLOCKED_BACKEND` |
| Draft → Responsive Preview → Human Publish / Unpublish / Rollback / History | Not wired | Revision tables, atomic publish RPC, cache invalidation, `admin_activity_logs` diffs | `BLOCKED_BACKEND` |
| No-redeploy live storefront updates | Not wired | `GET /api/v1/homepage` + CDN/cache invalidation | `BLOCKED_BACKEND` |

---

## 3. Google Gemini AI Studio (`AI-001..009`) — Strict Isolation

- **Preferred provider to investigate** — NOT licensed to call Gemini directly from browser or bundle secrets.
- **Target flow (once backend API ships):** `Content Type → Creative Brief → Backend-Mediated Draft Generation → Editable Draft → Responsive Preview → Human Approval → CMS Publish`.
- **Hard Guardrails:**
  - **Admin Sales AI Assistant remains ON HOLD** (separate concept; never merged with Gemini content AI).
  - **Customer Support AI** (`SUPPORT-002..012`) remains completely separate (different permissions, budgets, and safety rules).
  - Zero autonomous publishing, zero autonomous price/stock edits, zero fabricated garment photography, zero customer PII in prompts.
- **Blocked on Dev & Sadar:** `POST /api/v1/admin/ai/generate-copy`, model/region/budget approval, server-side secret storage, per-admin quotas/429 handling, and PII-redacted audit table.
