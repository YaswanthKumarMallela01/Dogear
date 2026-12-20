export const REFRESH_COOKIE_NAME = 'dogear_amygdala_rt';

/**
 * Extracts a single named cookie value from an incoming HTTP Cookie header.
 */
export function parseCookie(cookieHeader: string | null, name: string): string | null {
  if (!cookieHeader) {
    return null;
  }

  const parts = cookieHeader.split(';');
  for (const part of parts) {
    const eqIndex = part.indexOf('=');
    if (eqIndex <= 0) continue;
    const key = part.slice(0, eqIndex).trim();
    if (key === name) {
      const rawValue = part.slice(eqIndex + 1).trim();
      if (!rawValue) return null;
      try {
        return decodeURIComponent(rawValue);
      } catch {
        return rawValue;
      }
    }
  }
  return null;
}

/**
 * Determines whether the request arrived over HTTPS (directly or via reverse proxy).
 */
export function isHttpsRequest(request: Request): boolean {
  const forwardedProto = request.headers.get('x-forwarded-proto');
  if (forwardedProto) {
    return forwardedProto.split(',')[0].trim().toLowerCase() === 'https';
  }
  try {
    return new URL(request.url).protocol === 'https:';
  } catch {
    return false;
  }
}

/**
 * Builds an HttpOnly cookie storing the rotating Amygdala refresh token.
 */
export function buildRefreshCookieHeader(refreshToken: string, isHttps: boolean): string {
  const segments = [
    `${REFRESH_COOKIE_NAME}=${encodeURIComponent(refreshToken)}`,
    'HttpOnly',
    'SameSite=Lax',
    'Path=/api/auth',
    'Max-Age=2592000',
  ];
  if (isHttps) {
    segments.push('Secure');
  }
  return segments.join('; ');
}

/**
 * Builds an expired cookie header to clear the refresh token on logout or revocation.
 */
export function buildClearRefreshCookieHeader(isHttps: boolean): string {
  const segments = [
    `${REFRESH_COOKIE_NAME}=`,
    'HttpOnly',
    'SameSite=Lax',
    'Path=/api/auth',
    'Max-Age=0',
  ];
  if (isHttps) {
    segments.push('Secure');
  }
  return segments.join('; ');
}
