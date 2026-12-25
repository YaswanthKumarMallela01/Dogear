export interface InitialUrlAuthState {
  oauthAccessToken: string | null;
  oauthRefreshToken: string | null;
  oauthError: string | null;
  oauthErrorCode: string | null;
  oauthMfaRequired: boolean;
  oauthMfaToken: string | null;
  oauthMfaExpiresAt: string | null;
  resetToken: string | null;
}

const KNOWN_OAUTH_ERROR_MESSAGES: Record<string, string> = {
  OAUTH_EMAIL_UNVERIFIED:
    'Your OAuth provider has not verified this email address. Please verify your email with Google or GitHub and try again.',
  USER_BLOCKED_BY_AMYGDALA: 'This user has been blocked by Amygdala.',
};

/**
 * Extracts Amygdala OAuth hash tokens (#access_token=..., #mfa_required=true&mfa_token=...,
 * #auth_error=..., #error_code=...) and clears window.location.hash immediately to avoid leaking
 * tokens in browser history or referers.
 */
export function extractUrlAuthParams(): InitialUrlAuthState {
  if (typeof window === 'undefined') {
    return {
      oauthAccessToken: null,
      oauthRefreshToken: null,
      oauthError: null,
      oauthErrorCode: null,
      oauthMfaRequired: false,
      oauthMfaToken: null,
      oauthMfaExpiresAt: null,
      resetToken: null,
    };
  }

  const rawHash = window.location.hash.startsWith('#')
    ? window.location.hash.slice(1)
    : window.location.hash;
  const hashParams = new URLSearchParams(rawHash);
  const searchParams = new URLSearchParams(window.location.search);

  const oauthAccessToken = hashParams.get('access_token');
  const oauthRefreshToken = hashParams.get('refresh_token');
  const rawOauthError = hashParams.get('auth_error') ?? searchParams.get('auth_error');
  const rawErrorCode = hashParams.get('error_code') ?? searchParams.get('error_code');
  const mfaRequiredFlag = hashParams.get('mfa_required');
  const oauthMfaToken = hashParams.get('mfa_token');
  const oauthMfaExpiresAt = hashParams.get('expires_at');

  const hasAuthHashKey =
    hashParams.has('access_token') ||
    hashParams.has('refresh_token') ||
    hashParams.has('auth_error') ||
    hashParams.has('error_code') ||
    hashParams.has('mfa_required') ||
    hashParams.has('mfa_token') ||
    hashParams.has('expires_at');

  if (hasAuthHashKey) {
    hashParams.delete('access_token');
    hashParams.delete('refresh_token');
    hashParams.delete('auth_error');
    hashParams.delete('error_code');
    hashParams.delete('mfa_required');
    hashParams.delete('mfa_token');
    hashParams.delete('expires_at');
    const remainingHash = hashParams.toString();
    const nextUrl =
      window.location.pathname +
      window.location.search +
      (remainingHash ? `#${remainingHash}` : '');
    window.history.replaceState(null, '', nextUrl);
  }

  if (searchParams.has('auth_error') || searchParams.has('error_code')) {
    searchParams.delete('auth_error');
    searchParams.delete('error_code');
    const remainingSearch = searchParams.toString();
    const nextUrl =
      window.location.pathname +
      (remainingSearch ? `?${remainingSearch}` : '') +
      window.location.hash;
    window.history.replaceState(null, '', nextUrl);
  }

  let resetToken = searchParams.get('reset_token') ?? searchParams.get('token');
  if (resetToken) {
    searchParams.delete('reset_token');
    searchParams.delete('token');
    const remainingSearch = searchParams.toString();
    const nextUrl =
      (window.location.pathname === '/reset-password' ? '/' : window.location.pathname) +
      (remainingSearch ? `?${remainingSearch}` : '') +
      window.location.hash;
    window.history.replaceState(null, '', nextUrl);
  } else if (hashParams.get('token')) {
    resetToken = hashParams.get('token');
  }

  const normalizedErrorCode = rawErrorCode?.trim() || null;
  const knownMessage = normalizedErrorCode
    ? KNOWN_OAUTH_ERROR_MESSAGES[normalizedErrorCode]
    : undefined;
  const oauthError = rawOauthError?.trim() || knownMessage || null;
  const oauthMfaRequired =
    mfaRequiredFlag?.trim().toLowerCase() === 'true' && Boolean(oauthMfaToken?.trim());

  return {
    oauthAccessToken: oauthAccessToken?.trim() || null,
    oauthRefreshToken: oauthRefreshToken?.trim() || null,
    oauthError,
    oauthErrorCode: normalizedErrorCode,
    oauthMfaRequired,
    oauthMfaToken: oauthMfaRequired ? oauthMfaToken!.trim() : null,
    oauthMfaExpiresAt: oauthMfaRequired ? oauthMfaExpiresAt?.trim() || null : null,
    resetToken: resetToken?.trim() || null,
  };
}
