import { describe, expect, it } from 'vitest';
import { getEnvConfig } from './env';

describe('getEnvConfig', () => {
  it('marks valid Supabase credentials as configured', () => {
    const config = getEnvConfig({
      VITE_SUPABASE_URL: 'https://abcdef.supabase.co',
      VITE_SUPABASE_ANON_KEY: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9',
    });

    expect(config.isConfigured).toBe(true);
    expect(config.supabaseUrl).toBe('https://abcdef.supabase.co');
  });

  it('rejects placeholder or missing values', () => {
    expect(
      getEnvConfig({
        VITE_SUPABASE_URL: 'https://your-project-ref.supabase.co',
        VITE_SUPABASE_ANON_KEY: 'your-supabase-anon-key',
      }).isConfigured,
    ).toBe(false);

    expect(getEnvConfig({}).isConfigured).toBe(false);
  });
});
