# VIDEYA · AFTER DARK media readiness

**Frontend preparation complete. Merchandise release blocked.** Branch `feature/fe-stylish-3d-winterwear`, starting at `c15775fbbe4b728015d4c638a0b1d8ce14e1cd76`. Reviewed both preceding verification reports. The commit containing this file records the result. No testing merge, deployment, changes outside Customer or provider configuration.

## Implemented

- Preserved the five local stills, preloaded opening WebP, responsive picture sources, published desktop/mobile banner URLs, pause logic and white runway. The measured opening source is 1344 × 756, correcting the previous report. Failed picture alternatives retry the original. A failed original leaves the atmospheric background and working actions.
- A reviewed local HeroSlide can supply film.wide and optionally film.portrait, each with WebM, MP4 or both. No API field was added. The current slide's picture remains underneath. The video mounts only for the active configured campaign after the still settles and the carousel can run. It starts muted and inline via play(), pauses with the carousel and visibility, unmounts on slide change or reduced motion and yields to the still on media failure. There are no attached campaign videos.
- Gallery selection prioritizes a usable is_primary entry, preserves remaining order and removes duplicate and blank references. It also accepts explicit assets3d front, back and gallery slots. Additional side and detail shots belong in the ordered gallery with accurate alt text. Quick View retains its portal and exposes the entire thumbnail set. PDP fit video errors return to the gallery with a status message. Existing 360 behavior remains.
- Cloudinary public IDs can request responsive widths of 320–1200 pixels on cards and gallery images. Direct, signed, local and placeholder references bypass the new transformation list. No new dependency or source photo edits. Approved source derivatives were not made because no approval evidence was supplied. Used the existing optimized stills.
- Offline placeholders are visibly labeled. The legacy blazer front is a preview. Multi-color PDP and Quick View describe shared imagery. ProductImage contains no authoritative variant association. Color controls still select the purchase variant without asserting the photo depicts its color. The shirt tile uses the runway shirt, and the trousers tile uses an existing cargo study only for category discovery. The combined accessories tile depicts an accessory only.

## Missing assets

[Inventory and replacement priorities](PHASE_8_2_MEDIA_ASSET_INVENTORY.md) · [Production and shot plan](PHASE_8_2_PHOTOGRAPHY_SHOT_LIST.md)

83 images and one contact sheet inspected. Zero approved product sets and zero approved campaign masters established. All 16 development sets need reconciliation with actual stock. Missing approved color-specific angles, texture detail, fit footage, matched models, six coordinated collection shoots including footwear, release assets, wide and portrait campaign originals and original film. File presence and successful decoding establish technical availability only.

## Blocked and handover

The catalog service already supports local fallback products, deals and windows. Preview behavior and backend selection were left intact. Visual labels cannot guarantee production provenance. Dev should verify failure-mode handling, publication controls and that real gallery data and rights reach the storefront. Sadar should verify SKU, color and media ownership records, variant links and release status before publication. A verified image-to-color mapping is needed before selective gallery filtering. No inference from names, partial IDs or hex values. Keep deployment gated until these checks and approvals are complete.

## Verification

Chrome 159.0.8154.59, local Vite production preview with external requests blocked. Real API access was excluded. Browser checks used guest fixtures. This is browser emulation, not physical hardware QA.

- PASS · Five manual campaign decodes, six collection image loads, deferred second card image, gallery alternate, secondary color selection, Quick View open and Escape, broken primary URL fallback and one mobile touch add to the guest bag.
- PASS · Home, Quick View and PDP checked for horizontal overflow and selected control edges at 320, 360, 375, 390, 414, 430, 768, 844 landscape, 1024, 1440 and 1920 px. Dialog containment checked separately.
- PASS · Browser-only injection into the development module with a longer slide clock used the prior QA walkthrough as a WebM decoder fixture. No fixture is attached to the delivered campaigns. The portrait source played muted and inline. Pause, resume, scroll out, re-entry, failed next-slide MP4 fallback and reduced motion were observed. A first generated clip could not decode and was discarded. The unmodified production page mounted zero campaign videos.
- NOT TESTED · Physical devices, other engines, full accessibility certification, actual MP4 playback, document tab backgrounding, live CDN resizing, real color-specific media, fit-video error in a live product and production 360 files. Authenticated cart, checkout, provider and database journeys were outside this isolated run.
- PASS · White runway inspect and size selection. An initial pointer attempt hit the thumbnail link and did not initiate a drag. Retested on the actual grip. Invalid drop kept the guest count at zero and a valid drop raised it to one.
- PASS · Customer typecheck and production build. Existing large chunk warning remains. All 75 baseline tests passed and all 79 post-change tests passed, including four gallery and campaign checks. No skips. Corrected the low-contrast PDP shared-media note after visual review and rebuilt the CSS. This last CSS-only change was checked in Chrome separately.
- The baseline command output was interrupted. The completed baseline build has the same JS and CSS asset hashes as the preceding Phase 8.1 report. The baseline regression suite and mobile timing were rerun.

From apps/customer use `npm run typecheck`, `npm run build` and `npm run dev -- --host 127.0.0.1 --port 5196 --strictPort`. The comparison used separate Vite output directories under dist. From the workspace root use the local harness `node --import ./tmp/videya/loader.mjs --test --test-concurrency=2 "apps/customer/tests/*.test.tsx"`.

## Evidence and changed files

All paths relative to apps/customer.

- `src/components/catalog/ProductCard.tsx`
- `src/components/catalog/ProductQuickViewModal.tsx`
- `src/components/common/CloudinaryImage.tsx`
- `src/components/home/HeroBannerBand.tsx`
- `src/components/home/CampaignFilm.tsx`
- `src/lib/cloudinary.ts`
- `src/lib/galleryMedia.ts`
- `src/pages/ProductDetailPage.tsx`
- `src/styles/after-dark.css`
- `tests/mediaReadiness.test.tsx`
- `PHASE_8_2_MEDIA_ASSET_INVENTORY.md`
- `PHASE_8_2_PHOTOGRAPHY_SHOT_LIST.md`
- `PHASE_8_2_MEDIA_READINESS_REPORT.md`

| Screenshots | Desktop | Mobile |
|---|---|---|
| hero | [1440](docs/phase8-2/hero1440.jpg) | [390](docs/phase8-2/hero390.jpg) |
| quick | [1440](docs/phase8-2/quick1440.jpg) | [390](docs/phase8-2/quick390.jpg) |
| pdp | [1440](docs/phase8-2/pdp1440.jpg) | [390](docs/phase8-2/pdp390.jpg) |

[Collection tiles](docs/phase8-2/tiles.jpg) · [Runway drag](docs/phase8-2/drag.jpg) · [Forced image failure](docs/phase8-2/broken.jpg)

## Performance

Loopback Vite builds, mobile Chrome touch emulation 390 × 844, DPR 1, fresh contexts, 2× CPU slowdown, latency 80 ms, download 500000 B/s, upload 125000 B/s. Buffered PerformanceObservers sampled LCP and unexpected shifts through seven seconds after the first visible heading. No field or INP measurement.

The first separate samples were 2596, 1908, 1788 ms before and 3756, 2980, 3288 ms after. Median 1.908 s versus 3.288 s. CLS zero. The second set exceeded 2.5 s. The repeat below alternated the original and corrected builds within the same Chrome process to check host variability.

| Metric | Phase 8.1 | Phase 8.2 |
|---|---:|---:|
| Entry JS gzip | 157.11 kB | 158.01 kB |
| CSS gzip | 19.31 kB | 19.47 kB |
| Paired LCP samples, ms | 3644, 2900, 2980 | 2236, 2364, 2140 |
| Median | 2.980 s | 2.236 s |
| Observed CLS | 0 | 0 |

The final median met the target in this repeat. The large differences across runs prevent attributing a speedup to the implementation or promising a consistent pass.
