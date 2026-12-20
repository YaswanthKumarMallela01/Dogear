import { afterEach, describe, expect, it, vi } from 'vitest';
import { offerBrowserPasswordSave } from './credentialManager';

describe('offerBrowserPasswordSave', () => {
  afterEach(() => {
    delete (window as unknown as { PasswordCredential?: unknown }).PasswordCredential;
    vi.restoreAllMocks();
  });

  it('stores PasswordCredential when supported by browser', async () => {
    const storeSpy = vi.fn().mockResolvedValue(undefined);
    const created: unknown[] = [];

    class FakePasswordCredential {
      data: unknown;
      constructor(data: unknown) {
        this.data = data;
        created.push(data);
      }
    }

    (window as unknown as { PasswordCredential: unknown }).PasswordCredential =
      FakePasswordCredential;
    Object.defineProperty(navigator, 'credentials', {
      configurable: true,
      value: { store: storeSpy },
    });

    const saved = await offerBrowserPasswordSave({
      email: 'reader@example.com',
      password: 'password123',
      name: 'Yaswanth',
    });

    expect(saved).toBe(true);
    expect(created).toEqual([
      { id: 'reader@example.com', password: 'password123', name: 'Yaswanth' },
    ]);
    expect(storeSpy).toHaveBeenCalledTimes(1);
  });

  it('returns false gracefully when PasswordCredential is unsupported', async () => {
    const saved = await offerBrowserPasswordSave({
      email: 'reader@example.com',
      password: 'password123',
    });
    expect(saved).toBe(false);
  });
});
