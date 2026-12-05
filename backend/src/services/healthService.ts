import type { AppEnv } from '../config/env.js';

export type DependencyState = 'not_configured';

export interface HealthReport {
  status: 'ok';
  service: '@videya/backend';
  version: string;
  environment: AppEnv['nodeEnv'];
  uptimeSeconds: number;
  timestamp: string;
  dependencies: {
    database: DependencyState;
    auth: DependencyState;
  };
}

/**
 * Returns application health separately from external dependency status.
 * Phase 1 never claims database connectivity is healthy while Supabase wiring is deferred.
 */
export function getApplicationHealth(env: AppEnv): HealthReport {
  return {
    status: 'ok',
    service: '@videya/backend',
    version: '0.1.0',
    environment: env.nodeEnv,
    uptimeSeconds: Math.floor(process.uptime()),
    timestamp: new Date().toISOString(),
    dependencies: {
      database: 'not_configured',
      auth: 'not_configured',
    },
  };
}
