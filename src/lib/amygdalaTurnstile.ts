export const DEFAULT_AMYGDALA_BASE_URL = 'https://amygdala-api-37nt.onrender.com';
const PENDING_MODE_STORAGE_KEY = 'dogear:turnstile_mode';
const PENDING_DRAFT_STORAGE_KEY = 'dogear:pending_auth_draft';

export interface PendingAuthDraft {
  mode: 'signin' | 'signup';
  name: string;
  email: string;
  password: string;
}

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
 * Temporarily saves auth form fields in tab-scoped sessionStorage across the fallback same-tab
 * /verify-bot redirect so users never have to re-type their details if a popup is blocked.
 */
export function savePendingAuthDraft(draft: PendingAuthDraft): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.setItem(PENDING_MODE_STORAGE_KEY, draft.mode);
    window.sessionStorage.setItem(PENDING_DRAFT_STORAGE_KEY, JSON.stringify(draft));
  } catch {
    // Ignore storage quota / private-mode restrictions.
  }
}

/**
 * Reads and immediately clears the temporary auth draft from sessionStorage.
 */
export function consumePendingAuthDraft(): PendingAuthDraft | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.sessionStorage.getItem(PENDING_DRAFT_STORAGE_KEY);
    window.sessionStorage.removeItem(PENDING_DRAFT_STORAGE_KEY);
    window.sessionStorage.removeItem(PENDING_MODE_STORAGE_KEY);
    if (!raw) return null;

    const parsed = JSON.parse(raw) as Partial<PendingAuthDraft>;
    if (parsed.mode !== 'signin' && parsed.mode !== 'signup') {
      return null;
    }
    return {
      mode: parsed.mode,
      name: typeof parsed.name === 'string' ? parsed.name : '',
      email: typeof parsed.email === 'string' ? parsed.email : '',
      password: typeof parsed.password === 'string' ? parsed.password : '',
    };
  } catch {
    return null;
  }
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
 * Primary popup verification flow. Keeps the auth page and <form> mounted so browsers (e.g.
 * Chrome Password Manager) detect the successful signup/login and offer to save the password.
 */
export function verifyHumanWithPopup(opts: {
  baseUrl?: string;
  apiKey?: string;
  timeoutMs?: number;
} = {}): Promise<string> {
  const baseUrl = (opts.baseUrl || DEFAULT_AMYGDALA_BASE_URL).replace(/\/+$/, '');
  const timeoutMs = opts.timeoutMs ?? 180_000;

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
      mode: 'popup',
      timeoutMs,
    }).catch((err: unknown) => {
      const msg = err instanceof Error ? err.message : 'Verification cancelled or failed.';
      throw new TurnstileVerificationError(msg, {
        popupBlocked: /popup blocked/i.test(msg),
      });
    });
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
        'Popup blocked. Allow popups for this site or use same-tab verification below.',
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

/**
 * Fallback redirect flow when a browser blocks popups. Saves form fields transiently so they
 * restore and auto-submit immediately upon return.
 */
export function startSameTabTurnstileVerification(opts: {
  draft: PendingAuthDraft;
  apiKey?: string;
  baseUrl?: string;
  redirectUri?: string;
}): void {
  savePendingAuthDraft(opts.draft);
  const returnUrl = opts.redirectUri || `${window.location.origin}${window.location.pathname}`;

  if (opts.apiKey?.trim() && typeof window.AmygdalaTurnstile?.verify === 'function') {
    void window.AmygdalaTurnstile.verify({
      apiKey: opts.apiKey.trim(),
      baseUrl: (opts.baseUrl || DEFAULT_AMYGDALA_BASE_URL).replace(/\/+$/, ''),
      mode: 'redirect',
      redirectUri: returnUrl,
    });
    return;
  }

  window.location.href = `/api/auth/verify-bot?redirect_uri=${encodeURIComponent(returnUrl)}`;
}
