import { ConflictError, NotFoundError, ValidationError } from '../../utils/errors.js';
import { recordAdminMutationLog } from '../../utils/adminAudit.js';
import { parseIstTimestampMs, toIstIsoTimestamp } from '../../utils/ist.js';
import { assertSafeMediaUrl } from '../../utils/url.js';
import type { AdminCatalogRepositoryPort } from '../admin-catalog/ports.js';
import type { AdminAuditLogRepositoryPort } from '../auth/ports.js';
import type { AdminStaffRecord } from '../auth/types.js';
import type { GarmentSize } from '../catalog/types.js';
import type { AdminPreOrdersRepositoryPort } from './ports.js';
import type {
  PreOrderCampaignRecord,
  PreOrderCustomerRecord,
  PreOrderStatus,
} from './types.js';

const ALLOWED_PREORDER_TRANSITIONS: Readonly<
  Record<PreOrderStatus, ReadonlyArray<PreOrderStatus>>
> = {
  Draft: ['Scheduled', 'Open', 'Cancelled'],
  Scheduled: ['Open', 'Draft', 'Cancelled'],
  Open: ['Sold Out', 'Closed', 'Fulfillment', 'Cancelled'],
  'Sold Out': ['Closed', 'Fulfillment', 'Open', 'Cancelled'],
  Closed: ['Fulfillment', 'Open', 'Cancelled'],
  Fulfillment: ['Completed', 'Cancelled'],
  Completed: [],
  Cancelled: [],
};

export class AdminPreOrdersService {
  constructor(
    private readonly repo: AdminPreOrdersRepositoryPort,
    private readonly catalogRepo: AdminCatalogRepositoryPort,
    private readonly auditRepo: AdminAuditLogRepositoryPort
  ) {}

  private validateScheduleDates(
    openDateIst: string,
    closeDateIst: string,
    estimatedDispatchDateIst: string
  ): void {
    const openMs = parseIstTimestampMs(openDateIst, 'openDateIst');
    const closeMs = parseIstTimestampMs(closeDateIst, 'closeDateIst');
    const dispatchMs = parseIstTimestampMs(estimatedDispatchDateIst, 'estimatedDispatchDateIst');

    if (closeMs <= openMs) {
      throw new ValidationError('closeDateIst must be strictly after openDateIst in IST.');
    }
    if (dispatchMs < closeMs) {
      throw new ValidationError(
        'estimatedDispatchDateIst must be on or after closeDateIst in IST.'
      );
    }
  }

  async listCampaigns(): Promise<PreOrderCampaignRecord[]> {
    return this.repo.listCampaigns();
  }

  async getCampaignById(id: string): Promise<PreOrderCampaignRecord> {
    const campaign = await this.repo.findCampaignById(id);
    if (!campaign) {
      throw new NotFoundError(`Pre-order campaign "${id}" was not found.`);
    }
    return campaign;
  }

  async listCustomers(preOrderId: string): Promise<PreOrderCustomerRecord[]> {
    await this.getCampaignById(preOrderId);
    return this.repo.listCustomersByCampaignId(preOrderId);
  }

  async createCampaign(
    actor: { staff: AdminStaffRecord; requestId?: string },
    input: {
      productId: string | null;
      productName: string;
      skuPrefix: string;
      isNewDraft?: boolean;
      imageUrl?: string;
      preOrderPriceInr: number;
      openDateIst: string;
      closeDateIst: string;
      estimatedDispatchDateIst: string;
      maxQuantityLimit: number;
      enabled?: boolean;
      status?: PreOrderStatus;
      notes?: string;
    }
  ): Promise<PreOrderCampaignRecord> {
    if (!Number.isInteger(input.preOrderPriceInr) || input.preOrderPriceInr <= 0) {
      throw new ValidationError('preOrderPriceInr must be a positive integer.');
    }
    if (!Number.isInteger(input.maxQuantityLimit) || input.maxQuantityLimit <= 0) {
      throw new ValidationError('maxQuantityLimit must be a positive integer.');
    }

    this.validateScheduleDates(
      input.openDateIst,
      input.closeDateIst,
      input.estimatedDispatchDateIst
    );
    assertSafeMediaUrl(input.imageUrl, 'imageUrl');

    if (input.productId) {
      const product = await this.catalogRepo.findProductById(input.productId);
      if (!product) {
        throw new ValidationError(`Linked product "${input.productId}" does not exist.`);
      }
    }

    const created = await this.repo.createCampaign({
      productId: input.productId,
      productName: input.productName.trim(),
      skuPrefix: input.skuPrefix.trim().toUpperCase(),
      isNewDraft: input.isNewDraft ?? !input.productId,
      imageUrl: input.imageUrl?.trim() ?? '',
      preOrderPriceInr: input.preOrderPriceInr,
      openDateIst: input.openDateIst,
      closeDateIst: input.closeDateIst,
      estimatedDispatchDateIst: input.estimatedDispatchDateIst,
      maxQuantityLimit: input.maxQuantityLimit,
      enabled: input.enabled ?? false,
      status: input.status ?? 'Draft',
      notes: input.notes?.trim(),
    });

    await recordAdminMutationLog({
      auditRepo: this.auditRepo,
      staff: actor.staff,
      action: 'preorder.created',
      resourceType: 'preorder',
      resourceLabel: created.skuPrefix,
      requestId: actor.requestId,
      afterValue: created,
    });

    return created;
  }

  async updateCampaign(
    actor: { staff: AdminStaffRecord; requestId?: string },
    id: string,
    patch: Partial<{
      productName: string;
      preOrderPriceInr: number;
      openDateIst: string;
      closeDateIst: string;
      estimatedDispatchDateIst: string;
      maxQuantityLimit: number;
      status: PreOrderStatus;
      notes: string;
    }>
  ): Promise<PreOrderCampaignRecord> {
    const before = await this.getCampaignById(id);

    if (
      patch.status !== undefined &&
      patch.status !== before.status &&
      !ALLOWED_PREORDER_TRANSITIONS[before.status].includes(patch.status)
    ) {
      throw new ConflictError(
        `Invalid pre-order status transition from "${before.status}" to "${patch.status}".`,
        'INVALID_PREORDER_TRANSITION'
      );
    }

    if (
      patch.maxQuantityLimit !== undefined &&
      patch.maxQuantityLimit < before.reservedQty
    ) {
      throw new ConflictError(
        `maxQuantityLimit (${patch.maxQuantityLimit}) cannot be lower than already reservedQty (${before.reservedQty}).`,
        'PREORDER_LIMIT_BELOW_RESERVED'
      );
    }

    const openDateIst = patch.openDateIst ?? before.openDateIst;
    const closeDateIst = patch.closeDateIst ?? before.closeDateIst;
    const estimatedDispatchDateIst =
      patch.estimatedDispatchDateIst ?? before.estimatedDispatchDateIst;
    this.validateScheduleDates(openDateIst, closeDateIst, estimatedDispatchDateIst);

    const updated = await this.repo.updateCampaign(id, {
      ...(patch.productName !== undefined ? { productName: patch.productName.trim() } : {}),
      ...(patch.preOrderPriceInr !== undefined
        ? { preOrderPriceInr: patch.preOrderPriceInr }
        : {}),
      ...(patch.openDateIst !== undefined ? { openDateIst: patch.openDateIst } : {}),
      ...(patch.closeDateIst !== undefined ? { closeDateIst: patch.closeDateIst } : {}),
      ...(patch.estimatedDispatchDateIst !== undefined
        ? { estimatedDispatchDateIst: patch.estimatedDispatchDateIst }
        : {}),
      ...(patch.maxQuantityLimit !== undefined
        ? { maxQuantityLimit: patch.maxQuantityLimit }
        : {}),
      ...(patch.status !== undefined ? { status: patch.status } : {}),
      ...(patch.notes !== undefined ? { notes: patch.notes.trim() } : {}),
    });
    if (!updated) throw new NotFoundError(`Pre-order campaign "${id}" was not found.`);

    await recordAdminMutationLog({
      auditRepo: this.auditRepo,
      staff: actor.staff,
      action: 'preorder.updated',
      resourceType: 'preorder',
      resourceLabel: updated.skuPrefix,
      requestId: actor.requestId,
      beforeValue: before,
      afterValue: updated,
    });

    return updated;
  }

  async setPreOrderActive(
    actor: { staff: AdminStaffRecord; requestId?: string },
    id: string,
    enabled: boolean
  ): Promise<PreOrderCampaignRecord> {
    const before = await this.getCampaignById(id);
    const nextStatus: PreOrderStatus = enabled
      ? before.reservedQty >= before.maxQuantityLimit
        ? 'Sold Out'
        : 'Open'
      : before.status === 'Open'
        ? 'Closed'
        : before.status;

    const updated = await this.repo.updateCampaign(id, {
      enabled,
      status: nextStatus,
    });
    if (!updated) throw new NotFoundError(`Pre-order campaign "${id}" was not found.`);

    await recordAdminMutationLog({
      auditRepo: this.auditRepo,
      staff: actor.staff,
      action: enabled ? 'preorder.activated' : 'preorder.deactivated',
      resourceType: 'preorder',
      resourceLabel: updated.skuPrefix,
      requestId: actor.requestId,
      beforeValue: { enabled: before.enabled, status: before.status },
      afterValue: { enabled: updated.enabled, status: updated.status },
    });

    return updated;
  }

  async reserveAllocation(input: {
    preOrderId: string;
    orderNumber: string;
    customerName: string;
    customerEmail: string;
    size: GarmentSize;
    quantity: number;
    idempotencyKey?: string;
  }): Promise<{ campaign: PreOrderCampaignRecord; reservation: PreOrderCustomerRecord }> {
    if (!Number.isInteger(input.quantity) || input.quantity <= 0) {
      throw new ValidationError('Pre-order reservation quantity must be an integer >= 1.');
    }

    const campaign = await this.getCampaignById(input.preOrderId);
    if (!campaign.enabled || campaign.status !== 'Open') {
      throw new ConflictError(
        `Pre-order campaign "${campaign.productName}" is not open for allocation (status=${campaign.status}).`,
        'PREORDER_NOT_OPEN'
      );
    }

    const nowMs = Date.now();
    const openMs = parseIstTimestampMs(campaign.openDateIst, 'openDateIst');
    const closeMs = parseIstTimestampMs(campaign.closeDateIst, 'closeDateIst');
    if (nowMs < openMs) {
      throw new ConflictError(
        `Pre-order campaign "${campaign.productName}" does not open until ${campaign.openDateIst}.`,
        'PREORDER_NOT_STARTED'
      );
    }
    if (nowMs > closeMs) {
      throw new ConflictError(
        `Pre-order campaign "${campaign.productName}" window closed at ${campaign.closeDateIst}.`,
        'PREORDER_WINDOW_CLOSED'
      );
    }

    const existingCustomers = await this.repo.listCustomersByCampaignId(input.preOrderId);
    if (existingCustomers.some((c) => c.orderNumber === input.orderNumber)) {
      throw new ConflictError(
        `Order number "${input.orderNumber}" already has an allocation for this pre-order campaign.`,
        'DUPLICATE_PREORDER_RESERVATION'
      );
    }

    if (campaign.reservedQty + input.quantity > campaign.maxQuantityLimit) {
      throw new ConflictError(
        `Requested pre-order quantity (${input.quantity}) exceeds remaining allocation (${campaign.maxQuantityLimit - campaign.reservedQty}).`,
        'PREORDER_ALLOCATION_EXCEEDED'
      );
    }

    // Strictly isolated from regular `product_variants.stock_qty`
    return this.repo.reservePreOrderAtomic({
      ...input,
      reservedAtIst: toIstIsoTimestamp(nowMs),
    });
  }
}
