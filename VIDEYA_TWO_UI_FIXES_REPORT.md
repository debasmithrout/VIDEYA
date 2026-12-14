# VIDEYA — Two Targeted UI Fixes & Sale Hero Upgrade Report

**Branch:** `feature/fe-stylish-3d-winterwear`  
**Scope:** Strictly limited to Task 1 (`FRONT` button flip-back fix in `DealsPedestalStrip.tsx`) and Task 2 (Sale Campaign background hero upgrade in `HeroBannerBand.tsx`). No unrelated redesign, catalog edits, cart/wishlist/backend edits, or Git push performed.

---

## 1. Task 1 — Root Cause & Fix of the `FRONT` Button Issue

### Root Cause
Live DOM hit-testing (`document.elementFromPoint` on a flipped card in Microsoft Edge) proved why clicking `FRONT` did not flip the card back:
- Although both card faces used `.backface-hidden` (`backface-visibility: hidden`) inside a `preserve-3d` flip stage, the front `<article>` lacked `pointer-events` / `z-index` isolation when `flipped === true`.
- Because `FRONT FACE` sat first in DOM order with a `z-10` top strip (`SALE NOW LIVE` + `SPEC`) and `overflow-hidden` inside nested `preserve-3d` transforms, Chromium hit-testing intercepted clicks at the `FRONT` button's coordinates on the hidden front face's top header strip (`elementFromPoint` returned `<div class="relative z-10 ...">SALE NOW LIVE SPEC</div>`, `isTopElFrontBtn: false`).

### Applied Fix (`DealsPedestalStrip.tsx` & `index.css`)
- Added explicit `-webkit-backface-visibility: hidden` alongside `backface-visibility: hidden` in `apps/customer/src/index.css`.
- In `apps/customer/src/components/home/DealsPedestalStrip.tsx` (`Winterwear3DCard`):
  - Replaced `toggleFlip` with `handleFlipToggle`, explicitly calling `e.preventDefault()` and `e.stopPropagation()` so neither `SPEC` nor `FRONT` triggers parent card `<Link>` navigation or hover tilt handlers, and added `cursor-pointer touch-manipulation`.
  - Toggled active/inactive face `pointer-events` and stacking index explicitly based on `flipped`:
    - **Front `<article>`:** `style={{ transform: 'rotateY(0deg)' }}`, `aria-hidden={flipped}`, `${flipped ? 'pointer-events-none z-0' : 'pointer-events-auto z-20'}` (`tabIndex={flipped ? -1 : 0}` on `SPEC`).
    - **Back `<article>`:** `style={{ transform: 'rotateY(180deg)' }}`, `aria-hidden={!flipped}`, `${flipped ? 'pointer-events-auto z-20' : 'pointer-events-none z-0'}` (`tabIndex={flipped ? 0 : -1}` on `FRONT`).
  - Tuned flip transform transition on the `preserve-3d` flip container to `duration-500` while preserving 3D perspective (`perspective: 1400px`) and mouse tilt.

### Flip-Back Verification (6 Cycles Across All 4 Cards)
Verified via dispatched real mouse click events (`Input.dispatchMouseEvent`) across 6 full `SPEC` → `FRONT` cycles (`Card 0`, `Card 1`, `Card 2`, `Card 3`, `Card 0`, `Card 2`) plus mobile touch/mouse flip on `Card 0`:
- On every cycle (`1..6`): clicking `SPEC` flipped only that card to GSM inspection (`frontButtonHitTested: true` via `elementFromPoint`), and clicking `FRONT` flipped that same card cleanly back to its original front view (`restoredToFront: true`, `endStates: ["false","false","false","false"]`, `urlStillHome: true`).

---

## 2. Task 2 — Sale Campaign Background for `"THE STATE OF BEING READY."`

### Asset Origin
- Existing `hero-campaign-main.jpg` was a tight vertical `1200x1800` portrait crop unsuitable for a full-bleed `1440px` widescreen hero.
- Generated a bespoke `1376x768` (`16:9`) luxury menswear winter tailoring campaign photograph via the `image-generator` subagent (`menswear_hero_banner_v2_1796191328302.jpg`) and saved locally as `apps/customer/public/images/hero-sale-campaign.jpg` (`612,757` bytes).

### Hero Implementation (`HeroBannerBand.tsx`)
- Replaced the grid/split hero backdrop with a full-bleed responsive campaign background image positioned with focal safety (`object-cover object-[72%_16%] sm:object-[68%_15%] lg:object-[65%_15%]`) so both menswear models' heads and tailored winter outerwear remain cleanly framed across mobile, tablet, and desktop.
- Layered balanced Deep Navy (`#134371`) directional gradient overlays (`bg-gradient-to-r from-[#134371]/95 via-[#134371]/72 via-45% to-[#134371]/15` on desktop; `from-[#134371]/92 via-[#134371]/65 to-[#134371]/35` on mobile) plus a subtle Fuchsia radial accent (`rgba(219,13,117,0.18)`).
- Kept the `"THE STATE OF BEING READY."` headline (`H1`), added a `WINTER SALE` Fuchsia badge with `"LIMITED TIME SALE — UP TO 30% OFF SELECTED STYLES"` linked to `/collections/deals`, preserved the primary `"Explore Collection →"` CTA (`/collections/all`), `"Shop Men's Archive"` (`/men-all-products`), and `"VIEW LOOKBOOK →"` (`/lookbook`).

---

## 3. Exact Files Modified / Added

- `apps/customer/src/components/home/DealsPedestalStrip.tsx`
- `apps/customer/src/index.css`
- `apps/customer/src/components/home/HeroBannerBand.tsx`
- `apps/customer/public/images/hero-sale-campaign.jpg` (new local campaign image)

---

## 4. TypeScript & Production Build Results

Executed after the final edit:
- `npm --prefix c:\Users\visha\VIDEYA\apps\customer run typecheck` (`tsc --noEmit`): **Exited 0** (0 errors).
- `npm --prefix c:\Users\visha\VIDEYA\apps\customer run build` (`tsc -b && vite build`): **Exited 0** (`1623` modules transformed in `25.73s`).

---

## 5. Browser Verification & Visual Evidence (`audit_screenshots/`)

Tested against running localhost server (`http://127.0.0.1:5173/`) in headless Microsoft Edge with WebGL enabled:
- **Hero CTA Navigation:** Clicking `Explore Collection →` navigated cleanly to `/collections/all` (`ALL GARMENTS`).
- **Lookbook & Runtime Health:** 3D Lookbook `<canvas>` mounted cleanly; mobile `390x844` had zero horizontal overflow (`scrollWidth: 390`, `innerWidth: 390`); zero console errors (`[]`) and zero page exceptions (`[]`).
- **Screenshots:**
  - [tasks-01-hero-desktop.png](file:///c:/Users/visha/VIDEYA/audit_screenshots/tasks-01-hero-desktop.png) — `1440px` desktop hero with full-bleed winterwear campaign photography, Deep Navy gradient, sale offer pill, heading, and CTAs.
  - [tasks-02-card-flipped-spec.png](file:///c:/Users/visha/VIDEYA/audit_screenshots/tasks-02-card-flipped-spec.png) — Card 1 flipped via `SPEC` showing GSM spec face and `FRONT` button.
  - [tasks-03-card-flipped-back-front.png](file:///c:/Users/visha/VIDEYA/audit_screenshots/tasks-03-card-flipped-back-front.png) — Same card flipped cleanly back to its original front product image via `FRONT`.
  - [tasks-04-hero-mobile.png](file:///c:/Users/visha/VIDEYA/audit_screenshots/tasks-04-hero-mobile.png) — `390px` mobile hero with responsive background framing and readable navy/fuchsia UI.
  - [tasks-05-deals-mobile.png](file:///c:/Users/visha/VIDEYA/audit_screenshots/tasks-05-deals-mobile.png) — `390px` mobile flipped winterwear card view.

---

## 6. Remaining Limitations

- Vite development server (`task-2436`) remains running in the background serving `http://localhost:5173/` (`127.0.0.1:5173/`) for local preview as requested.
- Changes remain local to branch `feature/fe-stylish-3d-winterwear` and were not pushed to GitHub per scope instructions.

