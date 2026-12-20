import { renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import * as envModule from '../lib/env';
import * as supabaseModule from '../lib/supabase';
import { savePendingAuthDraft } from '../lib/amygdalaTurnstile';
import { resetAuthBootCacheForTests, useAuth } from './useAuth';

function makeMockSupabase() {
  return {
    auth: {
      getSession: vi.fn().mockResolvedValue({ data: { session: null }, error: null }),
      signOut: vi.fn().mockResolvedValue({ error: null }),
      setSession: vi.fn().mockResolvedValue({
        data: { session: { user: { id: 'sb_1', email: 'new@example.com' } } },
        error: null,
      }),
      onAuthStateChange: vi.fn().mockReturnValue({
        data: { subscription: { unsubscribe: vi.fn() } },
      }),
    },
  };
}

describe('useAuth same-tab verification return', () => {
  afterEach(() => {
    resetAuthBootCacheForTests();
    window.history.replaceState(null, '', '/');
    window.sessionStorage.clear();
    vi.restoreAllMocks();
  });

  it('auto-submits signup immediately when returning with #turnstile_token and saved draft', async () => {
    vi.spyOn(envModule, 'getEnvConfig').mockReturnValue({
      supabaseUrl: 'https://proj.supabase.co',
      supabaseAnonKey: 'anon_test',
      isConfigured: true,
    });
    vi.spyOn(supabaseModule, 'getSupabaseClient').mockReturnValue(
      makeMockSupabase() as unknown as ReturnType<typeof supabaseModule.getSupabaseClient>,
    );

    savePendingAuthDraft({
      mode: 'signup',
      name: 'Yaswanth',
      email: 'new@example.com',
      password: 'password123',
    });
    window.history.replaceState(null, '', '/#turnstile_token=ts_auto_123');

    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url === '/api/auth/config') {
        return new Response(JSON.stringify({ appName: 'Amygdala', turnstileSiteKey: 'k' }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }
      if (url === '/api/auth/signup') {
        const body = JSON.parse(String(init?.body ?? '{}'));
        expect(body).toEqual({
          email: 'new@example.com',
          password: 'password123',
          name: 'Yaswanth',
          turnstileToken: 'ts_auto_123',
        });
        return new Response(
          JSON.stringify({
            accessToken: 'jwt_new',
            user: {
              id: 'amyg_new',
              email: 'new@example.com',
              name: 'Yaswanth',
              email_verified: false,
              mfa_enabled: false,
            },
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }
      if (url === '/api/auth/supabase-session') {
        return new Response(
          JSON.stringify({
            status: 'linked',
            supabaseUserId: 'sb_1',
            session: {
              access_token: 'sb_access',
              refresh_token: 'sb_refresh',
              user_id: 'sb_1',
              email: 'new@example.com',
            },
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }
      return new Response('{}', { status: 404 });
    });

    vi.stubGlobal('fetch', fetchMock);

    const { result } = renderHook(() => useAuth());

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });

    expect(result.current.amygdalaUser?.email).toBe('new@example.com');
    expect(result.current.error).toBeNull();
    expect(window.location.hash).toBe('');
    expect(window.sessionStorage.getItem('dogear:pending_auth_draft')).toBeNull();
  });

  it('preserves draft details when /verify-bot redirects back with #auth_error', async () => {
    vi.spyOn(envModule, 'getEnvConfig').mockReturnValue({
      supabaseUrl: 'https://proj.supabase.co',
      supabaseAnonKey: 'anon_test',
      isConfigured: true,
    });
    vi.spyOn(supabaseModule, 'getSupabaseClient').mockReturnValue(
      makeMockSupabase() as unknown as ReturnType<typeof supabaseModule.getSupabaseClient>,
    );

    savePendingAuthDraft({
      mode: 'signup',
      name: 'Yaswanth',
      email: 'new@example.com',
      password: 'password123',
    });
    window.history.replaceState(null, '', '/#auth_error=Turnstile%20verification%20failed');

    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        return new Response(JSON.stringify({ appName: 'Amygdala', turnstileSiteKey: 'k' }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }),
    );

    const { result } = renderHook(() => useAuth());

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });

    expect(result.current.error).toBe('Turnstile verification failed');
    expect(result.current.initialAuthDraft).toEqual({
      mode: 'signup',
      name: 'Yaswanth',
      email: 'new@example.com',
      password: 'password123',
    });
    expect(window.location.hash).toBe('');
  });
});
