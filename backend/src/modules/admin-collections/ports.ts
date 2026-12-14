import { ServiceUnavailableError } from '../../utils/errors.js';
import type { AdminCollectionRecord, DropPhase, DropScheduleRecord } from './types.js';

export interface AdminCollectionsRepositoryPort {
  isConfigured(): boolean;
  listCollections(includeUnpublished: boolean): Promise<AdminCollectionRecord[]>;
  findCollectionById(id: string): Promise<AdminCollectionRecord | null>;
  findCollectionBySlug(slug: string): Promise<AdminCollectionRecord | null>;
  createCollection(
    input: Omit<AdminCollectionRecord, 'id' | 'createdAt' | 'updatedAt'>
  ): Promise<AdminCollectionRecord>;
  updateCollection(
    id: string,
    patch: Partial<Omit<AdminCollectionRecord, 'id' | 'createdAt' | 'updatedAt'>>
  ): Promise<AdminCollectionRecord | null>;

  listDrops(includeUnpublished: boolean): Promise<DropScheduleRecord[]>;
  findDropById(id: string): Promise<DropScheduleRecord | null>;
  findDropByCode(code: string): Promise<DropScheduleRecord | null>;
  createDrop(
    input: Omit<DropScheduleRecord, 'id' | 'createdAt' | 'updatedAt'>
  ): Promise<DropScheduleRecord>;
  updateDrop(
    id: string,
    patch: Partial<
      Omit<DropScheduleRecord, 'id' | 'createdAt' | 'updatedAt'> & { phase: DropPhase }
    >
  ): Promise<DropScheduleRecord | null>;
}

function dbUnavailable(): ServiceUnavailableError {
  return new ServiceUnavailableError(
    'Supabase Admin collections & drops integration is not configured yet.',
    'DATABASE_SERVICE_UNCONFIGURED'
  );
}

export function createUnconfiguredAdminCollectionsRepository(): AdminCollectionsRepositoryPort {
  const fail = async () => {
    throw dbUnavailable();
  };
  return {
    isConfigured: () => false,
    listCollections: fail,
    findCollectionById: fail,
    findCollectionBySlug: fail,
    createCollection: fail,
    updateCollection: fail,
    listDrops: fail,
    findDropById: fail,
    findDropByCode: fail,
    createDrop: fail,
    updateDrop: fail,
  };
}
