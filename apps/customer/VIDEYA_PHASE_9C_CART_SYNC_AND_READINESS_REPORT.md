# VIDEYA — Phase 9C: Authenticated Cart Synchronization Fix & Pre-Launch Readiness Summary

**Branch:** `feature/fe-cart-sync-fix` (based on `testing` @ `b0794b2`)  
**Scope:** Customer frontend authenticated cart synchronization fix, regression coverage, and sanitized pre-launch security/provider readiness summary.

---

## 1. Cart Synchronization Bug Root Cause

1. **Missing Real-Time Authenticated Cart Writes:** `StorefrontContext` updated only React state and `localStorage` (`addToCart`, `updateCartQuantity`, `updateCartItemVariant`, `removeFromCart`, `saveItemForLater`, `moveSavedToCart`, `clearCart`). Authenticated mutations only pushed to the backend on initial mount/login via `AuthSessionSyncBridge`.
2. **Page-Reload Quantity Doubling Hazard:** `AuthSessionSyncBridge` tracked sync status only in transient React refs, resetting on every page refresh and re-posting cached items via `POST /api/v1/cart/items` (which increments quantities server-side).
3. **Concurrent Multi-Quantity Loop on PDP:** `ProductDetailPage` previously invoked `addToCart(...)` inside a `for` loop (`1..quantity`), risking concurrent out-of-order requests.

---

## 2. Implemented Frontend Fix

Files updated strictly within `apps/customer/**` (zero backend or database changes):

- [CustomerAuthContext.tsx](src/context/CustomerAuthContext.tsx): Exported `useOptionalCustomerAuth()` and `authEndReason` (`'logout' | 'expired' | null`) so `StorefrontProvider` reacts cleanly to login, reload, explicit logout, and `401` session expiry while keeping standalone unit tests compatible.
- [cartSyncService.ts](src/services/cartSyncService.ts):
  - Added authoritative cart helpers (`fetchServerCart`, `addServerCartItem`, `updateServerCartItemQuantity`, `removeServerCartItem`, `clearServerCart`) preserving server `id` and `variantId` fields.
  - Implemented `reconcileAuthenticatedCart`: uses `GET /cart` on reload when already synced (`prevSyncedUserId === userId`) to avoid double-posting and fetch cross-session updates; discards stale bags cleanly on account switches; merges guest items once using `POST /cart/items`'s authoritative response without redundant trailing `GET` calls.
- [StorefrontContext.tsx](src/context/StorefrontContext.tsx):
  - Serialized all authenticated cart mutations through a single FIFO async queue (`mutationQueueRef`).
  - Persisted `videya_cart_sync_owner_v1` in `localStorage` across reloads and cleared user-owned state on explicit sign-out.
  - Added `addToCart(product, size, colorName, quantity = 1)` single-call quantity support, variant swap safety (`POST` new variant before `DELETE` old line), error state exposure (`cartSyncError`, `cartSyncPending`), and automatic rollback/server reconciliation on `409`/`422`/`401`/`404`/network failures.
- [App.tsx](src/App.tsx), [ProductDetailPage.tsx](src/pages/ProductDetailPage.tsx), [StorefrontDrawers.tsx](src/components/layout/StorefrontDrawers.tsx), [InThisLookPanel.tsx](src/components/lookbook/InThisLookPanel.tsx), and [CheckoutPage.tsx](src/pages/CheckoutPage.tsx):
  - Wired throttled focus/visibility cross-session refresh and `/checkout` mount refresh, removed the PDP add-to-bag loop, and surfaced backend rejection alerts (`role="alert"`) cleanly without showing stale success confirmations.
- [cartSyncRegression.test.tsx](tests/cartSyncRegression.test.tsx): Added 6 automated regression tests covering reload deduplication, account switch isolation, guest merge, endpoint contract fidelity, error/401/network rejection propagation, and multi-unit additions.

---

## 3. Sanitized Security, Backup & Persistence Summary

- **Local Development Database Hardening:** Containerized local Supabase API, PostgreSQL, and Mailpit services must bind strictly to loopback (`127.0.0.1` only, zero `0.0.0.0` or `[::]` listeners). Because local container CLI restarts recreate default wildcard bindings even when bridge options are set, a wrapper startup procedure re-applies loopback host port bindings (`127.0.0.1`) while preserving Docker volumes and declarative gateway configuration. Container-level restarts preserve explicit `HostIp: 127.0.0.1` bindings.
- **Logical Backup & Privilege-Parity Recovery Procedure:** Logical backups combine custom-format `pg_dump` (`-Fc`), cluster globals (`--globals-only`), and an exported `SECURITY DEFINER` ACL restoration script (`REVOKE ALL ... FROM PUBLIC, anon, authenticated, service_role` + explicit `GRANT EXECUTE ... TO service_role`). Isolated restoration testing confirmed `pg_restore` alone re-exposes `SECURITY DEFINER` RPCs through PostgreSQL default ACLs unless the companion ACL script executes immediately post-restore.
- **Database Verification Posture:** Verified `10/10` applied migrations, `52/52` public tables with RLS enabled (`66` policies), and `43` `SECURITY DEFINER` functions with zero `anon`/`authenticated` `EXECUTE` grants.

---

## 4. Verification Evidence

- **Customer (`apps/customer`):** `tsc --noEmit` PASS; `tsc -b && vite build` PASS (`1,690` modules); **66 / 66** unit/SSR regression tests PASS (including `6` new tests in `tests/cartSyncRegression.test.tsx`).
- **Admin & Backend (`testing` baseline):** Admin `tsc --noEmit` PASS, `tsc -b && vite build` PASS, **15 / 15** tests PASS; Backend `tsc --noEmit` PASS, `tsc` build PASS, **130 / 130** (`29/29` files) Vitest PASS.
- **Authenticated Cart Browser E2E (Local Stack):** Verified guest `localStorage`-only flow, single guest-to-auth merge with zero double-POST on reload, immediate authenticated multi-quantity `POST /cart/items`, live drawer `PATCH`/`DELETE`, network failure rollback + error alert, Lookbook unseeded-item `404` reconciliation, two-session cross-context sync into `/checkout`, and clean cart reset on logout.

---

## 5. Remaining Integration Blockers (Outside Frontend Cart Scope)

- Payment gateway (Cashfree) remains on hold; online checkout verification, webhooks, and refunds are blocked.
- External provider credentials, business email domain DNS (`SPF`/`DKIM`/`DMARC`), and India DLT registrations remain unconfigured (`Resend`, `MSG91`, `Cloudinary`, `Shiprocket`), keeping COD order placement, SMS OTPs, live shipping quotes/AWBs, review image verification, and transactional/promotional emails blocked pending account onboarding.
- Phase 8 creative UI transformation remains paused cleanly on its separate branch.
