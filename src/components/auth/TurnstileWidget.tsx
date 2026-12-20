import { useEffect, useRef, useState } from 'react';
import type { ReaderTheme } from '../../types/domain';

interface TurnstileApi {
  render: (
    container: HTMLElement,
    options: {
      sitekey: string;
      theme?: 'light' | 'dark' | 'auto';
      size?: 'normal' | 'compact' | 'flexible';
      callback?: (token: string) => void;
      'expired-callback'?: () => void;
      'error-callback'?: (errorCode?: string) => void;
    },
  ) => string;
  reset: (widgetId?: string) => void;
  remove: (widgetId?: string) => void;
}

declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

const TURNSTILE_SCRIPT_SRC =
  'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';

let turnstileScriptPromise: Promise<TurnstileApi | null> | null = null;

function loadTurnstileScript(): Promise<TurnstileApi | null> {
  if (typeof window === 'undefined') {
    return Promise.resolve(null);
  }
  if (window.turnstile) {
    return Promise.resolve(window.turnstile);
  }
  if (typeof navigator !== 'undefined' && /HappyDOM|jsdom/i.test(navigator.userAgent)) {
    return Promise.resolve(null);
  }
  if (turnstileScriptPromise) {
    return turnstileScriptPromise;
  }

  turnstileScriptPromise = new Promise((resolve) => {
    const existing = document.querySelector<HTMLScriptElement>(
      `script[src="${TURNSTILE_SCRIPT_SRC}"]`,
    );
    if (existing) {
      const checkInterval = window.setInterval(() => {
        if (window.turnstile) {
          window.clearInterval(checkInterval);
          resolve(window.turnstile);
        }
      }, 50);
      window.setTimeout(() => {
        window.clearInterval(checkInterval);
        resolve(window.turnstile ?? null);
      }, 8000);
      return;
    }

    const script = document.createElement('script');
    script.src = TURNSTILE_SCRIPT_SRC;
    script.async = true;
    script.defer = true;
    script.onload = () => {
      resolve(window.turnstile ?? null);
    };
    script.onerror = () => {
      turnstileScriptPromise = null;
      resolve(null);
    };
    document.head.appendChild(script);
  });

  return turnstileScriptPromise;
}

interface TurnstileWidgetProps {
  siteKey: string | null;
  theme?: ReaderTheme;
  resetCounter: number;
  onTokenChange: (token: string) => void;
}

export function TurnstileWidget({
  siteKey,
  theme = 'day',
  resetCounter,
  onTokenChange,
}: TurnstileWidgetProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const widgetIdRef = useRef<string | null>(null);
  const onTokenChangeRef = useRef(onTokenChange);
  const [loadFailed, setLoadFailed] = useState(false);
  const [errorCode, setErrorCode] = useState<string | null>(null);

  useEffect(() => {
    onTokenChangeRef.current = onTokenChange;
  }, [onTokenChange]);

  useEffect(() => {
    if (!siteKey) return;
    let active = true;

    loadTurnstileScript().then((api) => {
      if (!active || !containerRef.current) return;
      if (!api) {
        setLoadFailed(true);
        return;
      }

      setLoadFailed(false);
      setErrorCode(null);
      if (widgetIdRef.current) {
        try {
          api.remove(widgetIdRef.current);
        } catch {
          // Ignore stale widget removal errors.
        }
        widgetIdRef.current = null;
      }

      widgetIdRef.current = api.render(containerRef.current, {
        sitekey: siteKey,
        theme: theme === 'night' ? 'dark' : 'light',
        callback: (token: string) => {
          setErrorCode(null);
          onTokenChangeRef.current(token);
        },
        'expired-callback': () => {
          onTokenChangeRef.current('');
        },
        'error-callback': (code?: string) => {
          setErrorCode(code ?? 'network');
          onTokenChangeRef.current('');
        },
      });
    });

    return () => {
      active = false;
      if (widgetIdRef.current && window.turnstile) {
        try {
          window.turnstile.remove(widgetIdRef.current);
        } catch {
          // Ignore cleanup failure.
        }
        widgetIdRef.current = null;
      }
    };
  }, [siteKey, theme]);

  useEffect(() => {
    if (resetCounter === 0) return;
    onTokenChangeRef.current('');
    if (widgetIdRef.current && window.turnstile) {
      try {
        window.turnstile.reset(widgetIdRef.current);
      } catch {
        // Ignore reset failures if unmounted.
      }
    }
  }, [resetCounter]);

  if (!siteKey) {
    return null;
  }

  return (
    <div className="space-y-1">
      <div
        ref={containerRef}
        className="flex min-h-[58px] items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2 py-1"
      />
      {loadFailed && (
        <p className="text-[11px] leading-snug text-[var(--warn-text)]">
          Security check could not load. Disable script blockers or check Cloudflare Turnstile.
        </p>
      )}
      {errorCode && (
        <p className="text-[11px] leading-snug text-[var(--warn-text)]">
          {errorCode === '110200'
            ? 'This domain is not authorized in Cloudflare Turnstile Hostname Management.'
            : `Turnstile failed (${errorCode}). Allow challenges.cloudflare.com and verify widget hostnames.`}
        </p>
      )}
    </div>
  );
}
