import { act, renderHook, waitFor } from '@testing-library/react';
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
    window.localStorage.clear();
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

  it('surfaces USER_BLOCKED_BY_AMYGDALA on startup and clears session state', async () => {
    vi.spyOn(envModule, 'getEnvConfig').mockReturnValue({
      supabaseUrl: 'https://proj.supabase.co',
      supabaseAnonKey: 'anon_test',
      isConfigured: true,
    });
    const mockSb = makeMockSupabase();
    vi.spyOn(supabaseModule, 'getSupabaseClient').mockReturnValue(
      mockSb as unknown as ReturnType<typeof supabaseModule.getSupabaseClient>,
    );

    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = typeof input === 'string' ? input : input.toString();
        if (url === '/api/auth/config') {
          return new Response(JSON.stringify({ appName: 'Amygdala', turnstileSiteKey: 'k' }), {
            status: 200,
            headers: { 'content-type': 'application/json' },
          });
        }
        if (url === '/api/auth/refresh') {
          return new Response(
            JSON.stringify({
              error: 'This user has been blocked by Amygdala.',
              code: 'USER_BLOCKED_BY_AMYGDALA',
            }),
            { status: 403, headers: { 'content-type': 'application/json' } },
          );
        }
        return new Response('{}', { status: 404 });
      }),
    );

    const { result } = renderHook(() => useAuth());

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });

    expect(result.current.amygdalaUser).toBeNull();
    expect(result.current.error).toBe('This user has been blocked by Amygdala.');
    expect(result.current.errorCode).toBe('USER_BLOCKED_BY_AMYGDALA');
    expect(mockSb.auth.signOut).toHaveBeenCalledWith({ scope: 'local' });
  });

  it('validates active session via /api/auth/me on tab focus, skips extra bridge call when inlined, and shows API revoked message', async () => {
    vi.spyOn(envModule, 'getEnvConfig').mockReturnValue({
      supabaseUrl: 'https://proj.supabase.co',
      supabaseAnonKey: 'anon_test',
      isConfigured: true,
    });
    const mockSb = makeMockSupabase();
    vi.spyOn(supabaseModule, 'getSupabaseClient').mockReturnValue(
      mockSb as unknown as ReturnType<typeof supabaseModule.getSupabaseClient>,
    );

    let nowMs = 1_000_000;
    vi.spyOn(Date, 'now').mockImplementation(() => nowMs);

    let meCalls = 0;
    let bridgeCalls = 0;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = typeof input === 'string' ? input : input.toString();
        if (url === '/api/auth/config') {
          return new Response(JSON.stringify({ appName: 'Amygdala', turnstileSiteKey: 'k' }), {
            status: 200,
            headers: { 'content-type': 'application/json' },
          });
        }
        if (url === '/api/auth/refresh') {
          return new Response(
            JSON.stringify({
              accessToken: 'jwt_active',
              expiresAt: nowMs + 120_000,
              user: {
                id: 'amyg_1',
                email: 'oauth@example.com',
                name: 'Initial Name',
                email_verified: true,
                mfa_enabled: false,
              },
              bridge: {
                status: 'linked',
                supabaseUserId: 'sb_1',
                session: {
                  access_token: 'sb_a',
                  refresh_token: 'sb_r',
                  user_id: 'sb_1',
                  email: 'oauth@example.com',
                },
              },
            }),
            { status: 200, headers: { 'content-type': 'application/json' } },
          );
        }
        if (url === '/api/auth/supabase-session') {
          bridgeCalls += 1;
          return new Response('{}', { status: 200 });
        }
        if (url === '/api/auth/me') {
          meCalls += 1;
          if (meCalls === 1) {
            return new Response(
              JSON.stringify({
                id: 'amyg_1',
                email: 'oauth@example.com',
                name: 'Synced OAuth Name',
                email_verified: true,
                mfa_enabled: false,
              }),
              { status: 200, headers: { 'content-type': 'application/json' } },
            );
          }
          return new Response(
            JSON.stringify({
              error: 'Your session has expired. Please sign in again.',
              code: 'SESSION_REVOKED',
            }),
            { status: 401, headers: { 'content-type': 'application/json' } },
          );
        }
        return new Response('{}', { status: 404 });
      }),
    );

    const { result } = renderHook(() => useAuth());

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });
    expect(result.current.amygdalaUser?.name).toBe('Initial Name');
    expect(bridgeCalls).toBe(0);

    nowMs += 15_000;
    window.dispatchEvent(new Event('focus'));
    await waitFor(() => {
      expect(result.current.amygdalaUser?.name).toBe('Synced OAuth Name');
    });

    nowMs += 15_000;
    window.dispatchEvent(new Event('focus'));
    await waitFor(() => {
      expect(result.current.amygdalaUser).toBeNull();
    });
    expect(result.current.error).toBe('Your session has expired. Please sign in again.');
    expect(result.current.errorCode).toBe('SESSION_REVOKED');
  });

  it('transitions smoothly through login OTP resend -> verify -> authenticated session without authenticator MFA', async () => {
    vi.spyOn(envModule, 'getEnvConfig').mockReturnValue({
      supabaseUrl: 'https://proj.supabase.co',
      supabaseAnonKey: 'anon_test',
      isConfigured: true,
    });
    vi.spyOn(supabaseModule, 'getSupabaseClient').mockReturnValue(
      makeMockSupabase() as unknown as ReturnType<typeof supabaseModule.getSupabaseClient>,
    );

    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = input.toString();
        if (url === '/api/auth/config') {
          return new Response(JSON.stringify({ appName: 'Amygdala', turnstileSiteKey: 'k' }), {
            status: 200,
            headers: { 'content-type': 'application/json' },
          });
        }
        if (url === '/api/auth/refresh') {
          return new Response(JSON.stringify({ error: 'No session' }), {
            status: 401,
            headers: { 'content-type': 'application/json' },
          });
        }
        if (url === '/api/auth/login') {
          return new Response(
            JSON.stringify({
              otpRequired: true,
              otpToken: 'otp_tok_1',
              projectName: 'Dogear',
              maskedEmail: 'r***@example.com',
            }),
            { status: 200, headers: { 'content-type': 'application/json' } },
          );
        }
        if (url === '/api/auth/login/resend-otp') {
          return new Response(
            JSON.stringify({ ok: true, otpToken: 'otp_tok_2', maskedEmail: 'r***@example.com' }),
            { status: 200, headers: { 'content-type': 'application/json' } },
          );
        }
        if (url === '/api/auth/login/verify-otp') {
          return new Response(
            JSON.stringify({
              accessToken: 'jwt_done',
              user: {
                id: 'amyg_1',
                email: 'reader@example.com',
                email_verified: true,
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
                access_token: 'sb_a',
                refresh_token: 'sb_r',
                user_id: 'sb_1',
                email: 'reader@example.com',
              },
            }),
            { status: 200, headers: { 'content-type': 'application/json' } },
          );
        }
        return new Response('{}', { status: 404 });
      }),
    );

    const { result } = renderHook(() => useAuth());
    await waitFor(() => expect(result.current.loading).toBe(false));

    await act(async () => {
      await result.current.signIn('reader@example.com', 'password123');
    });
    expect(result.current.otpChallenge?.token).toBe('otp_tok_1');
    expect(result.current.otpChallenge?.projectName).toBe('Dogear');
    expect(result.current.otpChallenge?.maskedEmail).toBe('r***@example.com');

    await act(async () => {
      await result.current.resendOtpCode();
    });
    expect(result.current.otpChallenge?.token).toBe('otp_tok_2');
    expect(result.current.notice).toContain('r***@example.com');

    await act(async () => {
      await result.current.verifyOtpCode('123456');
    });
    expect(result.current.amygdalaUser?.email).toBe('reader@example.com');
    expect(result.current.otpChallenge).toBeNull();
  });

  it('renders cached profile immediately while verifying live and wipes state if revoked', async () => {
    vi.spyOn(envModule, 'getEnvConfig').mockReturnValue({
      supabaseUrl: 'https://proj.supabase.co',
      supabaseAnonKey: 'anon_test',
      isConfigured: true,
    });
    const mockSb = makeMockSupabase();
    vi.spyOn(supabaseModule, 'getSupabaseClient').mockReturnValue(
      mockSb as unknown as ReturnType<typeof supabaseModule.getSupabaseClient>,
    );

    window.localStorage.setItem(
      'dogear:offline_profile:v1',
      JSON.stringify({
        userId: 'sb_cached',
        amygdalaUser: {
          id: 'amyg_cached',
          email: 'cached@example.com',
          name: 'Yaswanth',
          email_verified: true,
          mfa_enabled: false,
        },
        savedAt: '2026-12-27T10:00:00.000Z',
      }),
    );
    window.localStorage.setItem('dogear:books_cache:sb_cached', '[{"id":"b1"}]');
    window.localStorage.setItem('dogear:sessions_cache:sb_cached', '[{"id":"s1"}]');

    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = input.toString();
        if (url === '/api/auth/config') {
          return new Response(JSON.stringify({ appName: 'Amygdala', turnstileSiteKey: 'k' }), {
            status: 200,
            headers: { 'content-type': 'application/json' },
          });
        }
        if (url === '/api/auth/refresh') {
          await new Promise((r) => setTimeout(r, 25));
          return new Response(
            JSON.stringify({
              error: 'Your session has been revoked by Amygdala. Please sign in again.',
              code: 'SESSION_REVOKED',
            }),
            { status: 401, headers: { 'content-type': 'application/json' } },
          );
        }
        return new Response('{}', { status: 404 });
      }),
    );

    const { result } = renderHook(() => useAuth());

    // Instant cached paint without blocking on Render round-trip.
    expect(result.current.loading).toBe(false);
    expect(result.current.verifyingSession).toBe(true);
    expect(result.current.amygdalaUser?.name).toBe('Yaswanth');

    await waitFor(() => {
      expect(result.current.verifyingSession).toBe(false);
    });
    expect(result.current.amygdalaUser).toBeNull();
    expect(result.current.errorCode).toBe('SESSION_REVOKED');
    expect(window.localStorage.getItem('dogear:offline_profile:v1')).toBeNull();
    expect(window.localStorage.getItem('dogear:books_cache:sb_cached')).toBeNull();
    expect(window.localStorage.getItem('dogear:sessions_cache:sb_cached')).toBeNull();
  });
});
