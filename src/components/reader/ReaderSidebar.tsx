import { useMemo, useState } from 'react';
import {
  BookA,
  Bookmark as BookmarkIcon,
  Download,
  Highlighter,
  ImageDown,
  ListTree,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import type { BookSearchResult } from '../../lib/bookSearch';
import type { OutlineNode } from '../../lib/pdfEngine';
import type { Bookmark, Highlight, HighlightColor, Note, WordDefinition } from '../../types/domain';

export type ReaderSidebarTab = 'toc' | 'bookmarks' | 'annotations' | 'meanings' | 'search';

const COLOR_BADGES: Record<HighlightColor, string> = {
  amber: 'bg-amber-400',
  sage: 'bg-emerald-400',
  sky: 'bg-sky-400',
  rose: 'bg-rose-400',
};

interface ReaderSidebarProps {
  open: boolean;
  activeTab: ReaderSidebarTab;
  outline: OutlineNode[];
  bookmarks: Bookmark[];
  highlights: Highlight[];
  notes: Note[];
  wordDefinitions?: WordDefinition[];
  currentPage: number;
  searchQuery: string;
  searchResult: BookSearchResult | null;
  indexingSearch: boolean;
  ocrStatusText: string | null;
  onSearchQueryChange: (query: string) => void;
  onTabChange: (tab: ReaderSidebarTab) => void;
  onClose: () => void;
  onJumpToPage: (page: number) => void;
  onDeleteBookmark: (bookmarkId: string) => void;
  onDeleteWordDefinition?: (definitionId: string) => void;
  onUpdateHighlightColor: (highlightId: string, color: HighlightColor) => Promise<void>;
  onDeleteHighlight: (highlightId: string) => Promise<void>;
  onCreateNote: (highlightId: string | null, pageNumber: number, content: string) => Promise<void>;
  onUpdateNote: (noteId: string, content: string) => Promise<void>;
  onDeleteNote: (noteId: string) => Promise<void>;
  onExportMarkdown: () => void;
  onExportQuoteCard?: (highlight: Highlight) => void;
}

function OutlineList({
  nodes,
  depth = 0,
  onJumpToPage,
}: {
  nodes: OutlineNode[];
  depth?: number;
  onJumpToPage: (page: number) => void;
}) {
  return (
    <ul className="space-y-1">
      {nodes.map((node, index) => (
        <li key={`${depth}-${index}-${node.title}`}>
          <button
            type="button"
            disabled={node.pageNumber === null}
            onClick={() => {
              if (node.pageNumber !== null) onJumpToPage(node.pageNumber);
            }}
            style={{ paddingLeft: `${depth * 14 + 8}px` }}
            className="flex w-full items-center justify-between gap-2 rounded-lg py-1.5 pr-2 text-left text-xs text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] disabled:opacity-50"
          >
            <span className="line-clamp-2">{node.title}</span>
            {node.pageNumber !== null && (
              <span className="shrink-0 text-[11px] text-[var(--text-secondary)]">
                {node.pageNumber}
              </span>
            )}
          </button>
          {node.children.length > 0 && (
            <OutlineList nodes={node.children} depth={depth + 1} onJumpToPage={onJumpToPage} />
          )}
        </li>
      ))}
    </ul>
  );
}

export function ReaderSidebar({
  open,
  activeTab,
  outline,
  bookmarks,
  highlights,
  notes,
  wordDefinitions = [],
  currentPage,
  searchQuery,
  searchResult,
  indexingSearch,
  ocrStatusText,
  onSearchQueryChange,
  onTabChange,
  onClose,
  onJumpToPage,
  onDeleteBookmark,
  onDeleteWordDefinition,
  onUpdateHighlightColor,
  onDeleteHighlight,
  onCreateNote,
  onUpdateNote,
  onDeleteNote,
  onExportMarkdown,
  onExportQuoteCard,
}: ReaderSidebarProps) {
  const [newPageNote, setNewPageNote] = useState('');
  const [attachingHighlightId, setAttachingHighlightId] = useState<string | null>(null);
  const [attachText, setAttachText] = useState('');
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [editingNoteText, setEditingNoteText] = useState('');
  const [meaningFilter, setMeaningFilter] = useState('');

  const filteredDefinitions = useMemo(() => {
    const sorted = [...wordDefinitions].sort(
      (a, b) => a.pageNumber - b.pageNumber || a.word.localeCompare(b.word),
    );
    const q = meaningFilter.trim().toLowerCase();
    if (!q) return sorted;
    return sorted.filter(
      (def) =>
        def.word.toLowerCase().includes(q) ||
        def.meanings.some(
          (m) =>
            m.partOfSpeech.toLowerCase().includes(q) ||
            m.definitions.some((d) => d.definition.toLowerCase().includes(q)),
        ),
    );
  }, [meaningFilter, wordDefinitions]);

  if (!open) return null;

  const notesByHighlightId = new Map<string, Note[]>();
  const standaloneNotes: Note[] = [];
  for (const note of notes) {
    if (note.highlightId) {
      const arr = notesByHighlightId.get(note.highlightId) ?? [];
      arr.push(note);
      notesByHighlightId.set(note.highlightId, arr);
    } else {
      standaloneNotes.push(note);
    }
  }

  return (
    <aside
      aria-label="Reader navigation panel"
      className="fixed inset-y-0 right-0 z-40 flex w-[416px] max-w-full flex-col border-l border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-xl"
    >
      <div className="flex items-center justify-between gap-2 border-b border-[var(--border-subtle)] px-3 py-2.5">
        <div className="flex min-w-0 flex-1 items-center gap-0.5 rounded-lg bg-[var(--bg-elevated)] p-0.5 text-[11px] font-medium">
          <button
            type="button"
            title="Table of contents"
            aria-label="Table of contents"
            onClick={() => onTabChange('toc')}
            className={`inline-flex flex-1 items-center justify-center gap-1 rounded-md px-1.5 py-1 transition ${
              activeTab === 'toc'
                ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs'
                : 'text-[var(--text-secondary)]'
            }`}
          >
            <ListTree className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>TOC</span>
          </button>
          <button
            type="button"
            title={`Bookmarks (${bookmarks.length})`}
            aria-label={`Bookmarks (${bookmarks.length})`}
            onClick={() => onTabChange('bookmarks')}
            className={`inline-flex flex-1 items-center justify-center gap-1 rounded-md px-1.5 py-1 transition ${
              activeTab === 'bookmarks'
                ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs'
                : 'text-[var(--text-secondary)]'
            }`}
          >
            <BookmarkIcon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Marks</span>
          </button>
          <button
            type="button"
            title={`Highlights and notes (${highlights.length + notes.length})`}
            aria-label={`Highlights and notes (${highlights.length + notes.length})`}
            onClick={() => onTabChange('annotations')}
            className={`inline-flex flex-1 items-center justify-center gap-1 rounded-md px-1.5 py-1 transition ${
              activeTab === 'annotations'
                ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs'
                : 'text-[var(--text-secondary)]'
            }`}
          >
            <Highlighter className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Notes</span>
          </button>
          <button
            type="button"
            title={`Saved meanings (${wordDefinitions.length})`}
            aria-label={`Saved meanings (${wordDefinitions.length})`}
            onClick={() => onTabChange('meanings')}
            className={`inline-flex flex-1 items-center justify-center gap-1 rounded-md px-1.5 py-1 transition ${
              activeTab === 'meanings'
                ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs'
                : 'text-[var(--text-secondary)]'
            }`}
          >
            <BookA className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Meanings</span>
          </button>
          <button
            type="button"
            title="Search inside book"
            aria-label="Search inside book"
            onClick={() => onTabChange('search')}
            className={`inline-flex flex-1 items-center justify-center gap-1 rounded-md px-1.5 py-1 transition ${
              activeTab === 'search'
                ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs'
                : 'text-[var(--text-secondary)]'
            }`}
          >
            <Search className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Search</span>
          </button>
        </div>

        <button
          type="button"
          onClick={onClose}
          aria-label="Close panel"
          className="rounded-lg p-1 text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)]"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-3">
        {activeTab === 'toc' &&
          (outline.length === 0 ? (
            <p className="p-3 text-xs leading-relaxed text-[var(--text-secondary)]">
              This PDF does not include an embedded table of contents outline.
            </p>
          ) : (
            <OutlineList nodes={outline} onJumpToPage={onJumpToPage} />
          ))}

        {activeTab === 'bookmarks' &&
          (bookmarks.length === 0 ? (
            <p className="p-3 text-xs leading-relaxed text-[var(--text-secondary)]">
              No bookmarks yet. Click the bookmark button in the top toolbar to mark a page.
            </p>
          ) : (
            <ul className="space-y-1.5">
              {bookmarks.map((bm) => (
                <li
                  key={bm.id}
                  className={`flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs ${
                    bm.pageNumber === currentPage
                      ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)]'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => onJumpToPage(bm.pageNumber)}
                    className="flex-1 text-left"
                  >
                    <p className="font-medium text-[var(--text-primary)]">{bm.label}</p>
                    <p className="text-[11px] text-[var(--text-secondary)]">Page {bm.pageNumber}</p>
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteBookmark(bm.id)}
                    aria-label={`Remove bookmark on page ${bm.pageNumber}`}
                    className="rounded p-1 text-[var(--text-secondary)] hover:bg-[var(--danger-bg)] hover:text-[var(--danger-text)]"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          ))}

        {activeTab === 'annotations' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-[var(--text-secondary)]">
                Highlights &amp; notes
              </span>
              <button
                type="button"
                onClick={onExportMarkdown}
                className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] px-2.5 py-1 text-xs font-medium hover:bg-[var(--bg-elevated)]"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                Export Markdown
              </button>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!newPageNote.trim()) return;
                const text = newPageNote.trim();
                setNewPageNote('');
                void onCreateNote(null, currentPage, text);
              }}
              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-2.5"
            >
              <label htmlFor="new-page-note" className="block text-[11px] font-medium">
                Add note on page {currentPage}
              </label>
              <textarea
                id="new-page-note"
                rows={2}
                value={newPageNote}
                onChange={(e) => setNewPageNote(e.target.value)}
                placeholder="Jot down a thought..."
                className="mt-1.5 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs outline-none focus:border-[var(--accent-primary)]"
              />
              <div className="mt-2 flex justify-end">
                <button
                  type="submit"
                  disabled={!newPageNote.trim()}
                  className="inline-flex items-center gap-1 rounded-lg bg-[var(--accent-primary)] px-2.5 py-1 text-xs font-medium text-white disabled:opacity-50"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  Save note
                </button>
              </div>
            </form>

            {highlights.length === 0 && standaloneNotes.length === 0 ? (
              <p className="p-2 text-xs leading-relaxed text-[var(--text-secondary)]">
                Select text on any page to highlight, copy, or attach a note.
              </p>
            ) : (
              <div className="space-y-3">
                {highlights.map((hl) => {
                  const attached = notesByHighlightId.get(hl.id) ?? [];
                  return (
                    <div
                      key={hl.id}
                      className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3 text-xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => onJumpToPage(hl.pageNumber)}
                          className="inline-flex items-center gap-1.5 font-medium text-[var(--accent-primary)] hover:underline"
                        >
                          <span className={`h-2.5 w-2.5 rounded-full ${COLOR_BADGES[hl.color]}`} />
                          Page {hl.pageNumber}
                        </button>

                        <div className="flex items-center gap-1">
                          {(Object.keys(COLOR_BADGES) as HighlightColor[]).map((c) => (
                            <button
                              key={c}
                              type="button"
                              aria-label={`Change highlight color to ${c}`}
                              onClick={() => void onUpdateHighlightColor(hl.id, c)}
                              className={`h-3.5 w-3.5 rounded-full ${COLOR_BADGES[c]} ${
                                hl.color === c ? 'ring-1 ring-[var(--text-primary)]' : 'opacity-65'
                              }`}
                            />
                          ))}
                          {onExportQuoteCard && (
                            <button
                              type="button"
                              onClick={() => onExportQuoteCard(hl)}
                              aria-label="Download quote card PNG"
                              title="Save shareable quote card image"
                              className="ml-1 rounded p-1 text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--accent-primary)]"
                            >
                              <ImageDown className="h-3.5 w-3.5" aria-hidden="true" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              setAttachingHighlightId(hl.id);
                              setAttachText('');
                            }}
                            aria-label="Attach note to highlight"
                            className="rounded p-1 text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)]"
                          >
                            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void onDeleteHighlight(hl.id)}
                            aria-label="Delete highlight"
                            className="rounded p-1 text-[var(--text-secondary)] hover:bg-[var(--danger-bg)] hover:text-[var(--danger-text)]"
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => onJumpToPage(hl.pageNumber)}
                        className="mt-2 block w-full border-l-2 border-[var(--accent-primary)] pl-2.5 text-left italic text-[var(--text-primary)]"
                      >
                        “{hl.selectedText}”
                      </button>

                      {attached.map((note) => (
                        <div
                          key={note.id}
                          className="mt-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2"
                        >
                          {editingNoteId === note.id ? (
                            <div className="space-y-1.5">
                              <textarea
                                rows={2}
                                value={editingNoteText}
                                onChange={(e) => setEditingNoteText(e.target.value)}
                                className="w-full rounded border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2 py-1 text-xs outline-none"
                              />
                              <div className="flex justify-end gap-1">
                                <button
                                  type="button"
                                  onClick={() => setEditingNoteId(null)}
                                  className="px-2 py-0.5 text-[11px] text-[var(--text-secondary)]"
                                >
                                  Cancel
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (!editingNoteText.trim()) return;
                                    const next = editingNoteText.trim();
                                    setEditingNoteId(null);
                                    void onUpdateNote(note.id, next);
                                  }}
                                  className="rounded bg-[var(--accent-primary)] px-2 py-0.5 text-[11px] text-white"
                                >
                                  Save
                                </button>
                              </div>
                            </div>
                          ) : (
                            <div className="flex items-start justify-between gap-2">
                              <p className="text-[var(--text-primary)]">{note.content}</p>
                              <div className="flex shrink-0 items-center gap-0.5">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingNoteId(note.id);
                                    setEditingNoteText(note.content);
                                  }}
                                  aria-label="Edit note"
                                  className="rounded p-1 text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)]"
                                >
                                  <Pencil className="h-3 w-3" aria-hidden="true" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void onDeleteNote(note.id)}
                                  aria-label="Delete note"
                                  className="rounded p-1 text-[var(--text-secondary)] hover:bg-[var(--danger-bg)] hover:text-[var(--danger-text)]"
                                >
                                  <Trash2 className="h-3 w-3" aria-hidden="true" />
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      ))}

                      {attachingHighlightId === hl.id && (
                        <div className="mt-2 space-y-1.5">
                          <textarea
                            rows={2}
                            value={attachText}
                            onChange={(e) => setAttachText(e.target.value)}
                            placeholder="Attach a note..."
                            className="w-full rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-1 text-xs outline-none"
                          />
                          <div className="flex justify-end gap-1">
                            <button
                              type="button"
                              onClick={() => setAttachingHighlightId(null)}
                              className="px-2 py-0.5 text-[11px] text-[var(--text-secondary)]"
                            >
                              Cancel
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                if (!attachText.trim()) return;
                                const content = attachText.trim();
                                setAttachingHighlightId(null);
                                setAttachText('');
                                void onCreateNote(hl.id, hl.pageNumber, content);
                              }}
                              className="rounded bg-[var(--accent-primary)] px-2 py-0.5 text-[11px] text-white"
                            >
                              Add note
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}

                {standaloneNotes.map((note) => (
                  <div
                    key={note.id}
                    className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3 text-xs"
                  >
                    <div className="flex items-center justify-between">
                      <button
                        type="button"
                        onClick={() => onJumpToPage(note.pageNumber)}
                        className="font-medium text-[var(--accent-primary)] hover:underline"
                      >
                        Note · Page {note.pageNumber}
                      </button>
                      <div className="flex items-center gap-0.5">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingNoteId(note.id);
                            setEditingNoteText(note.content);
                          }}
                          aria-label="Edit note"
                          className="rounded p-1 text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)]"
                        >
                          <Pencil className="h-3 w-3" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void onDeleteNote(note.id)}
                          aria-label="Delete note"
                          className="rounded p-1 text-[var(--text-secondary)] hover:bg-[var(--danger-bg)] hover:text-[var(--danger-text)]"
                        >
                          <Trash2 className="h-3 w-3" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                    {editingNoteId === note.id ? (
                      <div className="mt-2 space-y-1.5">
                        <textarea
                          rows={2}
                          value={editingNoteText}
                          onChange={(e) => setEditingNoteText(e.target.value)}
                          className="w-full rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-1 text-xs outline-none"
                        />
                        <div className="flex justify-end gap-1">
                          <button
                            type="button"
                            onClick={() => setEditingNoteId(null)}
                            className="px-2 py-0.5 text-[11px] text-[var(--text-secondary)]"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              if (!editingNoteText.trim()) return;
                              const next = editingNoteText.trim();
                              setEditingNoteId(null);
                              void onUpdateNote(note.id, next);
                            }}
                            className="rounded bg-[var(--accent-primary)] px-2 py-0.5 text-[11px] text-white"
                          >
                            Save
                          </button>
                        </div>
                      </div>
                    ) : (
                      <p className="mt-1.5 text-[var(--text-primary)]">{note.content}</p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {activeTab === 'meanings' && (
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-[var(--text-secondary)]">
                Saved meanings ({wordDefinitions.length})
              </span>
            </div>

            {wordDefinitions.length > 0 && (
              <div>
                <label htmlFor="meanings-filter-input" className="sr-only">
                  Filter saved meanings
                </label>
                <input
                  id="meanings-filter-input"
                  type="search"
                  value={meaningFilter}
                  onChange={(e) => setMeaningFilter(e.target.value)}
                  placeholder="Filter words or definitions..."
                  className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-1.5 text-xs outline-none focus:border-[var(--accent-primary)]"
                />
              </div>
            )}

            {wordDefinitions.length === 0 ? (
              <p className="p-2 text-xs leading-relaxed text-[var(--text-secondary)]">
                No word meanings saved in this book yet. Select a word on any page and choose
                Meaning to underline and save its definition here.
              </p>
            ) : filteredDefinitions.length === 0 ? (
              <p className="p-2 text-xs text-[var(--text-secondary)]">
                No saved words match “{meaningFilter.trim()}”.
              </p>
            ) : (
              <ul className="space-y-2.5">
                {filteredDefinitions.map((def) => (
                  <li
                    key={def.id}
                    className={`rounded-xl border p-3 text-xs ${
                      def.pageNumber === currentPage
                        ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)]/50'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-baseline gap-1.5">
                          <span className="text-sm font-semibold capitalize text-[var(--text-primary)]">
                            {def.word}
                          </span>
                          {def.phonetic && (
                            <span className="text-[11px] text-[var(--text-secondary)]">
                              {def.phonetic}
                            </span>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => onJumpToPage(def.pageNumber)}
                          className="mt-0.5 text-[11px] font-medium text-[var(--accent-primary)] hover:underline"
                        >
                          Jump to page {def.pageNumber}
                        </button>
                      </div>

                      {onDeleteWordDefinition && (
                        <button
                          type="button"
                          onClick={() => onDeleteWordDefinition(def.id)}
                          aria-label={`Remove meaning for ${def.word}`}
                          className="shrink-0 rounded p-1 text-[var(--text-secondary)] hover:bg-[var(--danger-bg)] hover:text-[var(--danger-text)]"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      )}
                    </div>

                    <div className="mt-2 space-y-2">
                      {def.meanings.map((meaning, mIdx) => (
                        <div key={`${def.id}-${meaning.partOfSpeech}-${mIdx}`} className="space-y-1">
                          <span className="inline-block rounded bg-[var(--bg-elevated)] px-1.5 py-0.5 text-[10px] font-medium italic text-[var(--text-secondary)]">
                            {meaning.partOfSpeech}
                          </span>
                          <ul className="space-y-1 pl-2 text-[var(--text-primary)]">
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
            )}
          </div>
        )}

        {activeTab === 'search' && (
          <div className="space-y-3">
            <div>
              <label htmlFor="book-search-input" className="sr-only">
                Search inside book
              </label>
              <input
                id="book-search-input"
                type="search"
                value={searchQuery}
                onChange={(e) => onSearchQueryChange(e.target.value)}
                placeholder="Search words in this book..."
                className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-xs outline-none focus:border-[var(--accent-primary)]"
              />
            </div>

            {ocrStatusText && (
              <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-[11px] text-[var(--text-secondary)]">
                {ocrStatusText}
              </div>
            )}

            {indexingSearch && (
              <p className="text-[11px] text-[var(--text-secondary)]">
                Indexing book pages for search...
              </p>
            )}

            {searchQuery.trim().length > 0 && searchResult && (
              <div className="space-y-2">
                <p className="text-[11px] text-[var(--text-secondary)]">
                  Searched {searchResult.searchedPages} of {searchResult.totalPages} pages ·{' '}
                  {searchResult.matches.length} page
                  {searchResult.matches.length === 1 ? '' : 's'} matched.
                </p>

                {searchResult.unprocessedScannedPages > 0 && (
                  <div
                    role="status"
                    className="rounded-lg border border-[var(--warn-border)] bg-[var(--warn-bg)] px-3 py-2 text-[11px] text-[var(--warn-text)]"
                  >
                    {searchResult.unprocessedScannedPages} scanned page
                    {searchResult.unprocessedScannedPages === 1 ? ' has' : 's have'} not been
                    OCR-processed yet. Turn to those pages to run OCR and include them in search.
                  </div>
                )}

                {searchResult.matches.length === 0 ? (
                  <p className="py-4 text-xs text-[var(--text-secondary)]">
                    No matches found in processed pages.
                  </p>
                ) : (
                  <ul className="space-y-1.5">
                    {searchResult.matches.map((match) => (
                      <li key={match.pageNumber}>
                        <button
                          type="button"
                          onClick={() => onJumpToPage(match.pageNumber)}
                          className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-2.5 text-left text-xs hover:border-[var(--accent-primary)]"
                        >
                          <div className="flex items-center justify-between font-medium text-[var(--accent-primary)]">
                            <span>Page {match.pageNumber}</span>
                            <span className="text-[11px] text-[var(--text-secondary)]">
                              {match.matchCount} match{match.matchCount === 1 ? '' : 'es'}
                            </span>
                          </div>
                          <p className="mt-1 line-clamp-2 text-[var(--text-primary)]">
                            {match.snippet}
                          </p>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </aside>
  );
}
