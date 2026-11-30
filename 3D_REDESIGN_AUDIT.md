# VIDEYA — 3D Immersive Fashion E-Commerce Showroom Redesign
## Phase 0: Comprehensive Architecture Audit & Technical Blueprint

---

### Executive Summary

VIDEYA ("THE STATE OF BEING READY", "LONDON • PARIS • MUMBAI") is an enterprise-grade luxury contemporary streetwear and contemporary tailoring e-commerce platform. This document constitutes the formal **Phase 0 Project Audit** mandated prior to executing the 3D immersive WebGL fashion showroom redesign.

The audit evaluates the complete repository structure, module separation, active services, data contracts, and client-side systems, establishing a zero-regression architectural bridge between the existing React 18 / Vite 6 e-commerce engine and the high-performance Three.js WebGL showroom environment.

---

## 1. Existing System Architecture

### 1.1 Repository Structure & Domain Separation
Per `/docs/ARCHITECTURE.md` and `/docs/TEAM_RESPONSIBILITIES.md`, VIDEYA enforces strict team domain boundaries across integration branches:

```
VIDEYA/
├── apps/
│   ├── customer/            # Customer-facing storefront (React 18 + Vite 6) [Vishal]
│   └── admin/               # Internal administration dashboard (React + Vite) [Vishal]
├── backend/
│   ├── src/                 # Node.js API server (Express/Fastify modular architecture) [Dev]
│   │   ├── config/          # Environment & service configurations
│   │   ├── middleware/      # Auth, logging, error-handling middleware
│   │   ├── modules/         # Domain-driven feature modules
│   │   ├── routes/          # API route definitions
│   │   ├── services/        # Business logic services
│   │   └── utils/           # Shared helper functions
│   └── tests/               # Backend test suites
├── services/
│   └── python/              # Python 3.11+ FastAPI service (analytics, recommendations) [Dev]
├── supabase/                # PostgreSQL schemas, RLS policies, migrations, seed fixtures [Sadar]
├── integrations/            # Third-party SDK integrations [Sadar]
│   ├── cashfree/            # Cashfree payment gateway client & webhooks
│   ├── shiprocket/          # Shiprocket shipping logistics client
│   ├── cloudinary/          # Cloudinary digital asset management
│   └── notifications/       # Transactional notifications (Email/SMS/WhatsApp)
└── docs/                    # Architecture, design docs, schema, and API contracts
```

### 1.2 Customer Application Tech Stack (`apps/customer/`)
- **Runtime & Bundler**: React 18.3.1, TypeScript 5.6.3, Vite 6.0.3.
- **Styling**: Tailwind CSS 3.4.17, PostCSS 8.4.49, Autoprefixer 10.4.20, CSS Custom Properties (`src/styles/tokens.css`).
- **Icons**: Lucide React 0.469.0.
- **Client Routing**: React Router DOM 6.28.1.
- **Media Delivery**: Cloudinary CDN delivery helper (`f_auto,q_auto`) with resilient procedural SVG studio editorial artwork fallbacks.

---

## 2. Existing Functionality & Workflows

### 2.1 Catalog & Product System
- **Product Model**: Comprehensive schema aligning with `/docs/DATABASE_SCHEMA.md` (`Product`, `ProductVariant`, `ProductColorOption`, `ProductImage`, `GarmentSize` supporting `XXS` through `XXXL`, and `GarmentCategory` supporting `tailoring`, `streetwear`, `outerwear`, `trousers`, `knitwear`, `dresses`, `accessories`).
- **Data Access Layer (`src/services/catalogService.ts`)**:
  - `fetchCatalogProducts(filters)`: Queries backend `/api/v1/products` with query params (`collection`, `category`, `size`, `color`, `price_range`, `q`, `sort`, `page`, `limit`).
  - `fetchDealsPedestal()`: Queries backend `/api/v1/deals` for active drop showcases.
  - `fetchUpcomingDropWindows()`: Queries backend `/api/v1/drops/upcoming` for numbered release windows.
  - `fetchProductBySlug(slug)`: Queries backend `/api/v1/products/:slug`.
  - **Resilient Fallback Mode**: If the local Node.js backend is offline or an endpoint is pending implementation by Dev, functions seamlessly fall back to typed contract fixtures (`src/data/catalogFixtures.ts`) with zero UI breakage and an explicit `usingFallback` indicator.

### 2.2 Shopping Bag & Wishlist State (`src/context/StorefrontContext.tsx`)
- **Cart Management**: Add to cart with specific size (`XXS`–`XXXL`) and colorway, quantity increment/decrement, item removal, and auto-computed `cartCount` and `cartSubtotalInr`.
- **Wishlist Management**: Id-based toggling and membership checks.
- **Persistence**: Real-time synchronization to browser `localStorage` under `videya_customer_cart_v1` and `videya_customer_wishlist_v1`.
- **Drawer State Engine**: Controls slide-out panels (`cart`, `wishlist`, `account`) across both desktop and mobile viewports.

### 2.3 Storefront Routing (`src/App.tsx`)
- `/` & `/men`: Full storefront home page with 8 vertical bands.
- `/collections/all`: All garments collection page with sticky sidebar and mobile filter drawer.
- `/men-all-products`: Dedicated men's archive view.
- `/collections/winterwear`: Winterwear archive view.
- `/collections/new-drops`, `/collections/tailoring`, `/collections/streetwear`, `/collections/deals`: Segmented collection routes.
- `/lookbook`: Editorial runway archive.
- `/policies`: Comprehensive customer shipping, exchange, and security policies.

---

## 3. Component Inventory & Audit

| Component | Path | Role & Functionality |
| :--- | :--- | :--- |
| `VideyaLogo` | `src/components/common/VideyaLogo.tsx` | Official brand mark supporting `header`, `footer`, and `mark` variants across light and dark surfaces using extracted PNG assets. |
| `CloudinaryImage` | `src/components/common/CloudinaryImage.tsx` | High-performance image component with automatic Cloudinary transforms and fallback to high-contrast studio SVG artwork. |
| `Navbar` | `src/components/layout/Navbar.tsx` | Sticky header with announcement strip, brand logo, desktop navigation, search bar, cart/wishlist counters, and responsive mobile menu. |
| `Footer` | `src/components/layout/Footer.tsx` | Midnight Navy footer with official brand lockup, navigation columns, policy links, and copyright info. |
| `StorefrontDrawers` | `src/components/layout/StorefrontDrawers.tsx` | Slide-over drawer handling Cart checkout, Wishlist curation, and Member Access authentication information. |
| `HeroBannerBand` | `src/components/home/HeroBannerBand.tsx` | Full-bleed campaign banner with editorial typography and dual lookbook frames. |
| `ValueStripBand` | `src/components/home/ValueStripBand.tsx` | 4-pillar craftsmanship and dispatch guarantee strip. |
| `DealsPedestalStrip` | `src/components/home/DealsPedestalStrip.tsx` | 4-card 3D tilt & 180° flip showcase for Winterwear & Drops (`rotateX`/`rotateY` specular sheen + spec flip). |
| `FlipWindowDeck` | `src/components/home/FlipWindowDeck.tsx` | 3D perspective stacked sequential cards with step counter, keyboard navigation, and detail inspector. |
| `CategoryGridBand` | `src/components/home/CategoryGridBand.tsx` | 6 category tiles in responsive 3-col desktop / 2-col mobile grid. |
| `SizeMatrixBand` | `src/components/home/SizeMatrixBand.tsx` | 8-tile size selector matrix (`XXS`–`XXXL`) filtering catalog grid and linking to collection routes. |
| `ProductListingBand` | `src/components/home/ProductListingBand.tsx` | Feature accent banner, category tabs, sort control, and 4-column responsive product card grid. |
| `ProductCard` | `src/components/catalog/ProductCard.tsx` | 4:5 portrait card with hover image swap, wishlist toggle, quick add size bar, and INR pricing. |
| `FilterSidebar` | `src/components/catalog/FilterSidebar.tsx` | Sticky desktop catalog filter sidebar (Category, Size, Color, Price). |
| `MobileFilterDrawer` | `src/components/catalog/MobileFilterDrawer.tsx` | Bottom sticky bar & modal drawer for mobile catalog sorting and filtering. |

---

## 4. Design System & Visual Assets

### 4.1 Color System
- **Midnight Navy (`#050B1A`, `#07142F`)**: Dominant architectural background and surface tone.
- **Deep Black (`#030711`)**: High-contrast framing and deep shadows.
- **Crisp Ivory (`#F8F7F4`) / Pure White (`#FFFFFF`)**: Primary text, plinths, and light surfaces.
- **Electric Blue (`#0047FF` / `#0A84FF`)**: Accent highlights, active states, and focal actions. Used strictly as an accent to preserve high-fashion editorial restraint.

### 4.2 Typography & Architectural Rules
- **Editorial Headings**: Space Grotesk with tight letter-tracking (`-0.03em` to `-0.02em`).
- **Body & UI**: Inter (`400`, `500`, `600`).
- **Technical Specs & Badges**: JetBrains Mono with wide uppercase tracking (`0.14em` to `0.18em`).
- **Edge Geometry**: Strictly 0px–2px architectural edges (`--radius-sharp: 0px`, `--radius-arch: 2px`).

### 4.3 Official Brand Assets (`apps/customer/public/`)
- `videya-logo.png` & `videya-logo-ivory.png`: Official feather-and-V emblem, flared `VIDEYA` serif wordmark, and `LONDON • PARIS • MUMBAI` mark.
- `videya-mark.png` & `videya-mark-ivory.png`: Square feather-V mark.
- `videya-wordmark.png` & `videya-wordmark-ivory.png`: Horizontal wordmark.
- `favicon.png`: Crisp Ivory 64x64 icon with Midnight Navy emblem.

---

## 5. API Integrations & Backend Data Contracts

Per `/docs/API_CONTRACTS.md`, all API communication follows the standardized envelope:
```typescript
interface ApiEnvelope<T> {
  success: boolean;
  data: T;
  error: { code: string; message: string; details?: Record<string, unknown> } | null;
  meta?: { page: number; limit: number; total: number; total_pages: number };
}
```

The frontend client in `src/lib/apiClient.ts` reads `VITE_API_BASE_URL` with zero hardcoded backend secrets. The customer storefront expects the following backend endpoints from Dev:
1. `GET /api/v1/products`: Product catalog with filtering (`category`, `size`, `color`, `price_range`, `q`, `sort`, `page`, `limit`).
2. `GET /api/v1/products/:slug`: Single product detail with full variant inventory.
3. `GET /api/v1/deals`: 4 active drop and winterwear privileges.
4. `GET /api/v1/drops/upcoming`: Ordered sequential release windows for the Flip Deck.
5. `GET /api/v1/auth/session`: User authentication session profile for the client drawer.

---

## 6. Pre-Redesign Issues & Technical Limitations

1. **Absence of a Native WebGL Canvas**:
   - While CSS 3D transforms (`perspective`, `rotateX`, `rotateY`) are currently used on individual cards in `DealsPedestalStrip` and `FlipWindowDeck`, there is no unified Three.js WebGL canvas or interactive spatial retail environment.
2. **Missing Showroom Spatial Navigation**:
   - The user cannot traverse distinct showroom zones (e.g. Featured, Tailoring, Outerwear, Hoodies, Accessories) in a cohesive 3D architectural interior.
3. **Product 3D Inspection Gap**:
   - Clicking a product navigates to collection routes or opens quick-add, but lacks a dedicated 360-degree interactive 3D / multi-angle inspection modal with smooth camera transitions.
4. **WebGL Dependencies**:
   - `three` and `@types/three` are not yet declared in `apps/customer/package.json`.

---

## 7. 3D Implementation Strategy & Architecture

### 7.1 WebGL Architecture Decision
- **Core Library**: `three` (latest stable) with custom modular TypeScript managers (`ShowroomScene`, `ShowroomCamera`, `ShowroomLighting`, `ShowroomZones`, `GarmentMeshBuilder`).
- **Rationale**:
  - Direct Three.js integration in React via a specialized canvas manager guarantees zero React version / peer-dependency conflicts with React 18.3 / Vite 6.
  - Provides deterministic control over the WebGL render loop, on-demand rendering (rendering only during camera movement or user interaction to conserve mobile GPU resources), and strict resource disposal (geometries, textures, materials) to prevent memory leaks.
  - Allows seamless integration with existing React state (`StorefrontContext`, `catalogService`).

### 7.2 Showroom Environment Design
- **Architectural Shell**:
  - Polished concrete/stone flooring with subtle specular response and environmental reflections.
  - Crisp gallery walls with architectural shadow reveals in neutral tones (`#F8F7F4`, `#EFECE6`, `#0D111A`).
  - Warm neutral spot lights with soft contact shadows and subtle blue ambient accents (`#0047FF` / `#0A84FF`) restricted to interactive highlights.
  - Minimalist floating blackened steel clothing rails, monolithic stone pedestals, and recessed vitrines.

### 7.3 Eight Showroom Zones
1. **Zone 1: Featured Collection** (Central architectural rotunda & elevated pedestal island).
2. **Zone 2: New Arrivals** (North wall gallery with sequential illuminated plinths).
3. **Zone 3: T-Shirts & Polos** (West minimalist display rail).
4. **Zone 4: Shirts & Overshirts** (Northwest architectural wall bay).
5. **Zone 5: Hoodies & Sweaters** (East winterwear bay with heavy fabric draping).
6. **Zone 6: Jackets & Outerwear** (Northeast storm outerwear rail with baffle silhouettes).
7. **Zone 7: Bottomwear & Cargos** (Southwest tailored trouser plinth array).
8. **Zone 8: Accessories & Footwear** (Southeast vitrine with calfskin derbies & ballistic folios).

### 7.4 Interactive Garment System & Fallback Hierarchy
- **Level 1 (GLB/GLTF)**: Support for real 3D garment models when uploaded by Admin.
- **Level 2 (High-Fashion PBR Displays)**: 3D procedural display mannequins and rails with high-resolution texture mapping using the product's primary and detail imagery, PBR fabric roughness/normal shading, and physical garment silhouettes.
- **Level 3 (2D / Accessible Fallback)**: For low-end devices, devices with WebGL disabled, or users preferring standard browsing, an instant toggle allows shopping via the curated 2D collection grid without interrupting the cart or checkout flow.

### 7.5 Camera & Spatial Interaction Engine
- Smooth damping on mouse/touch pan, orbit, and zoom.
- Animated smooth camera transitions between showroom zones using cubic-bezier easing.
- **Click-to-Focus**: Clicking any displayed garment glides the camera into an intimate inspection vantage point and seamlessly opens the interactive Product Detail Experience.
- Respects `prefers-reduced-motion` by replacing continuous camera glides with instantaneous fade transitions.

### 7.6 Real E-Commerce Integration (No Regressions)
- Garment displays bind directly to `Product` objects from `catalogService`.
- Selecting sizes and colorways updates actual cart items in `StorefrontContext`.
- Add to Cart, Wishlist, and Bag Drawer open natively with zero disruption.
- Admin updates to products and images immediately reflect in the showroom.

---

## 8. Files Targeted for Modification / Creation

1. `apps/customer/package.json`: Add `three` and `@types/three`.
2. `apps/customer/src/components/three/`:
   - `ShowroomCanvas.tsx`: Main WebGL viewport with resize, render loop, and HUD overlays.
   - `ShowroomScene.ts`: Three.js scene builder (floors, architectural walls, rails, lighting, shadows).
   - `ShowroomCamera.ts`: Camera transition controller, zone waypoints, and damping.
   - `ShowroomGarmentDisplay.ts`: Interactive 3D garment objects, hover highlighting, and click detection.
   - `ShowroomZoneNav.tsx`: Floating spatial zone navigator (Featured, New Arrivals, Hoodies, Outerwear, etc.).
   - `ProductDetailModal.tsx`: Immersive 3D product inspection drawer (360° rotate, size/color picker, Add to Bag).
3. `apps/customer/src/pages/HomePage.tsx`: Embed the interactive 3D showroom as Section B with intro reveal, seamless zone switching, and 2D fallback toggle.
4. `apps/customer/src/styles/tokens.css` & `src/index.css`: Add WebGL HUD, canvas layering, and 3D vignette styling.

---

## 9. Potential Technical Risks & Mitigation Strategies

| Risk | Impact | Mitigation Strategy |
| :--- | :--- | :--- |
| **GPU / Memory Overhead on Mobile** | High battery drain or frame drops on low-tier mobile devices | Cap `devicePixelRatio` at `Math.min(window.devicePixelRatio, 2)`, implement on-demand rendering (pause render loop when camera is idle), enable frustum culling, and provide automatic 2D fallback. |
| **WebGL Context Loss** | Blank screen on app backgrounding / memory pressure | Listen to `webglcontextlost` and `webglcontextrestored`, dispose unused textures and geometries, and reload scene safely. |
| **Accessibility & Usability Traps** | Customers unable to purchase if 3D is required | Ensure 100% of e-commerce capabilities (filters, cart, sizing, checkout) remain accessible via floating controls, keyboard navigation, and standard catalog views. |
| **Asset Loading Latency** | Long initial white screen | Progressive loading with cinematic architectural reveal animation; display core showroom structure immediately while garment textures stream asynchronously. |

---

## 10. Implementation Plan & Phased Roadmap

- **Phase 0**: Project Audit & Technical Blueprint (`3D_REDESIGN_AUDIT.md`) — *(Current)*
- **Phase 1**: Design System & Dependencies (`three`, design tokens, viewport scaffolding).
- **Phase 2**: 3D Showroom Foundation (Architectural walls, polished floor, cinematic lighting, camera waypoints).
- **Phase 3**: Product Interaction & Garment Displays (Click-to-focus, hover badges, 360° inspection modal).
- **Phase 4**: Real E-Commerce Integration (Binding actual product records, size/color selection, Bag synchronization).
- **Phase 5**: Homepage & Brand Presentation (Cinematic intro reveal, zone transitions, footer alignment).
- **Phase 6**: Performance, Mobile & Fallback Engineering (Touch navigation, on-demand loop, 2D fallback toggle).
- **Phase 7**: Quality Assurance & Build Verification (`tsc -b && vite build`, zero regressions).

---

## 11. Clarifications & Audit Ambiguity Resolutions (Pre-Code Verification)

To eliminate any assumptions prior to Phase 1 and Phase 2 code execution, the following concrete facts were verified directly against repository state:

1. **Backend Framework & Customer API Reality**:
   - The repository architecture (`docs/ARCHITECTURE.md`) designates Node.js (Express / Fastify) in `backend/` and FastAPI in `services/python/`.
   - Inspection of `backend/` reveals that backend code is currently pending scaffold/implementation by Dev (`.gitkeep` files present).
   - The customer application (`apps/customer/src/services/catalogService.ts`) actively attempts calls to `VITE_API_BASE_URL` (`/api/v1/products`, `/api/v1/deals`, etc.) with a 2500ms timeout, and gracefully falls back to typed contract fixtures (`src/data/catalogFixtures.ts`) with zero runtime errors.
   - **Crucial Rule**: The 3D showroom must strictly consume `catalogService.ts` and `StorefrontContext.tsx` so that when backend routes become active, the showroom immediately consumes live data with zero refactoring.

2. **Admin Application Status**:
   - `apps/admin/` currently contains only `.gitkeep`. Admin implementation is assigned to future sprints; no admin files or routes exist that could be broken.

3. **Product Sizes, Variants & Categories**:
   - **Categories**: `tailoring`, `streetwear`, `outerwear`, `trousers`, `knitwear`, `dresses`, `accessories`.
   - **Sizes**: `XXS`, `XS`, `S`, `M`, `L`, `XL`, `XXL`, `XXXL`.
   - **Variant Schema**: `{ id, sku, size, color_name, color_hex, stock_qty, price_override_inr }`.

4. **Product Image & Media Delivery Workflow**:
   - Integrated via Cloudinary client (`src/lib/cloudinary.ts` and `src/components/common/CloudinaryImage.tsx`).
   - Uses `VITE_CLOUDINARY_CLOUD_NAME` with `f_auto,q_auto` dynamic transformations.
   - In offline or unconfigured environments, seamlessly falls back to high-contrast studio SVG artwork (`createEditorialGarmentPlaceholder`) with dynamic lighting, rib/weave shading, and silhouette paths.
   - Video delivery is supported via Cloudinary direct media URLs.

5. **Customer Entry Point & Homepage Integration**:
   - Entry: `apps/customer/index.html` -> `src/main.tsx` -> `src/App.tsx`.
   - Layout: `<Navbar />` (sticky top), `<StorefrontDrawers />` (Cart, Wishlist, Account), `<Routes>`, `<Footer />`.
   - Homepage: `src/pages/HomePage.tsx` contains modular section bands. The 3D Showroom will be mounted as the premier hero/showroom interactive experience while preserving the downstream value strip, size matrix, and product listing bands.

6. **Git Branch & Working Tree State**:
   - Current active branch: `feature/fe-stylish-3d-winterwear`.
   - Untracked files strictly located in `apps/customer/` and `3D_REDESIGN_AUDIT.md`.
   - Zero files touched or modified outside `apps/customer/`.

