# VIDEYA AFTER DARK · Phase 8.1

## Scope and baseline

The clean Customer branch `feature/fe-stylish-3d-winterwear` matched its remote at `777295671823648779cfac2db9d4c1ea183ad54f`. At audit, testing was `6752ac36dcd3c9ba9fe61c40b78ea93b3325a998`. The feature branch had one unique commit and testing had 25. No pull, merge, rebase or deployment. The implementation commit is the commit adding this report.

The studio cutout looked detached from the blue cover. The collection mixed unrelated clothing, the catalog inferred photographs from fragments of IDs and the light product page broke continuity. The initial Quick View capture also showed the catalog instead of a visible dialog. Inspection at 1440 × 900 located the panel 955 px down because a transformed ancestor contained the fixed overlay.

## Creative review and decisions

The available reference was VID_20261215_212135_818.mp4, without the requested duplicate filename suffix. Local sampled frames informed the following observations. The source recording is excluded from the work.

| Time | Observation | Application |
|---|---|---|
| 00–06 | Close embroidery opens to a backlit figure | Architectural depth, separate foreground type |
| 06–09 | Statement with a single accent and generous space | Two lines between campaign and runway |
| 09–13 | Consistent model views and short captions | Stable media frames, restrained image change |
| 13–16 | Collection rail | Preserve asymmetric navigation and simplify labels |
| 16–19 | Silhouette against contrasting movement | Cool location light against graphite |
| 19–22 | Actions within the product grid | Keep size and inspection controls accessible |
| 22–26 | Portrait beside garment story | Existing textured portrait and short brand copy |
| 26–27 | Service strip and footer | Keep the support and policy paths |

### Presentation

- The first shot uses the existing streetwear WebP with left-side shade, a restrained blue light and an independent foreground. The puffer remains fourth. All five campaigns and their shopping destinations remain. This is a still sequence. There was no suitable original campaign film in the public assets.
- The campaign crossfade lasts 720 ms. A restrained scale up to 1.035, staggered 600 ms headline, 440 ms supporting text and 300 ms actions give the garment priority. Existing pause, visibility and reduced-motion guards remain. The first frame is preloaded. No added fonts, animation packages or audio.
- Retained the existing display sans and technical labels. Reduced repeated metadata, separated the two-line statement from the runway and tightened card titles and pricing. The white runway, renderer, models and bag handling remain intact. Winterwear follows the runway, then sequential windows. The story and footer close the page.
- Collection crops and winter tiles use coordinated editorial images where possible. Cards retain quick shopping and wishlist controls. The stock label uses supplied variant quantities. Local missing photos fall back to existing illustrations identified in alternative text. No new garment images or backend copy.
- PDP and Quick View share a graphite purchase surface with a neutral gallery, explicit selected states, high-contrast size buttons and blue purchase actions. The material disclosure uses native details and only displays supplied data. Quick View now mounts in the document body so page animations cannot put it outside the viewport. Escape and focus restoration were checked.
- Shared cart, authentication, provider, checkout, payment, admin, database and API implementations were untouched. Integration with newer testing changes still needs a separately authorized run.

## Changed files

Paths relative to apps/customer. The evidence table below lists the remaining files.

- `index.html`
- `src/components/catalog/ProductCard.tsx`
- `src/components/catalog/ProductQuickViewModal.tsx`
- `src/components/common/CloudinaryImage.tsx`
- `src/components/home/CategoryGridBand.tsx`
- `src/components/home/HeroBannerBand.tsx`
- `src/components/layout/Footer.tsx`
- `src/lib/cloudinary.ts`
- `src/pages/HomePage.tsx`
- `src/pages/ProductDetailPage.tsx`
- `src/styles/after-dark.css`
- `tests/refinement.test.tsx`
- `PHASE_8_1_CINEMATIC_REFINEMENT_REPORT.md`

## Browser evidence

[Silent walkthrough](docs/phase8-1/walkthrough.webm) · 960 × 600. Chrome screencast sampled during scrolling and shopping, encoded from 237 frames and decode checked. Timing is resampled. It predates the final dialog contrast adjustment. Use the final stills for color review.

| View | Phase 8 | Phase 8.1 |
|---|---|---|
| hero | [Before](docs/phase8-1/before-hero.jpg) | [After](docs/phase8-1/after-hero.jpg) |
| mobile | [Before](docs/phase8-1/before-mobile.jpg) | [After](docs/phase8-1/after-mobile.jpg) |
| editorial | [Before](docs/phase8-1/before-editorial.jpg) | [After](docs/phase8-1/after-editorial.jpg) |
| runway | [Before](docs/phase8-1/before-runway.jpg) | [After](docs/phase8-1/after-runway.jpg) |
| winter | [Before](docs/phase8-1/before-winter.jpg) | [After](docs/phase8-1/after-winter.jpg) |
| releases | [Before](docs/phase8-1/before-releases.jpg) | [After](docs/phase8-1/after-releases.jpg) |
| collections | [Before](docs/phase8-1/before-collections.jpg) | [After](docs/phase8-1/after-collections.jpg) |
| hover | [Before](docs/phase8-1/before-hover.jpg) | [After](docs/phase8-1/after-hover.jpg) |
| quick | [Before](docs/phase8-1/before-quick.jpg) | [After](docs/phase8-1/after-quick.jpg) |
| detail | [Before](docs/phase8-1/before-detail.jpg) | [After](docs/phase8-1/after-detail.jpg) |
| mobile-detail | [Before](docs/phase8-1/before-mobile-detail.jpg) | [After](docs/phase8-1/after-mobile-detail.jpg) |
| mobile-buy | [Before](docs/phase8-1/before-mobile-buy.jpg) | [After](docs/phase8-1/after-mobile-buy.jpg) |
| bag | [Before](docs/phase8-1/before-bag.jpg) | [After](docs/phase8-1/after-bag.jpg) |
| story | [Before](docs/phase8-1/before-story.jpg) | [After](docs/phase8-1/after-story.jpg) |
| footer | [Before](docs/phase8-1/before-footer.jpg) | [After](docs/phase8-1/after-footer.jpg) |

Additional views · [mobile-quick](docs/phase8-1/after-mobile-quick.jpg) · [lineup](docs/phase8-1/after-lineup.jpg) · [inspect](docs/phase8-1/after-inspect.jpg) · [drag](docs/phase8-1/after-drag.jpg) · [drop](docs/phase8-1/after-drop.jpg)

The before Quick View image records the original offscreen behavior. The illustrations visible in the catalog and releases are a media limitation. They are unsuitable for final merchandising.

## Checks and limitations

From apps/customer run `npm run typecheck` and `npm run build`. For evidence the Vite output directories were separated with `-- --outDir dist/base81` and `-- --outDir dist/final81`. From the repository root the available local test harness was `node --import ./tmp/videya/loader.mjs --test --test-concurrency=2 "apps/customer/tests/*.test.tsx"`. The loader is local tooling. To preview, run `npm run dev -- --host 127.0.0.1 --port 5196 --strictPort` in apps/customer. [Local storefront](http://127.0.0.1:5196/) returned HTTP 200.

| Check | Result |
|---|---|
| TypeScript, production build | PASS before and after. Replaced an unsupported Object.hasOwn call during development. Existing large-chunk warning remains. |
| Automated regression | PASS 72/72 before and 75/75 after. Added campaign order, local association and direct front/back URL tests. |
| Chrome desktop and mobile emulation | PASS for sampled horizontal overflow, selected button collisions and title clipping on home, collection, Quick View and PDP. Widths 320, 360, 375, 390, 414, 430, 768, 1024, 1440, 1920 and landscape 844 × 390. Separate dialog position checks after the portal fix covered all 11 profiles. |
| Discovery | PASS for five manual campaign image decodes, reduced motion stopped state, search result for Kuro, Tailoring filter returning two cards, hover, keyboard wishlist toggle, Quick View open and Escape with focus return, PDP size selection and material disclosure. |
| Runway and bag | PASS in guest mode. Inspect, size selection, invalid drag left zero units and valid drop raised the bag count to one. The bag screenshot is the empty state. |
| Login, register, checkout | PASS for guest route rendering only. Account and account/orders redirected to login. |
| Releases and reviews | PASS for local release display and existing automated coverage. Live preorder, dispatch, review submission and order actions BLOCKED. |
| Live services | BLOCKED in the isolated browser run. Non-preview requests were blocked on purpose. No conclusion about backend availability. Signed-in cart persistence, authenticated account and orders, real stock, payment and shipping remain unverified. No transactions attempted. |
| Additional coverage | NOT TESTED on physical devices, other browser engines or screen readers. No claim of exhaustive accessibility or full gesture coverage. |

## Performance

Chrome 159.0.8154.59 headless, loopback production preview, mobile touch 390 × 844 at DPR 1, 2× CPU slowdown, 80 ms latency, 500000 B/s down, 125000 B/s up. Three fresh contexts per sample, observed through seven seconds after the heading appeared. Layout shift totals exclude recent input. Lab results only. Field INP was not measured.

| Metric | Before | Final |
|---|---|---|
| Entry JS raw / gzip, kB | 595.27 / 157.17 | 594.52 / 157.11 |
| CSS raw / gzip, kB | 89.03 / 17.99 | 94.39 / 19.31 |
| LCP samples, ms | 1516, 1648, 1496 | 2040, 1712, 1576 |
| Median LCP | 1.516 s | 1.712 s |
| Observed CLS | 0 each | 0 each |

PASS against the 2.5 s and 0.1 lab thresholds. Median LCP increased by 196 ms. The final largest element was the campaign image. The opening WebP weighs 83,668 bytes. The short sample cannot isolate image cost from local machine variability. A dedicated mobile master is the next optimization opportunity.

## Media audit and replacement brief

All paths below are relative to apps/customer/public/images. The numbers are target delivery sizes in pixels. P1 means resolve before a real catalog launch. P2 improves the art direction. This is a visual audit of bundled assets. A matching filename does not prove ownership, merchandising approval or color fidelity. The project's existing campaign imagery was used for editorial placements only.

| Path | Association | Issue and shot required | Target | Priority |
|---|---|---|---|---|
| hero-campaign-streetwear.{webp,jpg} | Opening, outerwear | Current 1344 × 768 frame has architecture and clear subject separation. Supply a wider master with negative space left and a vertical walking shot for portrait. | 2400 × 1350 and 1080 × 1600 | P2 |
| hero-campaign-transit.{webp,jpg}, hero-sale-campaign.{webp,jpg} | Transit, winter | Existing landscape pairs. Supply coordinated portrait alternates with safe headroom. | 1080 × 1600 | P2 |
| runway/look-05-cutout-{512,848}.webp and look-05-cutout.png | Puffer | Transparent studio portrait retained on slide four. Supply a photographed environment and matching rim light. | 1920 × 1080 | P2 |
| cat-tailoring.jpg | Final campaign, tailoring | 800 × 533 suit study. Supply full-width original tailoring photography. | 2400 × 1350 | P2 |
| hero-campaign-main.jpg, lookbook-01.jpg | Shirt and story | Repeated portrait. Supply a complementary authentic seam or collar detail. | 1440 × 1800 | P2 |
| cat-streetwear.jpg, cat-knitwear.jpg, cat-winterwear.jpg | Shirts, knitwear, outerwear | Mixed flat lays, casual sweatshirt and folded trousers. Prefer a styled shirt, knit close-up and jacket on model respectively. | 1440 × 1800 each | P1 |
| cat-trousers.jpg, cat-accessories.jpg | Trousers and accessories | Jeans and jewelry are generic stand-ins. Confirm actual assortment and commission on-model trouser and accessory studies. | 1600 × 1000 | P1 |
| runway/look-01-cutout-512.webp, runway/look-03-cutout.png, runway/look-05-cutout-512.webp | Winter category edits | Existing studio items. Provide matching knit, hoodie and puffer studies with a consistent background. | 960 × 1200 | P2 |
| drop-01.jpg through drop-05.jpg | Solis, Vesper, Monolith, Kuro and Cobalt windows | Flat lay, suit, mixed knits, trousers and ring do not establish release identity. Supply five exact launch photographs in release order. | 1200 × 1500 each | P1 |
| lookbook-02.jpg through lookbook-06.jpg | Legacy editorial slots | Mixed flat lays, rack and yellow outfit. Reconcile against the six runway looks before reuse. | 1080 × 1600 each | P2 |
| No campaign video in public | Campaign film and garment detail | Original muted licensed master, fabric close-up, medium portrait and architectural wide shot, plus posters. Reference recording and QA videos are not campaign assets. | 1920 × 1080 and 1080 × 1920 | P2 |

### SKU media

Each row covers both paths using the notation prod-NN-{front,alt}.jpg. All are **P1**, requiring **1200 × 1600** neutral studio front and back photos per actual color, with a separate garment detail where appropriate. Current fixture attributes such as GSM, composition, exact colors, prices and inventory are unverified. No inferred care, return or delivery claims were added. The direct URL and CDN paths remain available. The local illustration fallback is not SKU photography.

| Paths | Fixture | Current issue |
|---|---|---|
| prod-01-{front,alt}.jpg | Kuro blazer | Checked blue blazer is illustrative. Different suit and tie for the alternate. Verify colors against SKU. |
| prod-02-{front,alt}.jpg | Monolith trench | Flat lay and headshot |
| prod-03-{front,alt}.jpg | Kinetics trouser | Jeans and seated model in a different outfit |
| prod-04-{front,alt}.jpg | Cobalt overshirt | Clothing rack and yellow look |
| prod-05-{front,alt}.jpg | Solis dress | Tee and portrait |
| prod-06-{front,alt}.jpg | Meridian knit | Seated model and jeans |
| prod-07-{front,alt}.jpg | Apex hoodie | White sweatshirt and jeans |
| prod-08-{front,alt}.jpg | Vector cargo | Trouser shot lacks verification and alternate shows a jacket |
| prod-09-{front,alt}.jpg | Vesper dress | Jeans and portrait |
| prod-10-{front,alt}.jpg | Stratum overcoat | Different black tees |
| prod-11-{front,alt}.jpg | Axis shirt | Headshot and suit |
| prod-12-{front,alt}.jpg | Lumen jacket | Tee and sweatshirt |
| prod-13-{front,alt}.jpg | Atelier derby | Knit and sweatshirt |
| prod-14-{front,alt}.jpg | Transit folio | Ring and shoe |
| prod-15-{front,alt}.jpg | Vortex jacket | Flat lay and trousers |
| prod-16-{front,alt}.jpg | Kuro sweater | Sweatshirt and jeans |
