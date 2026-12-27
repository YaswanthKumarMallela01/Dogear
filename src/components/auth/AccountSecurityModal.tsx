import { lazy, Suspense, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  BookA,
  BookOpen,
  CheckCircle2,
  Download,
  Layers,
  Loader2,
  RefreshCw,
  Shield,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import type { AmygdalaUser } from '../../lib/amygdalaClient';
import { exportUserBackupJson } from '../../lib/backupExport';
import {
  clearOrphanedWordDefinitionsCache,
  deleteWordDefinition,
  fetchAllUserWordDefinitionsWithStatus,
  type WordDefinitionsSyncStatus,
} from '../../lib/dictionaryApi';
import type { BookWithProgress } from '../../lib/libraryApi';
import { downloadTextFile, formatVocabularyCsv } from '../../lib/vocabExport';
import type { WordDefinition } from '../../types/domain';

const FlashcardModal = lazy(() =>
  import('../vocab/FlashcardModal').then((m) => ({ default: m.FlashcardModal })),
);

type AccountModalTab = 'account' | 'meanings';

interface AccountSecurityModalProps {
  amygdalaUser: AmygdalaUser;
  userId?: string;
  books?: BookWithProgress[];
  onOpenBook?: (book: BookWithProgress) => void;
  onClose: () => void;
  onUpdateName: (name: string) => Promise<void>;
  onDeleteAccount: () => Promise<void>;
}

export function AccountSecurityModal({
  amygdalaUser,
  userId,
  books = [],
  onOpenBook,
  onClose,
  onUpdateName,
  onDeleteAccount,
}: AccountSecurityModalProps) {
  const [activeTab, setActiveTab] = useState<AccountModalTab>('account');
  const [name, setName] = useState(amygdalaUser.name ?? '');
  const [savingName, setSavingName] = useState(false);

  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [deletePhrase, setDeletePhrase] = useState('');
  const [deletingAccount, setDeletingAccount] = useState(false);
  const [showFlashcards, setShowFlashcards] = useState(false);
  const [exportingBackup, setExportingBackup] = useState(false);

  const [savedMeanings, setSavedMeanings] = useState<WordDefinition[]>([]);
  const [orphanedMeanings, setOrphanedMeanings] = useState<WordDefinition[]>([]);
  const [syncStatus, setSyncStatus] = useState<WordDefinitionsSyncStatus>('synced');
  const [unsyncedCount, setUnsyncedCount] = useState(0);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [syncRetryToken, setSyncRetryToken] = useState(0);
  const [loadedMeaningsKey, setLoadedMeaningsKey] = useState<string | null>(null);
  const [meaningsFilter, setMeaningsFilter] = useState('');
  const currentLoadKey = userId ? `${userId}:${syncRetryToken}` : '';
  const loadingMeanings = Boolean(userId) && loadedMeaningsKey !== currentLoadKey;

  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!userId) return;
    let active = true;
    const keyForRun = `${userId}:${syncRetryToken}`;
    fetchAllUserWordDefinitionsWithStatus(userId)
      .then((result) => {
        if (!active) return;
        setSavedMeanings(result.items);
        setOrphanedMeanings(result.orphanedItems);
        setSyncStatus(result.syncStatus);
        setUnsyncedCount(result.unsyncedCount);
        setSyncError(result.syncError ?? null);
      })
      .finally(() => {
        if (active) setLoadedMeaningsKey(keyForRun);
      });

    return () => {
      active = false;
    };
  }, [syncRetryToken, userId]);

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
    setOrphanedMeanings((prev) => prev.filter((item) => item.id !== def.id));
    void deleteWordDefinition(userId, def.bookId, def.id);
  }

  function handleClearOrphanedMeanings() {
    if (!userId || orphanedMeanings.length === 0) return;
    const orphanIds = new Set(orphanedMeanings.map((item) => item.id));
    clearOrphanedWordDefinitionsCache(userId, orphanedMeanings);
    setSavedMeanings((prev) => prev.filter((item) => !orphanIds.has(item.id)));
    setOrphanedMeanings([]);
    setSyncRetryToken((n) => n + 1);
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
            {!loadingMeanings && syncStatus === 'migration_missing' && (
              <div
                role="alert"
                className="flex flex-col gap-2 rounded-xl border border-[var(--warn-border)] bg-[var(--warn-bg)] px-3.5 py-2.5 text-xs text-[var(--warn-text)] sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="flex items-start gap-2">
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <p className="leading-relaxed">
                    Cross-device sync isn&apos;t active yet because the{' '}
                    <code className="rounded bg-black/5 px-1 py-0.5 font-mono text-[11px]">
                      word_definitions
                    </code>{' '}
                    table is missing. Apply{' '}
                    <code className="rounded bg-black/5 px-1 py-0.5 font-mono text-[11px]">
                      supabase/migrations/202612200002_word_definitions.sql
                    </code>{' '}
                    in Supabase SQL Editor, then tap Retry sync on your laptop to upload{' '}
                    {unsyncedCount > 0 ? `${unsyncedCount} saved meaning${unsyncedCount === 1 ? '' : 's'}` : 'saved meanings'}.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSyncRetryToken((n) => n + 1)}
                  className="inline-flex shrink-0 items-center justify-center gap-1 rounded-lg border border-[var(--warn-border)] bg-[var(--bg-surface)] px-2.5 py-1 text-[11px] font-medium text-[var(--warn-text)] hover:opacity-90"
                >
                  <RefreshCw className="h-3 w-3" aria-hidden="true" />
                  Retry sync
                </button>
              </div>
            )}

            {!loadingMeanings && syncStatus === 'offline_or_error' && (
              <div
                role="alert"
                className="flex flex-col gap-2 rounded-xl border border-[var(--warn-border)] bg-[var(--warn-bg)] px-3.5 py-2.5 text-xs text-[var(--warn-text)] sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="flex items-start gap-2">
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <p className="leading-relaxed">
                    {orphanedMeanings.length > 0
                      ? `${orphanedMeanings.length} locally saved meaning${orphanedMeanings.length === 1 ? '' : 's'} belong${orphanedMeanings.length === 1 ? 's' : ''} to a deleted book, so they can't sync to other devices.`
                      : unsyncedCount > 0
                        ? `${unsyncedCount} saved meaning${unsyncedCount === 1 ? '' : 's'} could not sync yet (${syncError ?? 'unable to reach cloud sync'}).`
                        : `Showing locally saved meanings only (${syncError ?? 'unable to reach cloud sync'}).`}
                  </p>
                </div>
                <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                  {orphanedMeanings.length > 0 && (
                    <button
                      type="button"
                      onClick={handleClearOrphanedMeanings}
                      className="inline-flex items-center justify-center gap-1 rounded-lg border border-[var(--danger-border)] bg-[var(--danger-bg)] px-2.5 py-1 text-[11px] font-medium text-[var(--danger-text)] hover:opacity-90"
                    >
                      <Trash2 className="h-3 w-3" aria-hidden="true" />
                      Remove deleted-book words
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setSyncRetryToken((n) => n + 1)}
                    className="inline-flex items-center justify-center gap-1 rounded-lg border border-[var(--warn-border)] bg-[var(--bg-surface)] px-2.5 py-1 text-[11px] font-medium text-[var(--warn-text)] hover:opacity-90"
                  >
                    <RefreshCw className="h-3 w-3" aria-hidden="true" />
                    Retry sync
                  </button>
                </div>
              </div>
            )}

            {savedMeanings.length > 0 && (
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                <label htmlFor="profile-meanings-filter" className="sr-only">
                  Filter saved meanings across books
                </label>
                <input
                  id="profile-meanings-filter"
                  type="search"
                  value={meaningsFilter}
                  onChange={(e) => setMeaningsFilter(e.target.value)}
                  placeholder="Filter by word, definition, or book title..."
                  className="flex-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--text-primary)] outline-none focus:border-[var(--accent-primary)]"
                />
                <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setShowFlashcards(true)}
                    className="inline-flex items-center gap-1 rounded-lg bg-[var(--accent-primary)] px-2.5 py-1.5 text-[11px] font-medium text-white hover:opacity-95"
                  >
                    <Layers className="h-3.5 w-3.5" aria-hidden="true" />
                    Review cards
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const csv = formatVocabularyCsv({ definitions: savedMeanings, books });
                      downloadTextFile('dogear-vocabulary.csv', csv, 'text/csv;charset=utf-8');
                    }}
                    className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-1.5 text-[11px] font-medium text-[var(--text-primary)] hover:opacity-90"
                  >
                    <Download className="h-3.5 w-3.5" aria-hidden="true" />
                    CSV / Anki
                  </button>
                  {!loadingMeanings && syncStatus === 'synced' && (
                    <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[var(--success-bg)] px-2.5 py-1 text-[10px] font-medium text-[var(--success-text)]">
                      <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                      Synced
                    </span>
                  )}
                </div>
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

        {/* Portable data backup */}
        {userId && (
          <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-5">
            <div>
              <p className="text-sm font-medium">Portable reading backup</p>
              <p className="text-[11px] text-[var(--text-secondary)]">
                Export books, highlights, notes, bookmarks, meanings, sessions &amp; settings as JSON.
              </p>
            </div>
            <button
              type="button"
              disabled={exportingBackup}
              onClick={() => {
                setExportingBackup(true);
                setError(null);
                void exportUserBackupJson({ userId, books })
                  .then((filename) => setNotice(`Downloaded ${filename}.`))
                  .catch((err: unknown) =>
                    setError(err instanceof Error ? err.message : 'Backup export failed.'),
                  )
                  .finally(() => setExportingBackup(false));
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3.5 py-2 text-xs font-medium text-[var(--text-primary)] hover:opacity-90 disabled:opacity-60"
            >
              {exportingBackup ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              <span>Export JSON backup</span>
            </button>
          </div>
        )}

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

      {showFlashcards && userId && (
        <Suspense fallback={null}>
          <FlashcardModal
            userId={userId}
            definitions={savedMeanings}
            books={books}
            onClose={() => setShowFlashcards(false)}
          />
        </Suspense>
      )}
    </div>
  );
}
