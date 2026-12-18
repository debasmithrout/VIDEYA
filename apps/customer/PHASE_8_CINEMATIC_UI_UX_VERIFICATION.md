# VIDEYA After Dark • Customer verification

18 December 2026

## Source and scope

The initial worktree was clean on feature/fe-phase-8-creative-experience at 9171ae55ed8e57d06e3c516cd683eac1d47fb8d0. The requested feature/fe-stylish-3d-winterwear branch and its GitHub tip both resolved to 1251a6eaeb43987b5864dce3b5f18b684bb7f634. This older branch was the baseline for the tests and captures. The two branches were 17 commits apart. No merge, branch replacement or deployment was performed.

To preserve newer functionality, the Customer-only delta from testing at 298970baa5ff030d722f2bd58e9c85cff6ca2a80 was applied before design work. This includes the cart synchronization queue, existing session hooks, order feedback, route splitting and Phase 7 motion and accessibility work. Auth, checkout and service files carried across from testing retain the integrated versions. No new authentication, payment or provider behavior was introduced. A future integration should compare these paths with the latest testing tree. Review both branches' cart changes before any merge.

## Creative direction

I reviewed nine samples from the available 30.99-second VID_20261215_212135_818.mp4. The filename lacked the duplicate suffix from the brief. The first four seconds move from an embroidered close-up to a backlit model. The scale changes again around 7–16 seconds with a statement and product images, then around 19–25 seconds with wide photography and a split story. Only the composition and sequencing informed this design. No reference frames or third-party brand assets were included.

The first campaign uses the existing black puffer portrait, feather symbol and an asymmetric pool of blue light. A masked two-line headline anchors the left side on desktop. On narrow screens the portrait sits above the shopping controls. The home page preserves campaign, white runway, Winterwear and sequential release order. The editorial transition uses the existing reveal observer. The lower story links back into the real streetwear collection.

Graphite #08090c and #111318, icy white #f5f5f5, accent #0a84ff and deeper action blue #0047ff. The cover uses a local Arial/system stack, with the existing sans and mono stacks for shopping and labels. No new dependency, downloadable font, CMS or newsletter simulation. A commissioned film, verified photography for every fixture and a live newsletter subscription endpoint were unavailable. The campaign is still photography with CSS motion. Offline catalog entries can contain unrelated sample photos. Unverified local product slots fall back to the existing garment illustration. Legacy deal, release and runway fixtures are illustrative and still require an editorial asset audit.

## Interaction and compatibility

- A five-second carousel uses opacity crossfades, progress, previous/next, tabs, swipe, explicit pause, visibility, focus and motion preferences. The campaign reuses the homepage deals response. The percentage promotion is withheld on fallback data. Existing sale, archive, collection and Lookbook destinations remain.
- Product cards defer alternate media until interaction, keep the first image underneath, expose keyboard and touch controls and pass size choices to Quick View. The purchase panel retains the gallery, fit assistant, size guide, stock, reviews and related pieces. Native details group material, fit and policy information.
- The existing 3D renderer, hotspots, gesture code and floating bag remain. Guest adds update local state. Signed-in adds await the existing serialized server mutation before count and success feedback. Failed requests reconcile through the existing path. Product, color, size and quantity payloads and API routes remain unchanged.
- The graphite navigation overlays the hero and becomes solid on scroll. The drawer uses the existing focus trap and scroll lock. The footer avoids unverified delivery, provider and exchange promises. No invented dates, discounts, product data or inventory changes.

## Verification

| Check | Result |
|---|---|
| Baseline | PASS • npm run typecheck, npm run build and 54/54 original tests |
| Customer scripts | No package test command. Node 24.16.0 with the existing local TS loader, node --test --test-concurrency=2 over apps/customer/tests/*.test.tsx |
| Regression history | First combined run 69/71. Two tests used a blanket GSM claim as a section marker. Updated those assertions to verify the replacement Garment Details label, its position and the absence of the unsupported claim. No tests skipped. |
| Browser | Chrome 159 headless, Playwright Core, loopback only. Customer's existing offline data paths. No permanent network mocking or preview switch. |
| Widths | PASS • homepage, collection and PDP checked at 320, 360, 375, 390, 414, 430, 768, 844 landscape, 1024, 1280, 1440 and 1920 CSS px. No horizontal page overflow observed. Emulation only. |
| Guest shopping | PASS • invalid runway drag retained zero items. One sized valid drop highlighted the target and increased the count to one. Separate mobile Quick View tap added one item. Submitting Quick View without size prompted selection. |
| Keyboard | PASS • wishlist and alternate image controls toggled via Enter. Escape closed Quick View. Closing mobile navigation restored trigger focus and unlocked scrolling. Reduced motion stopped rotation. |
| Live data | BLOCKED • API requests intentionally isolated. Resource errors observed during offline browsing. Live auth, OTP, stock, signed-in persistence, addresses, checkout, order placement, GST, shipment, pre-order and payment lifecycles were not verified. No real transaction or provider action. |
| Further checks | NOT TESTED • physical devices, non-Chromium browsers, screen-reader audit, real-user INP and complete live regression. No WCAG conformance claim. |

## Local preview

Run npm run dev -- --host 127.0.0.1 --port 5196 --strictPort inside apps/customer and open http://127.0.0.1:5196/. Build with npm run build. The verification build used --outDir dist/after to keep a separate baseline. Native Vite large-chunk warnings remain.

| Final Customer verification | PASS • typecheck and production build exited zero. Final Node run passed 72/72 with zero skips. Added five After Dark tests and an empty-response search case. |
| Predictive search | The intermediate integrated run passed 71/71. A later direct rerun returned 70/71 as a local server returned HTTP 200 with zero merino results. The isolated suite passed 71/71. The fixture test now explicitly simulates network failure and a separate test checks an empty successful response without fallback. Application search logic is unchanged. |
| Campaign and navigation | PASS • paused cover stayed fixed for 5.4 seconds and advanced after resume. Next and previous controls, keyboard focus, mobile menu and reduced motion checked. No detected overlap among tested campaign and main navigation controls at the listed widths. |
| Catalog smoke | Browser rendered 12 collection cards and a product page with 14 purchase-panel buttons. One deals request observed on home. The read-only local smoke did not establish live origin for displayed products. No full live success claimed. |

## Browser evidence


| View | Before | After |
|---|---|---|
| bag | [before-bag](docs/after-dark/before-bag.jpg) | [after-bag](docs/after-dark/after-bag.jpg) |
| collections | [before-collections](docs/after-dark/before-collections.jpg) | [after-collections](docs/after-dark/after-collections.jpg) |
| desktop | [before-desktop](docs/after-dark/before-desktop.jpg) | [after-desktop](docs/after-dark/after-desktop.jpg) |
| detail | [before-detail](docs/after-dark/before-detail.jpg) | [after-detail](docs/after-dark/after-detail.jpg) |
| drag | — | [after-drag](docs/after-dark/after-drag.jpg) |
| drop | — | [after-drop](docs/after-dark/after-drop.jpg) |
| drops | [before-drops](docs/after-dark/before-drops.jpg) | [after-drops](docs/after-dark/after-drops.jpg) |
| footer | [before-footer](docs/after-dark/before-footer.jpg) | [after-footer](docs/after-dark/after-footer.jpg) |
| inspect | — | [after-inspect](docs/after-dark/after-inspect.jpg) |
| mobile | [before-mobile](docs/after-dark/before-mobile.jpg) | [after-mobile](docs/after-dark/after-mobile.jpg) |
| nav | [before-nav](docs/after-dark/before-nav.jpg) | [after-nav](docs/after-dark/after-nav.jpg) |
| product | [before-product](docs/after-dark/before-product.jpg) | [after-product](docs/after-dark/after-product.jpg) |
| quick | — | [after-quick](docs/after-dark/after-quick.jpg) |
| runway | [before-runway](docs/after-dark/before-runway.jpg) | [after-runway](docs/after-dark/after-runway.jpg) |
| story | — | [after-story](docs/after-dark/after-story.jpg) |
| winter | [before-winter](docs/after-dark/before-winter.jpg) | [after-winter](docs/after-dark/after-winter.jpg) |

Captures use local fixtures, 1366 × 800 desktop and 390 × 844 mobile. The gallery combines successive QA passes, including the guest drag test before the final local media fallback adjustment. Some sample photography differs between passes. No session tokens, private accounts or payment actions are included.

## Production performance comparison

Chrome 159.0.8154.59 on Windows, fresh headless contexts, 390 × 844 CSS pixels, touch emulation, DPR 1, CPU 2× slowdown, 80 ms latency, 500,000 B/s down and 125,000 B/s up. Vite preview on loopback with all other request origins blocked. Observations from PerformanceObserver until seven seconds after the first visible h1. Three cold runs per build.

| Metric | 1251a6e | After Dark |
|---|---:|---:|
| Entry JavaScript, raw / gzip kB | 1531.34 / 381.78 | 595.27 / 157.17 |
| Entry CSS, raw / gzip kB | 69.58 / 12.64 | 89.03 / 17.99 |
| LCP, milliseconds | 10532, 11156, 4936 | 1944, 1552, 1528 |
| Median LCP, milliseconds | 10532 | 1552 |
| Largest observed cumulative layout shift | 0.000006 | 0 |

The production hero was the image LCP candidate. The earlier integrated lazy routes and deferred Three.js work account for much of the entry reduction. Entry bytes exclude lazy chunks. CSS grew. Host load varied considerably and the baseline has high variance. These are local observations with no live network or backend, not a field performance guarantee. INP was not measured.

## Git and file responsibilities

The feature branch started clean. Only Customer files enter the commit. The report and captures travel with the implementation. Use git log -1 --format=%H -- apps/customer/PHASE_8_CINEMATIC_UI_UX_VERIFICATION.md for the containing SHA. Push verification follows commit creation and is reported separately.

### Theme, motion, entry and poster priority

- index.html
- src/styles/after-dark.css
- src/styles/motion.css

### Customer files carried forward unchanged from integrated testing

- src/App.tsx
- src/components/catalog/MobileFilterDrawer.tsx
- src/components/checkout/OrderFeedback.tsx
- src/components/common/Feedback.tsx
- src/components/home/DealsPedestalStrip.tsx
- src/components/home/FlipWindowDeck.tsx
- src/components/home/ReleaseClock.tsx
- src/components/layout/MobileBottomNav.tsx
- src/components/layout/StorefrontDrawers.tsx
- src/components/lookbook/lookbookBagUtils.ts
- src/context/CustomerAuthContext.tsx
- src/lib/useDialogFocus.ts
- src/pages/AuthPage.tsx
- src/pages/CheckoutPage.tsx
- src/services/cartSyncService.ts
- src/services/catalogService.ts
- src/styles/tokens.css
- src/types/catalog.ts

### Catalog media, purchase controls and cart confirmation

- src/components/catalog/ProductCard.tsx
- src/components/catalog/ProductQuickViewModal.tsx
- src/components/catalog/shopping.ts
- src/components/common/CloudinaryImage.tsx
- src/context/StorefrontContext.tsx
- src/main.tsx
- src/pages/CollectionPage.tsx
- src/pages/ProductDetailPage.tsx

### Campaign, collections, editorial composition and benefits

- src/components/home/CategoryGridBand.tsx
- src/components/home/HeroBannerBand.tsx
- src/components/home/ValueStripBand.tsx
- src/pages/HomePage.tsx

### Navigation, menu and footer

- src/components/layout/Footer.tsx
- src/components/layout/Navbar.tsx
- src/components/layout/SecondaryNavigationMenu.tsx

### Runway rendering, pointer gestures, selection and feedback

- src/components/lookbook/FloatingShoppingBag.tsx
- src/components/lookbook/InThisLookPanel.tsx
- src/components/lookbook/LookbookScene.ts
- src/components/lookbook/LookbookStudio.tsx
- src/components/lookbook/LookbookThreeCanvas.tsx
- src/components/lookbook/bagGesture.ts

### Customer regression and interaction coverage

- tests/afterDark.test.tsx
- tests/cartSyncRegression.test.tsx
- tests/mobileRedesignAndQuickView.test.tsx
- tests/phase1DiscoveryAndSearch.test.tsx
- tests/phase7CampaignsAndHomepage.test.tsx
- tests/storefrontMotion.test.tsx

### Responsive WebP campaign and runway sources

- public/images/hero-campaign-streetwear.webp
- public/images/hero-campaign-transit.webp
- public/images/hero-sale-campaign.webp
- public/images/runway/look-01-cutout-512.webp
- public/images/runway/look-03-cutout-512.webp
- public/images/runway/look-05-cutout-512.webp
- public/images/runway/look-05-cutout-848.webp
- public/images/runway/look-06-cutout-512.webp
