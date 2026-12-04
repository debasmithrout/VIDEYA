# VIDEYA — PHASE 3 BACKEND & DATABASE HANDOFF
## Checkout, Authoritative GST Billing, Cashfree Payments & Invoice Snapshots

**Target Owners:** Backend (`backend/*`, `services/python/*`) & Database/Integrations (`supabase/*`, `integrations/*`)  
**Client App:** `apps/customer/` (`src/services/checkoutService.ts`, `src/pages/CheckoutPage.tsx`, `BillingBreakdownCard.tsx`, `InvoicePreviewModal.tsx`)  
**Envelope Standard (`docs/API_CONTRACTS.md`):** `{ "success": boolean, "data": T | null, "error": { "code", "message", "details"? } | null }`

---

## 1. Endpoint Verification Status

Every checkout endpoint below is **PROPOSED / MISSING** in `backend/`. Frontend fails closed cleanly when backend quote or payment APIs are offline rather than inventing GST rates, prices, or payment confirmations.

| Endpoint | HTTP | Purpose | Auth Required |
|---|---|---|---|
| `/api/v1/checkout/cart/validate` | `POST` | Live variant stock check & authoritative unit prices | Optional (Guest) / Customer |
| `/api/v1/checkout/coupons/validate` | `POST` | Validate coupon rules, min order value, VIP eligibility | Customer Recommended |
| `/api/v1/checkout/quote` | `POST` | Authoritative billing quote (MRP, discounts, shipping, packaging, taxable value, CGST/SGST OR IGST, total) | Customer |
| `/api/v1/checkout/payment-methods` | `GET` | Payment method enablement (`cashfree_online`, `cod`, PIN serviceability) | Customer |
| `/api/v1/checkout/orders` | `POST` | Atomic idempotent order creation + stock reservation + Cashfree session | **Customer JWT/Cookie** |
| `/api/v1/checkout/payments/verify` | `POST` | Verify Cashfree payment status after gateway return | **Customer JWT/Cookie** |
| `/api/v1/webhooks/cashfree` | `POST` | Authoritative server-to-server Cashfree signature verification webhook | **HMAC Signature** |
| `/api/v1/customer/orders/:orderId` | `GET` | Order & billing status lookup (see Phase 2 handoff) | **Customer Owner Only** |
| `/api/v1/customer/orders/:orderId/invoice` | `GET` | Retrieve backend-generated GST Tax Invoice / PDF URL | **Customer Owner Only** |

---

## 2. Critical Financial & Accounting Principles

1. **Server-Side Price & GST Authority (Never Trust Client Totals):**
   - Frontend never submits price, discount, delivery fee, GST rate, or total payable.
   - Backend reads live prices from `products` / `product_variants`, validates HSN codes, tax-inclusive flags, and place-of-supply (`customer_state` vs `warehouse_state`) before calculating taxes.
2. **Mutual Exclusivity of CGST+SGST vs IGST:**
   - **Intra-State Supply:** `cgst_inr > 0`, `sgst_inr > 0`, `igst_inr = 0`.
   - **Inter-State Supply:** `igst_inr > 0`, `cgst_inr = 0`, `sgst_inr = 0`.
   - Backend MUST NEVER emit non-zero `CGST/SGST` and non-zero `IGST` on the same taxable line.
3. **Zero Double-Counting on Tax-Inclusive Pricing & Fees:**
   - Apparel SKUs priced inclusive of GST MUST back-calculate `taxable_value = payable / (1 + gst_rate)` accurately rather than adding tax on top of MRP.
   - Discounts MUST reduce taxable value properly per GST valuation rules before computing tax.
4. **Customer Delivery Fee vs. Actual Courier Settlement Expense:**
   - **Customer Delivery Fee (`delivery_fee_inr`):** What the customer pays on checkout (e.g., `₹0` above ₹9,999, `₹149` below).
   - **Actual Courier Expense (`actual_courier_cost_inr`):** Recorded later from Shiprocket shipping invoice/AWB reconciliation and stored separately in `financial_expenses` (Phase 4 Admin Selling & GST Count). **Never equate these two amounts.**
5. **Cashfree Security & Webhook Authority:**
   - `CASHFREE_APP_ID` and `CASHFREE_SECRET_KEY` live ONLY inside backend vaults.
   - An order MUST NEVER transition to `payment_status = 'paid'` solely from a client redirect callback — confirm via Cashfree signature-verified webhook (`/webhooks/cashfree`) OR authenticated backend `verify` query to Cashfree API.

---

## 3. Detailed API Specifications

### 3.1 `POST /api/v1/checkout/cart/validate`
- **Request:** `{ "items": [{ "productId": "prod-vdy-01", "size": "M", "colorName": "Midnight Navy", "quantity": 1 }] }`
- **Response (`200 OK`):** Returns `lines[]` with authoritative `mrpUnitInr`, `sellingUnitInr`, `unitDiscountInr`, `lineTotalInr`, `availableQty`, `availabilityStatus` (`in_stock | low_stock | out_of_stock | insufficient_stock`), `hsnCode`.

### 3.2 `POST /api/v1/checkout/coupons/validate`
- **Request:** `{ "code": "ATELIER10", "subtotalInr": 18990 }`
- **Validations:** Check active date window (IST), minimum order spend, global usage limits, per-customer usage limits, product scope, and prohibited VIP stacking rules.
- **Error Codes:** `422 INVALID_COUPON`, `422 COUPON_MIN_ORDER_NOT_MET`, `422 COUPON_USAGE_EXHAUSTED`.

### 3.3 `POST /api/v1/checkout/quote`
- **Request:** `{ "addressId": "addr_uuid", "couponCode": "ATELIER10", "items": [...] }`
- **Response (`200 OK`):** Full `CheckoutBillingQuote`:
  ```json
  {
    "success": true,
    "data": {
      "quoteId": "qt_89f12a",
      "currency": "INR",
      "taxMode": "intra_state_cgst_sgst",
      "shippingConfigurationAvailable": true,
      "taxConfigurationAvailable": true,
      "productMrpTotalInr": 22990,
      "productDiscountInr": 4000,
      "couponCode": "ATELIER10",
      "couponDiscountInr": 1899,
      "subtotalAfterDiscountsInr": 17091,
      "deliveryFeeInr": 0,
      "packagingFeeInr": 49,
      "otherChargesInr": 0,
      "taxableAmountInr": 15304,
      "cgstInr": 918,
      "sgstInr": 918,
      "igstInr": 0,
      "roundingAdjustmentInr": 0,
      "finalPayableInr": 17140,
      "taxInclusive": true,
      "deliveryMethodLabel": "Shiprocket Express Courier (24H Dispatch)",
      "estimatedDispatchText": "Dispatched within 24 hours (IST)"
    },
    "error": null
  }
  ```

### 3.4 `POST /api/v1/checkout/orders` *(Idempotent & Atomic)*
- **Headers:** `Authorization / HttpOnly Cookie`, **`Idempotency-Key: <uuid>`** (mandatory to prevent duplicate orders on double click or network retry).
- **Request:** `{ "idempotencyKey", "quoteId", "addressId", "couponCode", "paymentMethod": "cashfree_online" | "cod", "acceptedTerms": true, "items": [...] }`
- **Server Transaction Steps:**
  1. Check `idempotency_key` table — if previously committed, return existing order cleanly (`200`).
  2. Re-validate ownership of `addressId` (`customer_id = auth.uid()`).
  3. Lock variant rows `FOR UPDATE`, verify sufficient `stock_qty` (or pre-order reservation limits cleanly), decrement stock atomically.
  4. Insert immutable `orders`, `order_items`, `order_address_snapshots`, and `gst_tax_breakdowns` records.
  5. If `cashfree_online`: call Cashfree Create Order API -> return `paymentSessionId` & `paymentGatewayUrl` with `submissionState: "payment_pending"`.
  6. If `cod`: verify backend COD eligibility (`finalPayableInr <= cod_cap`, serviceable PIN), create initial order with `submissionState: "order_created_pending_confirm"`.
- **Errors:** `409 INSUFFICIENT_STOCK`, `409 QUOTE_EXPIRED`, `422 COD_NOT_SERVICEABLE`, `422 VALIDATION_ERROR`.

### 3.5 `POST /api/v1/checkout/payments/verify` & `POST /api/v1/webhooks/cashfree`
- Verify Cashfree signature (`x-webhook-signature` + timestamp).
- Record every attempt in `payment_attempts` and final ledger in `payment_transactions`.
- Only upon verified `PAID` event: update `orders.payment_status = 'paid'`, trigger invoice generation in `invoices`, and dispatch invoice email via `integrations/notifications`.

---

## 4. Required Database Entities (`supabase/*`)

1. `orders` (id, order_number UNIQUE, customer_id FK, idempotency_key UNIQUE, order_status, payment_status, payment_method, created_at)
2. `order_items` + `product_price_snapshots` (frozen SKU, HSN code, tax rate %, tax-inclusive flag, unit MRP, discount, line taxable value, line GST)
3. `order_address_snapshots` (frozen full_name, mobile, flat, street, landmark, city, state, pin_code, coordinates)
4. `discounts` & `coupon_usages` (coupon_id, customer_id, order_id, discount_applied_inr, used_at)
5. `shipping_charges` & `packaging_charges` (customer-facing `delivery_fee_inr` + `packaging_fee_inr`, completely separate from `financial_expenses.actual_courier_cost_inr`)
6. `gst_tax_breakdowns` (taxable_amount_inr, cgst_inr, sgst_inr, igst_inr, supply_state, origin_state)
7. `payment_transactions` & `payment_attempts` (provider `'cashfree' | 'cod'`, gateway_order_id, cf_payment_id, signature_verified boolean, status, amount_inr)
8. `invoices` (id, invoice_number UNIQUE, order_id UNIQUE FK, seller_gstin, taxable_value_inr, total_tax_inr, total_amount_inr, pdf_storage_path, issued_at)

All tables MUST enforce **Supabase RLS** restricting customer reads exclusively to `customer_id = auth.uid()`.
