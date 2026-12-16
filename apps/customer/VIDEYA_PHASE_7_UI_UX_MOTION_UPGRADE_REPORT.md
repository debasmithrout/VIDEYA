# VIDEYA Phase 7 • Customer storefront, interaction and motion

16 December 2026 · [Local Customer preview](http://localhost:5173/) · [Frontend pull request summary](docs/phase7/PULL_REQUEST.md)

## 1. Executive summary

The four homepage sections keep their order, existing products, routes and brand assets. Customers can use mouse, touch or keyboard to select a Lookbook item, choose the required variant and see the guest cart count update. The Customer build and all 60 Customer tests passed. Moving work to the pages that need it reduced initial JavaScript by about 62%. The final throttled HTTP sample recorded 4.66 s LCP, above the 2.5 s goal.

Chrome evidence covers public pages, guest shopping and signed-out route protection. Payment and registration confirmations were exercised in isolated tests. Live payment, shipping, account creation and authenticated checkout remain open.

## 2. Baseline

The initial campaign used a heavy colour wash and competing pill controls. The small-screen crop left little room for copy and navigation. The runway used a plain drop target and a drag preview that made it difficult to see exactly where the item was grabbed. Pointer movement triggered React updates. Busy states, focus indicators and overlays varied between routes. The entry script included expensive 3D and route code before it was needed.

## 3. Design and motion decisions

Retain the existing logo, photographic assets, white showroom, product data, typography families and V1 behaviour. Use near-black, white and electric blue with the existing variable names for compatibility. Shared CSS timings cover press (140 ms), smaller changes (220 ms), sheets (300 ms), editorial entrances (480 ms), stagger (65 ms) and campaign fades (720 ms). A settling curve handles brief feedback. CSS transitions, the browser animation API, React and existing Three.js cover the interaction without a new dependency.

## 4. Homepage

| Position | Existing section | Changes |
| --- | --- | --- |
| 1 | The State of Being Ready. | Responsive crop, WebP sources with JPEG fallback, staggered copy, crossfade, timed slide rail, previous campaign destinations, swipe detection and manual pause. Hover, keyboard focus, hidden tabs, offscreen placement and reduced motion stop rotation. |
| 2 | TRY THE LOOK. | Original runway with pins and one active product panel per breakpoint. Load the scene near the viewport and suspend rendering outside it. |
| 3 | Winterwear & Live Drops | Measured image movement on fine pointers, reversible specification cards, visible controls and keyboard focus on the active face. |
| 4 | Sequential Release Windows | Slide position indicator, clearer selected release and tabular countdown only for an explicit, future time with timezone. Use the existing phase, launch, end and preorder fields. |

The rail indicates **release position**. The current drop response has no authoritative remaining-slot count or dispatch date. No substitute inventory, deadline or dispatch promise was added. No extra discount logic was introduced. The existing fallback catalog is still possible when the local API is unavailable.

## 5. Lookbook

The grab point determines the transform origin of an inert, elevated copy. The gesture reads geometry on lift, scroll and release and batches updates with requestAnimationFrame. Mouse movement needs a threshold. Touch requires a short hold with a dedicated grip and leaves ordinary card scrolling available. Pointer cancellation, Escape, blur, viewport changes and teardown release listeners. Pen shares the pointer path and remains untested on hardware.

## 6. Shopping bag

The lightweight paper bag combines an SVG silhouette and handles with the existing ivory logo. Close approaches attract the preview slightly. A highlighted target indicates a valid release. Invalid drops return to origin, while valid drops shrink toward the bag. Reduced motion skips the flight. Completion callbacks only remove the preview. A single release triggers variant selection or one add. Unavailable sizes, invalid colours and exhausted stock remain gated. Tap and keyboard use the same selection path.

The badge reads the storefront cart count. Guest shopping uses the existing local cart and opens its drawer on add. This does not establish authenticated cart synchronization or server-side retry behaviour. The existing error path is retained. A failed authenticated write was not triggered.

## 7. Buttons and controls

Shared rules cover primary, secondary, outline and icon controls, navigation, search, product selectors, forms and dialogs. Hover only enhances actions that have a visible alternative. Pressed scale, arrow movement, focus outlines, disabled and busy feedback share the same tokens. Product actions wrap, titles have constrained lines and key CTAs have a 44 px minimum height. Compact selectors and some icon controls use 36–40 px targets.

## 8. Loading and confirmations

- The initial mark gives way to React immediately. Lazy routes, the viewer, product requests and checkout use inline status messages. Collection skeletons announce loading. Form state, quantities, validation, account and address feedback use targeted announcements.
- Registration waits for the existing response. Required verification suppresses the personalized welcome. The login and registration session flow stays in the existing authentication layer.
- Immediate confirmation uses the backend order response. On payment verification the expected order ID must match, the status must be paid and the verification flag must be true. Incomplete responses remain pending or show an error. Verification, cancellation, failure and COD have distinct text. URL and SDK state alone cannot produce the paid checkmark.
- The existing order details, retry, orders and shopping navigation are retained. The isolated tests render the state variants without enabling a live success switch.

## 9. Responsive findings

| Finding | Adjustment and check |
| --- | --- |
| Logo and search collided at 320 px | Flexible logo, compact bag spacing and tablet navigation gap. Measured logo clearance at 320 and 360 px was 8 px. |
| Short viewports put the lower edge of hero actions behind the dock | Reduce the campaign top spacing on screens up to 480 × 650. Recheck the actual 320 × 568 viewport. |
| Long product names, card controls and cart actions competed for width | Wrap actions, allow flex children to shrink, constrain titles and preserve access to the available sizes. |
| Wrapped Terms and Privacy links at 360 px | Keep individual labels together. Recheck enlarged text and a reduced-height viewport. |
| Sheets and navigation could compete with the keyboard | Dynamic viewport limits, scrollable sheets, safe-area padding and dock suppression while a main input has focus. |
| Hotspot labels extended beyond small stage bounds | Bound the label on larger screens and retain numbered pins on mobile. |

## 10. Changed files

All paths below are relative to `apps/customer/`. The report, [PR summary](docs/phase7/PULL_REQUEST.md) and 19 JPEGs accompany these files.

```text
index.html
public/images/hero-sale-campaign.webp
public/images/hero-campaign-transit.webp
public/images/hero-campaign-streetwear.webp
src/App.tsx
src/components/catalog/MobileFilterDrawer.tsx
src/components/catalog/ProductCard.tsx
src/components/checkout/OrderFeedback.tsx
src/components/common/Feedback.tsx
src/components/home/DealsPedestalStrip.tsx
src/components/home/FlipWindowDeck.tsx
src/components/home/HeroBannerBand.tsx
src/components/home/ReleaseClock.tsx
src/components/layout/MobileBottomNav.tsx
src/components/layout/Navbar.tsx
src/components/layout/StorefrontDrawers.tsx
src/components/lookbook/FloatingShoppingBag.tsx
src/components/lookbook/InThisLookPanel.tsx
src/components/lookbook/LookbookScene.ts
src/components/lookbook/LookbookStudio.tsx
src/components/lookbook/LookbookThreeCanvas.tsx
src/components/lookbook/bagGesture.ts
src/components/lookbook/lookbookBagUtils.ts
src/lib/useDialogFocus.ts
src/main.tsx
src/pages/AuthPage.tsx
src/pages/CheckoutPage.tsx
src/pages/CollectionPage.tsx
src/pages/ProductDetailPage.tsx
src/services/catalogService.ts
src/styles/motion.css
src/styles/tokens.css
src/types/catalog.ts
tests/storefrontMotion.test.tsx
```

## 11. Rendered evidence

| Viewport | Campaign before | Campaign after | Runway before | Runway after |
| --- | --- | --- | --- | --- |
| 1440 px | [Before](docs/phase7/before1440.jpg) | [After](docs/phase7/after1440.jpg) | [Before](docs/phase7/before-look1440.jpg) | [After](docs/phase7/after-look1440.jpg) |
| 820 px | [Before](docs/phase7/before820.jpg) | [After](docs/phase7/after820.jpg) | [Before](docs/phase7/before-look820.jpg) | [After](docs/phase7/after-look820.jpg) |
| 390 px | [Before](docs/phase7/before390.jpg) | [After](docs/phase7/after390.jpg) | [Before](docs/phase7/before-look390.jpg) | [After](docs/phase7/after-look390.jpg) |
| 320 px | [Before](docs/phase7/before320.jpg) | [After](docs/phase7/after320.jpg) | [Before](docs/phase7/before-look320.jpg) | [After](docs/phase7/after-look320.jpg) |

[Desktop inspection](docs/phase7/detail.jpg) · [Valid drop zone](docs/phase7/drop.jpg) · [Mobile item sheet](docs/phase7/sheet.jpg)

Desktop was 1440 × 900, tablet 820 × 1080 and the mobile comparison 390 × 844. The 320 px hero baseline used 640 px height and the final stress check used 568 px. The earlier 390 px runway frame caught the stage loading. These are visual examples, not timed comparisons.

## 12. Automated verification

| Check | Result |
| --- | --- |
| Customer TypeScript | Passed with tsc --noEmit and project build |
| Production build | Passed with Vite 6.4.6, 1,690 modules. Chunk size warning remains. |
| Node test suite | 60 passed, 0 failed, 0 skipped. Includes the original 54 regressions. |
| Focused additions | Order ID and verification gate, payment/COD rendering, registration verification gate, safe deadlines, variant stock isolation and initial hero request ordering |
| Change review | Customer file scope, complete text diff, new files, JPEG signatures, credential patterns and Git whitespace checks |

Node 24.16.0 ran the existing TypeScript loader from the repository root, serially, with unmocked fetch disabled for deterministic catalog fixtures. Initial execution exposed a working-directory assumption, an exact preorder label expectation and a live catalog mismatch. Retained the expected label and reran from the root with network isolation. The original test files were unchanged. The server rendering harness emits React layout-effect warnings. The final run includes the campaign delivery optimization.

## 13. Browser and viewport results

Used installed headless Chrome on Windows through Playwright Core with isolated guest contexts. Browser traffic allowed read requests to localhost only. Tests used these widths in CSS pixels.

`320 360 375 390 393 412 414 430 480 600 768 820 1024 1280 1440 1920`

The public route sweep included home, men, Lookbook, all products, six collection routes, both locally seeded product URLs, login, registration, forgot password, Admin access entry on Customer, checkout, payment return, policies and a missing page. The geometry sweep used portrait, 820 × 390 landscape and desktop sizes. It flagged overlays on product images as potential overlaps. Wishlist and quick view are intentional separate controls and were exercised. Short focus checks used 360 × 420 as a keyboard proxy. Tested widths represent common iOS and Android sizes. No physical phone, iOS Safari, Firefox, native keyboard or manufacturer-specific result is implied.

| Exercise | Observed outcome |
| --- | --- |
| Homepage and promotions | After content settled, section identities appeared in the four required positions. Manual slide 2 selected, automatic rotation changed the image and hover paused it. All four links reached the expected all-products, men's archive, deals and Lookbook routes. |
| Final responsive check | All 16 homepage widths had zero document overflow and separate hero buttons. At 320 × 568 the bottom edge of the actions cleared the dock by 31.8 px. Header clearance at 1024 px measured 16 px. |
| Desktop mouse, normal motion | Preview appeared and was removed after release. Off-target and Escape both left zero units. A highlighted drop opened one size prompt and left zero units until selection. Selecting one enabled size produced exactly one unit and badge 1. |
| Mobile touch, reduced motion | Tap opened size selection at zero. Choosing a size produced one unit. A cancelled touch drag left one unit. A completed touch drop brought the total to two. One product panel was mounted. |
| Keyboard and cart | Enter opened size selection and added one unit. Increment, decrement and removal produced 2, 1 and 0. Bag opened and Escape dismissed the drawer. |
| Other storefront controls | Winter SPEC and FRONT worked. Next release changed the inspector. Wishlist toggled, quick view opened, filter and sort held initial focus and closed on Escape, and search focused its input. The seeded tee viewer accepted BACK and FRONT. |
| Auth and payment safety | Signed-out account routes redirected to login. Registration validation showed an alert. At 125% text the terms links stayed separate. Success-like payment return query values alone produced zero paid checkmarks. |

The first post-resume check found the three app processes unavailable. During that interruption the seeded product viewer could not load. After starting the existing local builds, the tee endpoint returned 200 and the gallery check passed. Search returned one item for `tee` and zero for `merino`, consistent with the seeded catalog.

## 14. Performance comparison

Production bundle bytes from the saved baseline and the final Vite output. Gzip sizes use Node zlib.

| Resource | Before | After |
| --- | ---: | ---: |
| Entry JS | 1,531,341 | 583,549 |
| Entry JS gzip | 381,781 | 153,273 |
| CSS | 69,584 | 80,473 |
| CSS gzip | 12,639 | 16,020 |
| JS across all chunks | 1,563,880 | 1,574,003 |

Entry JS decreased 61.9% raw and 59.9% compressed. Total JS increased about 0.6%. The deferred Three.js module is 615,473 bytes, 155,071 gzip. The entry and Three.js chunks still exceed the 500 kB warning threshold. The garment viewer, runway scene and heavier routes load on demand.

Chrome emulated 390 × 844 with touch, 4× CPU slowdown, 100 ms latency, 200,000 bytes/s down and 90,000 bytes/s up. A PerformanceObserver recorded paint, shifts without recent input and event durations with interaction IDs around a campaign tap.

| Sample | LCP | Sum of observed shifts | Longest sampled interaction event |
| --- | ---: | ---: | ---: |
| Baseline, local file fulfillment | 3,652 ms | 0 | 112 ms |
| After route splitting, local file fulfillment | 1,248 ms | 0 | 104 ms |
| HTTP before WebP and request sequencing | 11,688 ms | 0 | 88 ms |
| HTTP after WebP and request sequencing | 4,660 ms | 0 | 120 ms |

The first three local campaign JPEGs totaled 1,814,209 bytes. Same-dimension WebP alternatives total 203,628 bytes. The first image went from 612,757 to 49,896 bytes. Additional slides wait for the first image to settle unless chosen manually. The original files remain available as fallbacks.

File fulfillment can bypass transfer throttling. These paired samples preceded the final short-screen CSS adjustment. HTTP samples use the local production server before and after optimizing campaign delivery. Single runs vary with machine load and local serving conditions. The final HTTP sample identified the 49,896-byte campaign WebP as the LCP element. LCP still exceeded the 2.5 s goal. The event sample cannot establish field INP. The shift sum is a lab observation. Targets of 2.5 s LCP, 0.1 CLS and 200 ms INP require broader measurement.

## 15. Accessibility

Keyboard and touch alternatives to dragging, visible focus rings, ARIA status and alert feedback, labelled loaders and bag controls were reviewed. Dialog focus moves inside, is constrained on Tab and is returned on teardown where possible. Browser checks exercised keyboard add, initial dialog focus, Escape, reduced-motion interaction and registration validation. Solid electric blue against white computes to 6.86:1 and near-black against white to 18.88:1. Image backgrounds and every individual state still need manual contrast review. No assistive technology certification is claimed.

## 16. Preserved systems

No tracked changes outside Customer. No API method, endpoint, schema, RLS policy, credential, fixture flag, Admin source, backend source, Docker setting, Supabase configuration or SocialPilot change. Customer reads existing drop fields into an optional presentation model. No seed, reset or migration ran.

The local Customer and Admin builds and the compiled Backend HTTP app were started on loopback to repeat verification. Backend background workers were omitted to avoid notification and expiry jobs. Customer, Admin, Backend health, seeded tee and Supabase Auth health all returned HTTP 200. This check covers reachability and selected reads. It does not certify background jobs or database policies.

## 17. Remaining checks

- Cashfree payment, cancellation, refund and webhook lifecycle, Shiprocket fulfilment, Cloudinary upload, MSG91 OTP and Resend delivery require approved test integrations. No live payment, shipment, upload or customer notification was attempted.
- No new account, authenticated write, checkout completion or private account screen was exercised in this phase. Registration and order-success evidence is isolated component and logic coverage only.
- Run cross-engine, screen-reader, pen, physical phone and sustained performance checks before wider release. Review code splitting and image delivery if network measurements exceed the target.
- Previously reported wildcard Supabase port bindings remain separate security work. No security rehearsal or database restart was performed.

## 18. Git history

- Approved branch [feature/fe-phase-7-motion](https://github.com/debasmithrout/VIDEYA/tree/feature/fe-phase-7-motion)
- Base [testing at 364b0e5](https://github.com/debasmithrout/VIDEYA/commit/364b0e5c0726719568f66c73a1e4a5d719564055)
- Customer implementation [6e0e52b](https://github.com/debasmithrout/VIDEYA/commit/6e0e52b035549c06d8e2a7f8f2125e7c87b59d8f) includes code, six additional tests, the review summary, campaign delivery files and 19 screenshots.
- This report follows the implementation in a documentation-only commit. The final branch receipt is also recorded in the local project handover.

## 19. Verified push

The implementation push succeeded. A separate read of `refs/heads/feature/fe-phase-7-motion` on origin returned `6e0e52b035549c06d8e2a7f8f2125e7c87b59d8f`, exactly matching the local implementation commit. The pre-staging scan covered 54 files, including image signatures and metadata checks. No credential signature or whitespace error was found. No PR was opened, no protected branch updated and no deployment requested.

## 20. Local preview

[Open the Customer storefront](http://localhost:5173/) while the local preview is running. The final 320 × 568 touch check confirmed the campaign remained stationary with reduced motion, both primary links cleared the dock and the sale banner scrolled into view and navigated to the deals collection.
