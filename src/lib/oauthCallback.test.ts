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

  it('extracts OAuth #mfa_required challenge params and clears the hash', () => {
    window.history.replaceState(
      null,
      '',
      '/#mfa_required=true&mfa_token=mfa_xyz&expires_at=2026-12-25T10%3A00%3A00Z',
    );

    const parsed = extractUrlAuthParams();
    expect(parsed.oauthMfaRequired).toBe(true);
    expect(parsed.oauthMfaToken).toBe('mfa_xyz');
    expect(parsed.oauthMfaExpiresAt).toBe('2026-12-25T10:00:00Z');
    expect(window.location.hash).toBe('');
  });

  it('maps #error_code=OAUTH_EMAIL_UNVERIFIED and USER_BLOCKED_BY_AMYGDALA to clear messages', () => {
    window.history.replaceState(null, '', '/#error_code=OAUTH_EMAIL_UNVERIFIED');
    const unverified = extractUrlAuthParams();
    expect(unverified.oauthErrorCode).toBe('OAUTH_EMAIL_UNVERIFIED');
    expect(unverified.oauthError).toMatch(/has not verified this email/i);
    expect(window.location.hash).toBe('');

    window.history.replaceState(null, '', '/#error_code=USER_BLOCKED_BY_AMYGDALA');
    const blocked = extractUrlAuthParams();
    expect(blocked.oauthErrorCode).toBe('USER_BLOCKED_BY_AMYGDALA');
    expect(blocked.oauthError).toBe('This user has been blocked by Amygdala.');
    expect(window.location.hash).toBe('');
  });
});
