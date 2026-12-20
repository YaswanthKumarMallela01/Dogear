import { useState, type FormEvent } from 'react';
import { BookOpen, Database, KeyRound, Loader2, LogOut, RefreshCw, ShieldAlert } from 'lucide-react';
import type { AuthBridgeStatus } from '../../hooks/useAuth';
import type { ReaderTheme } from '../../types/domain';
import { ThemeToggle } from '../layout/ThemeToggle';

interface LegacyLinkScreenProps {
  mode: Extract<AuthBridgeStatus, 'needs_legacy_verification' | 'needs_setup'>;
  email: string | null;
  error: string | null;
  bridgeErrorCode: string | null;
  bridgeMessage: string | null;
  theme?: ReaderTheme;
  onThemeChange?: (nextTheme: ReaderTheme) => void;
  onVerifyLegacyPassword: (password: string) => Promise<boolean>;
  onRetryBridge: () => Promise<void>;
  onSignOut: () => Promise<void>;
}

export function LegacyLinkScreen({
  mode,
  email,
  error,
  bridgeErrorCode,
  bridgeMessage,
  theme = 'day',
  onThemeChange,
  onVerifyLegacyPassword,
  onRetryBridge,
  onSignOut,
}: LegacyLinkScreenProps) {
  const [password, setPassword] = useState('');
  const [localError, setLocalError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const displayedError = localError ?? error;

  async function handleLegacySubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLocalError(null);
    if (!password) {
      setLocalError('Please enter your previous Dogear password.');
      return;
    }

    setSubmitting(true);
    try {
      await onVerifyLegacyPassword(password);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-[var(--bg-canvas)] px-4 py-12 text-[var(--text-primary)]">
      <div className="w-full max-w-lg rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-8 shadow-sm">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent-primary)]">
              <BookOpen className="h-5 w-5" aria-hidden="true" />
            </div>
            <span className="text-lg font-semibold tracking-tight">Dogear</span>
          </div>
          {onThemeChange && <ThemeToggle theme={theme} onChange={onThemeChange} />}
        </div>

        {mode === 'needs_legacy_verification' ? (
          <>
            <div className="mt-6 inline-flex items-center gap-2 rounded-full bg-[var(--accent-soft)] px-3 py-1 text-xs font-medium text-[var(--accent-primary)]">
              <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Library protection check</span>
            </div>
            <h1 className="mt-4 text-2xl font-semibold tracking-tight">
              Connect your existing Dogear books
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-[var(--text-secondary)]">
              We found existing books, highlights, and reading progress for{' '}
              <span className="font-medium text-[var(--text-primary)]">{email}</span>. To protect
              your library, confirm your previous Dogear password once (or sign in with Google if
              this is a Gmail address).
            </p>

            <form onSubmit={handleLegacySubmit} className="mt-6 space-y-4" noValidate>
              <div>
                <label htmlFor="legacy-password" className="block text-sm font-medium">
                  Previous Dogear password
                </label>
                <input
                  id="legacy-password"
                  type="password"
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your old Dogear password"
                  className="mt-1.5 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--accent-primary)]"
                />
              </div>

              {displayedError && (
                <div
                  role="alert"
                  className="rounded-xl border border-[var(--danger-border)] bg-[var(--danger-bg)] px-3.5 py-2.5 text-sm text-[var(--danger-text)]"
                >
                  {displayedError}
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-[var(--accent-primary)] px-4 py-2.5 text-sm font-medium text-white transition hover:opacity-95 disabled:opacity-60"
              >
                {submitting && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
                <span>Verify & restore my library</span>
              </button>
            </form>
          </>
        ) : (
          <>
            <div className="mt-6 inline-flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent-primary)]">
              <Database className="h-5 w-5" aria-hidden="true" />
            </div>
            <h1 className="mt-4 text-2xl font-semibold tracking-tight">
              Finish server library bridge setup
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-[var(--text-secondary)]">
              {bridgeMessage ??
                'Amygdala sign-in succeeded, but the server bridge to your Supabase library still needs final configuration.'}
            </p>

            <div className="mt-5 space-y-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-4 text-xs text-[var(--text-secondary)]">
              {bridgeErrorCode === 'MIGRATION_REQUIRED' ? (
                <div className="flex items-start gap-2.5">
                  <Database className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent-primary)]" />
                  <p>
                    Run{' '}
                    <code className="rounded bg-[var(--bg-surface)] px-1.5 py-0.5">
                      supabase/migrations/202612200001_amygdala_user_links.sql
                    </code>{' '}
                    in your Supabase SQL Editor.
                  </p>
                </div>
              ) : (
                <div className="flex items-start gap-2.5">
                  <KeyRound className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent-primary)]" />
                  <p>
                    Add{' '}
                    <code className="rounded bg-[var(--bg-surface)] px-1.5 py-0.5">
                      SUPABASE_SECRET_KEY
                    </code>{' '}
                    (<code className="rounded bg-[var(--bg-surface)] px-1.5 py-0.5">sb_secret_...</code>{' '}
                    from Supabase Project Settings → API Keys, or legacy{' '}
                    <code className="rounded bg-[var(--bg-surface)] px-1.5 py-0.5">
                      SUPABASE_SERVICE_ROLE_KEY
                    </code>
                    ) to your server environment (`.env` locally and Cloudflare Pages → Settings →
                    Environment variables) and run migration{' '}
                    <code className="rounded bg-[var(--bg-surface)] px-1.5 py-0.5">
                      202612200001_amygdala_user_links.sql
                    </code>
                    .
                  </p>
                </div>
              )}
            </div>

            {displayedError && (
              <div
                role="alert"
                className="mt-4 rounded-xl border border-[var(--danger-border)] bg-[var(--danger-bg)] px-3.5 py-2.5 text-sm text-[var(--danger-text)]"
              >
                {displayedError}
              </div>
            )}

            <button
              type="button"
              onClick={() => {
                setSubmitting(true);
                void onRetryBridge().finally(() => setSubmitting(false));
              }}
              disabled={submitting}
              className="mt-6 flex w-full items-center justify-center gap-2 rounded-xl bg-[var(--accent-primary)] px-4 py-2.5 text-sm font-medium text-white transition hover:opacity-95 disabled:opacity-60"
            >
              {submitting ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <RefreshCw className="h-4 w-4" aria-hidden="true" />
              )}
              <span>Retry library connection</span>
            </button>
          </>
        )}

        <button
          type="button"
          onClick={() => void onSignOut()}
          className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-4 py-2 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
        >
          <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Sign out</span>
        </button>
      </div>
    </div>
  );
}
