import { useState, type FormEvent } from 'react';
import { CheckCircle2, Loader2, Shield, ShieldCheck, Trash2, UserCheck, X } from 'lucide-react';
import type { AmygdalaUser, MfaEnrollResult } from '../../lib/amygdalaClient';

interface AccountSecurityModalProps {
  amygdalaUser: AmygdalaUser;
  onClose: () => void;
  onUpdateName: (name: string) => Promise<void>;
  onEnrollMfa: () => Promise<MfaEnrollResult>;
  onConfirmMfaEnrollment: (code: string) => Promise<void>;
  onDisableMfa: () => Promise<void>;
  onDeleteAccount: () => Promise<void>;
}

export function AccountSecurityModal({
  amygdalaUser,
  onClose,
  onUpdateName,
  onEnrollMfa,
  onConfirmMfaEnrollment,
  onDisableMfa,
  onDeleteAccount,
}: AccountSecurityModalProps) {
  const [name, setName] = useState(amygdalaUser.name ?? '');
  const [savingName, setSavingName] = useState(false);

  const [mfaSetup, setMfaSetup] = useState<MfaEnrollResult | null>(null);
  const [mfaCode, setMfaCode] = useState('');
  const [mfaBusy, setMfaBusy] = useState(false);

  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [deletePhrase, setDeletePhrase] = useState('');
  const [deletingAccount, setDeletingAccount] = useState(false);

  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function handleSaveName(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setNotice(null);
    setSavingName(true);
    try {
      await onUpdateName(name);
      setNotice('Profile name updated.');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to update name.');
    } finally {
      setSavingName(false);
    }
  }

  async function handleStartMfa() {
    setError(null);
    setNotice(null);
    setMfaBusy(true);
    try {
      const setup = await onEnrollMfa();
      setMfaSetup(setup);
      setMfaCode('');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not start 2FA enrollment.');
    } finally {
      setMfaBusy(false);
    }
  }

  async function handleVerifyMfa(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setNotice(null);
    const clean = mfaCode.replace(/\s+/g, '');
    if (!/^\d{6}$/.test(clean)) {
      setError('Enter the 6-digit code from your authenticator app.');
      return;
    }

    setMfaBusy(true);
    try {
      await onConfirmMfaEnrollment(clean);
      setMfaSetup(null);
      setMfaCode('');
      setNotice('Two-factor authentication is now enabled.');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Verification code failed.');
    } finally {
      setMfaBusy(false);
    }
  }

  async function handleDisableMfa() {
    setError(null);
    setNotice(null);
    setMfaBusy(true);
    try {
      await onDisableMfa();
      setNotice('Two-factor authentication disabled.');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not disable 2FA.');
    } finally {
      setMfaBusy(false);
    }
  }

  async function handleDeleteAccount(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (deletePhrase.trim() !== 'DELETE') {
      setError('Type DELETE in uppercase to confirm account removal.');
      return;
    }
    setError(null);
    setDeletingAccount(true);
    try {
      await onDeleteAccount();
      onClose();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to delete account.');
      setDeletingAccount(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Account and security"
    >
      <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 text-[var(--text-primary)] shadow-2xl">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent-primary)]">
              <UserCheck className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h2 className="text-lg font-semibold tracking-tight">Account & security</h2>
              <p className="text-xs text-[var(--text-secondary)]">{amygdalaUser.email}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close account modal"
            className="rounded-lg p-1.5 text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="mt-4 flex flex-wrap gap-2 text-xs">
          <span
            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 font-medium ${
              amygdalaUser.email_verified
                ? 'bg-[var(--success-bg)] text-[var(--success-text)]'
                : 'bg-[var(--warn-bg)] text-[var(--warn-text)]'
            }`}
          >
            <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
            {amygdalaUser.email_verified ? 'Verified email' : 'Email unverified'}
          </span>
          <span
            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 font-medium ${
              amygdalaUser.mfa_enabled
                ? 'bg-[var(--success-bg)] text-[var(--success-text)]'
                : 'bg-[var(--bg-elevated)] text-[var(--text-secondary)]'
            }`}
          >
            <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
            {amygdalaUser.mfa_enabled ? '2FA enabled' : '2FA off'}
          </span>
        </div>

        {error && (
          <div
            role="alert"
            className="mt-4 rounded-xl border border-[var(--danger-border)] bg-[var(--danger-bg)] px-3.5 py-2 text-xs text-[var(--danger-text)]"
          >
            {error}
          </div>
        )}
        {notice && (
          <div
            role="status"
            className="mt-4 rounded-xl border border-[var(--success-border)] bg-[var(--success-bg)] px-3.5 py-2 text-xs text-[var(--success-text)]"
          >
            {notice}
          </div>
        )}

        <form onSubmit={handleSaveName} className="mt-5 space-y-3 border-b border-[var(--border-subtle)] pb-5">
          <label htmlFor="account-name-input" className="block text-sm font-medium">
            Display name
          </label>
          <div className="flex gap-2">
            <input
              id="account-name-input"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Your name"
              className="flex-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--accent-primary)]"
            />
            <button
              type="submit"
              disabled={savingName}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--accent-primary)] px-4 py-2 text-xs font-medium text-white hover:opacity-95 disabled:opacity-60"
            >
              {savingName && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
              <span>Save</span>
            </button>
          </div>
        </form>

        {/* Two-factor authentication section */}
        <div className="mt-5 border-b border-[var(--border-subtle)] pb-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 className="flex items-center gap-1.5 text-sm font-medium">
                <Shield className="h-4 w-4 text-[var(--accent-primary)]" aria-hidden="true" />
                <span>Two-factor authentication (TOTP)</span>
              </h3>
              <p className="mt-1 text-xs text-[var(--text-secondary)]">
                Protect your library with an authenticator app code on sign-in.
              </p>
            </div>
            {amygdalaUser.mfa_enabled ? (
              <button
                type="button"
                disabled={mfaBusy}
                onClick={() => void handleDisableMfa()}
                className="shrink-0 rounded-xl border border-[var(--danger-border)] bg-[var(--danger-bg)] px-3 py-1.5 text-xs font-medium text-[var(--danger-text)] hover:opacity-90 disabled:opacity-50"
              >
                Disable 2FA
              </button>
            ) : (
              !mfaSetup && (
                <button
                  type="button"
                  disabled={mfaBusy}
                  onClick={() => void handleStartMfa()}
                  className="shrink-0 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-1.5 text-xs font-medium hover:bg-[var(--accent-soft)] disabled:opacity-50"
                >
                  {mfaBusy ? 'Loading...' : 'Enable 2FA'}
                </button>
              )
            )}
          </div>

          {mfaSetup && (
            <form
              onSubmit={handleVerifyMfa}
              className="mt-4 space-y-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-4"
            >
              <p className="text-xs text-[var(--text-secondary)]">
                Scan the QR code in Google Authenticator / 1Password, or copy the setup secret:
              </p>
              {mfaSetup.qrCode.startsWith('data:image') && (
                <div className="flex justify-center rounded-lg bg-white p-2">
                  <img src={mfaSetup.qrCode} alt="2FA QR Code" className="h-36 w-36" />
                </div>
              )}
              <div className="rounded-lg bg-[var(--bg-surface)] px-3 py-2 font-mono text-xs break-all text-[var(--text-primary)]">
                {mfaSetup.secret}
              </div>
              <div className="flex gap-2">
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  value={mfaCode}
                  onChange={(e) => setMfaCode(e.target.value.replace(/[^\d]/g, ''))}
                  placeholder="6-digit code"
                  className="flex-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 font-mono text-sm tracking-widest outline-none focus:border-[var(--accent-primary)]"
                />
                <button
                  type="submit"
                  disabled={mfaBusy}
                  className="rounded-xl bg-[var(--accent-primary)] px-3.5 py-2 text-xs font-medium text-white hover:opacity-95 disabled:opacity-60"
                >
                  Confirm
                </button>
                <button
                  type="button"
                  onClick={() => setMfaSetup(null)}
                  className="rounded-xl border border-[var(--border-subtle)] px-3 py-2 text-xs text-[var(--text-secondary)]"
                >
                  Cancel
                </button>
              </div>
            </form>
          )}
        </div>

        {/* Account deletion */}
        <div className="mt-5">
          {!confirmDeleteOpen ? (
            <button
              type="button"
              onClick={() => setConfirmDeleteOpen(true)}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--danger-text)] hover:underline"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Delete Dogear & Amygdala account</span>
            </button>
          ) : (
            <form
              onSubmit={handleDeleteAccount}
              className="space-y-3 rounded-xl border border-[var(--danger-border)] bg-[var(--danger-bg)] p-4"
            >
              <p className="text-xs leading-relaxed text-[var(--danger-text)]">
                This permanently removes your Amygdala login and all uploaded PDFs, highlights,
                notes, and reading stats in Dogear. Type <strong>DELETE</strong> to confirm.
              </p>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={deletePhrase}
                  onChange={(e) => setDeletePhrase(e.target.value)}
                  placeholder="Type DELETE"
                  className="flex-1 rounded-lg border border-[var(--danger-border)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs text-[var(--text-primary)] outline-none"
                />
                <button
                  type="submit"
                  disabled={deletingAccount}
                  className="rounded-lg bg-[var(--danger-text)] px-3 py-1.5 text-xs font-medium text-white disabled:opacity-60"
                >
                  {deletingAccount ? 'Deleting...' : 'Confirm delete'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setConfirmDeleteOpen(false);
                    setDeletePhrase('');
                  }}
                  className="rounded-lg px-2.5 py-1.5 text-xs text-[var(--text-secondary)]"
                >
                  Cancel
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
