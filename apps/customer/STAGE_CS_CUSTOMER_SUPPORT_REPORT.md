# VIDEYA — Stage CS: Customer Support Center (Readiness Report — Blocked on Backend/Schema)

**Date:** 2026-12-22
**Branch:** `feature/fe-stylish-3d-winterwear`
**Requirements Tracked:** `SUPPORT-001..009`, `SUPPORT-018`
**Status:** **`BLOCKED_BACKEND` / `BLOCKED_SCHEMA` / `DEFERRED_TO_APPROVED_STAGE`**
**Reference Asset Check:** Searched `VIDEYA` for `VIDEYA AI Support Dashboard.png` and `VIDEYA Customer Support Dashboard.png` — **not found inside this repository**. Preserved all approved workflow requirements from Master Backlog without inventing missing visuals or fake data.

---

## 1. Backend Dependency Audit (`VIDEYA-testing-worktree/backend/src/modules/`)

Confirmed **absent** in verified backend:
- No `support` / `tickets` / `conversations` / `callbacks` / `knowledge-base` / `csat` module.
- No AI support orchestration endpoint (zero AI keys may ever be placed in `apps/customer`).
- No telephony/callback provider configured.

## 2. Preserved Mandatory Customer Scope (Ready to Build Once Contract Ships)

- **Entry points (`SUPPORT-001`):** Help & Support, Customer Account, My Orders, Order Detail, Order Tracking, `Get Help With This Order`.
- **Categories (`SUPPORT-002`):** `Order Related`, `Delivery & Tracking`, `Returns & Refunds`, `Product Query`, `Payment & COD`, `Other Issues`.
- **Order-context integration (`SUPPORT-003`–`004`):** Show authenticated customer's real product thumbnail, order ID, order/payment/shipment status, and verified ETA (only when backend supplies it); deep-link from Order Details into same thread; safe order context switching; never repeat-ask order ID; **strict server-side ownership enforcement (RLS + middleware)**.
- **AI Safety (`SUPPORT-005`–`006`):** Grounded strictly in approved policies & verified backend facts; zero fabricated tracking/ETA/payment/refunds; zero silent refunds, cancellations, or mutations without explicit human/API flow.
- **Human Callback Queue (`SUPPORT-007`–`009`):** Explicit customer consent, contact verification, real queue status/position/wait **only** when backend provides them, cancel/reschedule where supported, resolved status & CSAT feedback. **Zero fake countdowns, zero fake queue numbers, zero fake completed calls.**
- **Explicit Holds (`SUPPORT-018`):** Automated outbound order-confirmation AI calls remain **DEFERRED**. Customer Support AI is strictly separate from Admin Gemini Content AI (`AI-001..009`) and Admin Sales AI (**ON HOLD**).
