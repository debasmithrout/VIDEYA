import type { SupabaseClient } from '@supabase/supabase-js';
import { ServiceUnavailableError } from '../../utils/errors.js';
import type { AdminCollectionsRepositoryPort } from './ports.js';
import type { AdminCollectionRecord, DropPhase, DropScheduleRecord } from './types.js';

function dbUnavailable(): ServiceUnavailableError {
  return new ServiceUnavailableError(
    'Supabase Admin collections & drops integration is not configured yet.',
    'DATABASE_SERVICE_UNCONFIGURED'
  );
}

export class SupabaseAdminCollectionsRepository implements AdminCollectionsRepositoryPort {
  constructor(private readonly client: SupabaseClient | null) {}

  isConfigured(): boolean {
    return this.client !== null;
  }

  private ensureClient(): SupabaseClient {
    if (!this.client) throw dbUnavailable();
    return this.client;
  }

  async listCollections(_includeUnpublished: boolean): Promise<AdminCollectionRecord[]> {
    this.ensureClient();
    throw dbUnavailable();
  }

  async findCollectionById(_id: string): Promise<AdminCollectionRecord | null> {
    this.ensureClient();
    throw dbUnavailable();
  }

  async findCollectionBySlug(_slug: string): Promise<AdminCollectionRecord | null> {
    this.ensureClient();
    throw dbUnavailable();
  }

  async createCollection(
    _input: Omit<AdminCollectionRecord, 'id' | 'createdAt' | 'updatedAt'>
  ): Promise<AdminCollectionRecord> {
    this.ensureClient();
    throw dbUnavailable();
  }

  async updateCollection(
    _id: string,
    _patch: Partial<Omit<AdminCollectionRecord, 'id' | 'createdAt' | 'updatedAt'>>
  ): Promise<AdminCollectionRecord | null> {
    this.ensureClient();
    throw dbUnavailable();
  }

  async listDrops(_includeUnpublished: boolean): Promise<DropScheduleRecord[]> {
    this.ensureClient();
    throw dbUnavailable();
  }

  async findDropById(_id: string): Promise<DropScheduleRecord | null> {
    this.ensureClient();
    throw dbUnavailable();
  }

  async findDropByCode(_code: string): Promise<DropScheduleRecord | null> {
    this.ensureClient();
    throw dbUnavailable();
  }

  async createDrop(
    _input: Omit<DropScheduleRecord, 'id' | 'createdAt' | 'updatedAt'>
  ): Promise<DropScheduleRecord> {
    this.ensureClient();
    throw dbUnavailable();
  }

  async updateDrop(
    _id: string,
    _patch: Partial<
      Omit<DropScheduleRecord, 'id' | 'createdAt' | 'updatedAt'> & { phase: DropPhase }
    >
  ): Promise<DropScheduleRecord | null> {
    this.ensureClient();
    throw dbUnavailable();
  }
}
