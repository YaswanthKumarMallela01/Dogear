import { Bookmark as BookmarkIcon, ListTree, Trash2, X } from 'lucide-react';
import type { OutlineNode } from '../../lib/pdfEngine';
import type { Bookmark } from '../../types/domain';

export type ReaderSidebarTab = 'toc' | 'bookmarks';

interface ReaderSidebarProps {
  open: boolean;
  activeTab: ReaderSidebarTab;
  outline: OutlineNode[];
  bookmarks: Bookmark[];
  currentPage: number;
  onTabChange: (tab: ReaderSidebarTab) => void;
  onClose: () => void;
  onJumpToPage: (page: number) => void;
  onDeleteBookmark: (bookmarkId: string) => void;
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
  currentPage,
  onTabChange,
  onClose,
  onJumpToPage,
  onDeleteBookmark,
}: ReaderSidebarProps) {
  if (!open) return null;

  return (
    <aside
      aria-label="Reader navigation panel"
      className="fixed inset-y-0 right-0 z-40 flex w-80 max-w-full flex-col border-l border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-xl"
    >
      <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-4 py-3">
        <div className="flex items-center gap-1 rounded-lg bg-[var(--bg-elevated)] p-0.5 text-xs font-medium">
          <button
            type="button"
            onClick={() => onTabChange('toc')}
            className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 transition ${
              activeTab === 'toc'
                ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs'
                : 'text-[var(--text-secondary)]'
            }`}
          >
            <ListTree className="h-3.5 w-3.5" aria-hidden="true" />
            Contents
          </button>
          <button
            type="button"
            onClick={() => onTabChange('bookmarks')}
            className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 transition ${
              activeTab === 'bookmarks'
                ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs'
                : 'text-[var(--text-secondary)]'
            }`}
          >
            <BookmarkIcon className="h-3.5 w-3.5" aria-hidden="true" />
            Bookmarks ({bookmarks.length})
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
        {activeTab === 'toc' ? (
          outline.length === 0 ? (
            <p className="p-3 text-xs leading-relaxed text-[var(--text-secondary)]">
              This PDF does not include an embedded table of contents outline.
            </p>
          ) : (
            <OutlineList nodes={outline} onJumpToPage={onJumpToPage} />
          )
        ) : bookmarks.length === 0 ? (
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
                  className="rounded p-1 text-[var(--text-secondary)] hover:bg-red-50 hover:text-red-700"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </aside>
  );
}
