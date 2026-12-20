import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  consumePendingAuthDraft,
  consumeTurnstileRedirectToken,
  savePendingAuthDraft,
  TurnstileVerificationError,
  verifyHumanWithPopup,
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

  it('opens /api/auth/verify-bot popup, verifies message origin, and resolves token', async () => {
    const fakePopup = { closed: false, close: vi.fn() };
    const openSpy = vi.spyOn(window, 'open').mockReturnValue(fakePopup as unknown as Window);

    const promise = verifyHumanWithPopup({
      baseUrl: 'https://amygdala.example.com',
    });

    expect(openSpy).toHaveBeenCalledWith(
      expect.stringContaining('/api/auth/verify-bot?origin='),
      'amygdala_turnstile_verify',
      expect.any(String),
    );

    window.dispatchEvent(
      new MessageEvent('message', {
        origin: 'https://evil.example.com',
        data: { type: 'amygdala:turnstile', token: 'forged_tok' },
      }),
    );

    window.dispatchEvent(
      new MessageEvent('message', {
        origin: 'https://amygdala.example.com',
        data: { type: 'amygdala:turnstile', token: 'real_popup_tok' },
      }),
    );

    await expect(promise).resolves.toBe('real_popup_tok');
    expect(fakePopup.close).toHaveBeenCalledTimes(1);
  });

  it('throws TurnstileVerificationError with popupBlocked when window.open returns null', async () => {
    vi.spyOn(window, 'open').mockReturnValue(null);

    await expect(verifyHumanWithPopup()).rejects.toSatisfy(
      (err: unknown) => err instanceof TurnstileVerificationError && err.popupBlocked === true,
    );
  });

  it('saves and immediately clears temporary auth form draft in sessionStorage', () => {
    savePendingAuthDraft({
      mode: 'signup',
      name: 'Yaswanth',
      email: 'reader@example.com',
      password: 'secretpassword',
    });

    expect(consumePendingAuthDraft()).toEqual({
      mode: 'signup',
      name: 'Yaswanth',
      email: 'reader@example.com',
      password: 'secretpassword',
    });
    expect(consumePendingAuthDraft()).toBeNull();
  });
});
