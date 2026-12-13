import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { getEnvConfig } from './env';

let cachedClient: SupabaseClient | null = null;

/**
 * Returns a memoized browser Supabase client using only public URL and anon key.
 * Throws a descriptive error if environment variables are missing or placeholders.
 */
export function getSupabaseClient(): SupabaseClient {
  if (cachedClient) {
    return cachedClient;
  }

  const env = getEnvConfig();
  if (!env.isConfigured) {
    throw new Error(
      'Supabase is not configured. Copy .env.example to .env and set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.',
    );
  }

  cachedClient = createClient(env.supabaseUrl, env.supabaseAnonKey, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
    },
  });

  return cachedClient;
}

/**
 * Resolves Supabase's recommended direct storage TUS resumable upload endpoint.
 */
export function getStorageTusEndpoint(supabaseUrl: string): string {
  const url = new URL(supabaseUrl);
  if (url.hostname.endsWith('.supabase.co')) {
    const projectRef = url.hostname.replace(/\.supabase\.co$/, '');
    return `https://${projectRef}.storage.supabase.co/storage/v1/upload/resumable`;
  }
  return `${url.origin}/storage/v1/upload/resumable`;
}
