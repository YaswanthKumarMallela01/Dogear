import { afterEach, describe, expect, it } from 'vitest';
import { extractUrlAuthParams } from './oauthCallback';

describe('extractUrlAuthParams', () => {
  afterEach(() => {
    window.history.replaceState(null, '', '/');
  });

  it('extracts #access_token and #refresh_token and clears window.location.hash', () => {
    window.history.replaceState(
      null,
      '',
      '/#access_token=jwt_123&refresh_token=rt_456',
    );

    const parsed = extractUrlAuthParams();
    expect(parsed.oauthAccessToken).toBe('jwt_123');
    expect(parsed.oauthRefreshToken).toBe('rt_456');
    expect(parsed.oauthError).toBeNull();
    expect(window.location.hash).toBe('');
  });

  it('extracts #auth_error and clears the hash cleanly', () => {
    window.history.replaceState(null, '', '/#auth_error=Access%20denied');

    const parsed = extractUrlAuthParams();
    expect(parsed.oauthAccessToken).toBeNull();
    expect(parsed.oauthError).toBe('Access denied');
    expect(window.location.hash).toBe('');
  });

  it('extracts password reset token from search parameters and cleans URL', () => {
    window.history.replaceState(null, '', '/reset-password?token=reset_999');

    const parsed = extractUrlAuthParams();
    expect(parsed.resetToken).toBe('reset_999');
    expect(window.location.pathname).toBe('/');
    expect(window.location.search).toBe('');
  });
});
