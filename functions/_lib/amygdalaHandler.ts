import {
  buildClearRefreshCookieHeader,
  buildRefreshCookieHeader,
  isHttpsRequest,
  parseCookie,
  REFRESH_COOKIE_NAME,
} from './cookies.ts';
import {
  DEFAULT_AMYGDALA_AUDIENCE,
  extractBearerToken,
  verifyAmygdalaAccessToken,
  type VerifiedAmygdalaClaims,
} from './jwtVerifier.ts';
import {
  bridgeAmygdalaToSupabase,
  BridgeHttpError,
  deleteLinkedSupabaseUser,
  linkLegacySupabaseAccount,
} from './supabaseBridge.ts';

export interface ServerAuthEnv {
  AMYGDALA_BASE_URL?: string;
  AMYGDALA_PROJECT_ID?: string;
  AMYGDALA_API_KEY?: string;
  VITE_SUPABASE_URL?: string;
  VITE_SUPABASE_ANON_KEY?: string;
  SUPABASE_SECRET_KEY?: string;
  SUPABASE_SERVICE_ROLE_KEY?: string;
}

export interface HandlerDeps {
  fetchImpl?: typeof fetch;
  verifyJwt?: (token: string, baseUrl: string, audience?: string) => Promise<VerifiedAmygdalaClaims>;
}

const DEFAULT_AMYGDALA_BASE_URL = 'https://amygdala-api-37nt.onrender.com';
const PRODUCTION_APP_ORIGIN = 'https://dogear-32p.pages.dev';

/**
 * Strictly validates that /verify-bot and OAuth callback origins match either
 * the exact production origin or local development (localhost / 127.0.0.1).
 */
export function isAllowedAppOrigin(origin: string): boolean {
  if (!origin || origin === '*') return false;
  if (origin === PRODUCTION_APP_ORIGIN) return true;
  try {
    const parsed = new URL(origin);
    return (
      (parsed.protocol === 'http:' || parsed.protocol === 'https:') &&
      (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1')
    );
  } catch {
    return false;
  }
}

function getProjectId(env: ServerAuthEnv): string {
  const raw = (env.AMYGDALA_PROJECT_ID ?? '').trim();
  return raw || DEFAULT_AMYGDALA_AUDIENCE;
}

interface UpstreamUser {
  id: string;
  email: string;
  name?: string | null;
  email_verified?: boolean;
  mfa_enabled?: boolean;
  created_at?: string;
}

function getBaseUrl(env: ServerAuthEnv): string {
  const raw = (env.AMYGDALA_BASE_URL ?? '').trim();
  return (raw || DEFAULT_AMYGDALA_BASE_URL).replace(/\/+$/, '');
}

function getApiKey(env: ServerAuthEnv): string {
  const key = (env.AMYGDALA_API_KEY ?? '').trim();
  if (!key || key === 'YOUR_API_KEY_HERE') {
    throw new BridgeHttpError(
      503,
      'AMYGDALA_NOT_CONFIGURED',
      'AMYGDALA_API_KEY is missing or placeholder in server environment variables.',
    );
  }
  return key;
}

function jsonResponse(
  body: unknown,
  status: number = 200,
  extraHeaders?: Record<string, string>,
): Response {
  const headers = new Headers({
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
  });
  if (extraHeaders) {
    for (const [k, v] of Object.entries(extraHeaders)) {
      headers.set(k, v);
    }
  }
  return new Response(JSON.stringify(body), { status, headers });
}

const USER_BLOCKED_CODE = 'USER_BLOCKED_BY_AMYGDALA';
const SESSION_REVOKED_CODE = 'SESSION_REVOKED';
const SESSION_REVOKED_MESSAGE = 'Your session has been revoked by Amygdala. Please sign in again.';

function normalizeStatusMessage(status: number, rawMessage?: string): string {
  const trimmed = rawMessage?.trim();
  if (trimmed) return trimmed;
  switch (status) {
    case 400:
      return 'Invalid request details. Please check your input and try again.';
    case 401:
      return 'Authentication failed or your session expired.';
    case 403:
      return 'Access denied for this request or origin.';
    case 409:
      return 'An account with this email already exists.';
    case 429:
      return 'Too many attempts. Please wait a moment before trying again.';
    case 503:
      return 'Authentication service is waking up or temporarily unavailable. Please retry in a moment.';
    default:
      return 'Unable to complete authentication request.';
  }
}

function formatUpstreamError(
  status: number,
  data: Record<string, unknown> | null,
  fallbackMessage?: string,
): { error: string; code?: string } {
  const code = typeof data?.code === 'string' && data.code.trim() ? data.code.trim() : undefined;
  const rawError =
    typeof data?.error === 'string' && data.error.trim()
      ? data.error.trim()
      : fallbackMessage?.trim();
  const rawReason =
    typeof data?.reason === 'string' && data.reason.trim() ? data.reason.trim() : undefined;

  let error =
    code === SESSION_REVOKED_CODE
      ? rawError || SESSION_REVOKED_MESSAGE
      : normalizeStatusMessage(status, rawError);

  if (rawReason && !error.toLowerCase().includes(rawReason.toLowerCase())) {
    error = `${error} (${rawReason})`;
  }

  return code ? { error, code } : { error };
}

function shouldClearRefreshCookie(status: number, code?: string): boolean {
  return (
    code === USER_BLOCKED_CODE ||
    code === SESSION_REVOKED_CODE ||
    status === 401 ||
    status === 403
  );
}

async function parseJsonSafe<T = Record<string, unknown>>(response: Response): Promise<T | null> {
  const text = await response.text().catch(() => '');
  if (!text) return null;
  try {
    return JSON.parse(text) as T;
  } catch {
    return null;
  }
}

async function parseBodyJson(request: Request): Promise<Record<string, unknown>> {
  const text = await request.text().catch(() => '');
  if (!text.trim()) return {};
  try {
    const parsed = JSON.parse(text);
    return typeof parsed === 'object' && parsed !== null ? (parsed as Record<string, unknown>) : {};
  } catch {
    throw new BridgeHttpError(400, 'INVALID_JSON', 'Invalid JSON request body.');
  }
}

async function callUpstreamJson(
  fetchImpl: typeof fetch,
  url: string,
  init: RequestInit,
  timeoutMs: number = 90_000,
): Promise<{ status: number; ok: boolean; data: Record<string, unknown> | null }> {
  const controller = timeoutMs > 0 ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
  try {
    const res = await fetchImpl(url, controller ? { ...init, signal: controller.signal } : init);
    const data = await parseJsonSafe<Record<string, unknown>>(res);
    return { status: res.status, ok: res.ok, data };
  } catch (err: unknown) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw new BridgeHttpError(
        503,
        'UPSTREAM_TIMEOUT',
        'Authentication server is taking longer than expected to respond. Please try again in a moment.',
      );
    }
    throw new BridgeHttpError(
      503,
      'UPSTREAM_UNAVAILABLE',
      'Authentication service is currently unreachable or waking up. Please try again in a few seconds.',
    );
  } finally {
    if (timer !== null) {
      clearTimeout(timer);
    }
  }
}

async function fetchMeUpstream(
  fetchImpl: typeof fetch,
  baseUrl: string,
  apiKey: string,
  accessToken: string,
): Promise<{
  ok: boolean;
  status: number;
  user: UpstreamUser | null;
  error?: string;
  code?: string;
}> {
  const res = await callUpstreamJson(fetchImpl, `${baseUrl}/v1/auth/me`, {
    method: 'GET',
    headers: {
      'x-api-key': apiKey,
      authorization: `Bearer ${accessToken}`,
    },
  });

  if (!res.ok || !res.data || typeof res.data.id !== 'string') {
    const formatted = formatUpstreamError(res.status, res.data);
    return {
      ok: false,
      status: res.status,
      user: null,
      error: formatted.error,
      code: formatted.code,
    };
  }

  return {
    ok: true,
    status: res.status,
    user: res.data as unknown as UpstreamUser,
  };
}

function toBridgeConfig(env: ServerAuthEnv) {
  const secretOrServiceKey =
    (env.SUPABASE_SECRET_KEY ?? '').trim() || (env.SUPABASE_SERVICE_ROLE_KEY ?? '').trim();
  return {
    supabaseUrl: (env.VITE_SUPABASE_URL ?? '').trim(),
    supabaseAnonKey: (env.VITE_SUPABASE_ANON_KEY ?? '').trim(),
    supabaseServiceRoleKey: secretOrServiceKey,
  };
}

function buildChallengeOrSessionResponse(
  data: Record<string, unknown>,
  https: boolean,
  missingTokenMessage: string,
): Response {
  if (data.otpRequired === true) {
    const challenge: Record<string, unknown> = { otpRequired: true };
    for (const [key, value] of Object.entries(data)) {
      if (key === 'refreshToken' || key === 'otpRequired') continue;
      challenge[key] = value;
    }
    return jsonResponse(challenge, 200);
  }

  if (data.mfaRequired === true && typeof data.mfaToken === 'string') {
    return jsonResponse(
      {
        error:
          'Authenticator app verification is disabled in Dogear. Disable TOTP 2FA in Amygdala and use Email OTP verification instead.',
        code: 'MFA_NOT_SUPPORTED',
      },
      400,
    );
  }

  const accessToken = data.accessToken as string | undefined;
  const refreshToken = data.refreshToken as string | undefined;
  if (!accessToken) {
    return jsonResponse({ error: missingTokenMessage }, 502);
  }

  const headers: Record<string, string> = {};
  if (refreshToken) {
    headers['set-cookie'] = buildRefreshCookieHeader(refreshToken, https);
  }
  return jsonResponse(
    {
      accessToken,
      user: data.user,
      ...(data.expiresAt !== undefined ? { expiresAt: data.expiresAt } : {}),
    },
    200,
    headers,
  );
}

/**
 * Handles all /api/auth/* requests in both Cloudflare Pages Functions and Vite local dev middleware.
 */
export async function handleAuthRequest(
  request: Request,
  env: ServerAuthEnv,
  deps: HandlerDeps = {},
): Promise<Response> {
  const fetchImpl = deps.fetchImpl ?? fetch;
  const verifyJwt = deps.verifyJwt ?? verifyAmygdalaAccessToken;
  const url = new URL(request.url);
  const subPath = url.pathname.replace(/^\/api\/auth/, '') || '/';
  const method = request.method.toUpperCase();
  const baseUrl = getBaseUrl(env);
  const projectId = getProjectId(env);
  const https = isHttpsRequest(request);

  try {
    // 1. Public config (app name & public Amygdala base URL; never returns AMYGDALA_API_KEY)
    if (subPath === '/config' && method === 'GET') {
      const upstream = await callUpstreamJson(fetchImpl, `${baseUrl}/config`, { method: 'GET' });
      if (!upstream.ok || !upstream.data) {
        return jsonResponse(
          { error: normalizeStatusMessage(upstream.status, upstream.data?.error as string) },
          upstream.status || 503,
        );
      }
      return jsonResponse({ ...upstream.data, amygdalaBaseUrl: baseUrl }, 200);
    }

    // 1b. Hosted Amygdala Turnstile redirect proxy (keeps AMYGDALA_API_KEY out of JS bundles)
    if (subPath === '/verify-bot' && method === 'GET') {
      const apiKey = getApiKey(env);
      const target = new URL(`${baseUrl}/verify-bot`);
      target.searchParams.set('api_key', apiKey);

      const requestedRedirect = url.searchParams.get('redirect_uri');
      if (requestedRedirect) {
        let parsedRedirect: URL;
        try {
          parsedRedirect = new URL(requestedRedirect, url.origin);
        } catch {
          return jsonResponse({ error: 'Invalid redirect_uri parameter.' }, 400);
        }
        if (parsedRedirect.origin !== url.origin || !isAllowedAppOrigin(parsedRedirect.origin)) {
          return jsonResponse(
            {
              error: `redirect_uri origin must be ${PRODUCTION_APP_ORIGIN} (or localhost in dev).`,
            },
            403,
          );
        }
        target.searchParams.set('redirect_uri', parsedRedirect.toString());
      } else {
        const requestedOrigin = url.searchParams.get('origin') ?? url.origin;
        let parsedOrigin: URL;
        try {
          parsedOrigin = new URL(requestedOrigin);
        } catch {
          return jsonResponse({ error: 'Invalid origin parameter.' }, 400);
        }
        if (parsedOrigin.origin !== url.origin || !isAllowedAppOrigin(parsedOrigin.origin)) {
          return jsonResponse(
            {
              error: `origin must be ${PRODUCTION_APP_ORIGIN} (or localhost in dev).`,
            },
            403,
          );
        }
        target.searchParams.set('origin', parsedOrigin.origin);
      }

      return new Response(null, {
        status: 302,
        headers: {
          location: target.toString(),
          'cache-control': 'no-store',
        },
      });
    }

    // 2. OAuth initiate redirect (Google / GitHub PKCE)
    if ((subPath === '/oauth/google' || subPath === '/oauth/github') && method === 'GET') {
      const provider = subPath.endsWith('/google') ? 'google' : 'github';
      const apiKey = getApiKey(env);
      const requestedRedirect = url.searchParams.get('redirect_uri') ?? `${url.origin}/`;

      let parsedRedirect: URL;
      try {
        parsedRedirect = new URL(requestedRedirect, url.origin);
      } catch {
        return jsonResponse({ error: 'Invalid redirect_uri parameter.' }, 400);
      }

      if (parsedRedirect.origin !== url.origin || !isAllowedAppOrigin(parsedRedirect.origin)) {
        return jsonResponse(
          {
            error: `redirect_uri origin must be ${PRODUCTION_APP_ORIGIN} (or localhost in dev).`,
          },
          403,
        );
      }

      const target = new URL(`${baseUrl}/v1/auth/oauth/${provider}`);
      target.searchParams.set('api_key', apiKey);
      target.searchParams.set('redirect_uri', parsedRedirect.toString());

      return new Response(null, {
        status: 302,
        headers: {
          location: target.toString(),
          'cache-control': 'no-store',
        },
      });
    }

    const apiKey = getApiKey(env);

    // 3. Signup (direct tokens, Email OTP challenge, or MFA challenge)
    if (subPath === '/signup' && method === 'POST') {
      const body = await parseBodyJson(request);
      const clientIp =
        request.headers.get('cf-connecting-ip') ||
        request.headers.get('x-forwarded-for')?.split(',')[0]?.trim();
      const upstream = await callUpstreamJson(fetchImpl, `${baseUrl}/v1/auth/signup`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-api-key': apiKey,
          ...(clientIp ? { 'x-forwarded-for': clientIp, 'x-real-ip': clientIp } : {}),
        },
        body: JSON.stringify(body),
      });

      if (!upstream.ok || !upstream.data) {
        const errBody = formatUpstreamError(upstream.status, upstream.data);
        const headers: Record<string, string> = {};
        if (errBody.code === USER_BLOCKED_CODE || errBody.code === SESSION_REVOKED_CODE) {
          headers['set-cookie'] = buildClearRefreshCookieHeader(https);
        }
        return jsonResponse(errBody, upstream.status, headers);
      }

      return buildChallengeOrSessionResponse(
        upstream.data,
        https,
        'Signup response did not include an access token.',
      );
    }

    // 3b. Signup Email OTP verify & resend
    if (subPath === '/signup/verify-otp' && method === 'POST') {
      const body = await parseBodyJson(request);
      const upstream = await callUpstreamJson(fetchImpl, `${baseUrl}/v1/auth/signup/verify-otp`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-api-key': apiKey,
        },
        body: JSON.stringify({
          signupOtpToken: body.signupOtpToken,
          code: body.code,
        }),
      });

      if (!upstream.ok || !upstream.data) {
        const errBody = formatUpstreamError(upstream.status, upstream.data);
        const headers: Record<string, string> = {};
        if (errBody.code === USER_BLOCKED_CODE || errBody.code === SESSION_REVOKED_CODE) {
          headers['set-cookie'] = buildClearRefreshCookieHeader(https);
        }
        return jsonResponse(errBody, upstream.status, headers);
      }

      return buildChallengeOrSessionResponse(
        upstream.data,
        https,
        'Signup verification response did not include an access token.',
      );
    }

    if (subPath === '/signup/resend-otp' && method === 'POST') {
      const body = await parseBodyJson(request);
      const upstream = await callUpstreamJson(fetchImpl, `${baseUrl}/v1/auth/signup/resend-otp`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-api-key': apiKey,
        },
        body: JSON.stringify({
          signupOtpToken: body.signupOtpToken,
        }),
      });

      if (!upstream.ok || !upstream.data) {
        const errBody = formatUpstreamError(upstream.status, upstream.data);
        return jsonResponse(errBody, upstream.status);
      }

      return jsonResponse(upstream.data, 200);
    }

    // 4. Login (direct tokens, Email OTP challenge, or MFA challenge)
    if (subPath === '/login' && method === 'POST') {
      const body = await parseBodyJson(request);
      const clientIp =
        request.headers.get('cf-connecting-ip') ||
        request.headers.get('x-forwarded-for')?.split(',')[0]?.trim();
      const upstream = await callUpstreamJson(fetchImpl, `${baseUrl}/v1/auth/login`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-api-key': apiKey,
          ...(clientIp ? { 'x-forwarded-for': clientIp, 'x-real-ip': clientIp } : {}),
        },
        body: JSON.stringify(body),
      });

      if (!upstream.ok || !upstream.data) {
        const errBody = formatUpstreamError(upstream.status, upstream.data);
        const headers: Record<string, string> = {};
        if (errBody.code === USER_BLOCKED_CODE || errBody.code === SESSION_REVOKED_CODE) {
          headers['set-cookie'] = buildClearRefreshCookieHeader(https);
        }
        return jsonResponse(errBody, upstream.status, headers);
      }

      return buildChallengeOrSessionResponse(
        upstream.data,
        https,
        'Login response did not include an access token.',
      );
    }

    // 4b. Login Email OTP verify & resend
    if (subPath === '/login/verify-otp' && method === 'POST') {
      const body = await parseBodyJson(request);
      const upstream = await callUpstreamJson(fetchImpl, `${baseUrl}/v1/auth/login/verify-otp`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-api-key': apiKey,
        },
        body: JSON.stringify({
          otpToken: body.otpToken,
          code: body.code,
        }),
      });

      if (!upstream.ok || !upstream.data) {
        const errBody = formatUpstreamError(upstream.status, upstream.data);
        const headers: Record<string, string> = {};
        if (errBody.code === USER_BLOCKED_CODE || errBody.code === SESSION_REVOKED_CODE) {
          headers['set-cookie'] = buildClearRefreshCookieHeader(https);
        }
        return jsonResponse(errBody, upstream.status, headers);
      }

      return buildChallengeOrSessionResponse(
        upstream.data,
        https,
        'OTP verification response did not include an access token.',
      );
    }

    if (subPath === '/login/resend-otp' && method === 'POST') {
      const body = await parseBodyJson(request);
      const upstream = await callUpstreamJson(fetchImpl, `${baseUrl}/v1/auth/login/resend-otp`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-api-key': apiKey,
        },
        body: JSON.stringify({
          otpToken: body.otpToken,
        }),
      });

      if (!upstream.ok || !upstream.data) {
        const errBody = formatUpstreamError(upstream.status, upstream.data);
        return jsonResponse(errBody, upstream.status);
      }

      return jsonResponse(upstream.data, 200);
    }

    // 4c. Standalone in-app OTP verification routes (optional pass-through)
    if (
      (subPath === '/otp/request' || subPath === '/otp/verify' || subPath === '/otp/resend') &&
      method === 'POST'
    ) {
      const body = await parseBodyJson(request);
      const upstream = await callUpstreamJson(fetchImpl, `${baseUrl}/v1/auth${subPath}`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-api-key': apiKey,
        },
        body: JSON.stringify(body),
      });

      if (!upstream.ok || !upstream.data) {
        const errBody = formatUpstreamError(upstream.status, upstream.data);
        return jsonResponse(errBody, upstream.status);
      }

      const refreshToken = upstream.data.refreshToken as string | undefined;
      if (refreshToken) {
        const sanitized: Record<string, unknown> = {};
        for (const [k, v] of Object.entries(upstream.data)) {
          if (k !== 'refreshToken') sanitized[k] = v;
        }
        return jsonResponse(sanitized, 200, {
          'set-cookie': buildRefreshCookieHeader(refreshToken, https),
        });
      }
      return jsonResponse(upstream.data, 200);
    }

    // 5. Silent token refresh using rotating HttpOnly cookie
    if (subPath === '/refresh' && method === 'POST') {
      const body = await parseBodyJson(request);
      const cookieToken = parseCookie(request.headers.get('cookie'), REFRESH_COOKIE_NAME);
      const refreshToken =
        cookieToken || (typeof body.refreshToken === 'string' ? body.refreshToken.trim() : '');

      if (!refreshToken) {
        return jsonResponse({ error: 'No active refresh session.' }, 401);
      }

      const upstream = await callUpstreamJson(fetchImpl, `${baseUrl}/v1/auth/refresh`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-api-key': apiKey,
        },
        body: JSON.stringify({ refreshToken }),
      });

      if (!upstream.ok || !upstream.data) {
        const errBody = formatUpstreamError(upstream.status, upstream.data);
        const headers: Record<string, string> = {};
        if (shouldClearRefreshCookie(upstream.status, errBody.code)) {
          headers['set-cookie'] = buildClearRefreshCookieHeader(https);
        }
        return jsonResponse(errBody, upstream.status, headers);
      }

      const accessToken = upstream.data.accessToken as string | undefined;
      const nextRefreshToken = upstream.data.refreshToken as string | undefined;
      if (!accessToken) {
        return jsonResponse({ error: 'Refresh response missing accessToken.' }, 502);
      }

      const [claimsResult, meRes] = await Promise.all([
        verifyJwt(accessToken, baseUrl, projectId)
          .then((value) => ({ ok: true as const, value }))
          .catch(() => ({ ok: false as const })),
        fetchMeUpstream(fetchImpl, baseUrl, apiKey, accessToken),
      ]);
      if (!claimsResult.ok) {
        return jsonResponse(
          {
            error: 'Your session is no longer valid (token failed verification). Please sign in again.',
            code: SESSION_REVOKED_CODE,
          },
          401,
          { 'set-cookie': buildClearRefreshCookieHeader(https) },
        );
      }
      const claims = claimsResult.value;
      if (!meRes.ok || !meRes.user) {
        const errStatus = meRes.status || 401;
        const headers: Record<string, string> = {};
        if (shouldClearRefreshCookie(errStatus, meRes.code)) {
          headers['set-cookie'] = buildClearRefreshCookieHeader(https);
        }
        return jsonResponse(
          {
            error: meRes.error ?? 'Unable to verify active session with Amygdala.',
            ...(meRes.code ? { code: meRes.code } : {}),
          },
          errStatus,
          headers,
        );
      }

      const user: UpstreamUser = {
        ...meRes.user,
        email: meRes.user.email || claims.email,
      };

      const headers: Record<string, string> = {};
      if (nextRefreshToken) {
        headers['set-cookie'] = buildRefreshCookieHeader(nextRefreshToken, https);
      }

      // Optionally bridge Supabase in the same request so startup skips a second Render /v1/auth/me call.
      let bridge: unknown;
      let bridgeError: { code: string; error: string } | undefined;
      if (body.includeBridge === true) {
        const currentSupabaseUserId =
          typeof body.currentSupabaseUserId === 'string'
            ? body.currentSupabaseUserId.trim()
            : null;
        try {
          bridge = await bridgeAmygdalaToSupabase({
            config: toBridgeConfig(env),
            amygdalaUserId: user.id,
            email: user.email,
            name: user.name ?? undefined,
            emailVerified: Boolean(user.email_verified),
            currentSupabaseUserId,
          });
        } catch (err: unknown) {
          if (err instanceof BridgeHttpError) {
            bridgeError = { code: err.code, error: err.message };
          } else {
            bridgeError = {
              code: 'BRIDGE_QUERY_FAILED',
              error: err instanceof Error ? err.message : 'Could not connect your library session.',
            };
          }
        }
      }

      return jsonResponse(
        {
          accessToken,
          user,
          ...(upstream.data.expiresAt !== undefined ? { expiresAt: upstream.data.expiresAt } : {}),
          ...(bridge !== undefined ? { bridge } : {}),
          ...(bridgeError ? { bridgeError } : {}),
        },
        200,
        headers,
      );
    }

    // 6. Store OAuth hash tokens safely (verify accessToken locally via JWKS + save HttpOnly cookie)
    if (subPath === '/session' && method === 'POST') {
      const body = await parseBodyJson(request);
      const accessToken = typeof body.accessToken === 'string' ? body.accessToken.trim() : '';
      const refreshToken = typeof body.refreshToken === 'string' ? body.refreshToken.trim() : '';

      if (!accessToken) {
        return jsonResponse({ error: 'Missing accessToken.' }, 400);
      }

      const [claimsResult, meRes] = await Promise.all([
        verifyJwt(accessToken, baseUrl, projectId)
          .then((value) => ({ ok: true as const, value }))
          .catch(() => ({ ok: false as const })),
        fetchMeUpstream(fetchImpl, baseUrl, apiKey, accessToken),
      ]);
      if (!claimsResult.ok) {
        return jsonResponse(
          {
            error: 'OAuth access token failed verification. Please sign in again.',
            code: SESSION_REVOKED_CODE,
          },
          401,
          { 'set-cookie': buildClearRefreshCookieHeader(https) },
        );
      }
      const claims = claimsResult.value;
      if (!meRes.ok || !meRes.user) {
        const errStatus = meRes.status || 401;
        const headers: Record<string, string> = {};
        if (shouldClearRefreshCookie(errStatus, meRes.code)) {
          headers['set-cookie'] = buildClearRefreshCookieHeader(https);
        }
        return jsonResponse(
          {
            error: meRes.error ?? 'Unable to verify user profile with Amygdala.',
            ...(meRes.code ? { code: meRes.code } : {}),
          },
          errStatus,
          headers,
        );
      }

      const headers: Record<string, string> = {};
      if (refreshToken) {
        headers['set-cookie'] = buildRefreshCookieHeader(refreshToken, https);
      }
      return jsonResponse(
        {
          accessToken,
          user: {
            ...meRes.user,
            email: meRes.user.email || claims.email,
          },
        },
        200,
        headers,
      );
    }

    // 7. Logout (revoke upstream refresh token + clear HttpOnly cookie)
    if (subPath === '/logout' && method === 'POST') {
      const body = await parseBodyJson(request);
      const cookieToken = parseCookie(request.headers.get('cookie'), REFRESH_COOKIE_NAME);
      const refreshToken =
        cookieToken || (typeof body.refreshToken === 'string' ? body.refreshToken.trim() : '');

      if (refreshToken) {
        await callUpstreamJson(fetchImpl, `${baseUrl}/v1/auth/logout`, {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            'x-api-key': apiKey,
          },
          body: JSON.stringify({ refreshToken }),
        }).catch(() => null);
      }

      return jsonResponse(
        { ok: true },
        200,
        { 'set-cookie': buildClearRefreshCookieHeader(https) },
      );
    }

    // 8. Forgot & Reset Password (no artificial timeout so slow email delivery can finish cleanly)
    if (subPath === '/forgot-password' && method === 'POST') {
      const body = await parseBodyJson(request);
      const upstream = await callUpstreamJson(
        fetchImpl,
        `${baseUrl}/v1/auth/forgot-password`,
        {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            'x-api-key': apiKey,
          },
          body: JSON.stringify(body),
        },
        0,
      );

      if (!upstream.ok) {
        return jsonResponse(
          { error: normalizeStatusMessage(upstream.status, upstream.data?.error as string) },
          upstream.status,
        );
      }
      return jsonResponse(upstream.data ?? { ok: true }, 200);
    }

    if (subPath === '/reset-password' && method === 'POST') {
      const body = await parseBodyJson(request);
      const upstream = await callUpstreamJson(fetchImpl, `${baseUrl}/v1/auth/reset-password`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-api-key': apiKey,
        },
        body: JSON.stringify(body),
      });

      if (!upstream.ok) {
        return jsonResponse(
          { error: normalizeStatusMessage(upstream.status, upstream.data?.error as string) },
          upstream.status,
        );
      }
      return jsonResponse(upstream.data ?? { ok: true }, 200);
    }

    // 8b. OAuth MFA challenge verification (handles #mfa_required=true callback; accepts 6-digit TOTP or recovery code)
    if (subPath === '/mfa/verify' && method === 'POST') {
      const body = await parseBodyJson(request);
      const bearer =
        extractBearerToken(request) ||
        (typeof body.mfaToken === 'string' ? body.mfaToken.trim() : '');

      if (!bearer) {
        return jsonResponse({ error: 'Missing MFA verification token.' }, 401);
      }

      const forwardBody: Record<string, unknown> = { code: body.code };
      if (typeof body.mfaToken === 'string' && body.mfaToken.trim()) {
        forwardBody.mfaToken = body.mfaToken.trim();
      }

      const upstream = await callUpstreamJson(fetchImpl, `${baseUrl}/v1/auth/mfa/verify`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-api-key': apiKey,
          authorization: `Bearer ${bearer}`,
        },
        body: JSON.stringify(forwardBody),
      });

      if (!upstream.ok || !upstream.data) {
        const errBody = formatUpstreamError(upstream.status, upstream.data);
        const headers: Record<string, string> = {};
        if (errBody.code === USER_BLOCKED_CODE || errBody.code === SESSION_REVOKED_CODE) {
          headers['set-cookie'] = buildClearRefreshCookieHeader(https);
        }
        return jsonResponse(errBody, upstream.status, headers);
      }

      const accessToken = upstream.data.accessToken as string | undefined;
      const refreshToken = upstream.data.refreshToken as string | undefined;
      const headers: Record<string, string> = {};
      if (refreshToken) {
        headers['set-cookie'] = buildRefreshCookieHeader(refreshToken, https);
      }
      if (accessToken) {
        return jsonResponse(
          {
            accessToken,
            user: upstream.data.user,
            ...(upstream.data.expiresAt !== undefined ? { expiresAt: upstream.data.expiresAt } : {}),
          },
          200,
          headers,
        );
      }
      return jsonResponse(upstream.data, 200, headers);
    }

    // Authenticated routes below verify the Amygdala RS256 JWT locally using cached dynamic JWKS first.
    const bearerToken = extractBearerToken(request);
    if (!bearerToken) {
      return jsonResponse({ error: 'Missing Bearer access token.' }, 401);
    }

    let claims: VerifiedAmygdalaClaims;
    try {
      claims = await verifyJwt(bearerToken, baseUrl, projectId);
    } catch {
      return jsonResponse(
        {
          error: 'Your session has expired or is no longer valid. Please sign in again.',
          code: SESSION_REVOKED_CODE,
        },
        401,
        { 'set-cookie': buildClearRefreshCookieHeader(https) },
      );
    }

    // 9. Current user profile (/me GET, PATCH, DELETE)
    if (subPath === '/me' && (method === 'GET' || method === 'PATCH' || method === 'DELETE')) {
      const body = method === 'PATCH' ? await parseBodyJson(request) : undefined;
      const upstream = await callUpstreamJson(fetchImpl, `${baseUrl}/v1/auth/me`, {
        method,
        headers: {
          ...(method === 'PATCH' ? { 'content-type': 'application/json' } : {}),
          'x-api-key': apiKey,
          authorization: `Bearer ${bearerToken}`,
        },
        ...(body ? { body: JSON.stringify(body) } : {}),
      });

      if (!upstream.ok) {
        const errBody = formatUpstreamError(upstream.status, upstream.data);
        const headers: Record<string, string> = {};
        if (errBody.code === USER_BLOCKED_CODE || errBody.code === SESSION_REVOKED_CODE) {
          headers['set-cookie'] = buildClearRefreshCookieHeader(https);
        }
        return jsonResponse(errBody, upstream.status, headers);
      }

      if (method === 'DELETE') {
        await deleteLinkedSupabaseUser({
          config: toBridgeConfig(env),
          amygdalaUserId: claims.sub,
        });
        return jsonResponse(
          upstream.data ?? { ok: true },
          200,
          { 'set-cookie': buildClearRefreshCookieHeader(https) },
        );
      }

      return jsonResponse(upstream.data ?? {}, 200);
    }

    // 12. Supabase RLS Session Bridge (preserves existing user books securely)
    if (subPath === '/supabase-session' && method === 'POST') {
      const body = await parseBodyJson(request);
      const currentSupabaseUserId =
        typeof body.currentSupabaseUserId === 'string' ? body.currentSupabaseUserId.trim() : null;

      const meRes = await fetchMeUpstream(fetchImpl, baseUrl, apiKey, bearerToken);
      if (!meRes.ok || !meRes.user) {
        const errStatus = meRes.status || 401;
        const headers: Record<string, string> = {};
        if (shouldClearRefreshCookie(errStatus, meRes.code)) {
          headers['set-cookie'] = buildClearRefreshCookieHeader(https);
        }
        return jsonResponse(
          {
            error: meRes.error ?? 'Could not verify Amygdala user profile.',
            ...(meRes.code ? { code: meRes.code } : {}),
          },
          errStatus,
          headers,
        );
      }

      const result = await bridgeAmygdalaToSupabase({
        config: toBridgeConfig(env),
        amygdalaUserId: meRes.user.id,
        email: meRes.user.email,
        name: meRes.user.name ?? undefined,
        emailVerified: Boolean(meRes.user.email_verified),
        currentSupabaseUserId,
      });

      return jsonResponse(result, 200);
    }

    // 13. One-time verification linking an unverified email/password signup to pre-existing Dogear books
    if (subPath === '/link-legacy' && method === 'POST') {
      const body = await parseBodyJson(request);
      const legacyPassword = typeof body.password === 'string' ? body.password : '';
      if (!legacyPassword) {
        return jsonResponse({ error: 'Please enter your previous Dogear password.' }, 400);
      }

      const meRes = await fetchMeUpstream(fetchImpl, baseUrl, apiKey, bearerToken);
      if (!meRes.ok || !meRes.user) {
        const errStatus = meRes.status || 401;
        const headers: Record<string, string> = {};
        if (shouldClearRefreshCookie(errStatus, meRes.code)) {
          headers['set-cookie'] = buildClearRefreshCookieHeader(https);
        }
        return jsonResponse(
          {
            error: meRes.error ?? 'Could not verify Amygdala user profile.',
            ...(meRes.code ? { code: meRes.code } : {}),
          },
          errStatus,
          headers,
        );
      }

      const session = await linkLegacySupabaseAccount({
        config: toBridgeConfig(env),
        amygdalaUserId: meRes.user.id,
        amygdalaEmail: meRes.user.email,
        legacyPassword,
      });

      return jsonResponse(
        {
          status: 'linked',
          supabaseUserId: session.user_id,
          session,
        },
        200,
      );
    }

    return jsonResponse({ error: `Not found: ${method} /api/auth${subPath}` }, 404);
  } catch (err: unknown) {
    if (err instanceof BridgeHttpError) {
      return jsonResponse({ error: err.message, code: err.code }, err.status);
    }
    return jsonResponse(
      { error: err instanceof Error ? err.message : 'Internal authentication proxy error.' },
      500,
    );
  }
}
