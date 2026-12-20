export const DEFAULT_AMYGDALA_BASE_URL = 'https://amygdala-api-37nt.onrender.com';
const PENDING_MODE_STORAGE_KEY = 'dogear:turnstile_mode';

export interface AmygdalaTurnstileGlobal {
  verify: (opts?: {
    apiKey?: string;
    baseUrl?: string;
    mode?: 'popup' | 'redirect';
    redirectUri?: string;
    timeoutMs?: number;
  }) => Promise<string>;
  consumeRedirectToken: () => string | null;
}

declare global {
  interface Window {
    AmygdalaTurnstile?: AmygdalaTurnstileGlobal;
  }
}

export class TurnstileVerificationError extends Error {
  popupBlocked: boolean;

  constructor(message: string, options?: { popupBlocked?: boolean }) {
    super(message);
    this.name = 'TurnstileVerificationError';
    this.popupBlocked = Boolean(options?.popupBlocked);
  }
}

/**
 * Persists which auth tab initiated redirect-mode human verification so returning from
 * Amygdala's /verify-bot page reopens the matching form without storing secrets.
 */
export function rememberPendingTurnstileMode(mode: 'signin' | 'signup'): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.setItem(PENDING_MODE_STORAGE_KEY, mode);
  } catch {
    // Ignore storage errors in restricted browsing modes.
  }
}

export function consumePendingTurnstileMode(): 'signin' | 'signup' | null {
  if (typeof window === 'undefined') return null;
  try {
    const val = window.sessionStorage.getItem(PENDING_MODE_STORAGE_KEY);
    if (val === 'signin' || val === 'signup') {
      window.sessionStorage.removeItem(PENDING_MODE_STORAGE_KEY);
      return val;
    }
  } catch {
    // Ignore storage errors.
  }
  return null;
}

/**
 * Reads and immediately clears #turnstile_token=... using AmygdalaTurnstile.consumeRedirectToken(),
 * with a synchronous hash fallback if the async helper script is still loading on boot.
 */
export function consumeTurnstileRedirectToken(): string | null {
  if (typeof window === 'undefined') return null;
  if (typeof window.AmygdalaTurnstile?.consumeRedirectToken === 'function') {
    return window.AmygdalaTurnstile.consumeRedirectToken();
  }

  const rawHash = window.location.hash.startsWith('#')
    ? window.location.hash.slice(1)
    : window.location.hash;
  if (!rawHash) return null;

  const params = new URLSearchParams(rawHash);
  const token = params.get('turnstile_token');
  if (!token) return null;

  params.delete('turnstile_token');
  const rest = params.toString();
  const nextUrl =
    window.location.pathname + window.location.search + (rest ? `#${rest}` : '');
  window.history.replaceState(null, '', nextUrl);
  return token.trim() || null;
}

/**
 * Runs Amygdala's hosted Turnstile verification via popup or redirect.
 * When apiKey is passed directly, delegates to window.AmygdalaTurnstile.verify({ apiKey }).
 * Otherwise routes through same-origin /api/auth/verify-bot so AMYGDALA_API_KEY stays server-side.
 */
export function verifyHumanWithAmygdala(opts: {
  mode?: 'popup' | 'redirect';
  baseUrl?: string;
  apiKey?: string;
  redirectUri?: string;
  timeoutMs?: number;
} = {}): Promise<string> {
  const mode = opts.mode ?? 'popup';
  const baseUrl = (opts.baseUrl || DEFAULT_AMYGDALA_BASE_URL).replace(/\/+$/, '');
  const timeoutMs = opts.timeoutMs ?? 180_000;
  const returnUrl = opts.redirectUri || `${window.location.origin}${window.location.pathname}`;

  if (opts.apiKey?.trim()) {
    if (typeof window.AmygdalaTurnstile?.verify !== 'function') {
      return Promise.reject(
        new TurnstileVerificationError(
          'Human verification helper is still loading. Please try again in a second.',
        ),
      );
    }
    return window.AmygdalaTurnstile.verify({
      apiKey: opts.apiKey.trim(),
      baseUrl,
      mode,
      redirectUri: returnUrl,
      timeoutMs,
    }).catch((err: unknown) => {
      const msg = err instanceof Error ? err.message : 'Verification cancelled or failed.';
      throw new TurnstileVerificationError(msg, {
        popupBlocked: /popup blocked/i.test(msg),
      });
    });
  }

  if (mode === 'redirect') {
    window.location.href = `/api/auth/verify-bot?redirect_uri=${encodeURIComponent(returnUrl)}`;
    return new Promise<string>(() => {});
  }

  const expectedOrigin = new URL(baseUrl).origin;
  const popupUrl = `/api/auth/verify-bot?origin=${encodeURIComponent(window.location.origin)}`;
  const width = 440;
  const height = 420;
  const left = Math.max(0, Math.round((window.screenX || 0) + (window.outerWidth - width) / 2));
  const top = Math.max(0, Math.round((window.screenY || 0) + (window.outerHeight - height) / 2));

  const popup = window.open(
    popupUrl,
    'amygdala_turnstile_verify',
    `width=${width},height=${height},left=${left},top=${top},menubar=no,toolbar=no,status=no`,
  );

  if (!popup) {
    return Promise.reject(
      new TurnstileVerificationError(
        'Popup blocked. Allow popups for this site or use full-tab verification below.',
        { popupBlocked: true },
      ),
    );
  }

  return new Promise<string>((resolve, reject) => {
    let settled = false;

    const cleanup = () => {
      window.removeEventListener('message', onMessage);
      window.clearInterval(closeTimer);
      window.clearTimeout(timeoutTimer);
    };

    const onMessage = (ev: MessageEvent) => {
      if (
        ev.origin !== expectedOrigin ||
        !ev.data ||
        typeof ev.data !== 'object' ||
        (ev.data as { type?: unknown }).type !== 'amygdala:turnstile'
      ) {
        return;
      }
      if (settled) return;
      settled = true;
      cleanup();
      try {
        popup.close();
      } catch {
        // Ignore cross-origin close restrictions.
      }
      const payload = ev.data as { token?: unknown; error?: unknown };
      if (typeof payload.token === 'string' && payload.token.trim()) {
        resolve(payload.token.trim());
      } else {
        reject(
          new TurnstileVerificationError(
            typeof payload.error === 'string' && payload.error.trim()
              ? payload.error.trim()
              : 'Verification cancelled or failed.',
          ),
        );
      }
    };

    const closeTimer = window.setInterval(() => {
      if (popup.closed && !settled) {
        settled = true;
        cleanup();
        reject(
          new TurnstileVerificationError(
            'Verification window closed before completing the check. Please try again.',
          ),
        );
      }
    }, 400);

    const timeoutTimer = window.setTimeout(() => {
      if (!settled) {
        settled = true;
        cleanup();
        try {
          popup.close();
        } catch {
          // Ignore close failures.
        }
        reject(new TurnstileVerificationError('Verification timed out. Please try again.'));
      }
    }, timeoutMs);

    window.addEventListener('message', onMessage);
  });
}
