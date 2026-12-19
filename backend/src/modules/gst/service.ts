import { ServiceUnavailableError, UnprocessableEntityError } from '../../utils/errors.js';
import type {
  GstLineCalculationInput,
  GstLineCalculationResult,
  GstOrderCalculationResult,
  GstTaxMode,
  SellerTaxConfig,
} from './types.js';

const GSTIN_FORMAT_RE = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;

export function normalizeIndianStateName(state: string): string {
  return state.trim().toLowerCase().replace(/\s+/g, ' ');
}

export function paiseToRoundedInr(paise: number): number {
  return Math.round(paise / 100);
}

export function inrToPaise(inr: number): number {
  return Math.round(inr * 100);
}

export interface PaiseToInrGstInput {
  taxMode: GstTaxMode;
  taxInclusive: boolean;
  taxableAmountPaise: number;
  cgstPaise: number;
  sgstPaise: number;
  igstPaise: number;
  totalTaxPaise?: number;
  totalWithTaxPaise: number;
}

export interface ProjectedInrGstBreakdown {
  taxableAmountInr: number;
  cgstInr: number;
  sgstInr: number;
  igstInr: number;
  totalTaxInr: number;
  totalWithTaxInr: number;
  roundingAdjustmentInr: number;
}

/**
 * Projects exact paise-level GST figures into integer-INR summary fields while strictly
 * preserving `taxableAmountInr + cgstInr + sgstInr + igstInr === totalWithTaxInr` (and symmetric
 * `cgstInr === sgstInr` in tax-inclusive intra-state mode) with zero rounding discrepancy.
 */
export function projectPaiseGstToInr(input: PaiseToInrGstInput): ProjectedInrGstBreakdown {
  const totalWithTaxInr = paiseToRoundedInr(input.totalWithTaxPaise);
  const aggregateTaxPaise =
    input.totalTaxPaise ?? input.cgstPaise + input.sgstPaise + input.igstPaise;

  if (input.taxMode === 'inter_state_igst') {
    if (input.taxInclusive) {
      const igstInr = paiseToRoundedInr(aggregateTaxPaise);
      const taxableAmountInr = totalWithTaxInr - igstInr;
      return {
        taxableAmountInr,
        cgstInr: 0,
        sgstInr: 0,
        igstInr,
        totalTaxInr: igstInr,
        totalWithTaxInr,
        roundingAdjustmentInr: 0,
      };
    }

    const taxableAmountInr = paiseToRoundedInr(input.taxableAmountPaise);
    const igstInr = totalWithTaxInr - taxableAmountInr;
    return {
      taxableAmountInr,
      cgstInr: 0,
      sgstInr: 0,
      igstInr,
      totalTaxInr: igstInr,
      totalWithTaxInr,
      roundingAdjustmentInr: 0,
    };
  }

  if (input.taxInclusive) {
    const halfTaxInr = paiseToRoundedInr(aggregateTaxPaise / 2);
    const cgstInr = halfTaxInr;
    const sgstInr = halfTaxInr;
    const totalTaxInr = cgstInr + sgstInr;
    const taxableAmountInr = totalWithTaxInr - totalTaxInr;
    return {
      taxableAmountInr,
      cgstInr,
      sgstInr,
      igstInr: 0,
      totalTaxInr,
      totalWithTaxInr,
      roundingAdjustmentInr: totalWithTaxInr - (taxableAmountInr + cgstInr + sgstInr),
    };
  }

  const taxableAmountInr = paiseToRoundedInr(input.taxableAmountPaise);
  const totalTaxInr = totalWithTaxInr - taxableAmountInr;
  const cgstInr = Math.ceil(totalTaxInr / 2);
  const sgstInr = totalTaxInr - cgstInr;
  return {
    taxableAmountInr,
    cgstInr,
    sgstInr,
    igstInr: 0,
    totalTaxInr,
    totalWithTaxInr,
    roundingAdjustmentInr: 0,
  };
}

/**
 * Validates that authoritative seller tax configuration is complete without ever inventing
 * GSTINs, seller state, or tax-inclusive/exclusive defaults.
 */
export function assertValidSellerTaxConfig(
  config: SellerTaxConfig | null | undefined
): asserts config is SellerTaxConfig {
  if (!config) {
    throw new ServiceUnavailableError(
      'Seller GST registration and tax configuration are unavailable.',
      'TAX_CONFIGURATION_UNAVAILABLE'
    );
  }
  if (!config.sellerState || config.sellerState.trim().length < 2) {
    throw new ServiceUnavailableError(
      'Seller registered state is missing from GST configuration.',
      'TAX_CONFIGURATION_UNAVAILABLE'
    );
  }
  if (!config.sellerGstin || !GSTIN_FORMAT_RE.test(config.sellerGstin.trim().toUpperCase())) {
    throw new ServiceUnavailableError(
      'Seller GSTIN is missing or invalid in GST configuration.',
      'TAX_CONFIGURATION_UNAVAILABLE'
    );
  }
  if (typeof config.taxInclusive !== 'boolean') {
    throw new ServiceUnavailableError(
      'GST pricing mode (inclusive vs exclusive) must be explicitly configured.',
      'TAX_CONFIGURATION_UNAVAILABLE'
    );
  }
}

export class GstCalculationService {
  /**
   * Determines intra-state (CGST + SGST) vs inter-state (IGST) supply strictly from seller & destination states.
   */
  public resolveTaxMode(sellerState: string, supplyState: string): GstTaxMode {
    const normalizedSeller = normalizeIndianStateName(sellerState);
    const normalizedSupply = normalizeIndianStateName(supplyState);
    if (!normalizedSupply) {
      throw new UnprocessableEntityError(
        'Customer shipping state is required for GST place-of-supply calculation.',
        'MISSING_SUPPLY_STATE'
      );
    }
    return normalizedSeller === normalizedSupply ? 'intra_state_cgst_sgst' : 'inter_state_igst';
  }

  /**
   * Computes exact paise-level GST breakdowns per line and aggregated at the order level.
   * Rejects missing/invalid HSN codes, missing/negative/excessive GST rates, or missing tax config.
   */
  public calculateOrderGst(params: {
    sellerConfig: SellerTaxConfig | null | undefined;
    supplyState: string;
    lines: GstLineCalculationInput[];
  }): GstOrderCalculationResult {
    assertValidSellerTaxConfig(params.sellerConfig);

    if (params.lines.length === 0) {
      throw new UnprocessableEntityError(
        'Cannot calculate GST for an empty line list.',
        'EMPTY_TAX_LINES'
      );
    }

    const taxMode = this.resolveTaxMode(params.sellerConfig.sellerState, params.supplyState);
    const taxInclusive = params.sellerConfig.taxInclusive;

    const calculatedLines: GstLineCalculationResult[] = [];
    let taxableAmountPaise = 0;
    let cgstPaise = 0;
    let sgstPaise = 0;
    let igstPaise = 0;
    let totalTaxPaise = 0;
    let totalWithTaxPaise = 0;

    for (const line of params.lines) {
      if (!line.hsnCode || line.hsnCode.trim().length < 4) {
        throw new UnprocessableEntityError(
          `Authoritative HSN code is missing for product ${line.productId}.`,
          'PRODUCT_TAX_CONFIGURATION_MISSING',
          { productId: line.productId }
        );
      }

      if (
        line.gstRatePercent === null ||
        line.gstRatePercent === undefined ||
        !Number.isFinite(line.gstRatePercent) ||
        line.gstRatePercent < 0 ||
        line.gstRatePercent > 40
      ) {
        throw new UnprocessableEntityError(
          `Authoritative GST rate is missing or invalid for product ${line.productId}.`,
          'PRODUCT_TAX_CONFIGURATION_MISSING',
          { productId: line.productId }
        );
      }

      if (!Number.isInteger(line.lineNetAmountPaise) || line.lineNetAmountPaise < 0) {
        throw new UnprocessableEntityError(
          `Invalid line net amount for GST calculation on product ${line.productId}.`,
          'INVALID_TAXABLE_AMOUNT'
        );
      }

      const rateBps = Math.round(line.gstRatePercent * 100);
      let lineTaxablePaise: number;
      let lineTaxPaise: number;
      let lineWithTaxPaise: number;

      if (taxInclusive) {
        lineTaxablePaise = Math.round((line.lineNetAmountPaise * 10_000) / (10_000 + rateBps));
        lineTaxPaise = line.lineNetAmountPaise - lineTaxablePaise;
        lineWithTaxPaise = line.lineNetAmountPaise;
      } else {
        lineTaxablePaise = line.lineNetAmountPaise;
        lineTaxPaise = Math.round((line.lineNetAmountPaise * rateBps) / 10_000);
        lineWithTaxPaise = lineTaxablePaise + lineTaxPaise;
      }

      let lineCgstPaise = 0;
      let lineSgstPaise = 0;
      let lineIgstPaise = 0;

      if (taxMode === 'intra_state_cgst_sgst') {
        lineCgstPaise = Math.floor(lineTaxPaise / 2);
        lineSgstPaise = lineTaxPaise - lineCgstPaise;
      } else {
        lineIgstPaise = lineTaxPaise;
      }

      taxableAmountPaise += lineTaxablePaise;
      cgstPaise += lineCgstPaise;
      sgstPaise += lineSgstPaise;
      igstPaise += lineIgstPaise;
      totalTaxPaise += lineTaxPaise;
      totalWithTaxPaise += lineWithTaxPaise;

      const projectedLine = projectPaiseGstToInr({
        taxMode,
        taxInclusive,
        taxableAmountPaise: lineTaxablePaise,
        cgstPaise: lineCgstPaise,
        sgstPaise: lineSgstPaise,
        igstPaise: lineIgstPaise,
        totalTaxPaise: lineTaxPaise,
        totalWithTaxPaise: lineWithTaxPaise,
      });

      calculatedLines.push({
        lineId: line.lineId,
        productId: line.productId,
        hsnCode: line.hsnCode.trim(),
        gstRatePercent: line.gstRatePercent,
        taxInclusive,
        taxableAmountPaise: lineTaxablePaise,
        cgstPaise: lineCgstPaise,
        sgstPaise: lineSgstPaise,
        igstPaise: lineIgstPaise,
        totalTaxPaise: lineTaxPaise,
        lineTotalWithTaxPaise: lineWithTaxPaise,
        taxableAmountInr: projectedLine.taxableAmountInr,
        cgstInr: projectedLine.cgstInr,
        sgstInr: projectedLine.sgstInr,
        igstInr: projectedLine.igstInr,
        totalTaxInr: projectedLine.totalTaxInr,
        lineTotalWithTaxInr: projectedLine.totalWithTaxInr,
      });
    }

    const projectedOrder = projectPaiseGstToInr({
      taxMode,
      taxInclusive,
      taxableAmountPaise,
      cgstPaise,
      sgstPaise,
      igstPaise,
      totalTaxPaise,
      totalWithTaxPaise,
    });

    return {
      taxMode,
      taxInclusive,
      sellerState: params.sellerConfig.sellerState.trim(),
      sellerGstin: params.sellerConfig.sellerGstin.trim().toUpperCase(),
      supplyState: params.supplyState.trim(),
      taxableAmountPaise,
      cgstPaise,
      sgstPaise,
      igstPaise,
      totalTaxPaise,
      totalWithTaxPaise,
      taxableAmountInr: projectedOrder.taxableAmountInr,
      cgstInr: projectedOrder.cgstInr,
      sgstInr: projectedOrder.sgstInr,
      igstInr: projectedOrder.igstInr,
      totalTaxInr: projectedOrder.totalTaxInr,
      roundingAdjustmentInr: projectedOrder.roundingAdjustmentInr,
      lines: calculatedLines,
    };
  }
}
