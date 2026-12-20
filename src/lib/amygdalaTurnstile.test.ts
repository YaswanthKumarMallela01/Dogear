import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  consumePendingAuthDraft,
  consumeTurnstileRedirectToken,
  savePendingAuthDraft,
} from './amygdalaTurnstile';

describe('amygdalaTurnstile', () => {
  afterEach(() => {
    window.history.replaceState(null, '', '/');
    window.sessionStorage.clear();
    delete window.AmygdalaTurnstile;
    vi.restoreAllMocks();
  });

  it('delegates to window.AmygdalaTurnstile.consumeRedirectToken when available', () => {
    const consumeSpy = vi.fn().mockReturnValue('ts_from_global');
    window.AmygdalaTurnstile = {
      verify: vi.fn(),
      consumeRedirectToken: consumeSpy,
    };

    expect(consumeTurnstileRedirectToken()).toBe('ts_from_global');
    expect(consumeSpy).toHaveBeenCalledTimes(1);
  });

  it('falls back to extracting and clearing #turnstile_token if script is still loading', () => {
    window.history.replaceState(null, '', '/#turnstile_token=ts_hash_123');
    expect(consumeTurnstileRedirectToken()).toBe('ts_hash_123');
    expect(window.location.hash).toBe('');
  });

  it('saves and immediately clears temporary auth form draft in sessionStorage', () => {
    savePendingAuthDraft({
      mode: 'signup',
      name: 'Yaswanth',
      email: 'reader@example.com',
      password: 'secretpassword',
    });

    const restored = consumePendingAuthDraft();
    expect(restored).toEqual({
      mode: 'signup',
      name: 'Yaswanth',
      email: 'reader@example.com',
      password: 'secretpassword',
    });
    expect(consumePendingAuthDraft()).toBeNull();
  });
});
