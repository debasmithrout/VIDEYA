import type { SupabaseClient } from '@supabase/supabase-js';
import type { AppEnv } from '../../config/env.js';
import { ServiceUnavailableError } from '../../utils/errors.js';
import type { ProductTaxRepositoryPort } from './ports.js';
import type { ProductTaxRule, SellerTaxConfig } from './types.js';

const GSTIN_FORMAT_RE = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/;

interface DbSellerTaxSettingsRow {
  seller_state: string;
  seller_gstin: string;
  tax_inclusive: boolean;
  is_active: boolean;
}

interface DbProductTaxRuleRow {
  product_id: string;
  hsn_code: string;
  gst_rate_percent: number;
  weight_grams: number | null;
}

function taxUnavailableError(message: string): ServiceUnavailableError {
  return new ServiceUnavailableError(message, 'TAX_CONFIGURATION_UNAVAILABLE');
}

/**
 * Authoritative Supabase repository for `seller_tax_settings` and `product_tax_rules`.
 *
 * Production rule: when `NODE_ENV === 'production'`, fails closed (HTTP 503) on any database error,
 * timeout, missing active `seller_tax_settings` row, or invalid GSTIN — never falling back to env
 * GST variables. Non-production env fallback is allowed ONLY when DB client is unconfigured.
 */
export class SupabaseProductTaxRepository implements ProductTaxRepositoryPort {
  constructor(
    private readonly client: SupabaseClient | null,
    private readonly env: AppEnv
  ) {}

  public isConfigured(): boolean {
    if (this.env.nodeEnv === 'production') {
      return this.client !== null;
    }
    return this.client !== null || this.env.gst.configured;
  }

  public async getSellerTaxConfig(): Promise<SellerTaxConfig | null> {
    if (this.client !== null) {
      let data: DbSellerTaxSettingsRow | null = null;
      let queryError: unknown = null;

      try {
        const result = await this.client
          .from('seller_tax_settings')
          .select('seller_state, seller_gstin, tax_inclusive, is_active')
          .eq('is_active', true)
          .maybeSingle<DbSellerTaxSettingsRow>();
        data = result.data;
        queryError = result.error;
      } catch (err) {
        queryError = err;
      }

      if (queryError || !data) {
        throw taxUnavailableError(
          'Active seller GST configuration could not be loaded from database.'
        );
      }

      const gstin = data.seller_gstin?.trim().toUpperCase() ?? '';
      if (!data.seller_state || data.seller_state.trim().length < 2 || !GSTIN_FORMAT_RE.test(gstin)) {
        throw taxUnavailableError(
          'Database seller GST configuration is incomplete or has an invalid GSTIN.'
        );
      }

      return {
        sellerState: data.seller_state.trim(),
        sellerGstin: gstin,
        taxInclusive: Boolean(data.tax_inclusive),
      };
    }

    if (this.env.nodeEnv !== 'production' && this.env.gst.configured) {
      const gstin = (this.env.gst.sellerGstin ?? '').trim().toUpperCase();
      if (
        this.env.gst.sellerState &&
        this.env.gst.taxInclusive !== undefined &&
        GSTIN_FORMAT_RE.test(gstin)
      ) {
        return {
          sellerState: this.env.gst.sellerState.trim(),
          sellerGstin: gstin,
          taxInclusive: this.env.gst.taxInclusive,
        };
      }
    }

    throw taxUnavailableError('Authoritative seller GST configuration is unavailable.');
  }

  public async getTaxRulesForProducts(productIds: string[]): Promise<Map<string, ProductTaxRule>> {
    const uniqueIds = Array.from(new Set(productIds.map((id) => id.trim()).filter(Boolean)));
    if (uniqueIds.length === 0) {
      return new Map();
    }

    if (this.client === null) {
      throw taxUnavailableError(
        'Product HSN/GST tax rules require a configured Supabase connection.'
      );
    }

    let rows: DbProductTaxRuleRow[] | null = null;
    let queryError: unknown = null;

    try {
      const result = await this.client
        .from('product_tax_rules')
        .select('product_id, hsn_code, gst_rate_percent, weight_grams')
        .in('product_id', uniqueIds)
        .returns<DbProductTaxRuleRow[]>();
      rows = result.data;
      queryError = result.error;
    } catch (err) {
      queryError = err;
    }

    if (queryError) {
      throw taxUnavailableError('Failed to load authoritative product HSN/GST tax rules.');
    }

    const rules = new Map<string, ProductTaxRule>();
    for (const row of rows ?? []) {
      rules.set(row.product_id, {
        productId: row.product_id,
        hsnCode: row.hsn_code,
        gstRatePercent: Number(row.gst_rate_percent),
        ...(row.weight_grams !== null && row.weight_grams !== undefined
          ? { weightGrams: Number(row.weight_grams) }
          : {}),
      });
    }
    return rules;
  }
}
