import { ServiceUnavailableError } from '../../utils/errors.js';
import type { DashboardDataSourcePort } from './types.js';

export function createUnconfiguredDashboardDataSource(): DashboardDataSourcePort {
  return {
    isConfigured: () => false,
    loadDashboardSnapshot: async () => {
      throw new ServiceUnavailableError(
        'Supabase Admin dashboard analytics data source is not configured yet.',
        'DATABASE_SERVICE_UNCONFIGURED'
      );
    },
  };
}
