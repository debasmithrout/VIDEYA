import { ConflictError, NotFoundError, ValidationError } from '../../utils/errors.js';
import { recordAdminMutationLog } from '../../utils/adminAudit.js';
import { parseIstTimestampMs } from '../../utils/ist.js';
import { assertSafeMediaUrl } from '../../utils/url.js';
import type { AdminCatalogRepositoryPort } from '../admin-catalog/ports.js';
import type { AdminAuditLogRepositoryPort } from '../auth/ports.js';
import type { AdminStaffRecord } from '../auth/types.js';
import type { AdminCollectionsRepositoryPort } from './ports.js';
import type { AdminCollectionRecord, DropPhase, DropScheduleRecord } from './types.js';

export class AdminCollectionsService {
  constructor(
    private readonly repo: AdminCollectionsRepositoryPort,
    private readonly catalogRepo: AdminCatalogRepositoryPort,
    private readonly auditRepo: AdminAuditLogRepositoryPort
  ) {}

  private async validateLinkedProductsExist(productIds: string[]): Promise<string[]> {
    const blockedReasons: string[] = [];
    for (const id of productIds) {
      const product = await this.catalogRepo.findProductById(id);
      if (!product) {
        throw new ValidationError(`Referenced product "${id}" does not exist.`, { productId: id });
      }
      if (product.status !== 'published') {
        blockedReasons.push(`Product "${product.name}" is in "${product.status}" status.`);
      }
    }
    return blockedReasons;
  }

  // ---- Collections ----

  async listCollections(includeUnpublished: boolean): Promise<AdminCollectionRecord[]> {
    const items = await this.repo.listCollections(includeUnpublished);
    if (!includeUnpublished) {
      const now = Date.now();
      return items.filter(
        (c) =>
          c.published &&
          !c.archived &&
          parseIstTimestampMs(c.launchDateIst, 'launchDateIst') <= now &&
          (!c.closingDateIst || parseIstTimestampMs(c.closingDateIst, 'closingDateIst') > now)
      );
    }
    return items;
  }

  async getCollectionById(id: string): Promise<AdminCollectionRecord> {
    const found = await this.repo.findCollectionById(id);
    if (!found) throw new NotFoundError(`Collection "${id}" was not found.`);
    return found;
  }

  async createCollection(
    actor: { staff: AdminStaffRecord; requestId?: string },
    input: {
      slug: string;
      title: string;
      description?: string;
      coverImageUrl?: string;
      productIds?: string[];
      sortOrder?: number;
      published?: boolean;
      launchDateIst: string;
      closingDateIst?: string | null;
    }
  ): Promise<AdminCollectionRecord> {
    const slug = input.slug.trim().toLowerCase();
    const existing = await this.repo.findCollectionBySlug(slug);
    if (existing) {
      throw new ConflictError(`Collection slug "${slug}" already exists.`, 'DUPLICATE_SLUG');
    }

    const launchMs = parseIstTimestampMs(input.launchDateIst, 'launchDateIst');
    if (input.closingDateIst) {
      const closeMs = parseIstTimestampMs(input.closingDateIst, 'closingDateIst');
      if (closeMs <= launchMs) {
        throw new ValidationError('closingDateIst must be strictly after launchDateIst.');
      }
    }

    const productIds = Array.from(new Set(input.productIds ?? []));
    if (productIds.length > 0) {
      await this.validateLinkedProductsExist(productIds);
    }

    assertSafeMediaUrl(input.coverImageUrl, 'coverImageUrl');
    const created = await this.repo.createCollection({
      slug,
      title: input.title.trim(),
      description: input.description?.trim() ?? '',
      coverImageUrl: input.coverImageUrl?.trim() ?? '',
      productIds,
      sortOrder: input.sortOrder ?? 0,
      published: input.published ?? false,
      archived: false,
      launchDateIst: input.launchDateIst,
      closingDateIst: input.closingDateIst ?? null,
    });

    await recordAdminMutationLog({
      auditRepo: this.auditRepo,
      staff: actor.staff,
      action: 'collection.created',
      resourceType: 'collection',
      resourceLabel: created.slug,
      requestId: actor.requestId,
      afterValue: created,
    });

    return created;
  }

  async updateCollection(
    actor: { staff: AdminStaffRecord; requestId?: string },
    id: string,
    patch: Partial<{
      title: string;
      description: string;
      coverImageUrl: string;
      productIds: string[];
      sortOrder: number;
      launchDateIst: string;
      closingDateIst: string | null;
    }>
  ): Promise<AdminCollectionRecord> {
    const before = await this.getCollectionById(id);

    if (patch.coverImageUrl !== undefined) {
      assertSafeMediaUrl(patch.coverImageUrl, 'coverImageUrl');
    }
    const launchDateIst = patch.launchDateIst ?? before.launchDateIst;
    const closingDateIst =
      patch.closingDateIst !== undefined ? patch.closingDateIst : before.closingDateIst;
    const launchMs = parseIstTimestampMs(launchDateIst, 'launchDateIst');
    if (closingDateIst && parseIstTimestampMs(closingDateIst, 'closingDateIst') <= launchMs) {
      throw new ValidationError('closingDateIst must be strictly after launchDateIst.');
    }

    let productIds = patch.productIds;
    if (productIds !== undefined) {
      productIds = Array.from(new Set(productIds));
      await this.validateLinkedProductsExist(productIds);
    }

    const updated = await this.repo.updateCollection(id, {
      ...(patch.title !== undefined ? { title: patch.title.trim() } : {}),
      ...(patch.description !== undefined ? { description: patch.description.trim() } : {}),
      ...(patch.coverImageUrl !== undefined ? { coverImageUrl: patch.coverImageUrl.trim() } : {}),
      ...(productIds !== undefined ? { productIds } : {}),
      ...(patch.sortOrder !== undefined ? { sortOrder: patch.sortOrder } : {}),
      ...(patch.launchDateIst !== undefined ? { launchDateIst: patch.launchDateIst } : {}),
      ...(patch.closingDateIst !== undefined ? { closingDateIst: patch.closingDateIst } : {}),
    });
    if (!updated) throw new NotFoundError(`Collection "${id}" was not found.`);

    await recordAdminMutationLog({
      auditRepo: this.auditRepo,
      staff: actor.staff,
      action: 'collection.updated',
      resourceType: 'collection',
      resourceLabel: updated.slug,
      requestId: actor.requestId,
      beforeValue: before,
      afterValue: updated,
    });

    return updated;
  }

  async setCollectionPublishState(
    actor: { staff: AdminStaffRecord; requestId?: string },
    id: string,
    options: { published: boolean; archived?: boolean }
  ): Promise<AdminCollectionRecord> {
    const before = await this.getCollectionById(id);
    const updated = await this.repo.updateCollection(id, {
      published: options.published,
      ...(options.archived !== undefined ? { archived: options.archived } : {}),
    });
    if (!updated) throw new NotFoundError(`Collection "${id}" was not found.`);

    await recordAdminMutationLog({
      auditRepo: this.auditRepo,
      staff: actor.staff,
      action: options.archived
        ? 'collection.archived'
        : options.published
          ? 'collection.activated'
          : 'collection.deactivated',
      resourceType: 'collection',
      resourceLabel: updated.slug,
      requestId: actor.requestId,
      beforeValue: { published: before.published, archived: before.archived },
      afterValue: { published: updated.published, archived: updated.archived },
    });

    return updated;
  }

  // ---- Drops ----

  async listDrops(includeUnpublished: boolean): Promise<DropScheduleRecord[]> {
    const items = await this.repo.listDrops(includeUnpublished);
    if (!includeUnpublished) {
      return items.filter((d) => d.published && d.phase === 'live');
    }
    return items;
  }

  async listUpcomingDrops(): Promise<DropScheduleRecord[]> {
    const items = await this.repo.listDrops(false);
    return items
      .filter((d) => d.published && d.phase === 'upcoming')
      .sort((a, b) => Date.parse(a.launchDateIst) - Date.parse(b.launchDateIst));
  }

  async getDropById(id: string): Promise<DropScheduleRecord> {
    const drop = await this.repo.findDropById(id);
    if (!drop) throw new NotFoundError(`Drop "${id}" was not found.`);
    return drop;
  }

  async createDrop(
    actor: { staff: AdminStaffRecord; requestId?: string },
    input: {
      code: string;
      title: string;
      launchDateIst: string;
      endDateIst: string;
      campaignBannerUrl?: string;
      productIds?: string[];
      preOrderEnabled?: boolean;
    }
  ): Promise<DropScheduleRecord> {
    const code = input.code.trim().toUpperCase();
    const existing = await this.repo.findDropByCode(code);
    if (existing) {
      throw new ConflictError(`Drop code "${code}" already exists.`, 'DUPLICATE_DROP_CODE');
    }

    const launchMs = parseIstTimestampMs(input.launchDateIst, 'launchDateIst');
    const endMs = parseIstTimestampMs(input.endDateIst, 'endDateIst');
    if (endMs <= launchMs) {
      throw new ValidationError('Drop endDateIst must be strictly after launchDateIst.');
    }

    assertSafeMediaUrl(input.campaignBannerUrl, 'campaignBannerUrl');
    const productIds = Array.from(new Set(input.productIds ?? []));
    const blockedReasons = productIds.length > 0 ? await this.validateLinkedProductsExist(productIds) : [];

    const created = await this.repo.createDrop({
      code,
      title: input.title.trim(),
      phase: 'upcoming',
      launchDateIst: input.launchDateIst,
      endDateIst: input.endDateIst,
      campaignBannerUrl: input.campaignBannerUrl?.trim() ?? '',
      productIds,
      preOrderEnabled: input.preOrderEnabled ?? false,
      published: false,
      autoPublishBlockedReason: blockedReasons.join(' '),
    });

    await recordAdminMutationLog({
      auditRepo: this.auditRepo,
      staff: actor.staff,
      action: 'drop.created',
      resourceType: 'drop',
      resourceLabel: created.code,
      requestId: actor.requestId,
      afterValue: created,
    });

    return created;
  }

  async updateDrop(
    actor: { staff: AdminStaffRecord; requestId?: string },
    id: string,
    patch: Partial<{
      title: string;
      launchDateIst: string;
      endDateIst: string;
      campaignBannerUrl: string;
      productIds: string[];
      preOrderEnabled: boolean;
    }>
  ): Promise<DropScheduleRecord> {
    const before = await this.getDropById(id);

    if (patch.campaignBannerUrl !== undefined) {
      assertSafeMediaUrl(patch.campaignBannerUrl, 'campaignBannerUrl');
    }
    const launchDateIst = patch.launchDateIst ?? before.launchDateIst;
    const endDateIst = patch.endDateIst ?? before.endDateIst;
    if (parseIstTimestampMs(endDateIst, 'endDateIst') <= parseIstTimestampMs(launchDateIst, 'launchDateIst')) {
      throw new ValidationError('Drop endDateIst must be strictly after launchDateIst.');
    }

    let blockedReason = before.autoPublishBlockedReason;
    let productIds = patch.productIds;
    if (productIds !== undefined) {
      productIds = Array.from(new Set(productIds));
      const blocked = await this.validateLinkedProductsExist(productIds);
      blockedReason = blocked.join(' ');
    }

    const updated = await this.repo.updateDrop(id, {
      ...(patch.title !== undefined ? { title: patch.title.trim() } : {}),
      ...(patch.launchDateIst !== undefined ? { launchDateIst: patch.launchDateIst } : {}),
      ...(patch.endDateIst !== undefined ? { endDateIst: patch.endDateIst } : {}),
      ...(patch.campaignBannerUrl !== undefined
        ? { campaignBannerUrl: patch.campaignBannerUrl.trim() }
        : {}),
      ...(productIds !== undefined ? { productIds } : {}),
      ...(patch.preOrderEnabled !== undefined ? { preOrderEnabled: patch.preOrderEnabled } : {}),
      autoPublishBlockedReason: blockedReason,
    });
    if (!updated) throw new NotFoundError(`Drop "${id}" was not found.`);

    await recordAdminMutationLog({
      auditRepo: this.auditRepo,
      staff: actor.staff,
      action: 'drop.updated',
      resourceType: 'drop',
      resourceLabel: updated.code,
      requestId: actor.requestId,
      beforeValue: before,
      afterValue: updated,
    });

    return updated;
  }

  async evaluateDropSchedule(
    actor: { staff: AdminStaffRecord; requestId?: string },
    id: string,
    nowMs: number = Date.now()
  ): Promise<DropScheduleRecord> {
    const drop = await this.getDropById(id);
    const launchMs = parseIstTimestampMs(drop.launchDateIst, 'launchDateIst');
    const endMs = parseIstTimestampMs(drop.endDateIst, 'endDateIst');

    const blockedReasons = await this.validateLinkedProductsExist(drop.productIds);
    if (drop.productIds.length === 0) {
      blockedReasons.push('Drop has no linked products.');
    }

    let nextPhase: DropPhase = 'upcoming';
    let nextPublished = drop.published;

    if (nowMs >= endMs) {
      nextPhase = 'past';
      nextPublished = false;
    } else if (nowMs >= launchMs && blockedReasons.length === 0) {
      nextPhase = 'live';
      nextPublished = true;
    } else if (nowMs >= launchMs && blockedReasons.length > 0) {
      nextPhase = 'upcoming';
      nextPublished = false;
    }

    const updated = await this.repo.updateDrop(id, {
      phase: nextPhase,
      published: nextPublished,
      autoPublishBlockedReason: blockedReasons.join(' '),
    });
    if (!updated) throw new NotFoundError(`Drop "${id}" was not found.`);

    await recordAdminMutationLog({
      auditRepo: this.auditRepo,
      staff: actor.staff,
      action: 'drop.schedule_evaluated',
      resourceType: 'drop',
      resourceLabel: updated.code,
      requestId: actor.requestId,
      beforeValue: { phase: drop.phase, published: drop.published },
      afterValue: {
        phase: updated.phase,
        published: updated.published,
        blockedReason: updated.autoPublishBlockedReason,
      },
    });

    return updated;
  }
}
