# VIDEYA — GST PDF Invoice Verification & Layout Correction Report

**Branch:** `fix/be-gst-invoice-pdf-layout` (branched off `feat/be-google-smtp-local-testing` @ `d49ac218d8e4045b8278250a6c997f9435bb1106`)  
**Scope:** Backend-only (`backend/`). Zero modifications to `apps/`, `supabase/`, `integrations/`, or root `docs/`.  
**Live Emails Sent:** **0** (`EMAIL_LIVE_SEND_ENABLED=false` preserved on disk).

---

## 1. Issues Fixed in `backend/src/modules/orders/invoicePdf.ts`

1. **SGST Total / Grand Total box overlap eliminated:**
   - **Root cause:** Regular rows stepped down by `13pt`, while the Grand Total gray rectangle extended `14pt` above its baseline — covering the `SGST Total` row by `1pt`.
   - **Fix:** Dynamic summary height calculation (`regularRows * 16 + 12 + 24 + 18`), wider summary columns (`x = 282..555`, `labelX = 290`, `valueX = 472`), `16pt` row height, and an explicit `12pt` pre-gap before the Grand Total box top edge.
   - **Programmatic assertion:** Verified in `invoicePdf.test.ts` that `sgstY > totalGstY + 12` and `totalGstY > grandTotalBoxTopY + 4`.
2. **Accurate GST terminology:**
   - Replaced misleading `Taxable Value (Tax Inclusive)` with **`Taxable Value (Excluding GST)`**.
   - Added explicit **`Total GST`** row and changed final label to **`GRAND TOTAL (GST Inclusive)`**.
   - Displays individual half-rates (`CGST Total (6%)`, `SGST Total (6%)`) or full rate (`IGST Total (12%)`) when all lines share a single GST rate; omits single rate on mixed-rate invoices.
3. **Removed premature statutory claim & added test banner:**
   - Replaced `TAX INVOICE (GST COMPLIANT)` with **`TAX INVOICE`** (statutory compliance requires CA sign-off).
   - Added opt-in `isTestInvoice?: boolean` rendering a prominent **`TEST INVOICE - NOT FOR TAX PURPOSES (SYNTHETIC VERIFICATION DOCUMENT)`** banner and matching footer.
4. **Improved invoice metadata (never inventing registration details):**
   - Added optional `sellerLegalName` and `sellerAddressLines` (displays `Registered Address: Pending configuration` when unconfigured).
   - Formatted ISO invoice dates into readable IST timestamps (`DD MMM YYYY, HH:MM AM/PM IST`).
   - Appended official 2-digit Indian GST State Codes (`Maharashtra (State Code: 27)`, `Delhi (State Code: 07)`, etc.).
   - Added `Page X of Y` footer numbering across all pages.

---

## 2. Exact Paise-Level GST Calculation Audit (`GstCalculationService`)

Verified against the synthetic invoice (`MRP 14,000 - catalog discount 1,000 - coupon discount 500 = 12,500`, `12%` inclusive, intra-state):

| Metric | Exact Paise | INR Equivalent |
| --- | --- | --- |
| Net Payable (GST Inclusive) | `1,250,000` | `12,500.00` |
| Taxable Value (Excluding GST) | `1,116,071` | `11,160.71` |
| CGST (`6%`) | `66,964` | `669.64` |
| SGST (`6%`) | `66,965` | `669.65` |
| Total GST (`12%`) | `133,929` | `1,339.29` |
| **Exact Paise Sum Check** | **`1,250,000`** | **`12,500.00` (0 paise drift)** |

**CA Approval Finding — Whole-Rupee Display Rounding (`paiseToRoundedInr`):**
- When each field is independently rounded to whole INR via `Math.round(paise / 100)`:
  - `taxableInr` = `11,161`, `cgstInr` = `670`, `sgstInr` = `670` → **Sum = `12,501`** (`+₹1` display rounding drift vs. `12,500` payable).
- Existing `GstCalculationService` and `paiseToRoundedInr` were **not** silently altered. CA sign-off is required on whether invoices should display **exact paise (2 decimals)** or a **statutory rounding-adjustment line item**.

---

## 3. Local Synthetic PDF Scenarios Verified

Generated outside Git (`scratch/gst-pdfs/`) using `isTestInvoice: true` (all valid PDF 1.4 with verified `startxref` byte offsets):

| File | Bytes | Pages | `xrefOk` | Coverage |
| --- | --- | --- | --- | --- |
| `01-intra-state-test.pdf` | `5,201` | `1` | `true` | Intra-state `CGST+SGST (6%+6%)`, catalog & coupon discounts, test banner |
| `02-inter-state-shipping-test.pdf` | `5,052` | `1` | `true` | Inter-state `IGST (12%)`, `Delhi (State Code: 07)`, shipping/packaging fees |
| `03-multi-rate-long-multipage-test.pdf` | `17,813` | `2` | `true` | 16 items, long titles, mixed `12%` & `5%` GST rates, multi-page `Page 1 of 2` / `Page 2 of 2` |

*Note:* Actual rasterized visual inspection of the newly generated scratch PDFs in a PDF viewer is still recommended for Dev prior to merging into `testing`.

---

## 4. Pending CA & Configuration Requirements

1. Actual registered legal entity name, registered address, and verified Seller GSTIN.
2. CA confirmation of applicable HSN codes & GST rates per garment category/price slab.
3. CA approval of statutory invoice rounding policy (exact 2-decimal paise display vs. whole-rupee rounding adjustment line).
4. Statutory invoice sequence format (FY prefix, <=16 characters per GST rules).

---

## 5. Verification Results

- `npm.cmd --prefix backend run typecheck`: **PASS (`0`)**
- `npm.cmd --prefix backend test`: **PASS (`0`) — 36/36 test files, 162/162 tests** (`13.37s`)
- `npm.cmd --prefix backend run build`: **PASS (`0`)**
- `git diff --check`: **PASS (`0`)**
- `feat/be-google-smtp-local-testing` remains untouched at `d49ac218d8e4045b8278250a6c997f9435bb1106`.
