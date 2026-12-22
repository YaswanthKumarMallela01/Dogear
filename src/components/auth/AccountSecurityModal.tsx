import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  BookA,
  BookOpen,
  CheckCircle2,
  Loader2,
  Shield,
  ShieldCheck,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import type { AmygdalaUser, MfaEnrollResult } from '../../lib/amygdalaClient';
import { deleteWordDefinition, fetchAllUserWordDefinitions } from '../../lib/dictionaryApi';
import type { BookWithProgress } from '../../lib/libraryApi';
import type { WordDefinition } from '../../types/domain';

type AccountModalTab = 'account' | 'meanings';

interface AccountSecurityModalProps {
  amygdalaUser: AmygdalaUser;
  userId?: string;
  books?: BookWithProgress[];
  onOpenBook?: (book: BookWithProgress) => void;
  onClose: () => void;
  onUpdateName: (name: string) => Promise<void>;
  onEnrollMfa: () => Promise<MfaEnrollResult>;
  onConfirmMfaEnrollment: (code: string) => Promise<void>;
  onDisableMfa: () => Promise<void>;
  onDeleteAccount: () => Promise<void>;
}

export function AccountSecurityModal({
  amygdalaUser,
  userId,
  books = [],
  onOpenBook,
  onClose,
  onUpdateName,
  onEnrollMfa,
  onConfirmMfaEnrollment,
  onDisableMfa,
  onDeleteAccount,
}: AccountSecurityModalProps) {
  const [activeTab, setActiveTab] = useState<AccountModalTab>('account');
  const [name, setName] = useState(amygdalaUser.name ?? '');
  const [savingName, setSavingName] = useState(false);

  const [mfaSetup, setMfaSetup] = useState<MfaEnrollResult | null>(null);
  const [mfaCode, setMfaCode] = useState('');
  const [mfaBusy, setMfaBusy] = useState(false);

  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [deletePhrase, setDeletePhrase] = useState('');
  const [deletingAccount, setDeletingAccount] = useState(false);

  const [savedMeanings, setSavedMeanings] = useState<WordDefinition[]>([]);
  const [loadedMeaningsForUser, setLoadedMeaningsForUser] = useState<string | null>(null);
  const [meaningsFilter, setMeaningsFilter] = useState('');
  const loadingMeanings = Boolean(userId) && loadedMeaningsForUser !== userId;

  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!userId) return;
    let active = true;
    fetchAllUserWordDefinitions(userId)
      .then((items) => {
        if (!active) return;
        setSavedMeanings(items);
      })
      .finally(() => {
        if (active) setLoadedMeaningsForUser(userId);
      });

    return () => {
      active = false;
    };
  }, [userId]);

  const booksById = useMemo(() => {
    const map = new Map<string, BookWithProgress>();
    for (const book of books) {
      map.set(book.id, book);
    }
    return map;
  }, [books]);

  const groupedMeanings = useMemo(() => {
    const query = meaningsFilter.trim().toLowerCase();
    const groups = new Map<string, WordDefinition[]>();

    for (const item of savedMeanings) {
      const book = booksById.get(item.bookId);
      const bookTitle = book?.title ?? 'Removed book';
      if (query) {
        const matchesBook =
          bookTitle.toLowerCase().includes(query) ||
          (book?.author ?? '').toLowerCase().includes(query);
        const matchesWord =
          item.word.toLowerCase().includes(query) ||
          item.meanings.some(
            (m) =>
              m.partOfSpeech.toLowerCase().includes(query) ||
              m.definitions.some((d) => d.definition.toLowerCase().includes(query)),
          );
        if (!matchesBook && !matchesWord) continue;
      }

      const list = groups.get(item.bookId) ?? [];
      list.push(item);
      groups.set(item.bookId, list);
    }

    return [...groups.entries()]
      .map(([bookId, items]) => ({
        bookId,
        book: booksById.get(bookId) ?? null,
        items: items.sort((a, b) => a.pageNumber - b.pageNumber || a.word.localeCompare(b.word)),
      }))
      .sort((a, b) =>
        (a.book?.title ?? 'zzz Removed book').localeCompare(b.book?.title ?? 'zzz Removed book'),
      );
  }, [booksById, meaningsFilter, savedMeanings]);

  function handleRemoveMeaning(def: WordDefinition) {
    if (!userId) return;
    setSavedMeanings((prev) => prev.filter((item) => item.id !== def.id));
    void deleteWordDefinition(userId, def.bookId, def.id);
  }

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
      <div
        className={`max-h-[90vh] w-full overflow-y-auto rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 text-[var(--text-primary)] shadow-2xl ${
          activeTab === 'meanings' ? 'max-w-2xl' : 'max-w-lg'
        }`}
      >
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent-primary)]">
              <UserCheck className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h2 className="text-lg font-semibold tracking-tight">
                {amygdalaUser.name?.trim() ? amygdalaUser.name : 'Account & security'}
              </h2>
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

        {userId && (
          <div
            className="mt-4 grid grid-cols-2 rounded-xl bg-[var(--bg-elevated)] p-1 text-xs font-medium"
            role="tablist"
            aria-label="Profile sections"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'account'}
              onClick={() => setActiveTab('account')}
              className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-1.5 transition ${
                activeTab === 'account'
                  ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <Shield className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Account &amp; security</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'meanings'}
              onClick={() => setActiveTab('meanings')}
              className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-1.5 transition ${
                activeTab === 'meanings'
                  ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <BookA className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Saved meanings ({savedMeanings.length})</span>
            </button>
          </div>
        )}

        {activeTab === 'meanings' && userId ? (
          <div className="mt-5 space-y-4">
            {savedMeanings.length > 0 && (
              <div>
                <label htmlFor="profile-meanings-filter" className="sr-only">
                  Filter saved meanings across books
                </label>
                <input
                  id="profile-meanings-filter"
                  type="search"
                  value={meaningsFilter}
                  onChange={(e) => setMeaningsFilter(e.target.value)}
                  placeholder="Filter by word, definition, or book title..."
                  className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--text-primary)] outline-none focus:border-[var(--accent-primary)]"
                />
              </div>
            )}

            {loadingMeanings ? (
              <div className="flex items-center justify-center gap-2 py-10 text-xs text-[var(--text-secondary)]">
                <Loader2 className="h-4 w-4 animate-spin text-[var(--accent-primary)]" />
                <span>Loading saved meanings...</span>
              </div>
            ) : savedMeanings.length === 0 ? (
              <div className="rounded-xl border border-dashed border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-5 py-8 text-center text-xs leading-relaxed text-[var(--text-secondary)]">
                <BookA className="mx-auto mb-2 h-6 w-6 text-[var(--accent-primary)] opacity-80" />
                No meanings saved yet. While reading any book, select a word and tap Meaning to
                collect it here grouped by book.
              </div>
            ) : groupedMeanings.length === 0 ? (
              <p className="py-6 text-center text-xs text-[var(--text-secondary)]">
                No saved meanings match “{meaningsFilter.trim()}”.
              </p>
            ) : (
              <div className="space-y-4">
                {groupedMeanings.map((group) => (
                  <section
                    key={group.bookId}
                    className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-4"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-2.5">
                      <div className="flex min-w-0 items-center gap-2">
                        <BookOpen
                          className="h-4 w-4 shrink-0 text-[var(--accent-primary)]"
                          aria-hidden="true"
                        />
                        <div className="min-w-0">
                          <h3 className="truncate text-sm font-semibold text-[var(--text-primary)]">
                            {group.book?.title ?? 'Removed book'}
                          </h3>
                          {group.book?.author && (
                            <p className="truncate text-[11px] text-[var(--text-secondary)]">
                              {group.book.author}
                            </p>
                          )}
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center gap-2">
                        <span className="rounded-full bg-[var(--bg-elevated)] px-2 py-0.5 text-[11px] font-medium text-[var(--text-secondary)]">
                          {group.items.length} word{group.items.length === 1 ? '' : 's'}
                        </span>
                        {group.book && onOpenBook && (
                          <button
                            type="button"
                            onClick={() => onOpenBook(group.book!)}
                            className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1 text-[11px] font-medium text-[var(--accent-primary)] hover:bg-[var(--accent-soft)]"
                          >
                            Open book
                          </button>
                        )}
                      </div>
                    </div>

                    <ul className="mt-3 space-y-2.5">
                      {group.items.map((def) => (
                        <li
                          key={def.id}
                          className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 text-xs"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex flex-wrap items-baseline gap-1.5">
                              <span className="text-sm font-semibold capitalize text-[var(--text-primary)]">
                                {def.word}
                              </span>
                              {def.phonetic && (
                                <span className="text-[11px] text-[var(--text-secondary)]">
                                  {def.phonetic}
                                </span>
                              )}
                              <span className="rounded bg-[var(--bg-elevated)] px-1.5 py-0.5 text-[10px] text-[var(--text-secondary)]">
                                p. {def.pageNumber}
                              </span>
                            </div>
                            <button
                              type="button"
                              onClick={() => handleRemoveMeaning(def)}
                              aria-label={`Remove meaning for ${def.word}`}
                              className="shrink-0 rounded p-1 text-[var(--text-secondary)] hover:bg-[var(--danger-bg)] hover:text-[var(--danger-text)]"
                            >
                              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                            </button>
                          </div>

                          <div className="mt-2 space-y-1.5">
                            {def.meanings.map((meaning, mIdx) => (
                              <div key={`${def.id}-${meaning.partOfSpeech}-${mIdx}`}>
                                <span className="inline-block rounded bg-[var(--bg-elevated)] px-1.5 py-0.5 text-[10px] font-medium italic text-[var(--text-secondary)]">
                                  {meaning.partOfSpeech}
                                </span>
                                <ul className="mt-1 space-y-1 pl-2 text-[var(--text-primary)]">
                                  {meaning.definitions.map((item, dIdx) => (
                                    <li key={`${def.id}-${mIdx}-${dIdx}`} className="leading-relaxed">
                                      <span>{item.definition}</span>
                                      {item.example && (
                                        <p className="mt-0.5 italic text-[var(--text-secondary)]">
                                          “{item.example}”
                                        </p>
                                      )}
                                    </li>
                                  ))}
                                </ul>
                              </div>
                            ))}
                          </div>
                        </li>
                      ))}
                    </ul>
                  </section>
                ))}
              </div>
            )}
          </div>
        ) : (
        <>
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
        </>
        )}
      </div>
    </div>
  );
}
