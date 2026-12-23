import { parseIstOrIsoTimestamp } from '@/components/orders/orderDisplayHelpers';
import type { PreOrderCampaign, PreOrderStatus } from '@/types/admin';

export const PREORDER_STATUSES: readonly PreOrderStatus[] = [
  'Draft',
  'Scheduled',
  'Open',
  'Sold Out',
  'Closed',
  'Fulfillment',
  'Completed',
  'Cancelled',
] as const;

export function preOrderStatusTone(
  status: PreOrderStatus
): 'accent' | 'success' | 'warning' | 'error' | 'neutral' {
  if (status === 'Open' || status === 'Completed') return 'success';
  if (status === 'Scheduled' || status === 'Fulfillment') return 'accent';
  if (status === 'Sold Out' || status === 'Draft') return 'warning';
  if (status === 'Cancelled') return 'error';
  return 'neutral';
}

export interface PreOrderOverviewMetrics {
  totalCampaigns: number;
  openCount: number;
  scheduledCount: number;
  fulfillmentCount: number;
  completedOrCancelledCount: number;
  totalReservedUnits: number;
  totalCapacityUnits: number;
  totalPendingUnits: number;
  totalFulfilledUnits: number;
  estimatedReservedBookInr: number;
}

export function computePreOrderMetrics(preOrders: PreOrderCampaign[]): PreOrderOverviewMetrics {
  let openCount = 0;
  let scheduledCount = 0;
  let fulfillmentCount = 0;
  let completedOrCancelledCount = 0;
  let totalReservedUnits = 0;
  let totalCapacityUnits = 0;
  let totalPendingUnits = 0;
  let totalFulfilledUnits = 0;
  let estimatedReservedBookInr = 0;

  for (const p of preOrders) {
    if (p.status === 'Open') openCount += 1;
    else if (p.status === 'Scheduled') scheduledCount += 1;
    else if (p.status === 'Fulfillment') fulfillmentCount += 1;
    else if (p.status === 'Completed' || p.status === 'Cancelled') {
      completedOrCancelledCount += 1;
    }

    totalReservedUnits += p.reservedQty;
    totalCapacityUnits += p.maxQuantityLimit;
    totalPendingUnits += p.pendingQty;
    totalFulfilledUnits += p.fulfilledQty;
    estimatedReservedBookInr += p.reservedQty * p.preOrderPriceInr;
  }

  return {
    totalCampaigns: preOrders.length,
    openCount,
    scheduledCount,
    fulfillmentCount,
    completedOrCancelledCount,
    totalReservedUnits,
    totalCapacityUnits,
    totalPendingUnits,
    totalFulfilledUnits,
    estimatedReservedBookInr,
  };
}

export type PreOrderSortOption = 'openDateDesc' | 'reservedDesc' | 'priceDesc' | 'title';

export function filterAndSortPreOrders(
  preOrders: PreOrderCampaign[],
  criteria: {
    query: string;
    status: 'all' | PreOrderStatus;
    enabledFilter: 'all' | 'enabled' | 'disabled';
    sort: PreOrderSortOption;
  }
): PreOrderCampaign[] {
  const q = criteria.query.trim().toLowerCase();
  const filtered = preOrders.filter((p) => {
    if (criteria.status !== 'all' && p.status !== criteria.status) return false;
    if (criteria.enabledFilter === 'enabled' && !p.enabled) return false;
    if (criteria.enabledFilter === 'disabled' && p.enabled) return false;
    if (q) {
      const hay = `${p.productName} ${p.skuPrefix} ${p.id} ${p.status}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  return [...filtered].sort((a, b) => {
    if (criteria.sort === 'title') return a.productName.localeCompare(b.productName);
    if (criteria.sort === 'reservedDesc') return b.reservedQty - a.reservedQty;
    if (criteria.sort === 'priceDesc') return b.preOrderPriceInr - a.preOrderPriceInr;
    return parseIstOrIsoTimestamp(b.openDateIst) - parseIstOrIsoTimestamp(a.openDateIst);
  });
}

export function validatePreOrderDraft(campaign: PreOrderCampaign): Record<string, string> {
  const errs: Record<string, string> = {};
  if (campaign.productName.trim().length < 2) {
    errs.productName = 'Pre-order campaign title is required (at least 2 chars).';
  }
  if (campaign.skuPrefix.trim().length < 2) {
    errs.skuPrefix = 'SKU prefix is required.';
  }
  if (!Number.isFinite(campaign.preOrderPriceInr) || campaign.preOrderPriceInr <= 0) {
    errs.preOrderPriceInr = 'Pre-order unit price (INR) must exceed 0.';
  }
  if (!Number.isFinite(campaign.maxQuantityLimit) || campaign.maxQuantityLimit <= 0) {
    errs.maxQuantityLimit = 'Max allocation quantity must exceed 0.';
  }
  if (
    campaign.openDateIst &&
    campaign.closeDateIst &&
    parseIstOrIsoTimestamp(campaign.closeDateIst) <= parseIstOrIsoTimestamp(campaign.openDateIst)
  ) {
    errs.closeDateIst = 'Closing date/time (IST) must follow opening date/time (IST).';
  }
  if (!campaign.estimatedDispatchDateIst) {
    errs.estimatedDispatchDateIst = 'Estimated dispatch date is required.';
  }
  return errs;
}

export function maskCustomerEmailForOps(email?: string | null): string {
  if (!email) return '—';
  const [local, domain] = email.split('@');
  if (!local || !domain) return '***';
  const prefix = local.slice(0, Math.min(2, local.length));
  return `${prefix}***@${domain}`;
}
