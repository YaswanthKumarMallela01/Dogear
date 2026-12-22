export interface AmygdalaUser {
  id: string;
  email: string;
  name?: string | null;
  email_verified: boolean;
  mfa_enabled: boolean;
  created_at?: string;
}

export interface AmygdalaConfig {
  turnstileSiteKey: string | null;
  appName: string;
  amygdalaBaseUrl?: string;
}

export interface OtpChallengeResponse {
  otpRequired: true;
  mfaRequired?: false;
  otpToken?: string;
  signupOtpToken?: string;
  projectName?: string;
  maskedEmail?: string;
  expiresAt?: string | number | null;
}

export interface MfaChallengeResponse {
  otpRequired?: false;
  mfaRequired: true;
  mfaToken: string;
  projectName?: string;
  maskedEmail?: string;
}

export type AuthChallengeOrSession =
  | OtpChallengeResponse
  | MfaChallengeResponse
  | {
      otpRequired?: false;
      mfaRequired?: false;
      accessToken: string;
      user: AmygdalaUser;
      expiresAt?: string | number | null;
    };

export type LoginResponse = AuthChallengeOrSession;

export interface OtpResendResponse {
  ok?: boolean;
  message?: string;
  otpToken?: string;
  signupOtpToken?: string;
  maskedEmail?: string;
  projectName?: string;
}

export interface AuthSessionResult {
  accessToken: string;
  user: AmygdalaUser;
  expiresAt?: string | number | null;
  bridge?: SupabaseBridgeResult;
  bridgeError?: { code: string; error: string };
}

export interface MfaEnrollResult {
  qrCode: string;
  secret: string;
}

export interface SupabaseMintedSession {
  access_token: string;
  refresh_token: string;
  user_id: string;
  email: string;
}

export type SupabaseBridgeResult =
  | {
      status: 'linked';
      alreadySynced?: boolean;
      supabaseUserId: string;
      session?: SupabaseMintedSession;
    }
  | {
      status: 'needs_legacy_verification';
      email: string;
    };

export class AmygdalaHttpError extends Error {
  status: number;
  code?: string;

  constructor(status: number, message: string, code?: string) {
    super(message);
    this.name = 'AmygdalaHttpError';
    this.status = status;
    this.code = code;
  }
}

export const AMYGDALA_ERROR_CODES = {
  USER_BLOCKED: 'USER_BLOCKED_BY_AMYGDALA',
  SESSION_REVOKED: 'SESSION_REVOKED',
  SESSION_EXPIRED: 'SESSION_EXPIRED',
} as const;

const DEFAULT_SESSION_REVOKED_MESSAGE =
  'Your session has been revoked by Amygdala. Please sign in again.';
const DEFAULT_SESSION_EXPIRED_MESSAGE =
  'Your session has expired. Please sign in again.';
const MAX_TIMEOUT_MS = 2_147_483_647;

export interface SessionExpiredInfo {
  message: string;
  code?: string;
}

let memoryAccessToken: string | null = null;
let memoryExpiresAtMs: number | null = null;
let expiryTimerId: ReturnType<typeof setTimeout> | null = null;
let inFlightRefresh: Promise<{
  token: string | null;
  error?: { status: number; message: string; code?: string };
}> | null = null;
let sessionExpiredHandler: ((info?: SessionExpiredInfo) => void) | null = null;

function clearExpiryTimer(): void {
  if (expiryTimerId !== null) {
    clearTimeout(expiryTimerId);
    expiryTimerId = null;
  }
}

export function parseExpiresAtMs(expiresAt?: string | number | null): number | null {
  if (expiresAt === null || expiresAt === undefined) return null;
  if (typeof expiresAt === 'number' && Number.isFinite(expiresAt)) {
    // Handle Unix seconds (< 1e12) vs milliseconds.
    return expiresAt > 0 && expiresAt < 1e12 ? expiresAt * 1000 : expiresAt;
  }
  if (typeof expiresAt === 'string') {
    const trimmed = expiresAt.trim();
    if (!trimmed) return null;
    if (/^\d+$/.test(trimmed)) {
      const numeric = Number(trimmed);
      if (Number.isFinite(numeric)) {
        return numeric < 1e12 ? numeric * 1000 : numeric;
      }
    }
    const parsed = Date.parse(trimmed);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function scheduleExpiryCheck(): void {
  clearExpiryTimer();
  if (memoryExpiresAtMs === null || !memoryAccessToken) return;

  const remaining = memoryExpiresAtMs - Date.now();
  if (remaining <= 0) {
    setMemoryAccessToken(null);
    sessionExpiredHandler?.({
      message: DEFAULT_SESSION_EXPIRED_MESSAGE,
      code: AMYGDALA_ERROR_CODES.SESSION_REVOKED,
    });
    return;
  }

  expiryTimerId = setTimeout(
    () => {
      expiryTimerId = null;
      scheduleExpiryCheck();
    },
    Math.min(remaining, MAX_TIMEOUT_MS),
  );
}

export function setSessionExpiresAt(expiresAt?: string | number | null): void {
  memoryExpiresAtMs = parseExpiresAtMs(expiresAt);
  scheduleExpiryCheck();
}

export function getSessionExpiresAtMs(): number | null {
  return memoryExpiresAtMs;
}

export function isSessionExpired(nowMs: number = Date.now()): boolean {
  return memoryExpiresAtMs !== null && nowMs >= memoryExpiresAtMs;
}

export function setMemoryAccessToken(token: string | null): void {
  memoryAccessToken = token?.trim() || null;
  if (!memoryAccessToken) {
    memoryExpiresAtMs = null;
    clearExpiryTimer();
  }
}

export function getMemoryAccessToken(): string | null {
  return memoryAccessToken;
}

export function setOnSessionExpired(handler: ((info?: SessionExpiredInfo) => void) | null): void {
  sessionExpiredHandler = handler;
  if (handler && memoryExpiresAtMs !== null && memoryAccessToken) {
    scheduleExpiryCheck();
  }
}

function resolveRevokedMessage(rawMessage?: unknown): string {
  return typeof rawMessage === 'string' && rawMessage.trim()
    ? rawMessage.trim()
    : DEFAULT_SESSION_REVOKED_MESSAGE;
}

function mapFriendlyHttpError(status: number, rawMessage?: string): string {
  const clean = rawMessage?.trim();
  if (clean && status !== 503 && status !== 429) {
    return clean;
  }
  switch (status) {
    case 400:
      return clean || 'Please check your details and try again.';
    case 401:
      return clean || 'Invalid email, password, or expired verification code.';
    case 403:
      return clean || 'Access denied or security verification required.';
    case 409:
      return clean || 'An account with this email already exists.';
    case 429:
      return clean || 'Too many attempts in a short window. Please wait a minute and try again.';
    case 503:
      return clean || 'Authentication service is waking up or temporarily unavailable. Please retry in a few seconds.';
    default:
      return clean || 'Unable to reach authentication service.';
  }
}

async function parseJsonPayload(response: Response): Promise<Record<string, unknown>> {
  try {
    const data = await response.json();
    return typeof data === 'object' && data !== null ? (data as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

async function singleFlightRefresh(): Promise<{
  token: string | null;
  error?: { status: number; message: string; code?: string };
}> {
  if (inFlightRefresh) {
    return inFlightRefresh;
  }

  inFlightRefresh = (async () => {
    try {
      const response = await fetch('/api/auth/refresh', {
        method: 'POST',
        credentials: 'include',
        headers: { 'content-type': 'application/json' },
        body: '{}',
      });

      if (!response.ok) {
        const data = await parseJsonPayload(response);
        setMemoryAccessToken(null);
        const code = typeof data.code === 'string' ? data.code : undefined;
        const message =
          code === AMYGDALA_ERROR_CODES.SESSION_REVOKED
            ? resolveRevokedMessage(data.error)
            : mapFriendlyHttpError(response.status, data.error as string | undefined);
        return {
          token: null,
          error: { status: response.status, message, code },
        };
      }

      const data = await parseJsonPayload(response);
      const nextToken = typeof data.accessToken === 'string' ? data.accessToken : null;
      setMemoryAccessToken(nextToken);
      if (nextToken && 'expiresAt' in data) {
        setSessionExpiresAt(data.expiresAt as string | number | null);
      }
      return { token: nextToken };
    } catch {
      return { token: null };
    } finally {
      inFlightRefresh = null;
    }
  })();

  return inFlightRefresh;
}

/**
 * Single authenticated fetch wrapper attaching the in-memory access token, performing
 * single-flight silent refresh on regular 401 expiry, immediately signing out without retry
 * on SESSION_REVOKED or USER_BLOCKED_BY_AMYGDALA, and surfacing upstream error codes.
 */
export async function amygdalaAuthFetch<T = Record<string, unknown>>(
  path: string,
  init: RequestInit = {},
): Promise<T> {
  const sendWithToken = (token: string | null) => {
    const headers = new Headers(init.headers);
    if (token) {
      headers.set('authorization', `Bearer ${token}`);
    }
    if (init.body && !headers.has('content-type')) {
      headers.set('content-type', 'application/json');
    }
    return fetch(path, {
      ...init,
      credentials: 'include',
      headers,
    });
  };

  if (memoryAccessToken && isSessionExpired()) {
    setMemoryAccessToken(null);
    sessionExpiredHandler?.({
      message: DEFAULT_SESSION_EXPIRED_MESSAGE,
      code: AMYGDALA_ERROR_CODES.SESSION_REVOKED,
    });
    throw new AmygdalaHttpError(
      401,
      DEFAULT_SESSION_EXPIRED_MESSAGE,
      AMYGDALA_ERROR_CODES.SESSION_REVOKED,
    );
  }

  let token = memoryAccessToken;
  if (!token) {
    const initialRefresh = await singleFlightRefresh();
    if (!initialRefresh.token && initialRefresh.error) {
      const code = initialRefresh.error.code;
      if (
        code === AMYGDALA_ERROR_CODES.USER_BLOCKED ||
        code === AMYGDALA_ERROR_CODES.SESSION_REVOKED
      ) {
        sessionExpiredHandler?.({ message: initialRefresh.error.message, code });
        throw new AmygdalaHttpError(
          initialRefresh.error.status,
          initialRefresh.error.message,
          code,
        );
      }
    }
    token = initialRefresh.token;
  }

  let response: Response;
  try {
    response = await sendWithToken(token);
  } catch {
    throw new AmygdalaHttpError(
      503,
      'Network error contacting Dogear auth server. Check your connection and retry.',
      'NETWORK_ERROR',
    );
  }

  if (response.status === 403) {
    const errBody = await parseJsonPayload(response);
    const code = typeof errBody.code === 'string' ? errBody.code : undefined;
    const message = mapFriendlyHttpError(403, errBody.error as string | undefined);
    if (code === AMYGDALA_ERROR_CODES.USER_BLOCKED) {
      setMemoryAccessToken(null);
      sessionExpiredHandler?.({ message, code });
    }
    throw new AmygdalaHttpError(403, message, code);
  }

  if (response.status === 401) {
    const errBody = await parseJsonPayload(response);
    const code = typeof errBody.code === 'string' ? errBody.code : undefined;
    if (code === AMYGDALA_ERROR_CODES.SESSION_REVOKED) {
      const message = resolveRevokedMessage(errBody.error);
      setMemoryAccessToken(null);
      sessionExpiredHandler?.({ message, code });
      throw new AmygdalaHttpError(401, message, code);
    }

    const refreshed = await singleFlightRefresh();
    if (!refreshed.token) {
      setMemoryAccessToken(null);
      const finalCode = refreshed.error?.code ?? code;
      const finalMessage =
        refreshed.error?.code === AMYGDALA_ERROR_CODES.USER_BLOCKED ||
        refreshed.error?.code === AMYGDALA_ERROR_CODES.SESSION_REVOKED
          ? refreshed.error.message
          : mapFriendlyHttpError(401, errBody.error as string | undefined);
      sessionExpiredHandler?.({ message: finalMessage, code: finalCode });
      throw new AmygdalaHttpError(
        refreshed.error?.status ?? 401,
        finalMessage,
        finalCode,
      );
    }
    response = await sendWithToken(refreshed.token);
  }

  const data = await parseJsonPayload(response);
  if (!response.ok) {
    const code = typeof data.code === 'string' ? data.code : undefined;
    const message =
      code === AMYGDALA_ERROR_CODES.SESSION_REVOKED
        ? resolveRevokedMessage(data.error)
        : mapFriendlyHttpError(response.status, data.error as string | undefined);
    if (
      code === AMYGDALA_ERROR_CODES.USER_BLOCKED ||
      code === AMYGDALA_ERROR_CODES.SESSION_REVOKED
    ) {
      setMemoryAccessToken(null);
      sessionExpiredHandler?.({ message, code });
    }
    throw new AmygdalaHttpError(response.status, message, code);
  }

  return data as T;
}

async function publicAuthPost<T>(path: string, payload: Record<string, unknown>): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, {
      method: 'POST',
      credentials: 'include',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload),
    });
  } catch {
    throw new AmygdalaHttpError(
      503,
      'Authentication server is unreachable or waking up. Please try again in a few seconds.',
      'NETWORK_ERROR',
    );
  }

  const data = await parseJsonPayload(response);
  if (!response.ok) {
    throw new AmygdalaHttpError(
      response.status,
      mapFriendlyHttpError(response.status, data.error as string | undefined),
      data.code as string | undefined,
    );
  }

  return data as T;
}

export async function fetchAmygdalaConfig(): Promise<AmygdalaConfig> {
  const response = await fetch('/api/auth/config', {
    method: 'GET',
    credentials: 'include',
  });
  const data = await parseJsonPayload(response);
  if (!response.ok) {
    throw new AmygdalaHttpError(
      response.status,
      mapFriendlyHttpError(response.status, data.error as string | undefined),
    );
  }
  return {
    turnstileSiteKey:
      typeof data.turnstileSiteKey === 'string' && data.turnstileSiteKey.trim()
        ? data.turnstileSiteKey.trim()
        : null,
    appName: typeof data.appName === 'string' && data.appName ? data.appName : 'Amygdala',
    amygdalaBaseUrl:
      typeof data.amygdalaBaseUrl === 'string' && data.amygdalaBaseUrl.trim()
        ? data.amygdalaBaseUrl.trim()
        : undefined,
  };
}

function saveTokensIfSession(res: AuthChallengeOrSession): AuthChallengeOrSession {
  if (!res.otpRequired && !res.mfaRequired && res.accessToken) {
    setMemoryAccessToken(res.accessToken);
    if (res.expiresAt !== undefined) {
      setSessionExpiresAt(res.expiresAt);
    }
  }
  return res;
}

export async function signupWithAmygdala(params: {
  email: string;
  password: string;
  name: string;
  turnstileToken: string;
}): Promise<AuthChallengeOrSession> {
  const trimmedName = params.name.trim();
  if (!trimmedName) {
    throw new AmygdalaHttpError(400, 'Please enter your name.', 'NAME_REQUIRED');
  }
  const res = await publicAuthPost<AuthChallengeOrSession>('/api/auth/signup', {
    ...params,
    name: trimmedName,
  });
  return saveTokensIfSession(res);
}

export async function loginWithAmygdala(params: {
  email: string;
  password: string;
  turnstileToken?: string;
}): Promise<LoginResponse> {
  const res = await publicAuthPost<LoginResponse>('/api/auth/login', params);
  return saveTokensIfSession(res);
}

export async function verifyLoginOtpChallenge(params: {
  otpToken: string;
  code: string;
}): Promise<AuthChallengeOrSession> {
  const res = await publicAuthPost<AuthChallengeOrSession>('/api/auth/login/verify-otp', params);
  return saveTokensIfSession(res);
}

export async function resendLoginOtpChallenge(otpToken: string): Promise<OtpResendResponse> {
  return publicAuthPost<OtpResendResponse>('/api/auth/login/resend-otp', { otpToken });
}

export async function verifySignupOtpChallenge(params: {
  signupOtpToken: string;
  code: string;
}): Promise<AuthChallengeOrSession> {
  const res = await publicAuthPost<AuthChallengeOrSession>('/api/auth/signup/verify-otp', params);
  return saveTokensIfSession(res);
}

export async function resendSignupOtpChallenge(signupOtpToken: string): Promise<OtpResendResponse> {
  return publicAuthPost<OtpResendResponse>('/api/auth/signup/resend-otp', { signupOtpToken });
}

export async function verifyMfaLoginChallenge(params: {
  mfaToken: string;
  code: string;
}): Promise<AuthSessionResult> {
  const response = await fetch('/api/auth/mfa/verify', {
    method: 'POST',
    credentials: 'include',
    headers: {
      'content-type': 'application/json',
      authorization: `Bearer ${params.mfaToken}`,
    },
    body: JSON.stringify({ code: params.code, mfaToken: params.mfaToken }),
  });
  const data = await parseJsonPayload(response);
  if (!response.ok || typeof data.accessToken !== 'string') {
    throw new AmygdalaHttpError(
      response.status,
      mapFriendlyHttpError(response.status, data.error as string | undefined),
      data.code as string | undefined,
    );
  }
  setMemoryAccessToken(data.accessToken);
  if ('expiresAt' in data) {
    setSessionExpiresAt(data.expiresAt as string | number | null);
  }
  return {
    accessToken: data.accessToken,
    user: data.user as AmygdalaUser,
    ...(data.expiresAt !== undefined ? { expiresAt: data.expiresAt as string | number | null } : {}),
  };
}

export async function restoreAmygdalaSession(options?: {
  includeBridge?: boolean;
  currentSupabaseUserId?: string | null;
}): Promise<AuthSessionResult | null> {
  try {
    const response = await fetch('/api/auth/refresh', {
      method: 'POST',
      credentials: 'include',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(
        options?.includeBridge
          ? {
              includeBridge: true,
              currentSupabaseUserId: options.currentSupabaseUserId ?? null,
            }
          : {},
      ),
    });
    if (!response.ok) {
      const data = await parseJsonPayload(response);
      setMemoryAccessToken(null);
      const code = typeof data.code === 'string' ? data.code : undefined;
      if (code === AMYGDALA_ERROR_CODES.USER_BLOCKED) {
        throw new AmygdalaHttpError(
          response.status,
          mapFriendlyHttpError(response.status, data.error as string | undefined),
          code,
        );
      }
      if (code === AMYGDALA_ERROR_CODES.SESSION_REVOKED) {
        throw new AmygdalaHttpError(401, resolveRevokedMessage(data.error), code);
      }
      return null;
    }
    const data = await parseJsonPayload(response);
    if (typeof data.accessToken !== 'string' || !data.user) {
      setMemoryAccessToken(null);
      return null;
    }
    setMemoryAccessToken(data.accessToken);
    if ('expiresAt' in data) {
      setSessionExpiresAt(data.expiresAt as string | number | null);
    }
    return {
      accessToken: data.accessToken,
      user: data.user as AmygdalaUser,
      ...(data.expiresAt !== undefined ? { expiresAt: data.expiresAt as string | number | null } : {}),
      ...(data.bridge ? { bridge: data.bridge as SupabaseBridgeResult } : {}),
      ...(data.bridgeError
        ? { bridgeError: data.bridgeError as { code: string; error: string } }
        : {}),
    };
  } catch (err: unknown) {
    if (err instanceof AmygdalaHttpError) {
      throw err;
    }
    return null;
  }
}

export async function storeOAuthCallbackSession(params: {
  accessToken: string;
  refreshToken: string | null;
}): Promise<AuthSessionResult> {
  const res = await publicAuthPost<AuthSessionResult>('/api/auth/session', {
    accessToken: params.accessToken,
    ...(params.refreshToken ? { refreshToken: params.refreshToken } : {}),
  });
  setMemoryAccessToken(res.accessToken);
  return res;
}

export async function logoutFromAmygdala(): Promise<void> {
  try {
    await fetch('/api/auth/logout', {
      method: 'POST',
      credentials: 'include',
      headers: { 'content-type': 'application/json' },
      body: '{}',
    });
  } finally {
    setMemoryAccessToken(null);
  }
}

export async function requestAmygdalaPasswordReset(email: string): Promise<{ message?: string }> {
  const res = await publicAuthPost<{ message?: string }>('/api/auth/forgot-password', { email });
  return typeof res.message === 'string' && res.message.trim() ? { message: res.message.trim() } : {};
}

export async function resetAmygdalaPassword(token: string, newPassword: string): Promise<void> {
  await publicAuthPost('/api/auth/reset-password', { token, newPassword });
}

export async function fetchAmygdalaProfile(): Promise<AmygdalaUser> {
  return amygdalaAuthFetch<AmygdalaUser>('/api/auth/me', { method: 'GET' });
}

export async function updateAmygdalaProfileName(name: string): Promise<AmygdalaUser> {
  return amygdalaAuthFetch<AmygdalaUser>('/api/auth/me', {
    method: 'PATCH',
    body: JSON.stringify({ name }),
  });
}

export async function deleteAmygdalaAccount(): Promise<void> {
  await amygdalaAuthFetch('/api/auth/me', { method: 'DELETE' });
  setMemoryAccessToken(null);
}

export async function enrollAmygdalaMfa(): Promise<MfaEnrollResult> {
  return amygdalaAuthFetch<MfaEnrollResult>('/api/auth/mfa/enroll', { method: 'POST' });
}

export async function verifyAmygdalaMfaEnrollment(code: string): Promise<void> {
  await amygdalaAuthFetch('/api/auth/mfa/verify', {
    method: 'POST',
    body: JSON.stringify({ code }),
  });
}

export async function disableAmygdalaMfa(): Promise<void> {
  await amygdalaAuthFetch('/api/auth/mfa/enroll', { method: 'DELETE' });
}

export function buildOAuthRedirectUrl(provider: 'google' | 'github'): string {
  const callbackUri = `${window.location.origin}/`;
  return `/api/auth/oauth/${provider}?redirect_uri=${encodeURIComponent(callbackUri)}`;
}

export async function requestSupabaseBridgeSession(
  currentSupabaseUserId?: string | null,
): Promise<SupabaseBridgeResult> {
  return amygdalaAuthFetch<SupabaseBridgeResult>('/api/auth/supabase-session', {
    method: 'POST',
    body: JSON.stringify({ currentSupabaseUserId: currentSupabaseUserId ?? null }),
  });
}

export async function linkLegacyAccount(password: string): Promise<SupabaseBridgeResult> {
  return amygdalaAuthFetch<SupabaseBridgeResult>('/api/auth/link-legacy', {
    method: 'POST',
    body: JSON.stringify({ password }),
  });
}
