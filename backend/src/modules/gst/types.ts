export type GstTaxMode = 'intra_state_cgst_sgst' | 'inter_state_igst';

export interface SellerTaxConfig {
  sellerState: string;
  sellerGstin: string;
  taxInclusive: boolean;
}

export interface ProductTaxRule {
  productId: string;
  hsnCode: string;
  gstRatePercent: number;
  weightGrams?: number;
}

export interface GstLineCalculationInput {
  lineId: string;
  productId: string;
  hsnCode: string | null | undefined;
  gstRatePercent: number | null | undefined;
  /** Line net amount in integer paise after product & coupon discounts. */
  lineNetAmountPaise: number;
}

export interface GstLineCalculationResult {
  lineId: string;
  productId: string;
  hsnCode: string;
  gstRatePercent: number;
  taxInclusive: boolean;
  taxableAmountPaise: number;
  cgstPaise: number;
  sgstPaise: number;
  igstPaise: number;
  totalTaxPaise: number;
  lineTotalWithTaxPaise: number;
  taxableAmountInr: number;
  cgstInr: number;
  sgstInr: number;
  igstInr: number;
  totalTaxInr: number;
  lineTotalWithTaxInr: number;
}

export interface GstOrderCalculationResult {
  taxMode: GstTaxMode;
  taxInclusive: boolean;
  sellerState: string;
  sellerGstin: string;
  supplyState: string;
  taxableAmountPaise: number;
  cgstPaise: number;
  sgstPaise: number;
  igstPaise: number;
  totalTaxPaise: number;
  totalWithTaxPaise: number;
  taxableAmountInr: number;
  cgstInr: number;
  sgstInr: number;
  igstInr: number;
  totalTaxInr: number;
  roundingAdjustmentInr: number;
  lines: GstLineCalculationResult[];
}
