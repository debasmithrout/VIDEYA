import { ValidationError } from '../../utils/errors.js';
import { recordAdminMutationLog } from '../../utils/adminAudit.js';
import type { AdminAuditLogRepositoryPort } from '../auth/ports.js';
import type { AdminStaffRecord } from '../auth/types.js';
import type { TransactionalEmailService } from '../notifications/transactionalEmailService.js';
import type {
  AdminInventoryRepositoryPort,
  InventoryListFilter,
  StockMovementListFilter,
} from './ports.js';
import type {
  AdjustInventoryResult,
  InventoryVariantSummaryDto,
  StockMovementRecord,
  StockMovementType,
} from './types.js';

export class AdminInventoryService {
  constructor(
    private readonly repo: AdminInventoryRepositoryPort,
    private readonly auditRepo: AdminAuditLogRepositoryPort,
    private readonly transactionalEmail?: TransactionalEmailService
  ) {}

  async listInventory(filter: InventoryListFilter): Promise<{
    items: InventoryVariantSummaryDto[];
    total: number;
  }> {
    return this.repo.listVariantsSummary(filter);
  }

  async adjustVariantStock(
    actor: { staff: AdminStaffRecord; requestId?: string },
    variantId: string,
    input: {
      newQty?: number;
      deltaQty?: number;
      lowStockThreshold?: number;
      reason: string;
      movementType?: StockMovementType;
      idempotencyKey?: string;
    }
  ): Promise<AdjustInventoryResult> {
    const trimmedReason = input.reason.trim();
    if (trimmedReason.length < 3) {
      throw new ValidationError('A descriptive non-empty reason (at least 3 characters) is mandatory for stock adjustments.');
    }

    const hasNewQty = input.newQty !== undefined;
    const hasDelta = input.deltaQty !== undefined;
    if (!hasNewQty && !hasDelta) {
      throw new ValidationError('Provide either newQty or deltaQty to adjust variant stock.');
    }
    if (hasNewQty && hasDelta) {
      throw new ValidationError('Provide only one of newQty or deltaQty, not both.');
    }

    if (hasNewQty && (!Number.isInteger(input.newQty!) || input.newQty! < 0)) {
      throw new ValidationError('newQty must be an integer >= 0.');
    }
    if (hasDelta && !Number.isInteger(input.deltaQty!)) {
      throw new ValidationError('deltaQty must be an integer.');
    }
    if (
      input.lowStockThreshold !== undefined &&
      (!Number.isInteger(input.lowStockThreshold) || input.lowStockThreshold < 0)
    ) {
      throw new ValidationError('lowStockThreshold must be an integer >= 0.');
    }

    // Server always derives actor identity strictly from authenticated admin session, never body.
    const result = await this.repo.adjustVariantStockAtomic({
      variantId,
      newQty: input.newQty,
      deltaQty: input.deltaQty,
      lowStockThreshold: input.lowStockThreshold,
      reason: trimmedReason,
      movementType: input.movementType,
      idempotencyKey: input.idempotencyKey?.trim() || undefined,
      adminId: actor.staff.id,
      adminName: actor.staff.name,
      adminRole: actor.staff.role,
    });

    if (!result.replayed) {
      await recordAdminMutationLog({
        auditRepo: this.auditRepo,
        staff: actor.staff,
        action: 'inventory.stock_adjusted',
        resourceType: 'inventory_variant',
        resourceLabel: result.variant.sku,
        requestId: actor.requestId,
        beforeValue: { stockQty: result.movement.beforeQty },
        afterValue: {
          stockQty: result.movement.afterQty,
          deltaQty: result.movement.deltaQty,
          lowStockThreshold: result.variant.lowStockThreshold,
        },
        metadataJson: {
          variantId,
          reason: trimmedReason,
          movementId: result.movement.id,
        },
      });

      if (result.variant.stockQty <= result.variant.lowStockThreshold) {
        await this.transactionalEmail
          ?.notifyAdminLowStock({
            variantId: result.variant.variantId,
            sku: result.variant.sku,
            stockQty: result.variant.stockQty,
            lowStockThreshold: result.variant.lowStockThreshold,
          })
          .catch(() => undefined);
      }
    }

    return result;
  }

  async listStockMovements(filter: StockMovementListFilter): Promise<{
    items: StockMovementRecord[];
    total: number;
  }> {
    return this.repo.listStockMovements(filter);
  }
}
