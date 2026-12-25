// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { handleAuthRequest, type ServerAuthEnv } from '../../functions/_lib/amygdalaHandler';

const TEST_ENV: ServerAuthEnv = {
  AMYGDALA_BASE_URL: 'https://amygdala.example.com',
  AMYGDALA_API_KEY: 'amygdala_test_secret_key',
  VITE_SUPABASE_URL: 'https://proj.supabase.co',
  VITE_SUPABASE_ANON_KEY: 'anon_key',
};

describe('amygdalaHandler', () => {
  it('injects x-api-key server-side on login and moves refreshToken into an HttpOnly cookie', async () => {
    const fetchImpl = vi.fn(async (_url: RequestInfo | URL, init?: RequestInit) => {
      const headers = new Headers(init?.headers);
      expect(headers.get('x-api-key')).toBe('amygdala_test_secret_key');
      return new Response(
        JSON.stringify({
          accessToken: 'jwt_access',
          refreshToken: 'rt_secret',
          user: {
            id: 'amyg_1',
            email: 'reader@example.com',
            email_verified: true,
            mfa_enabled: false,
          },
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );
    });

    const req = new Request('https://dogear-32p.pages.dev/api/auth/login', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: 'reader@example.com', password: 'password123' }),
    });

    const res = await handleAuthRequest(req, TEST_ENV, { fetchImpl: fetchImpl as typeof fetch });
    expect(res.status).toBe(200);
    const json = (await res.json()) as Record<string, unknown>;
    expect(json.accessToken).toBe('jwt_access');
    expect(json.refreshToken).toBeUndefined();

    const setCookie =
      typeof res.headers.getSetCookie === 'function'
        ? res.headers.getSetCookie().join('; ')
        : (res.headers.get('set-cookie') ?? '');
    expect(setCookie).toContain('dogear_amygdala_rt=rt_secret');
    expect(setCookie).toContain('HttpOnly');
    expect(setCookie).toContain('Secure');
    expect(setCookie).toContain('SameSite=Lax');
  });

  it('validates same-origin OAuth redirect_uri and redirects cleanly with server api_key', async () => {
    const badReq = new Request(
      'https://dogear-32p.pages.dev/api/auth/oauth/google?redirect_uri=https://evil.example.com/',
      { method: 'GET' },
    );
    const badRes = await handleAuthRequest(badReq, TEST_ENV);
    expect(badRes.status).toBe(403);

    const goodReq = new Request(
      'https://dogear-32p.pages.dev/api/auth/oauth/google?redirect_uri=https://dogear-32p.pages.dev/',
      { method: 'GET' },
    );
    const goodRes = await handleAuthRequest(goodReq, TEST_ENV);
    expect(goodRes.status).toBe(302);
    const location = goodRes.headers.get('location') ?? '';
    expect(location).toContain('https://amygdala.example.com/v1/auth/oauth/google');
    expect(location).toContain('api_key=amygdala_test_secret_key');
  });

  it('verifies JWT locally on /api/auth/me before calling upstream', async () => {
    const fetchImpl = vi.fn();
    const verifyJwt = vi.fn().mockRejectedValue(new Error('invalid signature'));

    const req = new Request('https://dogear-32p.pages.dev/api/auth/me', {
      method: 'GET',
      headers: { authorization: 'Bearer forged_jwt' },
    });

    const res = await handleAuthRequest(req, TEST_ENV, {
      fetchImpl: fetchImpl as typeof fetch,
      verifyJwt,
    });
    expect(res.status).toBe(401);
    const json = (await res.json()) as { code?: string };
    expect(json.code).toBe('SESSION_REVOKED');
    const setCookie =
      typeof res.headers.getSetCookie === 'function'
        ? res.headers.getSetCookie().join('; ')
        : (res.headers.get('set-cookie') ?? '');
    expect(setCookie).toContain('Max-Age=0');
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('surfaces upstream 429 and 503 responses gracefully', async () => {
    const fetchImpl = vi.fn(async () => {
      return new Response(JSON.stringify({ error: 'Rate limit reached' }), {
        status: 429,
        headers: { 'content-type': 'application/json' },
      });
    });

    const req = new Request('https://dogear-32p.pages.dev/api/auth/login', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: 'reader@example.com', password: 'password123' }),
    });

    const res = await handleAuthRequest(req, TEST_ENV, { fetchImpl: fetchImpl as typeof fetch });
    expect(res.status).toBe(429);
    const json = (await res.json()) as { error: string };
    expect(json.error).toBe('Rate limit reached');
  });

  it('returns structured 503 BRIDGE_NOT_CONFIGURED when neither SUPABASE_SECRET_KEY nor SUPABASE_SERVICE_ROLE_KEY is set', async () => {
    const fetchImpl = vi.fn(async () => {
      return new Response(
        JSON.stringify({
          id: 'amyg_1',
          email: 'reader@example.com',
          email_verified: true,
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );
    });

    const req = new Request('https://dogear-32p.pages.dev/api/auth/supabase-session', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: 'Bearer valid_jwt',
      },
      body: JSON.stringify({}),
    });

    const res = await handleAuthRequest(req, TEST_ENV, {
      fetchImpl: fetchImpl as typeof fetch,
      verifyJwt: async () => ({ sub: 'amyg_1', email: 'reader@example.com', iss: 'amygdala' }),
    });
    expect(res.status).toBe(503);
    const json = (await res.json()) as { code: string };
    expect(json.code).toBe('BRIDGE_NOT_CONFIGURED');
  });

  it('redirects /api/auth/verify-bot for same-origin and blocks cross-origin redirects', async () => {
    const badReq = new Request(
      'https://dogear-32p.pages.dev/api/auth/verify-bot?origin=https://evil.example.com',
      { method: 'GET' },
    );
    const badRes = await handleAuthRequest(badReq, TEST_ENV);
    expect(badRes.status).toBe(403);

    const goodPopupReq = new Request(
      'https://dogear-32p.pages.dev/api/auth/verify-bot?origin=https://dogear-32p.pages.dev',
      { method: 'GET' },
    );
    const goodPopupRes = await handleAuthRequest(goodPopupReq, TEST_ENV);
    expect(goodPopupRes.status).toBe(302);
    const location = goodPopupRes.headers.get('location') ?? '';
    expect(location).toContain('https://amygdala.example.com/verify-bot');
    expect(location).toContain('api_key=amygdala_test_secret_key');
    expect(location).toContain('origin=https%3A%2F%2Fdogear-32p.pages.dev');
  });

  it('calls /forgot-password without an abort signal timeout so slow email delivery completes', async () => {
    const fetchImpl = vi.fn(async (_url: RequestInfo | URL, init?: RequestInit) => {
      expect(init?.signal).toBeUndefined();
      return new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    });

    const req = new Request('https://dogear-32p.pages.dev/api/auth/forgot-password', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: 'reader@example.com' }),
    });

    const res = await handleAuthRequest(req, TEST_ENV, { fetchImpl: fetchImpl as typeof fetch });
    expect(res.status).toBe(200);
  });

  it('does not fall back to JWT claims on /refresh when /me returns USER_BLOCKED_BY_AMYGDALA', async () => {
    const fetchImpl = vi.fn(async (url: RequestInfo | URL) => {
      if (url.toString().endsWith('/v1/auth/refresh')) {
        return new Response(
          JSON.stringify({ accessToken: 'jwt_new', refreshToken: 'rt_new' }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }
      if (url.toString().endsWith('/v1/auth/me')) {
        return new Response(
          JSON.stringify({
            error: 'This user has been blocked by Amygdala.',
            code: 'USER_BLOCKED_BY_AMYGDALA',
            reason: 'Policy violation',
          }),
          { status: 403, headers: { 'content-type': 'application/json' } },
        );
      }
      return new Response('{}', { status: 404 });
    });

    const req = new Request('https://dogear-32p.pages.dev/api/auth/refresh', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        cookie: 'dogear_amygdala_rt=rt_old',
      },
      body: '{}',
    });

    const res = await handleAuthRequest(req, TEST_ENV, {
      fetchImpl: fetchImpl as typeof fetch,
      verifyJwt: async () => ({ sub: 'amyg_1', email: 'blocked@example.com', iss: 'amygdala' }),
    });
    expect(res.status).toBe(403);
    const json = (await res.json()) as { error: string; code: string };
    expect(json.code).toBe('USER_BLOCKED_BY_AMYGDALA');
    expect(json.error).toContain('This user has been blocked by Amygdala.');
    expect(json.error).toContain('Policy violation');
    const setCookie =
      typeof res.headers.getSetCookie === 'function'
        ? res.headers.getSetCookie().join('; ')
        : (res.headers.get('set-cookie') ?? '');
    expect(setCookie).toContain('Max-Age=0');
  });

  it('preserves SESSION_REVOKED API error message and clears cookie on /me', async () => {
    const fetchImpl = vi.fn(async () => {
      return new Response(
        JSON.stringify({
          error: 'Your session has expired. Please sign in again.',
          code: 'SESSION_REVOKED',
        }),
        { status: 401, headers: { 'content-type': 'application/json' } },
      );
    });

    const req = new Request('https://dogear-32p.pages.dev/api/auth/me', {
      method: 'GET',
      headers: { authorization: 'Bearer valid_jwt' },
    });

    const res = await handleAuthRequest(req, TEST_ENV, {
      fetchImpl: fetchImpl as typeof fetch,
      verifyJwt: async () => ({ sub: 'amyg_1', email: 'reader@example.com', iss: 'amygdala' }),
    });
    expect(res.status).toBe(401);
    const json = (await res.json()) as { error: string; code: string };
    expect(json.code).toBe('SESSION_REVOKED');
    expect(json.error).toBe('Your session has expired. Please sign in again.');
    const setCookie =
      typeof res.headers.getSetCookie === 'function'
        ? res.headers.getSetCookie().join('; ')
        : (res.headers.get('set-cookie') ?? '');
    expect(setCookie).toContain('Max-Age=0');
  });

  it('forwards expiresAt on login and refresh responses', async () => {
    const expiresAt = '2026-12-22T12:00:00.000Z';
    const fetchImpl = vi.fn(async () => {
      return new Response(
        JSON.stringify({
          accessToken: 'jwt_access',
          refreshToken: 'rt_secret',
          expiresAt,
          user: { id: 'amyg_1', email: 'reader@example.com', email_verified: true, mfa_enabled: false },
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );
    });

    const loginReq = new Request('https://dogear-32p.pages.dev/api/auth/login', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: 'reader@example.com', password: 'password123' }),
    });
    const loginRes = await handleAuthRequest(loginReq, TEST_ENV, {
      fetchImpl: fetchImpl as typeof fetch,
    });
    const loginJson = (await loginRes.json()) as { expiresAt?: string };
    expect(loginJson.expiresAt).toBe(expiresAt);

    const refreshFetch = vi.fn(async (url: RequestInfo | URL) => {
      if (url.toString().endsWith('/v1/auth/refresh')) {
        return new Response(
          JSON.stringify({ accessToken: 'jwt_new', refreshToken: 'rt_new', expiresAt }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }
      return new Response(
        JSON.stringify({ id: 'amyg_1', email: 'reader@example.com', email_verified: true, mfa_enabled: false }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );
    });
    const refreshReq = new Request('https://dogear-32p.pages.dev/api/auth/refresh', {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie: 'dogear_amygdala_rt=rt_old' },
      body: JSON.stringify({ includeBridge: true }),
    });
    const refreshRes = await handleAuthRequest(refreshReq, TEST_ENV, {
      fetchImpl: refreshFetch as typeof fetch,
      verifyJwt: async () => ({ sub: 'amyg_1', email: 'reader@example.com', iss: 'amygdala' }),
    });
    const refreshJson = (await refreshRes.json()) as {
      expiresAt?: string;
      bridgeError?: { code: string };
    };
    expect(refreshJson.expiresAt).toBe(expiresAt);
    expect(refreshJson.bridgeError?.code).toBe('BRIDGE_NOT_CONFIGURED');
  });

  it('passes through otpRequired on login and signup without throwing missing access token error', async () => {
    const loginFetch = vi.fn(async () => {
      return new Response(
        JSON.stringify({
          otpRequired: true,
          otpToken: 'otp_login_tok',
          projectName: 'Dogear',
          maskedEmail: 'r***@example.com',
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );
    });
    const loginRes = await handleAuthRequest(
      new Request('https://dogear-32p.pages.dev/api/auth/login', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ email: 'reader@example.com', password: 'password123' }),
      }),
      TEST_ENV,
      { fetchImpl: loginFetch as typeof fetch },
    );
    expect(loginRes.status).toBe(200);
    expect(await loginRes.json()).toEqual({
      otpRequired: true,
      otpToken: 'otp_login_tok',
      projectName: 'Dogear',
      maskedEmail: 'r***@example.com',
    });

    const signupFetch = vi.fn(async () => {
      return new Response(
        JSON.stringify({
          otpRequired: true,
          signupOtpToken: 'otp_signup_tok',
          projectName: 'Dogear',
          maskedEmail: 'n***@example.com',
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );
    });
    const signupRes = await handleAuthRequest(
      new Request('https://dogear-32p.pages.dev/api/auth/signup', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          email: 'new@example.com',
          password: 'password123',
          name: 'New Reader',
          turnstileToken: 'ts_1',
        }),
      }),
      TEST_ENV,
      { fetchImpl: signupFetch as typeof fetch },
    );
    expect(signupRes.status).toBe(200);
    expect(await signupRes.json()).toEqual({
      otpRequired: true,
      signupOtpToken: 'otp_signup_tok',
      projectName: 'Dogear',
      maskedEmail: 'n***@example.com',
    });
  });

  it('forwards login/signup OTP verify, resend, and optional standalone OTP routes with x-api-key', async () => {
    const fetchImpl = vi.fn(async (url: RequestInfo | URL, init?: RequestInit) => {
      const headers = new Headers(init?.headers);
      expect(headers.get('x-api-key')).toBe('amygdala_test_secret_key');
      const target = url.toString();
      if (target.endsWith('/v1/auth/login/verify-otp')) {
        expect(JSON.parse(String(init?.body ?? '{}'))).toEqual({
          otpToken: 'otp_login_tok',
          code: '123456',
        });
        return new Response(
          JSON.stringify({
            mfaRequired: true,
            mfaToken: 'mfa_after_otp',
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }
      if (target.endsWith('/v1/auth/signup/verify-otp')) {
        expect(JSON.parse(String(init?.body ?? '{}'))).toEqual({
          signupOtpToken: 'otp_signup_tok',
          code: '654321',
        });
        return new Response(
          JSON.stringify({
            accessToken: 'jwt_verified',
            refreshToken: 'rt_verified',
            user: { id: 'u1', email: 'n@example.com', email_verified: true, mfa_enabled: false },
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }
      if (target.endsWith('/v1/auth/login/resend-otp')) {
        expect(JSON.parse(String(init?.body ?? '{}'))).toEqual({ otpToken: 'otp_login_tok' });
        return new Response(JSON.stringify({ ok: true, maskedEmail: 'r***@example.com' }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }
      if (target.endsWith('/v1/auth/signup/resend-otp')) {
        expect(JSON.parse(String(init?.body ?? '{}'))).toEqual({
          signupOtpToken: 'otp_signup_tok',
        });
        return new Response(JSON.stringify({ ok: true }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }
      if (target.endsWith('/v1/auth/otp/request')) {
        return new Response(JSON.stringify({ ok: true }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }
      return new Response('{}', { status: 404 });
    });

    const loginVerify = await handleAuthRequest(
      new Request('https://dogear-32p.pages.dev/api/auth/login/verify-otp', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ otpToken: 'otp_login_tok', code: '123456' }),
      }),
      TEST_ENV,
      { fetchImpl: fetchImpl as typeof fetch },
    );
    expect(loginVerify.status).toBe(400);
    expect(await loginVerify.json()).toEqual({
      error:
        'Authenticator app verification is disabled in Dogear. Disable TOTP 2FA in Amygdala and use Email OTP verification instead.',
      code: 'MFA_NOT_SUPPORTED',
    });

    const signupVerify = await handleAuthRequest(
      new Request('https://dogear-32p.pages.dev/api/auth/signup/verify-otp', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ signupOtpToken: 'otp_signup_tok', code: '654321' }),
      }),
      TEST_ENV,
      { fetchImpl: fetchImpl as typeof fetch },
    );
    expect(signupVerify.status).toBe(200);
    const signupJson = (await signupVerify.json()) as Record<string, unknown>;
    expect(signupJson.accessToken).toBe('jwt_verified');
    expect(signupJson.refreshToken).toBeUndefined();
    const setCookie =
      typeof signupVerify.headers.getSetCookie === 'function'
        ? signupVerify.headers.getSetCookie().join('; ')
        : (signupVerify.headers.get('set-cookie') ?? '');
    expect(setCookie).toContain('dogear_amygdala_rt=rt_verified');

    const loginResend = await handleAuthRequest(
      new Request('https://dogear-32p.pages.dev/api/auth/login/resend-otp', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ otpToken: 'otp_login_tok' }),
      }),
      TEST_ENV,
      { fetchImpl: fetchImpl as typeof fetch },
    );
    expect(loginResend.status).toBe(200);

    const signupResend = await handleAuthRequest(
      new Request('https://dogear-32p.pages.dev/api/auth/signup/resend-otp', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ signupOtpToken: 'otp_signup_tok' }),
      }),
      TEST_ENV,
      { fetchImpl: fetchImpl as typeof fetch },
    );
    expect(signupResend.status).toBe(200);

    const otpReq = await handleAuthRequest(
      new Request('https://dogear-32p.pages.dev/api/auth/otp/request', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ email: 'reader@example.com' }),
      }),
      TEST_ENV,
      { fetchImpl: fetchImpl as typeof fetch },
    );
    expect(otpReq.status).toBe(200);
  });

  it('rejects non-production preview origins on /verify-bot and /oauth/google while allowing prod and localhost', async () => {
    const previewReq = new Request(
      'https://preview.dogear-32p.pages.dev/api/auth/verify-bot?origin=https://preview.dogear-32p.pages.dev',
      { method: 'GET' },
    );
    expect((await handleAuthRequest(previewReq, TEST_ENV)).status).toBe(403);

    const previewOAuth = new Request(
      'https://preview.dogear-32p.pages.dev/api/auth/oauth/google?redirect_uri=https://preview.dogear-32p.pages.dev/',
      { method: 'GET' },
    );
    expect((await handleAuthRequest(previewOAuth, TEST_ENV)).status).toBe(403);

    const localOAuth = new Request(
      'http://localhost:5173/api/auth/oauth/google?redirect_uri=http://localhost:5173/',
      { method: 'GET' },
    );
    expect((await handleAuthRequest(localOAuth, TEST_ENV)).status).toBe(302);
  });

  it('forwards OAuth MFA challenge verification to /v1/auth/mfa/verify', async () => {
    const fetchImpl = vi.fn(async (url: RequestInfo | URL, init?: RequestInit) => {
      expect(url.toString()).toBe('https://amygdala.example.com/v1/auth/mfa/verify');
      const headers = new Headers(init?.headers);
      expect(headers.get('x-api-key')).toBe('amygdala_test_secret_key');
      expect(headers.get('authorization')).toBe('Bearer mfa_oauth_tok');
      expect(JSON.parse(String(init?.body ?? '{}'))).toEqual({
        code: '123456',
        mfaToken: 'mfa_oauth_tok',
      });
      return new Response(
        JSON.stringify({
          accessToken: 'jwt_oauth_mfa',
          refreshToken: 'rt_oauth_mfa',
          expiresAt: '2026-12-25T12:00:00Z',
          user: { id: 'u1', email: 'reader@example.com', email_verified: true, mfa_enabled: true },
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );
    });

    const res = await handleAuthRequest(
      new Request('https://dogear-32p.pages.dev/api/auth/mfa/verify', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: 'Bearer mfa_oauth_tok',
        },
        body: JSON.stringify({ code: '123456', mfaToken: 'mfa_oauth_tok' }),
      }),
      TEST_ENV,
      { fetchImpl: fetchImpl as typeof fetch },
    );
    expect(res.status).toBe(200);
    const json = (await res.json()) as { accessToken: string; expiresAt: string };
    expect(json.accessToken).toBe('jwt_oauth_mfa');
    expect(json.expiresAt).toBe('2026-12-25T12:00:00Z');
  });
});
