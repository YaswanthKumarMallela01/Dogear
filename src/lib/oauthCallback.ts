export interface InitialUrlAuthState {
  oauthAccessToken: string | null;
  oauthRefreshToken: string | null;
  oauthError: string | null;
  resetToken: string | null;
}

/**
 * Extracts Amygdala OAuth hash tokens (#access_token=...&refresh_token=...) or #auth_error=...
 * and clears window.location.hash immediately to avoid leaking tokens in browser history/referers.
 */
export function extractUrlAuthParams(): InitialUrlAuthState {
  if (typeof window === 'undefined') {
    return {
      oauthAccessToken: null,
      oauthRefreshToken: null,
      oauthError: null,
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
  const oauthError = hashParams.get('auth_error') ?? searchParams.get('auth_error');

  if (
    hashParams.has('access_token') ||
    hashParams.has('refresh_token') ||
    hashParams.has('auth_error')
  ) {
    hashParams.delete('access_token');
    hashParams.delete('refresh_token');
    hashParams.delete('auth_error');
    const remainingHash = hashParams.toString();
    const nextUrl =
      window.location.pathname +
      window.location.search +
      (remainingHash ? `#${remainingHash}` : '');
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

  return {
    oauthAccessToken: oauthAccessToken?.trim() || null,
    oauthRefreshToken: oauthRefreshToken?.trim() || null,
    oauthError: oauthError?.trim() || null,
    resetToken: resetToken?.trim() || null,
  };
}
