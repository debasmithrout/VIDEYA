import type { AppEnv } from '../config/env.js';

export type DependencyState = 'not_configured' | 'configured';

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
 * Reports `not_configured` until Sadar's Supabase project credentials & auth secrets are wired.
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
      database: env.providersConfigured.supabase ? 'configured' : 'not_configured',
      auth:
        env.providersConfigured.supabase && env.auth.secretsConfigured
          ? 'configured'
          : 'not_configured',
    },
  };
}
