# VIDEYA — Shiprocket Safe Backend Integration Report

**Date:** 2026-12-19

**Branch:** `fix/be-shiprocket-capability-controls` (branched cleanly off `testing` @ `6752ac36dcd3c9ba9fe61c40b78ea93b3325a998`)

**Scope:** Backend-only (`backend/`). Zero modifications to `apps/customer/`, `apps/admin/`, `supabase/`, or Cloudinary.

**Live Connectivity Status:** **NOT TESTED (Credentials & Actual Registered Dispatch Location Pending with Sadar)** — `SHIPROCKET_EMAIL`, `SHIPROCKET_PASSWORD`, and `SHIPROCKET_PICKUP_POSTCODE` remain commented out in `backend/.env`. No live Shiprocket calls, wallet deductions, bookings, or paid operations were performed.

---

## 1. Phase 1 Findings — What Credentials Previously Auto-Enabled

Previously, setting `SHIPROCKET_EMAIL` + `SHIPROCKET_PASSWORD` alone set `env.shiprocket.configured = true`, which automatically enabled:
1. `calculateShippingQuote()` in `CheckoutService` (quote & order creation)
2. **`cod.enabled = true`** in `CheckoutService.getPaymentMethods()` (`backend/src/modules/checkout/service.ts:605`)
3. `checkCodServiceability()` during COD checkout order submission
4. `createShipment()` in `AdminOrdersService` (`backend/src/modules/admin-orders/service.ts:590`)
5. `createReversePickup()` in `ReturnsService` (`backend/src/modules/returns/service.ts:610`)

---

## 2. Phase 2 — Independent Capability Controls Implemented

Added three independent Zod-validated boolean environment flags in `backend/src/config/env.ts` (**all default to `false`**, and **each requires valid Shiprocket credentials to be effective**):

- `SHIPROCKET_QUOTES_ENABLED` -> `env.shiprocket.quotesEnabled`
- `SHIPROCKET_SHIPMENTS_ENABLED` -> `env.shiprocket.shipmentsEnabled`
- `COD_ENABLED` -> `env.shiprocket.codEnabled`

Defense-in-depth enforcement implemented at **three** layers:
1. **Env parsing (`backend/src/config/env.ts`):** Credentials alone enable nothing; flags without credentials also resolve `false`.
2. **Provider loader bridge (`backend/src/integrations/providerLoader.ts`):**
   - `calculateShippingQuote()` throws `503 SHIPPING_QUOTES_DISABLED` (`0` outbound HTTP calls) when `!quotesEnabled`.
   - `checkCodServiceability()` returns `{ eligible: false, reason: '...COD_ENABLED=false...' }` (`0` outbound HTTP calls) when `!codEnabled`.
   - `createShipment()` and `createReversePickup()` throw `503 SHIPPING_SHIPMENTS_DISABLED` (`0` outbound HTTP calls) when `!shipmentsEnabled`.
3. **Service layer (`backend/src/modules/shipping/ports.ts`, `checkout/service.ts`, `admin-orders/service.ts`, `returns/service.ts`):**
   - Added optional `isQuotesEnabled()`, `isShipmentsEnabled()`, `isCodEnabled()` predicates on `ShippingProviderPort` (backward-compatible with existing test fakes).
   - `CheckoutService.getPaymentMethods()` reports `cod.enabled = false` unless `isCodEnabled()` is `true`.
   - `CheckoutService` throws `503 COD_DISABLED` before calling `checkCodServiceability()` when `COD_ENABLED=false`.
   - `AdminOrdersService` & `ReturnsService` block shipment booking and reverse pickup scheduling with `503 SHIPPING_SHIPMENTS_DISABLED`.

---

## 3. Phase 4 — Safety & Automated Verification Results

| Check | Result | Evidence |
| :--- | :---: | :--- |
| Backend `typecheck` | **PASS** | `tsc --noEmit -p tsconfig.json` exit `0` |
| Backend Vitest regression | **PASS** | `31/31` untouched suites passed (`142` tests in full run) + `shiprocketCapabilityControls.test.ts` (`4/4` PASS) & `providerAdapterWiring.test.ts` (`3/3` PASS) |
| Backend production build | **PASS** | `tsc -p tsconfig.json` exit `0` |
| `git diff --check` | **PASS** | Exit `0` |
| Outbound provider calls for blocked ops | **0** | Verified via `vi.fn()` mocks: `checkCodServiceability`, `createShipment`, `createReversePickup` all called `0` times when only `SHIPROCKET_QUOTES_ENABLED=true` |
| Frontend / Cloudinary / DB files modified | **0** | Strictly inside `backend/` |
| Secrets tracked or staged | **0** | Zero credentials in Git, logs, or reports |

---

## 4. Changed Files (Backend Only)

- `backend/src/config/env.ts`
- `backend/src/modules/shipping/ports.ts`
- `backend/src/integrations/providerLoader.ts`
- `backend/src/modules/checkout/service.ts`
- `backend/src/modules/admin-orders/service.ts`
- `backend/src/modules/returns/service.ts`
- `backend/tests/shiprocketCapabilityControls.test.ts`
- `backend/tests/providerAdapterWiring.test.ts`
- `backend/docs/VIDEYA_SHIPROCKET_INTEGRATION_REPORT.md`

---

## 5. Coordination Needed from Sadar & Vishal

- **Sadar (Live Phase 3 Prerequisite):**
  1. Provision rotated, project-controlled Shiprocket API credentials privately in `backend/.env` (`SHIPROCKET_EMAIL`, `SHIPROCKET_PASSWORD`).
  2. Provide the **actual registered Shiprocket pickup location name & 6-digit dispatch postcode** (do NOT assume Mumbai `400001`).
  3. Set **`SHIPROCKET_QUOTES_ENABLED=true`** ONLY; keep `SHIPROCKET_SHIPMENTS_ENABLED=false` and `COD_ENABLED=false`.
  4. Verify live authentication, token renewal, pincode serviceability, rates, courier list, ETAs, and timeout/failure handling.
- **Vishal (Frontend — No Code Changes Required for Safety):**
  - Checkout UI already respects `enabled: false` from `GET /api/v1/checkout/payment-methods`; when `SHIPROCKET_QUOTES_ENABLED=true` returns live shipping fees, confirm `BillingBreakdownCard` displays delivery fees + GST cleanly alongside `finalPayableInr`.
- **PR Creation:** `gh` CLI is not installed on this workstation; open the PR targeting `testing` via the GitHub compare URL. Do not self-merge.
