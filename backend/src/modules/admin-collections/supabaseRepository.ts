import type { SupabaseClient } from '@supabase/supabase-js';
import {
  ConflictError,
  InternalServerError,
  ServiceUnavailableError,
  ValidationError,
} from '../../utils/errors.js';
import type { AdminCollectionsRepositoryPort } from './ports.js';
import type { AdminCollectionRecord, DropPhase, DropScheduleRecord } from './types.js';

interface DbCollectionProductLinkRow {
  product_id: string;
  position: number;
}

interface DbCollectionRow {
  id: string;
  slug: string;
  title: string;
  description: string;
  cover_image_url: string;
  sort_order: number;
  published: boolean;
  archived: boolean;
  launch_date_ist: string;
  closing_date_ist: string | null;
  created_at: string;
  updated_at: string;
  collection_products?: DbCollectionProductLinkRow[];
}

interface DbDropScheduleProductLinkRow {
  product_id: string;
  position: number;
}

interface DbDropScheduleRow {
  id: string;
  code: string;
  title: string;
  phase: DropPhase;
  launch_date_ist: string;
  end_date_ist: string;
  campaign_banner_url: string;
  pre_order_enabled: boolean;
  published: boolean;
  auto_publish_blocked_reason: string;
  created_at: string;
  updated_at: string;
  drop_schedule_products?: DbDropScheduleProductLinkRow[];
}

const COLLECTION_SELECT =
  'id, slug, title, description, cover_image_url, sort_order, published, archived, launch_date_ist, closing_date_ist, created_at, updated_at, collection_products(product_id, position)';

const DROP_SCHEDULE_SELECT =
  'id, code, title, phase, launch_date_ist, end_date_ist, campaign_banner_url, pre_order_enabled, published, auto_publish_blocked_reason, created_at, updated_at, drop_schedule_products(product_id, position)';

function dbUnavailable(): ServiceUnavailableError {
  return new ServiceUnavailableError(
    'Supabase Admin collections & drops integration is not configured yet.',
    'DATABASE_SERVICE_UNCONFIGURED'
  );
}

function mapOrderedProductIds(
  links: Array<{ product_id: string; position: number }> | undefined
): string[] {
  return [...(links ?? [])]
    .sort((a, b) => Number(a.position) - Number(b.position))
    .map((l) => String(l.product_id));
}

function mapCollectionRow(row: DbCollectionRow): AdminCollectionRecord {
  return {
    id: String(row.id),
    slug: String(row.slug),
    title: String(row.title),
    description: String(row.description ?? ''),
    coverImageUrl: String(row.cover_image_url ?? ''),
    productIds: mapOrderedProductIds(row.collection_products),
    sortOrder: Number(row.sort_order ?? 0),
    published: Boolean(row.published),
    archived: Boolean(row.archived),
    launchDateIst: String(row.launch_date_ist),
    closingDateIst: row.closing_date_ist ?? null,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

function mapDropScheduleRow(row: DbDropScheduleRow): DropScheduleRecord {
  return {
    id: String(row.id),
    code: String(row.code),
    title: String(row.title),
    phase: row.phase,
    launchDateIst: String(row.launch_date_ist),
    endDateIst: String(row.end_date_ist),
    campaignBannerUrl: String(row.campaign_banner_url ?? ''),
    productIds: mapOrderedProductIds(row.drop_schedule_products),
    preOrderEnabled: Boolean(row.pre_order_enabled),
    published: Boolean(row.published),
    autoPublishBlockedReason: String(row.auto_publish_blocked_reason ?? ''),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

function mapCollectionDbError(
  error: { code?: string; message?: string },
  duplicateCode: string,
  fallbackMessage: string
): never {
  if (error.code === '23505') {
    throw new ConflictError(fallbackMessage, duplicateCode);
  }
  if (error.code === '23503') {
    throw new ValidationError('One or more linked product IDs do not exist.');
  }
  throw new InternalServerError(fallbackMessage);
}

/**
 * Supabase repository backed by canonical tables `collections`, `collection_products`,
 * `drop_schedules`, and `drop_schedule_products`.
 */
export class SupabaseAdminCollectionsRepository implements AdminCollectionsRepositoryPort {
  constructor(private readonly client: SupabaseClient | null) {}

  isConfigured(): boolean {
    return this.client !== null;
  }

  private ensureClient(): SupabaseClient {
    if (!this.client) throw dbUnavailable();
    return this.client;
  }

  private async syncCollectionProducts(
    db: SupabaseClient,
    collectionId: string,
    productIds: string[]
  ): Promise<void> {
    const { error: delErr } = await db
      .from('collection_products')
      .delete()
      .eq('collection_id', collectionId);
    if (delErr) {
      throw new InternalServerError('Failed to clear previous collection product links.');
    }
    if (productIds.length === 0) return;

    const rows = productIds.map((productId, idx) => ({
      collection_id: collectionId,
      product_id: productId,
      position: idx,
    }));
    const { error: insErr } = await db.from('collection_products').insert(rows);
    if (insErr) {
      mapCollectionDbError(insErr, 'DUPLICATE_SLUG', 'Failed to persist collection product links.');
    }
  }

  private async syncDropScheduleProducts(
    db: SupabaseClient,
    dropId: string,
    productIds: string[]
  ): Promise<void> {
    const { error: delErr } = await db
      .from('drop_schedule_products')
      .delete()
      .eq('drop_schedule_id', dropId);
    if (delErr) {
      throw new InternalServerError('Failed to clear previous drop product links.');
    }
    if (productIds.length === 0) return;

    const rows = productIds.map((productId, idx) => ({
      drop_schedule_id: dropId,
      product_id: productId,
      position: idx,
    }));
    const { error: insErr } = await db.from('drop_schedule_products').insert(rows);
    if (insErr) {
      mapCollectionDbError(
        insErr,
        'DUPLICATE_DROP_CODE',
        'Failed to persist drop schedule product links.'
      );
    }
  }

  async listCollections(includeUnpublished: boolean): Promise<AdminCollectionRecord[]> {
    const db = this.ensureClient();
    let query = db
      .from('collections')
      .select(COLLECTION_SELECT)
      .order('sort_order', { ascending: true });

    if (!includeUnpublished) {
      query = query.eq('published', true).eq('archived', false);
    }

    const { data, error } = await query.returns<DbCollectionRow[]>();
    if (error) {
      throw new InternalServerError('Failed to list collections.');
    }
    return (data ?? []).map(mapCollectionRow);
  }

  async findCollectionById(id: string): Promise<AdminCollectionRecord | null> {
    const db = this.ensureClient();
    const { data, error } = await db
      .from('collections')
      .select(COLLECTION_SELECT)
      .eq('id', id)
      .maybeSingle<DbCollectionRow>();

    if (error) throw new InternalServerError('Failed to retrieve collection.');
    return data ? mapCollectionRow(data) : null;
  }

  async findCollectionBySlug(slug: string): Promise<AdminCollectionRecord | null> {
    const db = this.ensureClient();
    const { data, error } = await db
      .from('collections')
      .select(COLLECTION_SELECT)
      .eq('slug', slug.trim().toLowerCase())
      .maybeSingle<DbCollectionRow>();

    if (error) throw new InternalServerError('Failed to look up collection by slug.');
    return data ? mapCollectionRow(data) : null;
  }

  async createCollection(
    input: Omit<AdminCollectionRecord, 'id' | 'createdAt' | 'updatedAt'>
  ): Promise<AdminCollectionRecord> {
    const db = this.ensureClient();
    const now = new Date().toISOString();
    const { data, error } = await db
      .from('collections')
      .insert({
        slug: input.slug,
        title: input.title,
        description: input.description,
        cover_image_url: input.coverImageUrl,
        sort_order: input.sortOrder,
        published: input.published,
        archived: input.archived,
        launch_date_ist: input.launchDateIst,
        closing_date_ist: input.closingDateIst,
        created_at: now,
        updated_at: now,
      })
      .select('id')
      .single<{ id: string }>();

    if (error || !data) {
      mapCollectionDbError(error ?? {}, 'DUPLICATE_SLUG', 'Failed to create collection.');
    }

    await this.syncCollectionProducts(db, data.id, input.productIds);
    const reloaded = await this.findCollectionById(data.id);
    if (!reloaded) throw new InternalServerError('Created collection could not be reloaded.');
    return reloaded;
  }

  async updateCollection(
    id: string,
    patch: Partial<Omit<AdminCollectionRecord, 'id' | 'createdAt' | 'updatedAt'>>
  ): Promise<AdminCollectionRecord | null> {
    const db = this.ensureClient();
    const dbPatch: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if (patch.slug !== undefined) dbPatch.slug = patch.slug;
    if (patch.title !== undefined) dbPatch.title = patch.title;
    if (patch.description !== undefined) dbPatch.description = patch.description;
    if (patch.coverImageUrl !== undefined) dbPatch.cover_image_url = patch.coverImageUrl;
    if (patch.sortOrder !== undefined) dbPatch.sort_order = patch.sortOrder;
    if (patch.published !== undefined) dbPatch.published = patch.published;
    if (patch.archived !== undefined) dbPatch.archived = patch.archived;
    if (patch.launchDateIst !== undefined) dbPatch.launch_date_ist = patch.launchDateIst;
    if (patch.closingDateIst !== undefined) dbPatch.closing_date_ist = patch.closingDateIst;

    const { data, error } = await db
      .from('collections')
      .update(dbPatch)
      .eq('id', id)
      .select('id')
      .maybeSingle<{ id: string }>();

    if (error) {
      mapCollectionDbError(error, 'DUPLICATE_SLUG', 'Failed to update collection.');
    }
    if (!data) return null;

    if (patch.productIds !== undefined) {
      await this.syncCollectionProducts(db, id, patch.productIds);
    }

    return this.findCollectionById(id);
  }

  async listDrops(includeUnpublished: boolean): Promise<DropScheduleRecord[]> {
    const db = this.ensureClient();
    let query = db
      .from('drop_schedules')
      .select(DROP_SCHEDULE_SELECT)
      .order('launch_date_ist', { ascending: true });

    if (!includeUnpublished) {
      query = query.eq('published', true).eq('phase', 'live');
    }

    const { data, error } = await query.returns<DbDropScheduleRow[]>();
    if (error) {
      throw new InternalServerError('Failed to list drop schedules.');
    }
    return (data ?? []).map(mapDropScheduleRow);
  }

  async findDropById(id: string): Promise<DropScheduleRecord | null> {
    const db = this.ensureClient();
    const { data, error } = await db
      .from('drop_schedules')
      .select(DROP_SCHEDULE_SELECT)
      .eq('id', id)
      .maybeSingle<DbDropScheduleRow>();

    if (error) throw new InternalServerError('Failed to retrieve drop schedule.');
    return data ? mapDropScheduleRow(data) : null;
  }

  async findDropByCode(code: string): Promise<DropScheduleRecord | null> {
    const db = this.ensureClient();
    const { data, error } = await db
      .from('drop_schedules')
      .select(DROP_SCHEDULE_SELECT)
      .eq('code', code.trim().toUpperCase())
      .maybeSingle<DbDropScheduleRow>();

    if (error) throw new InternalServerError('Failed to look up drop schedule by code.');
    return data ? mapDropScheduleRow(data) : null;
  }

  async createDrop(
    input: Omit<DropScheduleRecord, 'id' | 'createdAt' | 'updatedAt'>
  ): Promise<DropScheduleRecord> {
    const db = this.ensureClient();
    const now = new Date().toISOString();
    const { data, error } = await db
      .from('drop_schedules')
      .insert({
        code: input.code,
        title: input.title,
        phase: input.phase,
        launch_date_ist: input.launchDateIst,
        end_date_ist: input.endDateIst,
        campaign_banner_url: input.campaignBannerUrl,
        pre_order_enabled: input.preOrderEnabled,
        published: input.published,
        auto_publish_blocked_reason: input.autoPublishBlockedReason,
        created_at: now,
        updated_at: now,
      })
      .select('id')
      .single<{ id: string }>();

    if (error || !data) {
      mapCollectionDbError(error ?? {}, 'DUPLICATE_DROP_CODE', 'Failed to create drop schedule.');
    }

    await this.syncDropScheduleProducts(db, data.id, input.productIds);
    const reloaded = await this.findDropById(data.id);
    if (!reloaded) throw new InternalServerError('Created drop schedule could not be reloaded.');
    return reloaded;
  }

  async updateDrop(
    id: string,
    patch: Partial<
      Omit<DropScheduleRecord, 'id' | 'createdAt' | 'updatedAt'> & { phase: DropPhase }
    >
  ): Promise<DropScheduleRecord | null> {
    const db = this.ensureClient();
    const dbPatch: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if (patch.code !== undefined) dbPatch.code = patch.code;
    if (patch.title !== undefined) dbPatch.title = patch.title;
    if (patch.phase !== undefined) dbPatch.phase = patch.phase;
    if (patch.launchDateIst !== undefined) dbPatch.launch_date_ist = patch.launchDateIst;
    if (patch.endDateIst !== undefined) dbPatch.end_date_ist = patch.endDateIst;
    if (patch.campaignBannerUrl !== undefined) dbPatch.campaign_banner_url = patch.campaignBannerUrl;
    if (patch.preOrderEnabled !== undefined) dbPatch.pre_order_enabled = patch.preOrderEnabled;
    if (patch.published !== undefined) dbPatch.published = patch.published;
    if (patch.autoPublishBlockedReason !== undefined) {
      dbPatch.auto_publish_blocked_reason = patch.autoPublishBlockedReason;
    }

    const { data, error } = await db
      .from('drop_schedules')
      .update(dbPatch)
      .eq('id', id)
      .select('id')
      .maybeSingle<{ id: string }>();

    if (error) {
      mapCollectionDbError(error, 'DUPLICATE_DROP_CODE', 'Failed to update drop schedule.');
    }
    if (!data) return null;

    if (patch.productIds !== undefined) {
      await this.syncDropScheduleProducts(db, id, patch.productIds);
    }

    return this.findDropById(id);
  }
}
