import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { AppEnv } from './env.js';

export interface SupabaseClients {
  /** Privileged server-side client (service_role) for Admin Auth & PostgREST queries. */
  adminClient: SupabaseClient;
  /** Anon-scoped client used solely for stateless signInWithPassword credential verification. */
  authClient: SupabaseClient;
}

/**
 * Instantiates Supabase server clients only when URL, anon key, and service-role key are configured.
 * Returns null cleanly when Sadar's Supabase project credentials are not yet supplied.
 */
export function createSupabaseClients(env: AppEnv): SupabaseClients | null {
  if (
    !env.supabase.configured ||
    !env.supabase.url ||
    !env.supabase.anonKey ||
    !env.supabase.serviceRoleKey
  ) {
    return null;
  }

  const baseOptions = {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  };

  return {
    adminClient: createClient(env.supabase.url, env.supabase.serviceRoleKey, baseOptions),
    authClient: createClient(env.supabase.url, env.supabase.anonKey, baseOptions),
  };
}
