# Customer appearance · D.2

## Decision

The [upstream renderer](https://github.com/bilalgursen/liquid-glass) is MIT licensed and uses a shared WebGL2 rendering path. Its [installation guide](https://liquidglass.onemorethink.dev/docs/installation) targets React 19. VIDEYA uses React 18.3.1, Tailwind 3.4 and Vite 6. The initial isolated CSS and touch prototype worked without a migration. No upstream component code, installer, UI SDK or additional package was bundled.

The implementation is CSS glass with selective SVG backdrop displacement on active chrome where supported. The WebGL2 probe is released immediately. It does not render or refract a scene. The changing radial reflection follows primary pointers with one pending frame, cached bounds and no idle loop. Pointer release, cancellation, leaving, blur, visibility change and scroll clear state. Abort removes listeners and the single filter on cleanup. Four consecutive delayed interaction callbacks over 54 ms request simplified rendering. Reduced motion or no WebGL2 gives static glass. Missing blur or context loss selects solid surfaces. Chrome 159 with WebGL2 suppressed selected simplified CSS. Edge with CSS.supports forced false selected solid fallback. No Admin glass, filter on garments, checkout fields, totals, invoice or runway. Existing homepage order retained.

## Evidence

[Before](docs/d2/before.jpg) · [After](docs/d2/after.jpg) · [Touch recording](docs/d2/touch.webm) · [Desktop recording](docs/d2/desktop.webm) · [Quick View](docs/d2/quick.jpg) · [Order help](docs/d2/order-help.jpg). Recordings use sampled Edge frames re-encoded at a fixed cadence, not frame-time evidence. Captures include isolated QA states. Final switch hit area is 76 × 44.

Edge 159, fresh local production-build contexts, browser emulation. First visit Light/OFF. Tapped Light, Dark, System, toggled ON independently for each and used Space to switch off. System followed emulated Dark after reload and Light with reduced motion. On theme controls Edge computed SVG displacement plus 2px blur when enhanced, 12px blur without displacement when reduced and no filter on solid. One filter when enhanced, zero when simplified, one after ten switch presses and zero after synthetic context loss. Primary pointer cancellation removed the press. 120 synthetic touch samples at one move per frame gave 2.5 ms to first scheduled callback, median 16.7 ms and p95 20.3 ms between samples. This short test cannot establish field INP or prolonged thermal behavior.

### Component evidence

Y means exercised, dash means unverified, N/A means no corresponding interactive control. L and D indicate rendered Light and Dark. M, T, K are mouse, touch and keyboard. R and F indicate reduced motion and fallback. Shared CSS paths do not count as individual passes.

|Control and source|Standard → Glass|L|D|M|T|K|R|F|Result and evidence|
|---|---|---|---|---|---|---|---|---|---|
|Button group / AccountSubSectionPage|radio outline → tracking light and active edge|Y|Y|Y|Y|Y|Y|Y|Pass · touch|
|Switch / AccountSubSectionPage|binary switch → traveling thumb and reflection|Y|Y|–|Y|Y|Y|Y|Pass in tested modes · touch|
|Badge / AccountSubSectionPage|ON/OFF text retained|Y|Y|N/A|N/A|N/A|Y|Y|Static · after|
|Action / Navbar|bag trigger → press lens|Y|Y|Y|Y|Y|Y|Y|Pass · desktop|
|Menu / MobileBottomNav, AccountShellLayout|navigation → glass dock and accent|Y|Y|–|–|–|–|–|Partial · after, order-help|
|Tabs / FilterSidebar and SupportCenter|facet choices → grouped press highlight|Y|Y|Y|Y|Y|Y|Y|Support topics passed · [dark](docs/d2/topics.jpg), catalog facets unverified|
|Slider and checkbox|no new controls, retain price fields and existing facet buttons|–|–|–|–|–|–|–|No slider or standalone glass checkbox|
|Select / CollectionPage, ProductListingBand, CustomerOrdersPage, SupportCenter|native dropdown preserved, rim on control|Y|–|–|–|–|–|–|Partial · order-help|
|Search and popover / Navbar|search → frosted field and suggestion edge|Y|–|–|–|–|–|–|Partial · desktop, suggestion behavior unverified|
|Dialog and overlay card / ProductQuickViewModal|panel → glass frame and entrance|Y|–|Y|–|Y|–|–|Partial · quick, desktop|
|Drawer / StorefrontDrawers|bag → glass frame and entrance|Y|Y|Y|Y|Y|Y|Y|Pass · desktop|
|Accordion / ProductDetailPage|details → summary reflection and content entrance|–|–|–|–|–|–|–|Not tested|
|Toast / Feedback|status → glass entrance|–|–|N/A|N/A|N/A|–|–|Not separately tested|

## Performance

Local Edge 159 production build, external traffic blocked, three loads per cell alternating Light Standard and Dark Glass. Mobile 390×844 DPR 2, CPU 4×, 150 ms latency, 209715.2 B/s down and 96000 B/s up. Desktop 1440×900 DPR 1 unthrottled. Waited 4 s mobile or 1.7 s desktop after h1. Machine also ran build tasks during sampling. Measurements precede the final support status and switch sizing refinements. D.1 numbers are historical. These paired presets differ in theme as well as Glass.

|Preset|Median LCP ms|Range ms|CLS|
|---|---:|---:|---:|
|Mobile Standard|2380|2276–2900|0|
|Mobile Glass|2332|2240–2348|0|
|Desktop Standard|760|696–948|0.00056|
|Desktop Glass|724|660–880|0.00056|

[D.1](STAGE_D_1_APPEARANCE_STABILIZATION_REPORT.md) mobile medians were 2468 and 2348 ms. The median target held, one Standard sample exceeded it. Glass chunk fetched only on enabled loads. No claim of causal speedup, upstream visual parity, physical GPU failure testing, sustained device performance or complete component acceptance.
