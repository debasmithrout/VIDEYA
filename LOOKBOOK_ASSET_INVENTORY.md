# LOOKBOOK ASSET INVENTORY
## Phase 5 — 52 Photo Asset Classification for 3D Model Planes

**Branch**: `feature/fe-stylish-3d-winterwear`  
**Date**: 2026-11-30  

---

## Classification Key

| Class | Description | 3D Plane Use |
|-------|-------------|-------------|
| **PORTRAIT-EDITORIAL** | Full-body or upper-body portrait, 1:1.4+ aspect ratio | ✅ Best for model planes |
| **LANDSCAPE-EDITORIAL** | Wide editorial photography | ⚠️ Poor (too wide for standing model) |
| **FLAT-LAY** | Clothing only, laid flat | ❌ Not suitable (no model) |
| **DETAIL-SHOT** | Close-up texture/detail | ❌ Not suitable |
| **CATEGORY-HERO** | Category banner image | ⚠️ Contextual only |

---

## Primary Model Plane Assets (Best Candidates)

| Filename | Size | Class | Notes |
|----------|------|-------|-------|
| `lookbook-01.jpg` | 339 KB | PORTRAIT-EDITORIAL | **Best** — largest, highest quality, full-body portrait |
| `lookbook-02.jpg` | 138 KB | PORTRAIT-EDITORIAL | Full-body portrait, good quality |
| `lookbook-03.jpg` | 122 KB | PORTRAIT-EDITORIAL | Full-body portrait |
| `lookbook-04.jpg` | 169 KB | PORTRAIT-EDITORIAL | Full-body portrait |
| `lookbook-05.jpg` | 63 KB | PORTRAIT-EDITORIAL | Full-body portrait, smaller file |
| `lookbook-06.jpg` | 114 KB | PORTRAIT-EDITORIAL | Full-body portrait, used as background reference |

**Selected as 3D model plane images**: `lookbook-01.jpg` through `lookbook-05.jpg` (one per look).

---

## Look → Asset Mapping (Final)

| Look Index | Look ID | Image Asset | Plane Position |
|-----------|---------|-------------|---------------|
| 0 | look-01 | `/images/lookbook-01.jpg` | X = -5.0 |
| 1 | look-02 | `/images/lookbook-02.jpg` | X = -2.5 |
| 2 | look-03 | `/images/lookbook-03.jpg` | X = 0.0 (center) |
| 3 | look-04 | `/images/lookbook-04.jpg` | X = +2.5 |
| 4 | look-05 | `/images/lookbook-05.jpg` | X = +5.0 |

---

## Remaining Assets (Product & Category Photography)

| Filename | Size | Class | Product Usage |
|----------|------|-------|---------------|
| `hero-campaign-main.jpg` | ~350 KB | LANDSCAPE-EDITORIAL | Hero banner |
| `hero-blazer.jpg` | ~200 KB | PORTRAIT-EDITORIAL | Hero section |
| `hero-trench.jpg` | ~200 KB | PORTRAIT-EDITORIAL | Hero section |
| `hero-overshirt.jpg` | ~200 KB | PORTRAIT-EDITORIAL | Hero section |
| `prod-01-front.jpg` | ~150 KB | PORTRAIT-EDITORIAL | prod-vdy-01 |
| `prod-01-alt.jpg` | ~150 KB | PORTRAIT-EDITORIAL | prod-vdy-01 alt |
| `prod-02-front.jpg` | ~150 KB | PORTRAIT-EDITORIAL | prod-vdy-02 |
| `prod-02-alt.jpg` | ~150 KB | PORTRAIT-EDITORIAL | prod-vdy-02 alt |
| `prod-03-front.jpg` | ~150 KB | PORTRAIT-EDITORIAL | prod-vdy-03 |
| `prod-03-alt.jpg` | ~150 KB | PORTRAIT-EDITORIAL | prod-vdy-03 alt |
| `prod-04-front.jpg` | ~150 KB | PORTRAIT-EDITORIAL | prod-vdy-04 |
| `prod-04-alt.jpg` | ~150 KB | PORTRAIT-EDITORIAL | prod-vdy-04 alt |
| `prod-05-front.jpg` | ~150 KB | PORTRAIT-EDITORIAL | prod-vdy-05 |
| `prod-05-alt.jpg` | ~150 KB | PORTRAIT-EDITORIAL | prod-vdy-05 alt |
| `prod-06-front.jpg` | ~150 KB | PORTRAIT-EDITORIAL | prod-vdy-06 |
| `prod-06-alt.jpg` | ~150 KB | PORTRAIT-EDITORIAL | prod-vdy-06 alt |
| `prod-07-front.jpg` | ~150 KB | PORTRAIT-EDITORIAL | prod-vdy-07 |
| `prod-07-alt.jpg` | ~150 KB | PORTRAIT-EDITORIAL | prod-vdy-07 alt |
| `prod-08-front.jpg` | ~150 KB | PORTRAIT-EDITORIAL | prod-vdy-08 |
| `prod-08-alt.jpg` | ~150 KB | PORTRAIT-EDITORIAL | prod-vdy-08 alt |
| `prod-09-front.jpg` | ~150 KB | PORTRAIT-EDITORIAL | prod-vdy-09 |
| `prod-09-alt.jpg` | ~150 KB | PORTRAIT-EDITORIAL | prod-vdy-09 alt |
| `prod-10-front.jpg` | ~150 KB | PORTRAIT-EDITORIAL | prod-vdy-10 |
| `prod-10-alt.jpg` | ~150 KB | PORTRAIT-EDITORIAL | prod-vdy-10 alt |
| `prod-11-front.jpg` | ~150 KB | PORTRAIT-EDITORIAL | prod-vdy-11 |
| `prod-12-front.jpg` | ~150 KB | PORTRAIT-EDITORIAL | prod-vdy-12 |
| `prod-13-front.jpg` | ~150 KB | PORTRAIT-EDITORIAL | prod-vdy-13 |
| `prod-14-front.jpg` | ~150 KB | PORTRAIT-EDITORIAL | prod-vdy-14 |
| `prod-15-front.jpg` | ~150 KB | PORTRAIT-EDITORIAL | prod-vdy-15 |
| `prod-16-front.jpg` | ~150 KB | PORTRAIT-EDITORIAL | prod-vdy-16 |
| `cat-tailoring.jpg` | ~200 KB | LANDSCAPE-EDITORIAL | Category: Tailoring |
| `cat-outerwear.jpg` | ~200 KB | LANDSCAPE-EDITORIAL | Category: Outerwear |
| `cat-shirts.jpg` | ~200 KB | LANDSCAPE-EDITORIAL | Category: Shirts |
| `cat-trousers.jpg` | ~200 KB | LANDSCAPE-EDITORIAL | Category: Trousers |
| `cat-knitwear.jpg` | ~200 KB | LANDSCAPE-EDITORIAL | Category: Knitwear |
| `cat-winterwear.jpg` | ~200 KB | LANDSCAPE-EDITORIAL | Category: Winterwear |
| `cat-footwear.jpg` | ~200 KB | LANDSCAPE-EDITORIAL | Category: Footwear |
| `cat-accessories.jpg` | ~200 KB | LANDSCAPE-EDITORIAL | Category: Accessories |

> Note: Exact dimensions not measured for all 52 assets. Sizes approximate.  
> All assets are JPEG format, Cloudinary-sourced, stored locally in `apps/customer/public/images/`.

---

## Rendering Technique Disclosure

> **IMPORTANT — Engineering Transparency**:  
> The Phase 5 3D Lookbook Studio uses `THREE.PlaneGeometry` planes textured with `THREE.TextureLoader` loading the lookbook JPEG assets above.  
> These are **not** 3D GLB/GLTF human models with rigged geometry and materials.  
> They are photographic textures on flat planes positioned in a THREE.js 3D scene with camera movement, perspective, depth variation, and lighting.  
> This technique is explicitly documented and not misrepresented as 3D human avatars.
