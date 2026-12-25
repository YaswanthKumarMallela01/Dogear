import { useState, type FormEvent } from 'react';
import {
  ArrowLeft,
  BookOpen,
  CheckCircle2,
  Clock,
  Eye,
  EyeOff,
  Flame,
  Highlighter,
  KeyRound,
  Loader2,
  Mail,
  MailCheck,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import type { OAuthMfaChallengeState, OtpChallengeState } from '../../hooks/useAuth';
import { TurnstileVerificationError, type PendingAuthDraft } from '../../lib/amygdalaTurnstile';
import type { ReaderTheme } from '../../types/domain';
import { ThemeToggle } from '../layout/ThemeToggle';

type AuthViewMode = 'signin' | 'signup' | 'forgot' | 'reset';

const REPO_URL = 'https://github.com/YaswanthKumarMallela01/Dogear';
const CONTACT_EMAIL = 'amygdala.auth@gmail.com';

interface AuthScreenProps {
  error: string | null;
  errorCode?: string | null;
  notice: string | null;
  theme?: ReaderTheme;
  loginRequiresTurnstile?: boolean;
  initialTurnstileToken?: string | null;
  initialAuthDraft?: PendingAuthDraft | null;
  otpChallenge?: OtpChallengeState | null;
  oauthMfaChallenge?: OAuthMfaChallengeState | null;
  initialResetToken?: string | null;
  onThemeChange?: (nextTheme: ReaderTheme) => void;
  onSignIn: (email: string, password: string, turnstileToken?: string) => Promise<boolean>;
  onSignUp: (
    email: string,
    password: string,
    name?: string,
    turnstileToken?: string,
  ) => Promise<boolean>;
  onVerifyPopup?: () => Promise<string>;
  onVerifyInTab?: (draft: PendingAuthDraft) => void;
  onClearTurnstileToken?: () => void;
  onVerifyOtp?: (code: string) => Promise<boolean>;
  onResendOtp?: () => Promise<boolean>;
  onCancelOtp?: () => void;
  onVerifyOAuthMfa?: (code: string) => Promise<boolean>;
  onCancelOAuthMfa?: () => void;
  onOAuth?: (provider: 'google' | 'github') => void;
  onRequestPasswordReset?: (email: string) => Promise<boolean>;
  onConfirmPasswordReset?: (token: string, newPassword: string) => Promise<boolean>;
  onClearMessages: () => void;
}

export function AuthScreen({
  error,
  errorCode = null,
  notice,
  theme = 'day',
  loginRequiresTurnstile = false,
  initialTurnstileToken = null,
  initialAuthDraft = null,
  otpChallenge = null,
  oauthMfaChallenge = null,
  initialResetToken = null,
  onThemeChange,
  onSignIn,
  onSignUp,
  onVerifyPopup,
  onVerifyInTab,
  onClearTurnstileToken,
  onVerifyOtp,
  onResendOtp,
  onCancelOtp,
  onVerifyOAuthMfa,
  onCancelOAuthMfa,
  onOAuth,
  onRequestPasswordReset,
  onConfirmPasswordReset,
  onClearMessages,
}: AuthScreenProps) {
  const [mode, setMode] = useState<AuthViewMode>(
    initialResetToken ? 'reset' : (initialAuthDraft?.mode ?? 'signin'),
  );
  const [name, setName] = useState(initialAuthDraft?.name ?? '');
  const [email, setEmail] = useState(initialAuthDraft?.email ?? '');
  const [password, setPassword] = useState(initialAuthDraft?.password ?? '');
  const [showPassword, setShowPassword] = useState(false);

  const [otpCode, setOtpCode] = useState('');
  const [resendingOtp, setResendingOtp] = useState(false);
  const [oauthMfaCode, setOAuthMfaCode] = useState('');
  const [resetToken, setResetToken] = useState(initialResetToken ?? '');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');

  const [turnstileToken, setTurnstileToken] = useState(initialTurnstileToken ?? '');
  const [verifyingHuman, setVerifyingHuman] = useState(false);
  const [popupBlocked, setPopupBlocked] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [dismissedSpotlightFor, setDismissedSpotlightFor] = useState<string | null>(null);

  const needsHumanCheck =
    !otpChallenge &&
    !oauthMfaChallenge &&
    (mode === 'signup' || mode === 'signin');

  // Avoid unused prop warning while keeping backwards compatibility for callers.
  void loginRequiresTurnstile;

  const displayedError = localError ?? error;

  const isBlockedAlert =
    errorCode === 'USER_BLOCKED_BY_AMYGDALA' ||
    /blocked by amygdala/i.test(error ?? '');
  const isExpiredAlert =
    /session has expired|token expired/i.test(error ?? '');
  const isRevokedAlert =
    errorCode === 'SESSION_REVOKED' ||
    /session has been revoked|session.*revoked/i.test(error ?? '');
  const isCriticalSessionAlert = Boolean(
    error && !localError && (isBlockedAlert || isRevokedAlert || isExpiredAlert),
  );
  const alertKey = error ? `${errorCode ?? 'none'}:${error}` : null;
  const showSpotlightModal = Boolean(
    isCriticalSessionAlert && alertKey && dismissedSpotlightFor !== alertKey,
  );
  const criticalHeading = isBlockedAlert
    ? 'Account blocked by Amygdala'
    : isExpiredAlert
      ? 'Your session has expired'
      : 'Session revoked by Amygdala';
  const criticalHint = isBlockedAlert
    ? 'Access to your library has been paused for this account. Contact support if you believe this was a mistake.'
    : isExpiredAlert
      ? 'For your security, you were automatically signed out when your session timer ended. Sign in again to continue reading.'
      : 'Your active session is no longer valid — it may have been revoked from Amygdala or replaced by a newer sign-in.';

  function switchMode(nextMode: AuthViewMode) {
    setMode(nextMode);
    setLocalError(null);
    setPopupBlocked(false);
    onClearMessages();
  }

  async function handleCredentialsSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLocalError(null);
    setPopupBlocked(false);

    const trimmedName = name.trim();
    if (mode === 'signup' && !trimmedName) {
      setLocalError('Please enter your name.');
      return;
    }

    const trimmedEmail = email.trim();
    if (!trimmedEmail || !trimmedEmail.includes('@')) {
      setLocalError('Please enter a valid email address.');
      return;
    }

    if (password.length < 8) {
      setLocalError('Password must be at least 8 characters.');
      return;
    }

    let tokenToUse = turnstileToken;
    if (needsHumanCheck && !tokenToUse) {
      if (onVerifyPopup) {
        setVerifyingHuman(true);
        try {
          tokenToUse = await onVerifyPopup();
          setTurnstileToken(tokenToUse);
        } catch (err: unknown) {
          const isBlocked = err instanceof TurnstileVerificationError && err.popupBlocked;
          setPopupBlocked(isBlocked);
          setLocalError(
            err instanceof Error
              ? err.message
              : 'Human verification was cancelled or failed. Please try again.',
          );
          return;
        } finally {
          setVerifyingHuman(false);
        }
      } else if (onVerifyInTab) {
        onVerifyInTab({
          mode: mode === 'signup' ? 'signup' : 'signin',
          name: trimmedName,
          email: trimmedEmail,
          password,
        });
        return;
      }
    }

    setSubmitting(true);
    try {
      let ok = false;
      if (mode === 'signin') {
        ok = await onSignIn(
          trimmedEmail,
          password,
          needsHumanCheck ? tokenToUseOrUndef(tokenToUse) : undefined,
        );
      } else {
        ok = await onSignUp(
          trimmedEmail,
          password,
          trimmedName,
          tokenToUse || undefined,
        );
      }
      if (!ok && tokenToUse) {
        setTurnstileToken('');
        onClearTurnstileToken?.();
      }
    } finally {
      setSubmitting(false);
    }
  }

  function tokenToUseOrUndef(tok: string): string | undefined {
    return tok.trim() || undefined;
  }

  async function handleOtpSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLocalError(null);

    const cleanCode = otpCode.replace(/\s+/g, '');
    if (!/^\d{6}$/.test(cleanCode)) {
      setLocalError('Enter the 6-digit verification code from your email.');
      return;
    }

    setSubmitting(true);
    try {
      const ok = await onVerifyOtp?.(cleanCode);
      if (ok) {
        setOtpCode('');
      }
    } finally {
      setSubmitting(false);
    }
  }

  async function handleResendOtp() {
    setLocalError(null);
    setResendingOtp(true);
    try {
      await onResendOtp?.();
    } finally {
      setResendingOtp(false);
    }
  }

  async function handleOAuthMfaSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLocalError(null);

    const cleaned = oauthMfaCode.trim();
    const digitsOnly = cleaned.replace(/\s+/g, '');
    if (!digitsOnly) {
      setLocalError('Enter your 6-digit authenticator code or a recovery code.');
      return;
    }

    setSubmitting(true);
    try {
      const ok = await onVerifyOAuthMfa?.(digitsOnly);
      if (ok) {
        setOAuthMfaCode('');
      }
    } finally {
      setSubmitting(false);
    }
  }

  async function handleForgotSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLocalError(null);

    const trimmedEmail = email.trim();
    if (!trimmedEmail || !trimmedEmail.includes('@')) {
      setLocalError('Please enter your account email address.');
      return;
    }

    setSubmitting(true);
    try {
      await onRequestPasswordReset?.(trimmedEmail);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleResetSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLocalError(null);

    if (!resetToken.trim()) {
      setLocalError('Please enter the reset token from your email.');
      return;
    }
    if (newPassword.length < 8) {
      setLocalError('New password must be at least 8 characters.');
      return;
    }
    if (newPassword !== confirmNewPassword) {
      setLocalError('Passwords do not match.');
      return;
    }

    setSubmitting(true);
    try {
      const ok = await onConfirmPasswordReset?.(resetToken.trim(), newPassword);
      if (ok) {
        setPassword('');
        setNewPassword('');
        setConfirmNewPassword('');
        setMode('signin');
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="relative flex min-h-dvh flex-col items-center justify-center bg-[var(--bg-canvas)] px-4 py-4 text-[var(--text-primary)] lg:h-dvh lg:overflow-hidden lg:px-8 lg:py-6">
      {showSpotlightModal && error && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-xs"
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="amygdala-alert-title"
          aria-describedby="amygdala-alert-desc"
        >
          <div className="w-full max-w-md rounded-3xl border-2 border-[var(--danger-border)] bg-[var(--bg-surface)] p-7 text-center shadow-2xl">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[var(--danger-bg)] text-[var(--danger-text)]">
              {isExpiredAlert && !isBlockedAlert ? (
                <Clock className="h-7 w-7" aria-hidden="true" />
              ) : (
                <ShieldAlert className="h-7 w-7" aria-hidden="true" />
              )}
            </div>
            <h2
              id="amygdala-alert-title"
              className="mt-4 text-xl font-semibold tracking-tight text-[var(--text-primary)]"
            >
              {criticalHeading}
            </h2>
            <p
              id="amygdala-alert-desc"
              className="mt-3 rounded-2xl border border-[var(--danger-border)] bg-[var(--danger-bg)] px-4 py-3 text-sm font-medium leading-relaxed text-[var(--danger-text)]"
            >
              {error}
            </p>
            <p className="mt-3 text-xs leading-relaxed text-[var(--text-secondary)]">
              {criticalHint}
            </p>
            <button
              type="button"
              autoFocus
              onClick={() => setDismissedSpotlightFor(alertKey)}
              className="mt-5 flex h-10 w-full items-center justify-center rounded-xl bg-[var(--accent-primary)] px-4 text-sm font-medium text-white shadow-xs transition hover:opacity-95"
            >
              Got it — sign in again
            </button>
          </div>
        </div>
      )}

      <div className="grid w-full max-w-6xl grid-cols-1 items-stretch gap-6 lg:max-h-[calc(100dvh-3rem)] lg:grid-cols-12 lg:gap-8">
        {/* Editorial Bookroom Showcase Panel */}
        <aside className="relative hidden overflow-hidden rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-7 shadow-sm lg:col-span-6 lg:flex lg:flex-col lg:justify-between lg:p-9">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute top-0 right-0 h-14 w-14 border-b border-l border-[var(--border-subtle)] bg-[var(--bg-elevated)] shadow-xs"
            style={{ clipPath: 'polygon(0 0, 100% 100%, 0 100%)' }}
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute top-0 right-0 h-14 w-14 bg-[var(--bg-canvas)]"
            style={{ clipPath: 'polygon(0 0, 100% 0, 100% 100%)' }}
          />

          <div>
            <div className="flex items-center gap-3.5">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent-primary)]">
                <BookOpen className="h-5 w-5" aria-hidden="true" />
              </div>
              <div>
                <span className="text-xl font-semibold tracking-tight">Dogear</span>
                <p className="text-xs text-[var(--text-secondary)]">Personal PDF Bookshelf</p>
              </div>
            </div>

            <h2 className="mt-6 font-serif text-3xl leading-snug font-medium tracking-tight text-[var(--text-primary)]">
              Turn every PDF into a calm, page-turning book.
            </h2>
            <p className="mt-2.5 text-sm leading-relaxed text-[var(--text-secondary)]">
              Read without distractions in Day, Sepia, or Night mode. Every highlight, definition,
              note, bookmark, and reading streak stays synced to your private library.
            </p>
          </div>

          <div
            aria-hidden="true"
            className="my-5 grid flex-1 grid-cols-2 overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--page-paper)] shadow-xs lg:min-h-[155px] lg:max-h-[215px]"
          >
            <div className="flex flex-col justify-between border-r border-[var(--border-subtle)] p-5">
              <div>
                <div className="mb-3 h-2 w-16 rounded-full bg-[var(--accent-soft)]" />
                <div className="space-y-2">
                  <div className="h-1.5 w-full rounded-full bg-[var(--border-subtle)]" />
                  <div className="h-1.5 w-11/12 rounded-full bg-[var(--border-subtle)]" />
                  <div className="h-1.5 w-4/5 rounded-full bg-[var(--accent-primary)]/35" />
                  <div className="h-1.5 w-full rounded-full bg-[var(--border-subtle)]" />
                  <div className="h-1.5 w-5/6 rounded-full bg-[var(--border-subtle)]" />
                </div>
              </div>
              <p className="text-[11px] font-medium text-[var(--text-secondary)]">Page 42</p>
            </div>
            <div className="relative flex flex-col justify-between p-5">
              <div className="absolute top-0 right-5 h-7 w-2.5 rounded-b-sm bg-[var(--accent-primary)]" />
              <div className="space-y-2 pt-4">
                <div className="h-1.5 w-full rounded-full bg-[var(--border-subtle)]" />
                <div className="h-1.5 w-10/12 rounded-full bg-[var(--border-subtle)]" />
                <div className="h-1.5 w-full rounded-full bg-[var(--border-subtle)]" />
                <div className="h-1.5 w-3/4 rounded-full bg-[var(--border-subtle)]" />
              </div>
              <p className="text-right text-[11px] font-medium text-[var(--text-secondary)]">
                Page 43
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-2.5 text-[13px] text-[var(--text-secondary)]">
            <div className="flex items-center gap-2.5 rounded-xl bg-[var(--bg-elevated)] px-3.5 py-2.5">
              <BookOpen className="h-4 w-4 shrink-0 text-[var(--accent-primary)]" aria-hidden="true" />
              <span>Realistic spread, zoom lens, OCR search &amp; read-aloud</span>
            </div>
            <div className="flex items-center gap-2.5 rounded-xl bg-[var(--bg-elevated)] px-3.5 py-2.5">
              <Highlighter
                className="h-4 w-4 shrink-0 text-[var(--accent-primary)]"
                aria-hidden="true"
              />
              <span>Highlights, word definitions, notes &amp; Markdown export</span>
            </div>
            <div className="flex items-center gap-2.5 rounded-xl bg-[var(--bg-elevated)] px-3.5 py-2.5">
              <Flame className="h-4 w-4 shrink-0 text-[var(--accent-primary)]" aria-hidden="true" />
              <span>Daily reading goals, 30-day chart &amp; offline device cache</span>
            </div>
          </div>
        </aside>

        {/* Right Authentication Card — balanced vertical rhythm across Sign in and Create account */}
        <div className="mx-auto flex w-full max-w-md flex-col justify-stretch lg:col-span-6 lg:max-w-none">
          <div className="flex h-full flex-col rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 shadow-sm sm:p-7 lg:p-8">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-[var(--accent-soft)] text-[var(--accent-primary)] lg:hidden">
                  <BookOpen className="h-4 w-4" aria-hidden="true" />
                </div>
                <span className="text-base font-semibold tracking-tight lg:hidden">Dogear</span>
                <span className="hidden items-center gap-1.5 rounded-full bg-[var(--bg-elevated)] px-2.5 py-1 text-[11px] font-medium text-[var(--text-secondary)] lg:inline-flex">
                  <ShieldCheck className="h-3.5 w-3.5 text-[var(--accent-primary)]" aria-hidden="true" />
                  <span>Amygdala Auth</span>
                </span>
              </div>
              {onThemeChange && <ThemeToggle theme={theme} onChange={onThemeChange} />}
            </div>

            <div className="my-auto py-3">

            {isCriticalSessionAlert && error && !showSpotlightModal && (
              <div
                role="alert"
                className="mb-3 flex items-start gap-2.5 rounded-2xl border-2 border-[var(--danger-border)] bg-[var(--danger-bg)] px-3.5 py-2.5 text-left text-[var(--danger-text)]"
              >
                {isExpiredAlert && !isBlockedAlert ? (
                  <Clock className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                ) : (
                  <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                )}
                <div className="min-w-0">
                  <p className="text-xs font-semibold">{criticalHeading}</p>
                  <p className="mt-0.5 text-xs leading-snug">{error}</p>
                </div>
              </div>
            )}

            {otpChallenge ? (
              <div className="mt-4">
                <div className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent-primary)]">
                  <MailCheck className="h-4.5 w-4.5" aria-hidden="true" />
                </div>
                <h1 className="mt-3 text-xl font-semibold tracking-tight">
                  Verify your email code
                </h1>
                <p className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)]">
                  Enter the 6-digit verification code for{' '}
                  <span className="font-medium text-[var(--text-primary)]">
                    {otpChallenge.projectName || 'Dogear'}
                  </span>{' '}
                  sent to{' '}
                  <span className="font-medium text-[var(--text-primary)]">
                    {otpChallenge.maskedEmail || otpChallenge.email}
                  </span>
                  .
                </p>

                <form onSubmit={handleOtpSubmit} className="mt-4 space-y-3" noValidate>
                  <div>
                    <label htmlFor="auth-otp-code" className="block text-xs font-medium">
                      6-digit email OTP code
                    </label>
                    <input
                      id="auth-otp-code"
                      type="text"
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      maxLength={6}
                      value={otpCode}
                      onChange={(e) => setOtpCode(e.target.value.replace(/[^\d]/g, ''))}
                      placeholder="123456"
                      className="mt-1 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-center font-mono text-lg tracking-[0.35em] text-[var(--text-primary)] outline-none focus:border-[var(--accent-primary)]"
                    />
                  </div>

                  {displayedError && (
                    <div
                      role="alert"
                      className="rounded-xl border border-[var(--danger-border)] bg-[var(--danger-bg)] px-3 py-2 text-xs text-[var(--danger-text)]"
                    >
                      {displayedError}
                    </div>
                  )}

                  {notice && (
                    <div
                      role="status"
                      className="rounded-xl border border-[var(--success-border)] bg-[var(--success-bg)] px-3 py-2 text-xs text-[var(--success-text)]"
                    >
                      {notice}
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={submitting || resendingOtp}
                    className="flex h-9 w-full items-center justify-center gap-2 rounded-xl bg-[var(--accent-primary)] px-4 text-sm font-medium text-white transition hover:opacity-95 disabled:opacity-60"
                  >
                    {submitting && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
                    <span>Verify code</span>
                  </button>

                  <div className="flex items-center justify-between gap-2 pt-0.5 text-xs">
                    <button
                      type="button"
                      onClick={() => {
                        setOtpCode('');
                        setLocalError(null);
                        onCancelOtp?.();
                      }}
                      className="inline-flex items-center gap-1 text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                    >
                      <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Back to sign in</span>
                    </button>

                    {onResendOtp && (
                      <button
                        type="button"
                        disabled={resendingOtp || submitting}
                        onClick={() => void handleResendOtp()}
                        className="font-medium text-[var(--accent-primary)] hover:underline disabled:opacity-50"
                      >
                        {resendingOtp ? 'Sending...' : 'Resend code'}
                      </button>
                    )}
                  </div>
                </form>
              </div>
            ) : oauthMfaChallenge ? (
              <div className="mt-4">
                <div className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent-primary)]">
                  <ShieldCheck className="h-4.5 w-4.5" aria-hidden="true" />
                </div>
                <h1 className="mt-3 text-xl font-semibold tracking-tight">
                  Two-factor verification
                </h1>
                <p className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)]">
                  Enter the 6-digit code from your authenticator app or a recovery code to finish
                  signing in.
                </p>

                <form onSubmit={handleOAuthMfaSubmit} className="mt-4 space-y-3" noValidate>
                  <div>
                    <label htmlFor="auth-oauth-mfa-code" className="block text-xs font-medium">
                      Authenticator or recovery code
                    </label>
                    <input
                      id="auth-oauth-mfa-code"
                      type="text"
                      autoComplete="one-time-code"
                      value={oauthMfaCode}
                      onChange={(e) => setOAuthMfaCode(e.target.value)}
                      placeholder="123456 or recovery code"
                      className="mt-1 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-center font-mono text-base tracking-[0.2em] text-[var(--text-primary)] outline-none focus:border-[var(--accent-primary)]"
                    />
                  </div>

                  {displayedError && (
                    <div
                      role="alert"
                      className="rounded-xl border border-[var(--danger-border)] bg-[var(--danger-bg)] px-3 py-2 text-xs text-[var(--danger-text)]"
                    >
                      {displayedError}
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={submitting}
                    className="flex h-9 w-full items-center justify-center gap-2 rounded-xl bg-[var(--accent-primary)] px-4 text-sm font-medium text-white transition hover:opacity-95 disabled:opacity-60"
                  >
                    {submitting && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
                    <span>Verify &amp; sign in</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setOAuthMfaCode('');
                      setLocalError(null);
                      onCancelOAuthMfa?.();
                    }}
                    className="inline-flex h-8 w-full items-center justify-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-4 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Back to sign in</span>
                  </button>
                </form>
              </div>
            ) : mode === 'forgot' ? (
              <div className="mt-4">
                <h1 className="text-xl font-semibold tracking-tight">Reset your password</h1>
                <p className="mt-1 text-xs text-[var(--text-secondary)]">
                  Enter your email to request a reset link. Sending may take a moment — keep this
                  tab open.
                </p>

                <form onSubmit={handleForgotSubmit} className="mt-4 space-y-3" noValidate>
                  <div>
                    <label htmlFor="auth-forgot-email" className="block text-xs font-medium">
                      Email
                    </label>
                    <input
                      id="auth-forgot-email"
                      type="email"
                      autoComplete="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="reader@example.com"
                      className="mt-1 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--accent-primary)]"
                    />
                  </div>

                  {displayedError && (
                    <div
                      role="alert"
                      className="rounded-xl border border-[var(--danger-border)] bg-[var(--danger-bg)] px-3 py-2 text-xs text-[var(--danger-text)]"
                    >
                      {displayedError}
                    </div>
                  )}

                  {notice && (
                    <div
                      role="status"
                      className="rounded-xl border border-[var(--success-border)] bg-[var(--success-bg)] px-3 py-2 text-xs text-[var(--success-text)]"
                    >
                      {notice}
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={submitting}
                    className="flex h-9 w-full items-center justify-center gap-2 rounded-xl bg-[var(--accent-primary)] px-4 text-sm font-medium text-white transition hover:opacity-95 disabled:opacity-60"
                  >
                    {submitting && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
                    <span>{submitting ? 'Sending reset email...' : 'Send reset instructions'}</span>
                  </button>

                  <div className="flex items-center justify-between pt-0.5 text-xs">
                    <button
                      type="button"
                      onClick={() => switchMode('signin')}
                      className="inline-flex items-center gap-1 text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                    >
                      <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Back to sign in</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => switchMode('reset')}
                      className="font-medium text-[var(--accent-primary)] hover:underline"
                    >
                      I have a reset token
                    </button>
                  </div>
                </form>
              </div>
            ) : mode === 'reset' ? (
              <div className="mt-4">
                <div className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent-primary)]">
                  <KeyRound className="h-4.5 w-4.5" aria-hidden="true" />
                </div>
                <h1 className="mt-3 text-xl font-semibold tracking-tight">Choose a new password</h1>
                <p className="mt-1 text-xs text-[var(--text-secondary)]">
                  Paste your reset token and choose a password of at least 8 characters.
                </p>

                <form onSubmit={handleResetSubmit} className="mt-3.5 space-y-2.5" noValidate>
                  <div>
                    <label htmlFor="auth-reset-token" className="block text-xs font-medium">
                      Reset token
                    </label>
                    <input
                      id="auth-reset-token"
                      type="text"
                      required
                      value={resetToken}
                      onChange={(e) => setResetToken(e.target.value)}
                      placeholder="Paste reset token"
                      className="mt-1 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 font-mono text-xs text-[var(--text-primary)] outline-none focus:border-[var(--accent-primary)]"
                    />
                  </div>

                  <div>
                    <label htmlFor="auth-new-password" className="block text-xs font-medium">
                      New password
                    </label>
                    <input
                      id="auth-new-password"
                      type="password"
                      autoComplete="new-password"
                      required
                      minLength={8}
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="At least 8 characters"
                      className="mt-1 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--accent-primary)]"
                    />
                  </div>

                  <div>
                    <label htmlFor="auth-confirm-password" className="block text-xs font-medium">
                      Confirm password
                    </label>
                    <input
                      id="auth-confirm-password"
                      type="password"
                      autoComplete="new-password"
                      required
                      minLength={8}
                      value={confirmNewPassword}
                      onChange={(e) => setConfirmNewPassword(e.target.value)}
                      placeholder="Re-enter new password"
                      className="mt-1 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--accent-primary)]"
                    />
                  </div>

                  {displayedError && (
                    <div
                      role="alert"
                      className="rounded-xl border border-[var(--danger-border)] bg-[var(--danger-bg)] px-3 py-2 text-xs text-[var(--danger-text)]"
                    >
                      {displayedError}
                    </div>
                  )}

                  {notice && (
                    <div
                      role="status"
                      className="rounded-xl border border-[var(--success-border)] bg-[var(--success-bg)] px-3 py-2 text-xs text-[var(--success-text)]"
                    >
                      {notice}
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={submitting}
                    className="flex h-9 w-full items-center justify-center gap-2 rounded-xl bg-[var(--accent-primary)] px-4 text-sm font-medium text-white transition hover:opacity-95 disabled:opacity-60"
                  >
                    {submitting && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
                    <span>Update password</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => switchMode('signin')}
                    className="inline-flex h-8 w-full items-center justify-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-4 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Back to sign in</span>
                  </button>
                </form>
              </div>
            ) : (
              <>
                <h1 className="mt-3 text-xl font-semibold tracking-tight">
                  {mode === 'signin' ? 'Welcome back' : 'Create your reading room'}
                </h1>
                <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                  {mode === 'signin'
                    ? 'Sign in to access your private PDF bookshelf.'
                    : 'Start a calm personal library for your PDF books.'}
                </p>

                <div
                  className="mt-3 grid grid-cols-2 rounded-xl bg-[var(--bg-elevated)] p-1 text-xs font-medium"
                  role="tablist"
                  aria-label="Authentication mode"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={mode === 'signin'}
                    onClick={() => switchMode('signin')}
                    className={`rounded-lg py-1.5 transition ${
                      mode === 'signin'
                        ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    Sign in
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={mode === 'signup'}
                    onClick={() => switchMode('signup')}
                    className={`rounded-lg py-1.5 transition ${
                      mode === 'signup'
                        ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    Create account
                  </button>
                </div>

                {onOAuth && (
                  <div className="mt-3 space-y-2">
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => onOAuth('google')}
                        className="flex h-9 items-center justify-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 text-xs font-medium text-[var(--text-primary)] transition hover:border-[var(--accent-primary)] hover:bg-[var(--bg-elevated)]"
                      >
                        <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" aria-hidden="true">
                          <path
                            fill="#4285F4"
                            d="M23.745 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-8.97Z"
                          />
                          <path
                            fill="#34A853"
                            d="M12 24c3.3 0 6.08-1.09 8.1-2.96l-3.88-3.05c-1.1.74-2.5 1.18-4.22 1.18-3.24 0-5.99-2.19-6.97-5.13H1.04v3.14C3.05 21.18 7.21 24 12 24Z"
                          />
                          <path
                            fill="#FBBC05"
                            d="M5.03 14.04A7.18 7.18 0 0 1 4.65 12c0-.71.13-1.4.38-2.04V6.82H1.04A11.97 11.97 0 0 0 0 12c0 1.93.46 3.76 1.04 5.18l3.99-3.14Z"
                          />
                          <path
                            fill="#EA4335"
                            d="M12 4.83c1.8 0 3.41.62 4.68 1.83l3.51-3.51C18.07 1.19 15.3 0 12 0 7.21 0 3.05 2.82 1.04 6.82l3.99 3.14C6.01 7.02 8.76 4.83 12 4.83Z"
                          />
                        </svg>
                        <span>Google</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => onOAuth('github')}
                        className="flex h-9 items-center justify-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 text-xs font-medium text-[var(--text-primary)] transition hover:border-[var(--accent-primary)] hover:bg-[var(--bg-elevated)]"
                      >
                        <svg
                          className="h-3.5 w-3.5 fill-current"
                          viewBox="0 0 24 24"
                          aria-hidden="true"
                        >
                          <path d="M12 .5C5.65.5.5 5.65.5 12c0 5.08 3.29 9.39 7.86 10.91.57.1.78-.25.78-.55v-1.93c-3.2.7-3.87-1.54-3.87-1.54-.52-1.33-1.28-1.68-1.28-1.68-1.05-.72.08-.7.08-.7 1.16.08 1.77 1.19 1.77 1.19 1.03 1.76 2.7 1.25 3.36.96.1-.75.4-1.25.73-1.54-2.55-.29-5.23-1.28-5.23-5.69 0-1.26.45-2.29 1.19-3.1-.12-.29-.52-1.46.11-3.05 0 0 .97-.31 3.18 1.18a11.05 11.05 0 0 1 5.8 0c2.2-1.49 3.17-1.18 3.17-1.18.63 1.59.23 2.76.11 3.05.74.81 1.19 1.84 1.19 3.1 0 4.42-2.69 5.39-5.25 5.68.41.36.78 1.07.78 2.15v3.19c0 .31.21.66.79.55A11.5 11.5 0 0 0 23.5 12C23.5 5.65 18.35.5 12 .5Z" />
                        </svg>
                        <span>GitHub</span>
                      </button>
                    </div>

                    <div className="relative flex items-center">
                      <div className="flex-grow border-t border-[var(--border-subtle)]" />
                      <span className="mx-2.5 shrink-0 text-[10px] uppercase tracking-wider text-[var(--text-secondary)]">
                        or continue with email
                      </span>
                      <div className="flex-grow border-t border-[var(--border-subtle)]" />
                    </div>
                  </div>
                )}

                <form
                  key={mode}
                  method="post"
                  action={mode === 'signin' ? '/api/auth/login' : '/api/auth/signup'}
                  autoComplete="on"
                  onSubmit={handleCredentialsSubmit}
                  className="mt-2.5 space-y-2.5"
                  noValidate
                >
                  {mode === 'signup' && (
                    <div>
                      <label htmlFor="auth-name" className="block text-xs font-medium">
                        Name
                      </label>
                      <input
                        id="auth-name"
                        name="name"
                        type="text"
                        autoComplete="name"
                        required
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        placeholder="Your full name"
                        className="mt-1 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-1.5 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--accent-primary)]"
                      />
                    </div>
                  )}

                  <div>
                    <label htmlFor="auth-email" className="block text-xs font-medium">
                      Email
                    </label>
                    <input
                      id="auth-email"
                      name="username"
                      type="email"
                      autoComplete="username"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="reader@example.com"
                      className="mt-1 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-1.5 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--accent-primary)]"
                    />
                  </div>

                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <label htmlFor="auth-password" className="block text-xs font-medium">
                        Password
                      </label>
                      {mode === 'signin' && onRequestPasswordReset && (
                        <button
                          type="button"
                          onClick={() => switchMode('forgot')}
                          className="text-[11px] font-medium text-[var(--accent-primary)] hover:underline"
                        >
                          Forgot password?
                        </button>
                      )}
                    </div>
                    <div className="relative mt-1">
                      <input
                        id="auth-password"
                        name="password"
                        type={showPassword ? 'text' : 'password'}
                        autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
                        required
                        minLength={8}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="At least 8 characters"
                        className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] py-1.5 pr-9 pl-3 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--accent-primary)]"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((v) => !v)}
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                        className="absolute inset-y-0 right-0 flex items-center pr-2.5 text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                      >
                        {showPassword ? (
                          <EyeOff className="h-4 w-4" aria-hidden="true" />
                        ) : (
                          <Eye className="h-4 w-4" aria-hidden="true" />
                        )}
                      </button>
                    </div>
                  </div>

                  {needsHumanCheck && turnstileToken && (
                    <div className="flex items-center gap-2 rounded-xl border border-[var(--success-border)] bg-[var(--success-bg)] px-3 py-1.5 text-xs text-[var(--success-text)]">
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span>
                        Human verification complete — click{' '}
                        {mode === 'signup' ? 'Create account' : 'Sign in'} to finish.
                      </span>
                    </div>
                  )}

                  {needsHumanCheck && !turnstileToken && (onVerifyPopup || onVerifyInTab) && (
                    <div className="flex items-center justify-between gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-1.5 text-[11px] text-[var(--text-secondary)]">
                      <span className="flex items-center gap-1.5">
                        <ShieldCheck
                          className="h-3.5 w-3.5 shrink-0 text-[var(--accent-primary)]"
                          aria-hidden="true"
                        />
                        <span>
                          {popupBlocked
                            ? 'Popup blocked — allow popups or verify in this tab.'
                            : 'Opens a quick human verification popup so your browser can save your login.'}
                        </span>
                      </span>
                      {popupBlocked && onVerifyInTab && (
                        <button
                          type="button"
                          onClick={() =>
                            onVerifyInTab({
                              mode: mode === 'signup' ? 'signup' : 'signin',
                              name: name.trim(),
                              email: email.trim(),
                              password,
                            })
                          }
                          className="shrink-0 font-medium text-[var(--accent-primary)] underline"
                        >
                          Verify in this tab
                        </button>
                      )}
                    </div>
                  )}

                  {displayedError && !isCriticalSessionAlert && (
                    <div
                      role="alert"
                      className="rounded-xl border border-[var(--danger-border)] bg-[var(--danger-bg)] px-3 py-1.5 text-xs text-[var(--danger-text)]"
                    >
                      {displayedError}
                    </div>
                  )}

                  {notice && (
                    <div
                      role="status"
                      className="rounded-xl border border-[var(--success-border)] bg-[var(--success-bg)] px-3 py-1.5 text-xs text-[var(--success-text)]"
                    >
                      {notice}
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={submitting || verifyingHuman}
                    className="flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-[var(--accent-primary)] px-4 text-sm font-medium text-white shadow-xs transition hover:opacity-95 disabled:opacity-60"
                  >
                    {(submitting || verifyingHuman) && (
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    )}
                    <span>
                      {verifyingHuman
                        ? 'Waiting for verification...'
                        : mode === 'signin'
                          ? turnstileToken
                            ? 'Sign in'
                            : 'Verify & sign in'
                          : turnstileToken
                            ? 'Create account'
                            : 'Verify & create account'}
                    </span>
                  </button>
                </form>
              </>
            )}
            </div>

            <footer className="mt-4 flex flex-wrap items-center justify-center gap-3 border-t border-[var(--border-subtle)] pt-3.5 text-xs">
              <a
                href={REPO_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 font-medium text-[var(--text-secondary)] transition hover:border-[var(--accent-primary)] hover:text-[var(--accent-primary)]"
              >
                <svg className="h-3.5 w-3.5 fill-current" viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M12 .5C5.65.5.5 5.65.5 12c0 5.08 3.29 9.39 7.86 10.91.57.1.78-.25.78-.55v-1.93c-3.2.7-3.87-1.54-3.87-1.54-.52-1.33-1.28-1.68-1.28-1.68-1.05-.72.08-.7.08-.7 1.16.08 1.77 1.19 1.77 1.19 1.03 1.76 2.7 1.25 3.36.96.1-.75.4-1.25.73-1.54-2.55-.29-5.23-1.28-5.23-5.69 0-1.26.45-2.29 1.19-3.1-.12-.29-.52-1.46.11-3.05 0 0 .97-.31 3.18 1.18a11.05 11.05 0 0 1 5.8 0c2.2-1.49 3.17-1.18 3.17-1.18.63 1.59.23 2.76.11 3.05.74.81 1.19 1.84 1.19 3.1 0 4.42-2.69 5.39-5.25 5.68.41.36.78 1.07.78 2.15v3.19c0 .31.21.66.79.55A11.5 11.5 0 0 0 23.5 12C23.5 5.65 18.35.5 12 .5Z" />
                </svg>
                <span>Open source</span>
              </a>
              <a
                href={`mailto:${CONTACT_EMAIL}`}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 font-medium text-[var(--text-secondary)] transition hover:border-[var(--accent-primary)] hover:text-[var(--accent-primary)]"
              >
                <Mail className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Contact us</span>
              </a>
            </footer>
          </div>
        </div>
      </div>
    </div>
  );
}
