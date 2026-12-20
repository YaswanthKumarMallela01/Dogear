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

/**
 * Temporarily saves auth form fields in tab-scoped sessionStorage across the same-tab
 * /verify-bot redirect so users never have to re-type their details on return.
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
 * Saves form details for the same-tab return trip and navigates to Amygdala's hosted Turnstile
 * verification page via the same-origin proxy (keeping AMYGDALA_API_KEY out of JS bundles).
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
