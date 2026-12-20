import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  amygdalaAuthFetch,
  AmygdalaHttpError,
  getMemoryAccessToken,
  setMemoryAccessToken,
  setOnSessionExpired,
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
});
