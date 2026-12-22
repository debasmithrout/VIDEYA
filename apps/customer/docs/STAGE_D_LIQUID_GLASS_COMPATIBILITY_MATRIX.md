# VIDEYA Stage D — Liquid Glass Compatibility & License Audit

**Date:** 2026-12-22
**Reference Repository Audited:** `https://github.com/bilalgursen/liquid-glass`
**Target App:** `apps/customer` (React `18.3.1`, Tailwind CSS `3.4.17`, Vite `6.0.3`, TypeScript `5.6.3`)
**Decision:** **DO NOT INSTALL `bilalgursen/liquid-glass` directly.** Implement an **original, zero-dependency, React 18 / Tailwind 3.4 compatible Liquid Glass layer** (`apps/customer/src/lib/liquidGlass.ts` + `apps/customer/src/styles/liquid-glass.css`), strictly **OFF by default**.

---

## 1. Reference Repository Audit (`bilalgursen/liquid-glass`)

| Dimension | Reference Repository | VIDEYA Installed Stack | Compatibility Result |
|---|---|---|---|
| **License** | MIT License (attribution respected; **zero source code copied**) | Proprietary VIDEYA repository | Legal to study techniques; we authored original clean-room CSS/TS code. |
| **React Version** | **React 19** | **React `^18.3.1`** | **INCOMPATIBLE** without major upgrade (explicitly forbidden in Stage D). |
| **Tailwind Version** | **Tailwind CSS v4** | **Tailwind CSS `^3.4.17`** | **INCOMPATIBLE** without major CSS pipeline rewrite (explicitly forbidden). |
| **UI SDK Dependency** | `@ui-sdk/core` + `@ui-sdk/react` (shadcn registry distribution) | Zero UI-SDK; `lucide-react ^0.469.0` | **Extra runtime bloat & peer conflicts.** Rejected. |
| **Vite / TS** | Vite + TypeScript | Vite `^6.0.3` / TS `^5.6.3` | Compatible conceptually, blocked by React 19 / TW v4 peers. |
| **Rendering Pipeline** | WebGL2 shader distortion lenses + spring physics | Storefront already bundles `three ^0.187.0` solely for White 3D Runway | **Do NOT run permanent competing WebGL2 loops** over product imagery / Runway! |
| **Browser Support** | Requires WebGL2 for full shader lens refraction | Multi-device targets (320px–3840px, Safari/iOS/Android/Edge/Firefox) | Requires graceful CSS + solid fallbacks. |
| **Security & Supply Chain** | Third-party shader + SDK packages | Strict minimal dependency surface | **Zero new npm dependencies added.** |

---

## 2. Isolated Prototype Evaluation & Honest Limitations

Before integrating any glass styling, we evaluated two compatible approaches in isolation:

1. **Inline SVG `feDisplacementMap` refraction filter on sticky navbars:**
   - *Finding:* Applying `backdrop-filter: url(#svg-refract)` on sticky headers softened small `11px–12px` mono nav labels and caused inconsistent compositing across headless Chromium / Safari fallback paths.
   - *Decision:* **Rejected for production text chrome.** Keep navigation typography razor-sharp.
2. **GPU-composited `backdrop-filter: blur(12–22px) saturate(150–175%)` + dual specular hairline inset borders + lazy pointer-linked radial caustic (`--lg-mx` / `--lg-my`) — *Selected*:**
   - Zero new dependencies (`0 kB` vendor growth!).
   - Zero permanent `requestAnimationFrame` loop; pointer tracking attaches **only** when `liquidGlass === true` AND WebGL2 capability probe passes AND `prefers-reduced-motion: no-preference`.
   - Automatically pauses on `visibilitychange` (`hidden`) and cleans up all event listeners + inline CSS variables on unmount or toggle-OFF.
   - **Honest distinction:** This delivers **translucent specular frosted glass chrome**, *NOT* full real-time WebGL2 optical glass lens refraction as seen in `bilalgursen/liquid-glass`.

---

## 3. VIDEYA Surface Mapping & Explicit Exclusions

| Surface | Class Applied | Glass When ON? | Reasoning |
|---|---|---|---|
| Public Navbar (scrolled & interior) | `.vd-glass-nav` | **Yes** | Primary persistent chrome; sharp legibility over hero & scrolled content. |
| Desktop Predictive Search Pill | `.vd-glass-search` | **Yes** | Compact floating control pill. |
| Member Access / Bag / Wishlist Drawer | `.vd-glass-drawer` | **Yes** | Transient overlay panel (`82%`/`78%` translucent fill keeps text AA+). |
| Product Quick View Modal Shell | `.vd-glass-modal` | **Yes** | Transient modal frame (garment photo stays sharp inside). |
| Mobile Bottom Navigation Dock | `.vd-glass-dock` | **Yes** | Compact sticky mobile chrome (`pb-[env(safe-area-inset-bottom)]`). |
| Account Settings Theme Radio Controls | `.vd-glass-control` | **Yes** | Interactive premium controls with subtle pointer caustic & press feedback. |
| Confirmation Toast | `.vd-glass-toast` | **Yes** | Transient notification badge. |
| **Product Imagery & Videos** | *None* | **NO (Excluded)** | Must never blur, tint, or distort garment colors. |
| **Product Description Copy** | *None* | **NO (Excluded)** | Maximum reading comfort. |
| **Checkout Inputs & Financial Totals** | *None* | **NO (Excluded)** | Zero blur on prices, taxes, GST, or address/payment inputs. |
| **Invoice Preview Paper (`data-invoice-paper="true"`)** | *None* | **NO (Excluded)** | Printable crisp white invoice clarity even in Dark/Glass mode. |
| **Dense Tables & Operational Grids** | *None* | **NO (Excluded)** | High scanability required. |
| **White 3D Lookbook Runway (`#lookbook-studio`)** | *None* | **NO (Excluded)** | Preserves exact white runway stage, 3D garments, and drag-to-bag clarity. |
| **Admin Panel (`apps/admin`)** | *None* | **NO (`AWAITING_OWNER_APPROVAL`)** | Admin Liquid Glass is NOT approved in Stage D; no toggle added. |

---

## 4. Runtime Capability Tiers & Safety Guarantees

- **Off (`data-glass` absent — Default):** `@/lib/liquidGlass` is **never imported**; zero WebGL2 probe runs; zero pointer listener attaches.
- **`enhanced-css`:** `backdrop-filter` supported + `prefers-reduced-motion: no-preference` + ephemeral `webgl2` probe succeeded (immediately released via `WEBGL_lose_context` so zero persistent GPU context is held!). Enables pointer-linked specular highlight on `.vd-glass-control`.
- **`simplified-css`:** `backdrop-filter` supported, OR `prefers-reduced-motion: reduce`, OR WebGL2 unavailable. Static frosted chrome without dynamic shimmer or press motion.
- **`solid-fallback`:** `backdrop-filter` unsupported (`@supports not`), dynamic import failure, or `webglcontextlost` event triggered. Clean high-opacity (`96%`) elevated surfaces with crisp hairline border.
- **Zero Device Brand / Price Sniffing:** Capability checks strictly use runtime feature detection (`CSS.supports`, `matchMedia`, ephemeral `getContext('webgl2')`).
- **6 Supported Customer Appearance Combinations:**
  1. `Light + Standard` *(Default)*
  2. `Light + Liquid Glass`
  3. `Dark + Standard`
  4. `Dark + Liquid Glass`
  5. `System + Standard`
  6. `System + Liquid Glass`
