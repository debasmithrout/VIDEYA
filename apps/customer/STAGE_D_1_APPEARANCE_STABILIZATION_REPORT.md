# Stage D.1 · Customer appearance stabilization

22 December 2026 · Implementation 7897b6a · Local lab only

The original scratch benchmark wrote to stdout. A browser profile and Stage C snapshot survived, with no complete result file located. All 138 Stage C source files matched b116e12 after line-ending normalization. The supplied script registered persistent page initialization scripts across suites, so this rerun used a fresh browser context for every load. Six cold loads per row, rotating the order of C, D.1 standard and D.1 dark Glass. Both builds were served over loopback with external requests blocked.

Edge 159.0.4402.72 headless. Desktop 1440 × 900, DPR 1, native CPU and network. Mobile 390 × 844, DPR 2, 4× CPU slowdown, 150 ms latency, 209715.2 B/s down and 96000 B/s up. Observed largest-contentful-paint and unexpected layout shifts through 1.7 s desktop or 4 s mobile after first visible h1. Compare within a device group. Earlier reported 330/332 ms measurements used different timing. Stage C has no Glass mode.

| Mode | Six LCP loads in ms | Median | Range | Maximum observed CLS |
|---|---|---:|---|---:|
| Desktop C | 1096,836,692,664,760,664 | 726 | 664–1096 | 0.00056 |
| Desktop D.1 light OFF | 812,732,660,712,652,732 | 722 | 652–812 | 0.00056 |
| Desktop D.1 dark ON | 1004,764,732,668,708,672 | 720 | 668–1004 | 0.00056 |
| Mobile C | 2348,2440,2352,2128,2232,2252 | 2300 | 2128–2440 | 0 |
| Mobile D.1 light OFF | 2532,2460,2456,2476,2280,2532 | 2468 | 2280–2532 | 0 |
| Mobile D.1 dark ON | 2296,2488,2524,2380,2316,2280 | 2348 | 2280–2524 | 0 |

Mobile standard increased 168 ms (7.3%) and has little headroom. Two OFF loads and one ON load exceeded 2.5 s. Track on staging. The small sample and simultaneous theme difference cannot isolate a causal Glass effect. No field INP measurement.

| Customer asset | Raw bytes | Gzip bytes |
|---|---:|---:|
| C entry JS | 627136 | 164057 |
| D.1 entry JS | 636528 | 166830 |
| C CSS | 97829 | 19842 |
| D.1 CSS | 118134 | 22732 |
| D.1 optional Glass | 3559 | 1391 |

The optional module loaded once in each ON context and zero times in all OFF contexts. Default is off. Stage D.1 caches the active element bounds, invalidates them on scroll/resize and coalesces pointer writes into one requested frame. Cleanup removes pointer, scroll, resize and visibility handlers and cancels pending work. The settings screen describes capability detection before the active tier is known.

Browser checks passed for three ON/OFF cycles across Dark, System and Light, enhanced CSS, a reduced-motion switch to simplified CSS, and a forced unsupported CSS probe falling back to solid chrome. A simulated hidden visibility event cleared the pointer coordinate and ignored movement until visibility returned. This was a visibility-event proxy. Device GPU loss, real background tabs, thermal load, long-session leaks and Safari remain untested. The white runway and cart verification are recorded in Stage F.
