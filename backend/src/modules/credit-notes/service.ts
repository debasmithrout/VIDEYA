import crypto from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { OrderRecord } from '../orders/types.js';

export interface CreditNoteIssueInput {
  order: OrderRecord;
  returnId?: string | null;
  refundId: string;
  refundAmountPaise: number;
}

export interface CreditNoteLifecyclePort {
  issueForRefund(input: CreditNoteIssueInput): Promise<{
    created: boolean;
    replayed: boolean;
    creditNoteNumber?: string;
  }>;
}

/**
 * Computes exact integer-paise pro-rata GST reversal for a refund amount.
 * Preserves statutory invariant: taxable + cgst + sgst + igst === refundBasisPaise.
 */
export function computeProRataCreditNoteReversal(
  order: OrderRecord,
  refundAmountPaise: number
): {
  taxableReversalPaise: number;
  cgstReversalPaise: number;
  sgstReversalPaise: number;
  igstReversalPaise: number;
} {
  const b = order.billing;
  const orderProductNet =
    b.taxableAmountPaise + b.cgstPaise + b.sgstPaise + b.igstPaise;
  if (orderProductNet <= 0 || refundAmountPaise <= 0) {
    return {
      taxableReversalPaise: 0,
      cgstReversalPaise: 0,
      sgstReversalPaise: 0,
      igstReversalPaise: 0,
    };
  }
  const basis = Math.min(refundAmountPaise, orderProductNet);

  // Use exact integer-paise rational allocation (avoiding independent float rounding drift
  // between linked refund GST reversal and credit-note tax records).
  const totalTaxOnOrder = b.cgstPaise + b.sgstPaise + b.igstPaise;
  const totalTaxReversal = Math.floor((totalTaxOnOrder * basis + Math.floor(orderProductNet / 2)) / orderProductNet);

  let cgstReversalPaise = 0;
  let sgstReversalPaise = 0;
  let igstReversalPaise = 0;

  if (b.igstPaise > 0) {
    igstReversalPaise = totalTaxReversal;
  } else {
    cgstReversalPaise = Math.floor(totalTaxReversal / 2);
    sgstReversalPaise = totalTaxReversal - cgstReversalPaise;
  }

  const taxableReversalPaise = Math.max(0, basis - totalTaxReversal);

  return {
    taxableReversalPaise,
    cgstReversalPaise,
    sgstReversalPaise,
    igstReversalPaise,
  };
}

export class SupabaseCreditNoteLifecycleService implements CreditNoteLifecyclePort {
  constructor(private readonly client: SupabaseClient | null) {}

  public async issueForRefund(input: CreditNoteIssueInput) {
    if (!this.client) return { created: false, replayed: false };
    if (!input.order.invoiceNumber) {
      // Do not issue a credit note without an original invoice number.
      return { created: false, replayed: false };
    }

    const reversal = computeProRataCreditNoteReversal(input.order, input.refundAmountPaise);
    const shortHash = crypto
      .createHash('sha256')
      .update(input.refundId)
      .digest('hex')
      .slice(0, 6)
      .toUpperCase();
    const safeOrderNo = input.order.orderNumber.replace(/[^A-Za-z0-9-]/g, '');
    const creditNoteNumber = `CN-${safeOrderNo}-${shortHash}`;

    const { data, error } = await this.client.rpc('issue_credit_note_atomic', {
      p_order_id: input.order.id,
      p_return_id: input.returnId ?? null,
      p_refund_id: input.refundId,
      p_credit_note_number: creditNoteNumber,
      p_taxable_reversal_paise: reversal.taxableReversalPaise,
      p_cgst_reversal_paise: reversal.cgstReversalPaise,
      p_sgst_reversal_paise: reversal.sgstReversalPaise,
      p_igst_reversal_paise: reversal.igstReversalPaise,
    });

    if (error || !data || typeof data !== 'object') {
      return { created: false, replayed: false };
    }
    const rec = data as Record<string, unknown>;
    return {
      created: Boolean(rec.created),
      replayed: Boolean(rec.replayed),
      creditNoteNumber,
    };
  }
}
