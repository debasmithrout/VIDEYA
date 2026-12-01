# PHASE 5 REFERENCE ANALYSIS
## 3D Lookbook Studio — Architecture & Design Brief

**Document Version**: 1.0  
**Branch**: `feature/fe-stylish-3d-winterwear`  
**Date**: 2026-11-30  

---

## 1. Reference Video Design Principles

The original reference video depicts a premium fashion e-commerce showroom with:

| Principle | Description |
|-----------|-------------|
| **White Studio** | Clean, minimal ivory/white studio background — no dark elements |
| **Horizontal Lineup** | Multiple full-body male models arranged in a horizontal row |
| **Depth Variation** | Models at different Z-depths creating convincing 3D perspective |
| **Model Focus Transitions** | Clicking a model triggers smooth camera interpolation toward that model; it scales up while others recede |
| **Right-side Product Panel** | Persistent HTML "IN THIS LOOK" panel outside the 3D canvas showing outfit items, sizes, colors, and CTA |
| **Tactile Selection** | Models respond visually on hover — slight glow/scale response |
| **Bottom Look Navigation** | Horizontal look selector pills at bottom of canvas |

---

## 2. Current Implementation Problems (Phase 5 Flat — REJECTED)

The rejected Phase 5 `LookbookModelCarousel.tsx` was a **flat 2D React image carousel**:
- No Three.js / WebGL canvas — violated the absolute requirement
- Single centered model image with prev/next navigation
- No horizontal lineup or depth perspective
- No camera interpolation or 3D parallax
- Visually indistinguishable from a standard React image gallery

**This must be completely replaced with a real Three.js scene.**

---

## 3. Required 3D Effects

| Effect | Implementation |
|--------|---------------|
| Camera interpolation | `lerp()` per frame in animation loop — no TWEEN.js dependency |
| Horizontal model lineup | 5 `THREE.PlaneGeometry` planes at X positions `[-5, -2.5, 0, 2.5, 5]` |
| Depth variation | Active model Z=0.8, non-active models Z=0, adding parallax perspective |
| Contact shadows | Semi-transparent dark ellipse below each model on the floor |
| Pointer parallax | Camera Y/X adjusts ±0.2 based on mouse position (desktop only) |
| Model select animation | Active scale lerps to 1.0, others lerp to 0.70; camera X lerps to active model X |
| Studio environment | Warm ivory floor, off-white walls, soft warm studio lighting |
| Touch/swipe | touchstart/touchend delta >50px triggers prev/next |
| Keyboard | ArrowLeft/ArrowRight navigates looks |
| Reduced motion | `prefers-reduced-motion` skips lerp; instant snap instead |

---

## 4. Proposed Architecture

### File Map
```
apps/customer/src/components/lookbook/
├── types.ts                    ← KEEP (LookbookOutfit, SelectedLookItemState)
├── lookbookFixtures.ts         ← KEEP (5 looks with real product IDs)
├── InThisLookPanel.tsx         ← KEEP (complete HTML product panel)
├── LookbookScene.ts            ← NEW: Three.js scene manager class
├── LookbookThreeCanvas.tsx     ← REPLACE: React canvas wrapper for Three.js
├── LookbookStudio.tsx          ← REFACTOR: use LookbookThreeCanvas
└── index.ts                    ← KEEP
```

### Rendering Technique
> **IMPORTANT**: VIDEYA has no proprietary 3D human model GLB/GLTF files.  
> Model planes are `THREE.PlaneGeometry` textured with `THREE.TextureLoader` loading from `/images/lookbook-*.jpg`.  
> This is explicitly documented as "textured image planes inside THREE.Scene" — not actual 3D human models.

### Look → Image Mapping

| Look | modelImage | Aspect Ratio |
|------|-----------|--------------|
| Look 01 | `/images/lookbook-01.jpg` | Portrait (339KB) |
| Look 02 | `/images/lookbook-02.jpg` | Portrait (138KB) |
| Look 03 | `/images/lookbook-03.jpg` | Portrait (122KB) |
| Look 04 | `/images/lookbook-04.jpg` | Portrait (169KB) |
| Look 05 | `/images/lookbook-05.jpg` | Portrait (63KB) |

> lookbook-06.jpg used as background/alt reference (113KB).

### Plane Geometry Sizing
- Target model plane height: **5.0 world units**
- Target aspect ratio: **0.67:1** (portrait, ~800×1200 source)
- Resulting plane width: `5.0 × 0.67 = 3.35 world units`
- PlaneGeometry args: `new THREE.PlaneGeometry(3.35, 5.0)`

### Camera Setup
- FOV: 50°
- Position: `[0, 1.8, 9]` (looks at models from slight elevation)
- Near/far: `0.1 / 50`
- Lerp speed: 0.07 per frame (smooth but responsive)

### Studio Lighting
- `AmbientLight(0xFFF8F0, 0.9)` — warm ivory fill
- `DirectionalLight(0xFFFFFF, 1.4)` — overhead key light at `[2, 8, 5]`
- `DirectionalLight(0xFFF3DC, 0.6)` — soft fill from `[-3, 4, 3]`
- No dark moody atmosphere — white studio only

### Scene Background
- `scene.background = new THREE.Color(0xF8F7F4)` — warm ivory, matching site background
- No fog in lookbook scene

---

## 5. Success Criteria

- [ ] `THREE.WebGLRenderer` canvas renders inside LookbookStudio section
- [ ] 5 textured model planes visible in horizontal lineup
- [ ] Clicking/selecting a look: camera lerps to that model's position
- [ ] Active model scales up (1.0), non-active scale down (0.70)
- [ ] Right-side `InThisLookPanel` updates with correct outfit products
- [ ] Keyboard ArrowLeft/ArrowRight navigates looks
- [ ] Touch swipe (>50px delta) navigates looks
- [ ] Mobile: canvas active, product panel becomes bottom section
- [ ] TypeScript `tsc --noEmit` exits 0
- [ ] `vite build` exits 0
- [ ] No `&&` PowerShell syntax in build commands
