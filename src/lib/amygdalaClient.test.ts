import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  amygdalaAuthFetch,
  AmygdalaHttpError,
  getMemoryAccessToken,
  getSessionExpiresAtMs,
  loginWithAmygdala,
  parseExpiresAtMs,
  restoreAmygdalaSession,
  setMemoryAccessToken,
  setOnSessionExpired,
  setSessionExpiresAt,
  signupWithAmygdala,
  verifyLoginOtpChallenge,
} from './amygdalaClient';

describe('amygdalaClient', () => {
  afterEach(() => {
    setMemoryAccessToken(null);
    setOnSessionExpired(null);
    vi.restoreAllMocks();
  });

  it('attaches Bearer token and coalesces concurrent 401 refreshes into one call', async () => {
    setMemoryAccessToken('expired_jwt');

    let refreshCount = 0;
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url === '/api/auth/refresh') {
        refreshCount += 1;
        await new Promise((r) => setTimeout(r, 15));
        return new Response(JSON.stringify({ accessToken: 'fresh_jwt' }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }

      const authHeader = new Headers(init?.headers).get('authorization');
      if (authHeader === 'Bearer expired_jwt') {
        return new Response(JSON.stringify({ error: 'Token expired' }), {
          status: 401,
          headers: { 'content-type': 'application/json' },
        });
      }

      return new Response(JSON.stringify({ ok: true, usedToken: authHeader }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    });

    vi.stubGlobal('fetch', fetchMock);

    const [resA, resB] = await Promise.all([
      amygdalaAuthFetch<{ ok: boolean; usedToken: string }>('/api/auth/me'),
      amygdalaAuthFetch<{ ok: boolean; usedToken: string }>('/api/auth/me'),
    ]);

    expect(refreshCount).toBe(1);
    expect(resA.usedToken).toBe('Bearer fresh_jwt');
    expect(resB.usedToken).toBe('Bearer fresh_jwt');
    expect(getMemoryAccessToken()).toBe('fresh_jwt');
  });

  it('invokes logout callback cleanly when refresh fails after 401', async () => {
    setMemoryAccessToken('stale_jwt');
    const expiredSpy = vi.fn();
    setOnSessionExpired(expiredSpy);

    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url === '/api/auth/refresh') {
        return new Response(JSON.stringify({ error: 'Refresh token revoked' }), {
          status: 401,
          headers: { 'content-type': 'application/json' },
        });
      }
      return new Response(JSON.stringify({ error: 'Unauthorized' }), {
        status: 401,
        headers: { 'content-type': 'application/json' },
      });
    });

    vi.stubGlobal('fetch', fetchMock);

    await expect(amygdalaAuthFetch('/api/auth/me')).rejects.toBeInstanceOf(AmygdalaHttpError);
    expect(expiredSpy).toHaveBeenCalledTimes(1);
    expect(getMemoryAccessToken()).toBeNull();
  });

  it('skips refresh loop and preserves API error message on 401 SESSION_REVOKED', async () => {
    setMemoryAccessToken('revoked_jwt');
    const expiredSpy = vi.fn();
    setOnSessionExpired(expiredSpy);

    const fetchMock = vi.fn(async () => {
      return new Response(
        JSON.stringify({
          error: 'Your session has expired. Please sign in again.',
          code: 'SESSION_REVOKED',
        }),
        { status: 401, headers: { 'content-type': 'application/json' } },
      );
    });
    vi.stubGlobal('fetch', fetchMock);

    await expect(amygdalaAuthFetch('/api/auth/me')).rejects.toThrow(
      'Your session has expired. Please sign in again.',
    );
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(getMemoryAccessToken()).toBeNull();
    expect(expiredSpy).toHaveBeenCalledWith({
      message: 'Your session has expired. Please sign in again.',
      code: 'SESSION_REVOKED',
    });
  });

  it('clears session immediately on 403 USER_BLOCKED_BY_AMYGDALA', async () => {
    setMemoryAccessToken('blocked_jwt');
    const expiredSpy = vi.fn();
    setOnSessionExpired(expiredSpy);

    const fetchMock = vi.fn(async () => {
      return new Response(
        JSON.stringify({
          error: 'This user has been blocked by Amygdala.',
          code: 'USER_BLOCKED_BY_AMYGDALA',
        }),
        { status: 403, headers: { 'content-type': 'application/json' } },
      );
    });
    vi.stubGlobal('fetch', fetchMock);

    await expect(amygdalaAuthFetch('/api/auth/me')).rejects.toThrow(
      'This user has been blocked by Amygdala.',
    );
    expect(getMemoryAccessToken()).toBeNull();
    expect(expiredSpy).toHaveBeenCalledWith({
      message: 'This user has been blocked by Amygdala.',
      code: 'USER_BLOCKED_BY_AMYGDALA',
    });
  });

  it('rethrows USER_BLOCKED_BY_AMYGDALA from restoreAmygdalaSession instead of swallowing it', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        return new Response(
          JSON.stringify({
            error: 'This user has been blocked by Amygdala.',
            code: 'USER_BLOCKED_BY_AMYGDALA',
          }),
          { status: 403, headers: { 'content-type': 'application/json' } },
        );
      }),
    );

    await expect(restoreAmygdalaSession()).rejects.toMatchObject({
      status: 403,
      code: 'USER_BLOCKED_BY_AMYGDALA',
    });
  });

  it('requires name and always sends trimmed name on signupWithAmygdala', async () => {
    await expect(
      signupWithAmygdala({
        email: 'reader@example.com',
        password: 'password123',
        name: '   ',
        turnstileToken: 'tok',
      }),
    ).rejects.toThrow('Please enter your name.');

    const fetchMock = vi.fn(async (_url: RequestInfo | URL, init?: RequestInit) => {
      expect(JSON.parse(String(init?.body ?? '{}'))).toEqual({
        email: 'reader@example.com',
        password: 'password123',
        name: 'Yaswanth',
        turnstileToken: 'tok',
      });
      return new Response(
        JSON.stringify({
          accessToken: 'jwt_1',
          user: {
            id: 'u1',
            email: 'reader@example.com',
            name: 'Yaswanth',
            email_verified: false,
            mfa_enabled: false,
          },
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );
    });
    vi.stubGlobal('fetch', fetchMock);

    const res = await signupWithAmygdala({
      email: 'reader@example.com',
      password: 'password123',
      name: '  Yaswanth  ',
      turnstileToken: 'tok',
    });
    expect('user' in res && res.user.name).toBe('Yaswanth');
  });

  it('stores expiresAt and automatically logs out when expiry timer fires', async () => {
    vi.useFakeTimers();
    try {
      const expiredSpy = vi.fn();
      setOnSessionExpired(expiredSpy);
      const futureIso = new Date(Date.now() + 5_000).toISOString();

      vi.stubGlobal(
        'fetch',
        vi.fn(async () => {
          return new Response(
            JSON.stringify({
              accessToken: 'jwt_expiring',
              expiresAt: futureIso,
              user: { id: 'u1', email: 'a@b.com', email_verified: true, mfa_enabled: false },
            }),
            { status: 200, headers: { 'content-type': 'application/json' } },
          );
        }),
      );

      await loginWithAmygdala({ email: 'a@b.com', password: 'password123' });
      expect(getSessionExpiresAtMs()).toBe(Date.parse(futureIso));
      expect(getMemoryAccessToken()).toBe('jwt_expiring');

      vi.advanceTimersByTime(5_001);
      expect(getMemoryAccessToken()).toBeNull();
      expect(getSessionExpiresAtMs()).toBeNull();
      expect(expiredSpy).toHaveBeenCalledWith({
        message: 'Your session has expired. Please sign in again.',
        code: 'SESSION_REVOKED',
      });

      expect(parseExpiresAtMs(1_700_000_000)).toBe(1_700_000_000_000);
      setSessionExpiresAt(null);
    } finally {
      vi.useRealTimers();
    }
  });

  it('handles otpRequired on login and transitions cleanly to MFA or session after verify', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = input.toString();
      if (url === '/api/auth/login') {
        return new Response(
          JSON.stringify({
            otpRequired: true,
            otpToken: 'otp_1',
            projectName: 'Dogear',
            maskedEmail: 'r***@example.com',
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }
      if (url === '/api/auth/login/verify-otp') {
        return new Response(
          JSON.stringify({
            mfaRequired: true,
            mfaToken: 'mfa_2',
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }
      return new Response('{}', { status: 404 });
    });
    vi.stubGlobal('fetch', fetchMock);

    const loginRes = await loginWithAmygdala({ email: 'r@example.com', password: 'password123' });
    expect(loginRes).toEqual({
      otpRequired: true,
      otpToken: 'otp_1',
      projectName: 'Dogear',
      maskedEmail: 'r***@example.com',
    });
    expect(getMemoryAccessToken()).toBeNull();

    const otpRes = await verifyLoginOtpChallenge({ otpToken: 'otp_1', code: '123456' });
    expect(otpRes).toEqual({
      mfaRequired: true,
      mfaToken: 'mfa_2',
    });
    expect(getMemoryAccessToken()).toBeNull();
  });

  it('deduplicates concurrent restoreAmygdalaSession and amygdalaAuthFetch /refresh calls', async () => {
    setMemoryAccessToken(null);
    let refreshCalls = 0;

    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = input.toString();
        if (url === '/api/auth/refresh') {
          refreshCalls += 1;
          await new Promise((r) => setTimeout(r, 20));
          return new Response(
            JSON.stringify({
              accessToken: 'jwt_deduped',
              user: {
                id: 'u1',
                email: 'reader@example.com',
                email_verified: true,
                mfa_enabled: false,
              },
            }),
            { status: 200, headers: { 'content-type': 'application/json' } },
          );
        }
        return new Response(JSON.stringify({ id: 'u1' }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }),
    );

    const [restored, profile] = await Promise.all([
      restoreAmygdalaSession(),
      amygdalaAuthFetch<{ id: string }>('/api/auth/me'),
    ]);

    expect(refreshCalls).toBe(1);
    expect(restored?.accessToken).toBe('jwt_deduped');
    expect(profile.id).toBe('u1');
  });
});
