# VIDEYA — PHASE 5 IMPLEMENTATION PLAN
## COMPLETE 3D SHOWROOM REPLACEMENT WITH INTERACTIVE EDITORIAL LOOKBOOK STUDIO

**Document ID**: `VIDEYA-FE-PHASE5-PLAN-001`  
**Date**: November 30, 2026  
**Status**: APPROVED FOR EXECUTION  
**Target Application**: `apps/customer/`  
**Active Branch**: `feature/fe-stylish-3d-winterwear`

---

## 1. Executive Strategy

Phase 5 replaces the geometric 3D showroom with **THE LOOKBOOK STUDIO** ("DISCOVER THE COMPLETE LOOK") inspired by the reference video:
- **Clean white fashion studio aesthetics**: Crisp Ivory `#F8F7F4`, Pure White `#FFFFFF`, Charcoal typography `#171717`, subtle Electric Blue `#0A84FF`.
- **Horizontal editorial lineup**: Full-length fashion models wearing complete, coordinated menswear and contemporary tailoring outfits.
- **Active focus & horizontal navigation**: Previous/Next buttons, direct model click, keyboard arrows (Left/Right), and touch swipe gestures.
- **Right-side "IN THIS LOOK" panel**: Detailed product rows with image thumbnail, category eyebrow, product title, real INR price, size/color selectors, and individual "Add to Bag".
- **"COMPLETE THE LOOK"**: Displays total outfit price and a one-click "Add Full Look to Bag" button adding all pieces into `StorefrontContext`.

---

## 2. Component Architecture & File Structure

New files to create inside `apps/customer/src/components/lookbook/`:
1. `types.ts`: TypeScript contracts for `LookbookOutfit`, `LookbookProductRef`, and selection state.
2. `lookbookFixtures.ts`: Registry of 5 coordinated looks mapped directly to real `PRODUCT_FIXTURES` items.
3. `LookbookStudio.tsx`: Main parent container managing active look index, transition states, keyboard navigation, and responsive layout.
4. `LookbookModelCarousel.tsx`: Horizontal model lineup stage showing active model in center with partially visible adjacent models.
5. `InThisLookPanel.tsx`: Right-side product panel with individual item rows, size selectors, individual Add to Bag, total look calculation, and "Add Full Look to Bag".
6. `index.ts`: Barrel export.

Files to modify:
1. `apps/customer/src/pages/HomePage.tsx`:
   - Replace `<ShowroomCanvas />` and the dark rotunda header with `<LookbookStudio />`.
   - Preserve clean alternating section rhythm.

Files to retain safely:
- All Three.js files in `apps/customer/src/components/showroom/` (`ShowroomScene.ts`, `Garment360Viewer.tsx`, etc.) are retained as modular archives so no shared utilities are broken.

---

## 3. Coordinated Outfits & Catalog Mapping

| Look ID | Look Title | Concept / Silhouette | Model Visual | Product IDs Included | Total Outfit INR |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `look-01` | CONTEMPORARY TAILORING | Double-breasted wool blazer with pleated trousers and calfskin derbies | `/images/lookbook-01.jpg` | `prod-vdy-01`<br>`prod-vdy-03`<br>`prod-vdy-13` | ₹47,970 |
| `look-02` | URBAN TRANSIT GABARDINE | 3-layer bonded storm trench over concealed-placket shirt and Cordura cargos | `/images/lookbook-02.jpg` | `prod-vdy-02`<br>`prod-vdy-11`<br>`prod-vdy-08`<br>`prod-vdy-14` | ₹52,960 |
| `look-03` | MINIMALIST STREETWEAR | Box-cut brushed Supima overshirt with relaxed trousers and calfskin derbies | `/images/lookbook-03.jpg` | `prod-vdy-04`<br>`prod-vdy-03`<br>`prod-vdy-13` | ₹36,970 |
| `look-04` | WINTER THERMAL LAYERING | 700-fill baffle down jacket with 520GSM interlock hoodie and technical cargos | `/images/lookbook-05.jpg` | `prod-vdy-15`<br>`prod-vdy-07`<br>`prod-vdy-08` | ₹42,970 |
| `look-05` | ATELIER KNITWEAR ARCHIVE| Heavy melton overcoat with 5-gauge merino sweater and pleated trousers | `/images/lookbook-06.jpg` | `prod-vdy-10`<br>`prod-vdy-16`<br>`prod-vdy-03` | ₹49,970 |

---

## 4. Interaction & Cart Integration Flow

```mermaid
flowchart LR
    Customer["Customer"] -->|Click or Swipe| SelectLook["Change Active Look\n(01 to 05)"]
    SelectLook --> UpdateCarousel["Smooth Horizontal Transition\nActive Model Center Stage"]
    SelectLook --> UpdatePanel["Update 'IN THIS LOOK' Panel\nCompute Real Total Outfit INR"]
    UpdatePanel --> SingleAdd["Click 'ADD TO BAG' on Single Item\n(Size selected -> Cart Drawer)"]
    UpdatePanel --> FullAdd["Click 'ADD FULL LOOK TO BAG'\n(All items added -> Cart Drawer)"]
    SingleAdd --> StorefrontContext["StorefrontContext\n(Persisted Cart & Wishlist)"]
    FullAdd --> StorefrontContext
```

---

## 5. Implementation Phases & Verification Steps

1. **Step 1: Data Contracts & Registry**: Create `types.ts` and `lookbookFixtures.ts`.
2. **Step 2: Carousel & Presentation Stage**: Implement `LookbookModelCarousel.tsx` with smooth horizontal offset calculations, active model badge, and adjacent look previews.
3. **Step 3: Product Panel & Cart Actions**: Implement `InThisLookPanel.tsx` with size pill selection, individual Add to Bag, total price calculation, and "Add Full Look to Bag".
4. **Step 4: Integration in HomePage**: Swap showroom for `<LookbookStudio />` in `HomePage.tsx`.
5. **Step 5: Typecheck & Build**: Run `npm --prefix apps/customer run typecheck` and `npm --prefix apps/customer run build`.
6. **Step 6: Live Browser Verification & Screenshots**: Capture full desktop, selected model with panel, complete look purchase area, and mobile views.
7. **Step 7: Final Completion Report**: Document results in `PHASE_5_LOOKBOOK_STUDIO_COMPLETION_REPORT.md` and stop.
