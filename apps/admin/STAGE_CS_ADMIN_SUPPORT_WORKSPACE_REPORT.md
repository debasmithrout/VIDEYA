# VIDEYA — Stage CS: Admin Customer Support Workspace (Readiness Report — Blocked on RBAC/Backend)

**Date:** 2026-12-22
**Branch:** `feature/fe-stylish-3d-winterwear`
**Requirements Tracked:** `ROLE-006`, `SUPPORT-010..018`
**Status:** **`BLOCKED_BACKEND` / `BLOCKED_SCHEMA` / `BLOCKED_PROVIDER`**
**Reference Asset Check:** `VIDEYA AI Support Dashboard.png` and `VIDEYA Customer Support Dashboard.png` are **not present** in `VIDEYA`. No illustrative names, fake order IDs, or placeholder KPIs were hardcoded.

---

## 1. Verified RBAC Reality (`backend/src/modules/rbac/permissions.ts`)

Active backend roles (`5` total): `OWNER` (`36`), `MANAGER` (`28`), `INVENTORY_STAFF` (`7`), `ORDER_STAFF` (`12`), `CONTENT_STAFF` (`12`).
**`CUSTOMER_SUPPORT` does NOT exist** in either backend `permissions.ts` or frontend `AdminAuthContext.tsx` (`AdminRole`). **Do NOT activate via frontend-only code.**

## 2. Target Shared-App Admin Workspace (`SUPPORT-010..017`)

Once Dev & Sadar deliver verified role permissions, schemas, RLS, and APIs, integrate inside the **existing single Admin app** (`apps/admin`):
- Support Overview, Open Tickets, Callback Queue, Conversations, All Tickets, Knowledge Base, AI Assist (issue summaries & human-reviewed draft replies only).
- Authorized customer/order context panel (related queries, reviews, complaints, returns) with **least-privilege fields** — **zero unrestricted financial dumps, zero credentials/secrets, zero staff management or owner settings.**
- Assignment/reassignment (where permitted), internal support notes, immutable audit trail, `Call Customer` strictly tied to verified telephony capability, status transitions, `Mark as Resolved`, CSAT & real support metrics.
- **Explicit Holds (`SUPPORT-018`):** Automated outbound order-confirmation AI calls **DEFERRED**; Admin Sales AI Assistant **ON HOLD**; Support AI strictly separated from Gemini Content AI (`AI-001..009`).
