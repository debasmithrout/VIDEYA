# Customer • Phase 7 storefront and motion

Proposed integration from `feature/fe-phase-7-motion` into `testing`. Base `364b0e5`. Review only.

## What changed

- Retain the campaign, showroom, winter cards and release windows in their existing positions. Keep promotional links, pricing and the original wordmark.
- Add a pausable campaign, keyboard and touch controls, a branded shopping bag, size and colour checks, and a single cart update on a completed gesture.
- Unify focus, loading, drawer and form feedback. Separate cash on delivery, payment verification, failure and cancellation. Show an online check only for confirmed payment.
- Defer the 3D code and heavier pages. Pause the showroom outside the viewport. Load smaller WebP campaign images with the original JPEG fallbacks. No new package, service contract or feature flag.

## Review guide

1. Compare the [mobile campaign](after390.jpg), [desktop campaign](after1440.jpg), [drop state](drop.jpg) and [touch sheet](sheet.jpg) with the baseline in the [verification report](../../VIDEYA_PHASE_7_UI_UX_MOTION_UPGRADE_REPORT.md).
2. With an empty guest cart, cancel a drag, drop off target, then drop on the bag. Verify the requested variant before the count changes. Try keyboard and touch alternatives.
3. Check reduced motion, drawer focus, compact screens, campaign links, release dates and the order result fixtures.

## Evidence and boundaries

Customer TypeScript, production build and 60 tests passed. Chrome checks covered 16 widths, guest shopping and signed-out routes. The report distinguishes local browser evidence from isolated fixtures. Authenticated provider flows, real payment and fulfilment remain unverified. Large JavaScript chunks still merit review.

No Admin, Backend, database, Docker, provider or deployment changes are included. Review and merge are separate decisions.
