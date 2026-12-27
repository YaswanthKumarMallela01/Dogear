import { useState, type FormEvent } from 'react';
import { Loader2, Plus, X } from 'lucide-react';
import { normalizeCollectionName, saveBookCollections } from '../../lib/collections';
import type { Book } from '../../types/domain';
import { updateBookMetadata, type BookWithProgress } from '../../lib/libraryApi';

interface EditBookModalProps {
  userId: string;
  book: BookWithProgress;
  existingCollections?: string[];
  allCollections?: string[];
  onClose: () => void;
  onSaved: (updated: Book, collections: string[]) => void;
}

export function EditBookModal({
  userId,
  book,
  existingCollections = [],
  allCollections = [],
  onClose,
  onSaved,
}: EditBookModalProps) {
  const [title, setTitle] = useState(book.title);
  const [author, setAuthor] = useState(book.author);
  const [collections, setCollections] = useState<string[]>(existingCollections);
  const [newCollection, setNewCollection] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function addCollectionTag(raw: string) {
    const cleaned = normalizeCollectionName(raw);
    if (!cleaned) return;
    setCollections((prev) =>
      prev.some((t) => t.toLowerCase() === cleaned.toLowerCase()) ? prev : [...prev, cleaned],
    );
    setNewCollection('');
  }

  function toggleCollectionTag(tag: string) {
    setCollections((prev) =>
      prev.some((t) => t.toLowerCase() === tag.toLowerCase())
        ? prev.filter((t) => t.toLowerCase() !== tag.toLowerCase())
        : [...prev, tag],
    );
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    if (!title.trim()) {
      setError('Book title cannot be empty.');
      return;
    }

    setSaving(true);
    try {
      const updated = await updateBookMetadata({
        userId,
        bookId: book.id,
        title,
        author,
      });
      const pendingTag = normalizeCollectionName(newCollection);
      const finalTags =
        pendingTag && !collections.some((t) => t.toLowerCase() === pendingTag.toLowerCase())
          ? [...collections, pendingTag]
          : collections;
      const savedTags = await saveBookCollections({
        userId,
        bookId: book.id,
        collections: finalTags,
      });
      onSaved(updated, savedTags);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to save changes.');
    } finally {
      setSaving(false);
    }
  }

  const suggestionPool = allCollections.filter(
    (tag) => !collections.some((c) => c.toLowerCase() === tag.toLowerCase()),
  );

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="edit-book-title"
    >
      <div className="w-full max-w-md rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 shadow-xl">
        <div className="flex items-center justify-between">
          <h2 id="edit-book-title" className="text-lg font-semibold">
            Edit book details
          </h2>
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            aria-label="Close edit dialog"
            className="rounded-lg p-1.5 text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] disabled:opacity-50"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          <div>
            <label htmlFor="edit-book-title-input" className="block text-sm font-medium">
              Title
            </label>
            <input
              id="edit-book-title-input"
              type="text"
              required
              disabled={saving}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="mt-1 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-sm outline-none focus:border-[var(--accent-primary)]"
            />
          </div>

          <div>
            <label htmlFor="edit-book-author-input" className="block text-sm font-medium">
              Author
            </label>
            <input
              id="edit-book-author-input"
              type="text"
              disabled={saving}
              value={author}
              onChange={(e) => setAuthor(e.target.value)}
              placeholder="Optional"
              className="mt-1 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-sm outline-none focus:border-[var(--accent-primary)]"
            />
          </div>

          <div>
            <label htmlFor="edit-book-collection-input" className="block text-sm font-medium">
              Collections / shelves
            </label>
            <div className="mt-1.5 flex gap-2">
              <input
                id="edit-book-collection-input"
                type="text"
                disabled={saving}
                value={newCollection}
                onChange={(e) => setNewCollection(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    addCollectionTag(newCollection);
                  }
                }}
                placeholder="e.g. Sci-Fi, Favorites"
                className="flex-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-1.5 text-xs outline-none focus:border-[var(--accent-primary)]"
              />
              <button
                type="button"
                disabled={saving || !newCollection.trim()}
                onClick={() => addCollectionTag(newCollection)}
                className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-1.5 text-xs font-medium disabled:opacity-50"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                Add
              </button>
            </div>

            {collections.length > 0 && (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {collections.map((tag) => (
                  <span
                    key={tag}
                    className="inline-flex items-center gap-1 rounded-full bg-[var(--accent-soft)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--accent-primary)]"
                  >
                    {tag}
                    <button
                      type="button"
                      onClick={() => toggleCollectionTag(tag)}
                      aria-label={`Remove collection ${tag}`}
                      className="rounded-full p-0.5 hover:bg-black/10"
                    >
                      <X className="h-2.5 w-2.5" aria-hidden="true" />
                    </button>
                  </span>
                ))}
              </div>
            )}

            {suggestionPool.length > 0 && (
              <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px]">
                <span className="text-[var(--text-secondary)]">Existing:</span>
                {suggestionPool.slice(0, 8).map((tag) => (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => addCollectionTag(tag)}
                    className="rounded-full border border-[var(--border-subtle)] px-2 py-0.5 text-[var(--text-secondary)] hover:border-[var(--accent-primary)] hover:text-[var(--accent-primary)]"
                  >
                    + {tag}
                  </button>
                ))}
              </div>
            )}
          </div>

          {error && (
            <div
              role="alert"
              className="rounded-lg border border-[var(--danger-border)] bg-[var(--danger-bg)] px-3 py-2 text-sm text-[var(--danger-text)]"
            >
              {error}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              disabled={saving}
              className="rounded-lg border border-[var(--border-subtle)] px-4 py-2 text-sm font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 rounded-lg bg-[var(--accent-primary)] px-4 py-2 text-sm font-medium text-white transition hover:opacity-95 disabled:opacity-60"
            >
              {saving && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
              <span>{saving ? 'Saving...' : 'Save'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
