# VIDEYA — The Next Dimension

Phase 8 · Customer storefront · 16 December 2026

[Desktop cover](docs/phase8/after-home.jpg) · [Mobile cover](docs/phase8/after-mobile.jpg) · [Watch the opening](docs/phase8/motion/hero.webm) · [Watch the homepage](docs/phase8/motion/scroll.webm)

## 1. Reference study

The [timestamped video analysis](docs/phase8/REFERENCE_VIDEO_ANALYSIS.md) is part of this report. It covers the 30.99-second source, all 62 half-second frames, 33 closer samples, the monitor crop, inferred interactions and component map. I inspected the local file before changing the in-progress implementation for the video brief. The four original-frame sheets and three monitor sheets stay in the ignored review cache. The reference video, source logos and extracted stills are absent from the storefront and Git.

## 2. Design translation

The decisive moment in the reference is the change of scale. A garment fills the screen, a person emerges, then the symbol comes into light. VIDEYA opens on the jacket placket, rib knit and folds of its own runway portrait. As the image pulls back the original feather mark lights behind the model. The campaign copy and shopping actions stay fixed. The next composition pairs three monospaced lines with a single sharp subject and passing silhouettes. [View the transition into the runway](docs/phase8/after-statement.jpg).

The reference's lower collection tiles inform the existing category band. The illustrated release archive keeps its own visual language. A short split composition carries the brand story. No duplicate shopping section or newsletter form was added.

## 3. Colour and materials

Ice Blue `#D8E2EB` supplies the large surfaces. Deep Blue `#134371` provides structure, type and shadows. Fuchsia Pink `#DB0D75` picks out the feather, pen stroke, active selections and primary actions. The 60/30/10 ratio is an art direction target. There is no fixed pixel quota. Shadow and rim tones derive from the palette. The runway keeps white light and garment colours stay natural. Solid surfaces replace blur for reduced effects. The shared token layer also defines display sizes, responsive gutters, borders, depth and timing.

## 4. Typography and licensing

The cover pairs a heavy upright first line with a slanted second line. Display type uses the locally available Arial Black, Arial or system sans serif. The existing stacks prefer Space Grotesk for editorial headings, Inter for reading and JetBrains Mono for captions when installed, then platform faces. The Google Fonts stylesheet and preconnects were removed. No font binary is redistributed. System typefaces remain under their platform licenses. No new font, asset service or animation package was purchased or installed. The original VIDEYA symbol, wordmark and logo files remain intact.

## 5. Photography and asset inventory

| Local source under `public/` | Audit and use |
| --- | --- |
| `images/runway/look-01` through `look-06` | Six studio front views and six transparent PNGs. The jacket is look 05. New WebP encodings of 01, 03, 05 and 06 are 512 px wide. The jacket also has an 848 px source. Original PNGs remain. |
| `images/hero-*` | Three wide campaigns with existing WebP and JPEG versions, a portrait, tailoring and clothing studies. Original slides and sale destinations remain. |
| `images/cat-*`, `images/drop-*`, `images/lookbook-*` | Six category, five drop and six lifestyle or still-life files. Several repeat the same flat lays. Category destinations remain independent from their styling. |
| `images/prod-01` through `prod-16` | Sixteen front and alternate pairs. The local registry includes unrelated clothing and accessories in some slots. These fixture slots now use labelled drawings from the existing silhouette renderer. No back photograph is inferred. The real media path is preserved. |
| 3D and detail | Existing Three.js cutout scene, garment viewer and product-provided assets. No dedicated matching macro footage or full set of verified back photographs was supplied. The opening is a close framing of the actual portrait. |
| `videya-*.png` | Original light and dark logo, wordmark and mark. The illuminated feather uses the mark as a mask. |

The original jacket PNG weighs 568,491 bytes. Its mobile WebP weighs 26,334 bytes and the larger WebP weighs 53,046 bytes. The homepage alone preloads the opening WebP. Other sections load imagery on demand. The local asset contact sheet is available in `node_modules/.cache/assets.jpg` in this workspace.

## 6. Homepage

| Order | Existing section | Changes |
| --- | --- | --- |
| 1 | The State of Being Ready. | Added a layered opening before the four original default images, a stable bottom-left headline, right-side copy and sale link, numbered rail and a dedicated small-screen crop. Published campaigns still take precedence. |
| 2 | TRY THE LOOK. | A compact statement leads directly to the white runway. The perspective floor, focused garment pins, selected look number, glass inspector and mobile sheet preserve the existing showroom. |
| 3 | Winterwear & Live Drops | Four aligned portraits, floating SPEC and FRONT controls, compact pricing, lateral touch browsing and original shop routes. A live deal with a matching ID and product slug can reveal wishlist, quick view and variant selection. Category cards only link to the collection. |
| 4 | Sequential Release Windows | Numbered keyboard navigation, highlighted active selection, release preview and separate inspector. Backend schedules control clocks. The fallback design archive suppresses speculative deadlines, stock counts, prices, allocation and dispatch promises. |

## 7. Global shopping surfaces

A centered brand lockup on wide screens, directional active marks, compact search, sticky collection controls, product panels, mobile directory, checkout and footer share the new system. Service copy points to the relevant product, size, order and delivery information. Feedback, skeleton and form styles carry through account, checkout and cart surfaces. The loader sweeps the original mark only while work is pending.

## 8. Motion

Press, UI, panel, editorial and campaign tokens are 140, 220, 300, 480 and 720 ms respectively. The cover's existing five-second clock pauses when appropriate, including hidden tabs and reduced motion. Pointer depth and attraction move visual layers. Native scrolling remains in charge. A visibility observer controls the statement and the runway suspends offscreen. The product title uses its actual column width. The headline enters once to keep it readable during image changes.

## 9. Lookbook and bag

The pointer keeps its original grab point. Animation frames apply bounded tilt, damping and nearby attraction without changing the actual bag hit area. The folded blue bag opens its fuchsia mouth and raises its handles. The drop animation only clears the preview. A missing variant opens the selector. The cart state alone drives the indicator. Tap, keyboard, cancellation and invalid-drop paths are covered below.

## 10. Buttons and confirmation

The primary CTA fills directionally and its label follows the pointer within a fixed target. Outlined secondary actions, circular tools, tabs, quick sizes, busy states and high-contrast outlines use the same timing. A multi-colour quick add enters the selector. The cart drawer provides confirmation after selection. A personalized registration notice follows the existing confirmed outcome. Pending verification remains separate. The online payment seal depends on the existing verified result. COD, failed, cancelled, verifying and pending messages are distinct. The order reference, summary, tracking link and continue-shopping route remain available.

## 11. Before and after

| View | Phase 7 | Phase 8 |
| --- | --- | --- |
| Campaign · desktop | [Before](docs/phase8/before-home.jpg) | [After](docs/phase8/after-home.jpg) |
| Campaign · mobile | [Before](docs/phase8/before-mobile.jpg) | [After](docs/phase8/after-mobile.jpg) |
| TRY THE LOOK | [Before](docs/phase8/before-runway.jpg) | [After](docs/phase8/after-runway.jpg) |
| Winterwear & Live Drops | [Before](docs/phase8/before-winter.jpg) | [After](docs/phase8/after-winter.jpg) |
| Sequential Release Windows | [Before](docs/phase8/before-releases.jpg) | [After](docs/phase8/after-releases.jpg) |
| Runway inspector | [Before](docs/phase8/before-detail.jpg) | [After](docs/phase8/after-detail.jpg) |
| Mobile shopping sheet | [Before](docs/phase8/before-sheet.jpg) | [After](docs/phase8/after-sheet.jpg) |
| Garment in flight | [Before](docs/phase8/before-drag.jpg) | [After](docs/phase8/after-drag.jpg) |
| Inside the active bag target | [Before](docs/phase8/before-drop.jpg) | [After](docs/phase8/after-drop.jpg) |
| Product detail | [Before](docs/phase8/before-product.jpg) | [After](docs/phase8/after-product.jpg) |
| Collection | [Before](docs/phase8/before-collection.jpg) | [After](docs/phase8/after-collection.jpg) |
| Guest cart | [Before](docs/phase8/before-cart.jpg) | [After](docs/phase8/after-cart.jpg) |
| Mobile navigation | [Before](docs/phase8/before-menu.jpg) | [After](docs/phase8/after-menu.jpg) |
| Isolated registration notice | [Before](docs/phase8/before-register.jpg) | [After](docs/phase8/after-register.jpg) |
| Isolated payment receipt | [Before](docs/phase8/before-payment.jpg) | [After](docs/phase8/after-payment.jpg) |

The baseline used the local seeded catalog. The final review had no API listener and used the built-in contract catalog, so product and collection content differs. The images compare layouts. Desktop captures are 1440 px wide. Phase 8 winter and release captures are taller to include controls. Mobile is 390 × 844. Registration and payment are isolated 680 × 570 component fixtures with a synthetic name and order reference. The host supplies sample order text and actions. No success override was added to the application.

## 12. Screen recordings

| Chrome capture | Duration |
| --- | --- |
| [Opening and slide crossfade](docs/phase8/motion/hero.webm) | 7.075 s |
| [Editorial statement](docs/phase8/motion/editorial.webm) | 2.876 s |
| [Runway inspection](docs/phase8/motion/lookbook.webm) | 2.978 s |
| [Drag, bag and size prompt](docs/phase8/motion/bag.webm) | 16.117 s |
| [Product alternate view](docs/phase8/motion/product.webm) | 3.476 s |
| [Campaign actions](docs/phase8/motion/buttons.webm) | 3.508 s |
| [Mobile menu](docs/phase8/motion/navigation.webm) | 2.740 s |
| [Account fixture](docs/phase8/motion/account.webm) | 2.240 s |
| [Payment fixture](docs/phase8/motion/payment.webm) | 2.198 s |
| [Full homepage scroll](docs/phase8/motion/scroll.webm) | 20.942 s |

The clips are silent WebM recordings from the local preview and the two isolated confirmation fixtures. Chrome captured rendered frames through the DevTools Protocol. I decoded all ten files and reviewed eight timestamped samples per recording. Capture timing depends on host load. These are interaction records, unsuitable for a frame-rate benchmark. The desktop capture emulated eight logical cores to exercise the more capable rendering path. The product clip shows the fixture's front and detail illustrations. The rapid scroll can show a genuine loading indicator as the deferred runway starts. The dedicated Lookbook and bag clips show the loaded scene.

The first recordings caught camera framing problems caused by the capture script scrolling to a slide button. The final campaign capture stays at scroll position zero. Reviewing the motion also led to a stable headline across slide changes and a thinner footer strip. A separate check measured the overlaid image opacities at 0 and 1 after the product transition.

## 13. Responsive and accessibility review

Tested with local headless Chrome on Windows. Widths in CSS pixels were 320, 360, 375, 390, 393, 412, 414, 430, 480, 600, 768, 820, 1024, 1280, 1440 and 1920. The runs included 320 × 568, 375 × 667, 390 × 844, 768 × 1024, landscape 820 × 390 and a 360 × 420 keyboard proxy with 125% root type.

The final geometry sweep covered 20 routes at each width, giving 320 combinations. It checked the homepage, men's landing, Lookbook, six collection routes, men's archive, two product pages, login, registration, password recovery, Customer admin-access link, checkout, payment return, policies and an unknown route. No document overflow, measured button clipping or pairwise collision flags remained under the sweep's rules. The sweep excludes intentionally scrollable rails, hidden faces, transformed stages, nested links and navigation from general collision comparisons. Those need separate interaction checks. It cannot prove every possible string, translation or system setting fits.

- The fixed sort and filter bar could obscure add or reset controls. It now takes space above results and sticks below the header. Mobile sheets and the directory unlock scrolling on desktop resize.
- The mobile directory has 17 readable navigation links. Focus entered the dialog, Escape dismissed it and search focused its input. Keyboard and touch can use product controls without hover. The desktop quick size tray passed center-point hit testing after both focus and hover at 768, 1024 and 1440 px.
- The two campaign CTAs stayed separate and cleared the dock by 62 px at 320 × 568. The logo and adjacent navigation were checked independently. A long product word stayed intact across ten widths from 320 through 1920 after the headline fix.
- Motion preference, tab focus, non-drag alternatives, feedback roles, safe-area padding and large touch controls were reviewed. Deep Blue on Ice Blue is approximately 7.7 to 1. White on Fuchsia is approximately 4.9 to 1. Small directory labels use dark ink. Some dense controls remain below 44 px. With a 34 px emulated bottom inset, Chrome measured 34 px dock padding, 189 px CTA clearance, zero horizontal overflow and a reachable bag center at 390 × 844. Emulation cannot reproduce every physical inset or software keyboard.

## 14. Performance

Two post-review production loads used Chrome DevTools at 390 × 844 with touch, fourfold CPU slowdown, 100 ms latency and 200,000 / 90,000 bytes per second down / up. Each used a fresh browser context, a localhost-only request policy and the same slide-two interaction after a nine-second observation window. The comparison uses the same local procedure on Phase 7. The earlier Phase 7 report's separate result was 4.66 s. The API was reachable for the earlier baseline and offline for the final captures, which limits attribution.

| Metric | Phase 7 matched run | Phase 8 final runs |
| --- | ---: | ---: |
| LCP | 3,556 ms | 2,540 / 2,540 ms |
| Layout shift sum excluding recent input | 0 | 0 / 0 |
| Longest sampled interaction event | 104 ms | 288 / 112 ms |
| Entry JS, raw / gzip bytes | 583,549 / 153,273 | 592,984 / 157,036 |
| Entry CSS, raw / gzip bytes | 80,473 / 16,020 | 118,105 / 23,476 |
| Total JS bytes across chunks | 1,574,003 | 1,584,101 |

The opening mobile WebP was the LCP element. Measured LCP fell by 1,016 ms, about 29%, and remained 40 ms above target. Interaction results varied across runs. One exceeded 200 ms. The event sample is a diagnostic proxy. There is no field INP or field Core Web Vitals claim. Earlier revision readings were 2,596 ms and 2,832 ms. Vite still warns about entry JS and the deferred Three.js chunk (615,473 raw bytes). The prior split points, offscreen suspension, low-capability path and capped pixel ratio remain in place.

## 15. Automated checks

- Customer TypeScript no-emit and project build passed. Vite 6.4.6 built 1,696 modules. No installation or lockfile change.
- Node's test runner with the existing local TypeScript loader, single concurrency and external fetch disabled passed 68 of 68. All 60 existing tests passed unmodified. Eight additions check bounded drag tilt, archive honesty, live schedule presentation, winter previews, paid-state gating, campaign navigation, responsive cover assets and category safety.
- Earlier runs identified protected Lookbook wording and the existing textile heading. Both were restored. The tests were left intact.
- The implementation diff was reviewed for scope, Git whitespace, key and token signatures, credential-bearing URLs, unexpected files and media metadata. Review screenshots and clips contain guest or synthetic content only.

## 16. Functional evidence

| Scenario | Observed |
| --- | --- |
| Homepage | DOM order matched the four required headings. All five local images decoded. Manual selection, automatic advancement, hover pause, touch swipe and the collection, men's archive, sale and Lookbook destinations worked. |
| Desktop Lookbook | Invalid release and Escape each left zero items and cleared the ghost. A valid release activated the bag and opened one size prompt. Count remained zero until selection, then became one. |
| Touch Lookbook | Tap-to-add prompted for size at zero and reached one after selection. A cancelled touch drag kept one. A completed drag reached two. Each run used a fresh guest context. |
| Cart and quick view | Keyboard quantity went 1 → 2 → 1 → 0. Choosing a variant in the quick view produced one guest item. Search focus, wishlist toggle, dialog focus, sorting and filtering were exercised. |
| Product and releases | SPEC → FRONT, product 3D BACK → FRONT, numbered release selection and next-window actions worked. No active production release or reservation was created. |
| Identity | Registration validation and the welcome fixture were exercised. Nine signed-out account destinations redirected to login. Session creation was not attempted. |
| Payment | Only the confirmed online fixture produced the animated check. Pending, verifying, failed, cancelled and COD each produced zero. A success-looking return URL produced zero checks. No gateway or courier request was made. |

## 17. Changed files

All paths below are relative to `apps/customer/`. The screenshot and recording tables above enumerate the 31 JPEGs and ten WebMs. Five new encodings are under `public/images/runway/` for look 01, 03, 05 and 06 as described above.

- `VIDEYA_PHASE_8_CREATIVE_EXPERIENCE_REPORT.md`
- `docs/phase8/REFERENCE_VIDEO_ANALYSIS.md`
- `index.html`
- `src/components/catalog/MobileFilterDrawer.tsx`
- `src/components/catalog/ProductCard.tsx`
- `src/components/catalog/ProductQuickViewModal.tsx`
- `src/components/checkout/OrderFeedback.tsx`
- `src/components/common/CloudinaryImage.tsx`
- `src/components/common/Feedback.tsx`
- `src/components/common/GarmentStudy.tsx`
- `src/components/home/CategoryGridBand.tsx`
- `src/components/home/DealsPedestalStrip.tsx`
- `src/components/home/FlipWindowDeck.tsx`
- `src/components/home/HeroBannerBand.tsx`
- `src/components/home/RunwayPrelude.tsx`
- `src/components/home/ValueStripBand.tsx`
- `src/components/layout/Footer.tsx`
- `src/components/layout/Navbar.tsx`
- `src/components/layout/SecondaryNavigationMenu.tsx`
- `src/components/lookbook/FloatingShoppingBag.tsx`
- `src/components/lookbook/InThisLookPanel.tsx`
- `src/components/lookbook/LookbookScene.ts`
- `src/components/lookbook/LookbookStudio.tsx`
- `src/components/lookbook/LookbookThreeCanvas.tsx`
- `src/components/lookbook/bagGesture.ts`
- `src/main.tsx`
- `src/pages/AuthPage.tsx`
- `src/pages/CheckoutPage.tsx`
- `src/pages/CollectionPage.tsx`
- `src/pages/HomePage.tsx`
- `src/pages/ProductDetailPage.tsx`
- `src/styles/campaign.css`
- `src/styles/editions.css`
- `src/styles/flagship.css`
- `src/styles/motion.css`
- `src/styles/runway.css`
- `src/styles/tokens.css`
- `tests/creativeExperience.test.tsx`

## 18. Limits and integration notes

- The final direct checks found no listeners at localhost ports 5000, 5174 or 54321. Only the Customer preview was started. No service, database, container, provider setting or other worktree was changed. No preview-mode switch was enabled.
- Guest interactions use the existing local cart and built-in contract catalog. Live authenticated cart persistence, active deal matching, provider media, confirmed signup, payments, shipping, dispatch and notification delivery require a separate authorized integration run. Earlier Phase 9 work in another worktree is outside these results.
- Chrome emulation only. No physical phone, stylus hardware, Safari, Firefox, assistive-technology user session or production traffic was tested. A real garment macro and matched photographic product pairs remain desirable.
- Remote `testing` had advanced to `b7239d1` at inspection. This feature retains the explicitly selected Phase 7 base. Integration must reconcile newer Customer cart changes before acceptance. No rebase, merge or deployment was performed.

## 19. Git provenance

| Reference | Commit |
| --- | --- |
| Preserved Phase 7 implementation | `6e0e52b035549c06d8e2a7f8f2125e7c87b59d8f` |
| Phase 7 report and Phase 8 parent | `7c8a8a260aee8eda81abb34243d677c896f2604c` |
| Reviewed Phase 8 implementation and media | `ffb4daeb46a0846cb5018d8d0edde5246383cea5` |

The dedicated branch is `feature/fe-phase-8-creative-experience`. The session handover records the final publication check for this branch. Verify it independently with `git ls-remote origin refs/heads/feature/fe-phase-8-creative-experience`. The report is a separate documentation commit. Its exact ID is available through `git log -1 --format=%H -- apps/customer/VIDEYA_PHASE_8_CREATIVE_EXPERIENCE_REPORT.md` from the repository root and is recorded in the persistent session handover.

## 20. Local preview

Open [the Customer preview](http://localhost:5173/). To reproduce with the installed dependencies when the port is free, run the following in PowerShell from the repository root.

```powershell
Set-Location -LiteralPath apps/customer
npm run build
npm run preview -- --host localhost --port 5173 --strictPort
```

The production preview is local. Registration and payment evidence are the isolated captures above. There is no fixture switch or alternate payment route in the live app.
