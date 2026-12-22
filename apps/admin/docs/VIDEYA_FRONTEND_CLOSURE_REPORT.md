# Frontend closure · Customer interaction follow-up

**Decision** · Frontend verification only. Live integration and release remain blocked. Started from remote and local 442020d2367d8717f20d138daf319748f9aba4f5 on feature/fe-stylish-3d-winterwear. No backend, database, permissions, authentication, cart, payment, invoice, provider or production changes.

## Implemented

- Secondary navigation now renders through a portal to avoid confinement by the filtered header. Account text wraps at small widths. Mobile sheet search restores focus, supports scroll within short viewports and releases its body lock on crossing the desktop breakpoint. The separate header search dismisses on outside pointer down or Escape.
- Arrow keys move actual focus among currently rendered suggestions, including categories and recent searches. Enter uses native link and button activation. Escape returns focus. Popovers scroll within the viewport. Sorting stays native.
- Quick View retains its portal and validation. Larger variant controls, safe-area spacing, scroll padding and selective pointer effects preserve shopping actions. Open accordion summaries, preview labels and the detail link use higher contrast on light surfaces.
- The notification uses its own rise and fade rather than a sheet animation overriding its centered position. Long text wraps. Reduced motion suppresses decorative panel and accordion entrances. The detector, lazy import, default OFF, shared frame scheduler and fallback gates remain in place.
- [Registry](VIDEYA_FRONTEND_MASTER_BACKLOG.md) reconciles current stages, 64 cross-references and requirement status. 142 unique requirement IDs retained. [Demo tracker](../../customer/docs/VIDEYA_DEMO_REMOVAL_REAL_IMPLEMENTATION_TRACKER.md) unchanged with 42 IDs. The primary status split is 33 implemented, 29 UI implemented pending live checks, 21 partial, 40 backend blocked, 4 schema blocked, 4 provider blocked, 4 awaiting Dev and 7 deferred. Status describes scope. Verification below describes the checks actually performed.

## Browser evidence

Before fixes, Edge left focus on BODY after dismissing mobile search, body overflow hidden after widening the open sheet, and focus in the input on ArrowDown. The [browser regression](../../customer/tests/glassInteractions.browser.mjs) verifies the repaired behaviors. It runs separately from npm test. Use a disposable local Vite process with VITE_CUSTOMER_QA_FIXTURES=true, bind to 127.0.0.1, open /?preview=qa in a fresh touch-enabled Playwright page at 1440×900, set videya_customer_liquid_glass to true before navigation, block all non-origin requests and API traffic, then import and await verifyChrome(page, origin). The test mounts an isolated feedback component using the Vite development modules. No checkout, messaging or account creation is performed.

|Surface|Checks and evidence|
|---|---|
|[Navigation](../../customer/docs/closure/menu.jpg)|320×568 drawer height, touch, Escape, focus after closing dock search, input clearing, 844×320 short screen and 1440×900 breakpoint cleanup|
|[Search](../../customer/docs/closure/suggestions.jpg)|Mobile header Escape, desktop arrow movement, Escape, reopen, product destination via Enter, native collection sort change|
|[Product details](../../customer/docs/closure/accordion.jpg)|Keyboard, pointer and touch each change open state|
|[Quick View](../../customer/docs/closure/quick-mobile.jpg)|Keyboard opening, missing-size error, alternate photo, Escape and restored focus, 390×844 touch size and close|
|[Notification](../../customer/docs/closure/notice.jpg)|Actual component centered across six sampled frames and removed by expiry|

## Verified scope

[Application and contract commit 4233c4e8324d6f49906e594a682690690653a59b](https://github.com/debasmithrout/VIDEYA/commit/4233c4e8324d6f49906e594a682690690653a59b) matched git ls-remote after a non-force feature push. Evidence is a subsequent documentation commit. Reviewed app changes passed git diff --check and a pattern scan for private keys, access tokens, JWTs and hard-coded credentials. The scan covers this change set only.

|Application|Typecheck|Tests|Production build|Entry JS gzip|
|---|---|---|---|---|
|Customer|PASS|107/107|PASS|169.76 kB|
|Admin|PASS|69/69|PASS|154.73 kB|

No skipped or cancelled tests. Six targeted Admin backlog tests passed again after wording adjustments. Both Vite builds retain the >500 kB chunk warning. Customer entry JS increased 0.55 kB gzip from 169.21 kB. No dependency changes.

Edge 159 with API and external requests blocked. Development QA catalog for shopping and an isolated session response for account appearance. The complete interaction sequence passed in enhanced Light and Dark, reduced-motion Light and forced no-blur Light. The first notification harness import failed before mounting. Corrected Vite module interop and reran. A final targeted follow-up made the open Quick View hero eager and verified image decode (800px fixture) and preview label colors in both themes. The capture helper now waits for decode. No original product photography verified. [Dark menu](../../customer/docs/closure/dark-menu.jpg) · [Dark suggestions](../../customer/docs/closure/dark-suggestions.jpg) · [Dark Quick View](../../customer/docs/closure/dark-quick-mobile.jpg) · [Dark accordion](../../customer/docs/closure/dark-accordion.jpg) · [Dark notification](../../customer/docs/closure/dark-notice.jpg).

The production build exercised Light, Dark and System with Glass off and on at 390×844. Initial Light/OFF made no Glass chunk request. System followed emulated dark after reload. Reduced motion used simplified CSS. Ten additional switch presses ended with one filter. Synthetic context loss removed it and selected solid surfaces. Cancellation cleared press state. Search dismissal restored button focus, desktop resize released body overflow and ArrowDown focused a suggestion.

On the same 390×844 lab page, 120 synthetic touch events paced by animation frames yielded 16.7 ms median and 41.9 ms p95 between samples. Three repeat runs yielded medians 16.6, 16.7, 16.6 ms and p95 values 28.2, 23.4, 18.9 ms. The [previous D.2](../../customer/STAGE_D_2_LIQUID_GLASS_FINAL_REPORT.md) short sample was 16.7 / 20.3 ms. The tail varied and the first run was slower. These are callback intervals under variable local load, not screen presentation times or proof of an INP change. No new LCP or CLS measurement.

## Vercel Preview

Both linked projects built only the allowlisted application files from commit 4233c4e, with demo, QA fixtures and deferred flags off. Browser checks used same-origin IPv4 HTTPS GETs of the published assets in Edge with APIs blocked. All role and customer access checks refer to rendered guest UI only.

- [Customer](https://videya-customer-24ysa60im-videya.vercel.app) READY. HTTP 200 on /, /collections/all, /account/support and /account/settings?preview=qa. Both protected paths rendered /login for guests.
- [Admin](https://videya-admin-2zhn7gdo0-videya.vercel.app/login) READY. HTTP 200 on /login, /customization, /support and /staff?preview=qa. All four rendered the restricted login page. The return link resolved to [Customer login](https://videya-customer-24ysa60im-videya.vercel.app/login).

## Partially verified and blocked

- Browser emulation only. Physical iOS, Android, TV, Safari, native picker presentation, assistive technology announcements and sustained thermal behavior remain unverified. The [previous performance measurements](../../customer/STAGE_D_2_LIQUID_GLASS_FINAL_REPORT.md) are historical. No field performance claim.
- The [handoff](VIDEYA_FRONTEND_CONTRACT_HANDOFF.md) specifies proposed wire shapes and release tests for Dev and Sadar. CMS signing, versioning and atomic publishing, Gemini server generation, support ownership, assignment and callbacks require reviewed services. Manual copy, help links and isolated desk views do not establish those integrations.
- No verified staging API URL, live credentials or authorization for provider transactions. Hosted routing checks do not validate identity, persistence, staff access, ordering, notification delivery or direct API denial. Stage E remains on hold. No merge or production release.
