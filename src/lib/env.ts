export interface EnvConfig {
  supabaseUrl: string;
  supabaseAnonKey: string;
  isConfigured: boolean;
}

/**
 * Reads public Supabase client settings from Vite environment variables.
 * Never reads or exposes service_role or AI keys.
 */
export function getEnvConfig(
  env: Record<string, string | undefined> = import.meta.env as Record<string, string | undefined>,
): EnvConfig {
  const supabaseUrl = (env.VITE_SUPABASE_URL ?? '').trim();
  const supabaseAnonKey = (env.VITE_SUPABASE_ANON_KEY ?? '').trim();

  const hasValidUrl = /^https?:\/\/.+/.test(supabaseUrl) && !supabaseUrl.includes('your-project-ref');
  const hasValidKey = supabaseAnonKey.length > 0 && !supabaseAnonKey.includes('your-supabase-anon-key');

  return {
    supabaseUrl,
    supabaseAnonKey,
    isConfigured: hasValidUrl && hasValidKey,
  };
}
