import { useState } from 'react';
import { BookA, Check, Copy, Loader2, StickyNote, Volume2, X } from 'lucide-react';
import type { CapturedSelection } from '../../lib/coordinates';
import type { HighlightColor, WordDefinition } from '../../types/domain';

interface SelectionPopoverProps {
  selection: CapturedSelection;
  onSaveHighlight: (color: HighlightColor, noteText?: string) => Promise<void>;
  onLookupWordDefinition?: (selection: CapturedSelection) => Promise<WordDefinition>;
  onReadFromSelection?: (pageNumber: number, selectedText: string) => void;
  onDismiss: () => void;
}

const COLORS: { id: HighlightColor; label: string; swatchClass: string }[] = [
  { id: 'amber', label: 'Amber', swatchClass: 'bg-amber-400' },
  { id: 'sage', label: 'Sage', swatchClass: 'bg-emerald-400' },
  { id: 'sky', label: 'Sky', swatchClass: 'bg-sky-400' },
  { id: 'rose', label: 'Rose', swatchClass: 'bg-rose-400' },
];

export function SelectionPopover({
  selection,
  onSaveHighlight,
  onLookupWordDefinition,
  onReadFromSelection,
  onDismiss,
}: SelectionPopoverProps) {
  const [copied, setCopied] = useState(false);
  const [selectedColor, setSelectedColor] = useState<HighlightColor>('amber');
  const [showNoteInput, setShowNoteInput] = useState(false);
  const [noteText, setNoteText] = useState('');
  const [saving, setSaving] = useState(false);

  const [lookupLoading, setLookupLoading] = useState(false);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [lookupResult, setLookupResult] = useState<WordDefinition | null>(null);

  async function handleCopy() {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(selection.selectedText);
      } else {
        const temp = document.createElement('textarea');
        temp.value = selection.selectedText;
        temp.style.position = 'fixed';
        temp.style.opacity = '0';
        document.body.appendChild(temp);
        temp.select();
        document.execCommand('copy');
        document.body.removeChild(temp);
      }
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1200);
    } catch {
      // Clipboard blocked in restricted contexts.
    }
  }

  async function handleSave(color: HighlightColor, note?: string) {
    setSaving(true);
    try {
      await onSaveHighlight(color, note);
    } finally {
      setSaving(false);
    }
  }

  async function handleFindMeaning() {
    if (!onLookupWordDefinition) return;
    setShowNoteInput(false);
    setLookupError(null);
    setLookupResult(null);
    setLookupLoading(true);
    try {
      const saved = await onLookupWordDefinition(selection);
      setLookupResult(saved);
    } catch (err: unknown) {
      setLookupError(err instanceof Error ? err.message : 'Could not find word definition.');
    } finally {
      setLookupLoading(false);
    }
  }

  const expandedPanel = showNoteInput || lookupLoading || Boolean(lookupResult) || Boolean(lookupError);
  const clampedLeft =
    typeof window !== 'undefined'
      ? Math.min(Math.max(16, selection.anchorX), Math.max(16, window.innerWidth - 336))
      : selection.anchorX;
  const clampedTop = Math.max(16, selection.anchorY - (expandedPanel ? 195 : 54));

  return (
    <div
      data-opf-no-flip="true"
      data-selection-popover="true"
      onMouseDown={(e) => {
        const target = e.target as HTMLElement | null;
        if (target?.tagName !== 'TEXTAREA') {
          e.preventDefault();
        }
      }}
      className="fixed z-50 w-max max-w-[320px] -translate-x-1/2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2 shadow-xl"
      style={{ left: `${clampedLeft}px`, top: `${clampedTop}px` }}
      role="dialog"
      aria-label="Selection actions"
    >
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => void handleCopy()}
          className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]"
          title="Copy selected text"
        >
          {copied ? (
            <>
              <Check className="h-3.5 w-3.5 text-[var(--success-text)]" aria-hidden="true" />
              <span>Copied</span>
            </>
          ) : (
            <>
              <Copy className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Copy</span>
            </>
          )}
        </button>

        {onLookupWordDefinition && (
          <button
            type="button"
            disabled={lookupLoading}
            onClick={() => void handleFindMeaning()}
            aria-label="Find meaning and definition"
            title="Find meaning & underline word"
            className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-[var(--accent-primary)] hover:bg-[var(--accent-soft)] disabled:opacity-60"
          >
            {lookupLoading ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <BookA className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span>Meaning</span>
          </button>
        )}

        <div className="h-4 w-px bg-[var(--border-subtle)]" />

        <div className="flex items-center gap-1" role="group" aria-label="Highlight colors">
          {COLORS.map((color) => (
            <button
              key={color.id}
              type="button"
              disabled={saving}
              onClick={() => {
                setSelectedColor(color.id);
                if (!showNoteInput) {
                  void handleSave(color.id);
                }
              }}
              aria-label={`Highlight ${color.label}`}
              title={`Highlight ${color.label}`}
              className={`h-5 w-5 rounded-full border transition ${color.swatchClass} ${
                selectedColor === color.id
                  ? 'border-[var(--text-primary)] ring-2 ring-[var(--accent-soft)]'
                  : 'border-black/20 hover:scale-110'
              }`}
            />
          ))}
        </div>

        <button
          type="button"
          onClick={() => {
            setLookupError(null);
            setLookupResult(null);
            setShowNoteInput((prev) => !prev);
          }}
          aria-expanded={showNoteInput}
          title="Attach a note"
          className="rounded-lg p-1 text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
        >
          <StickyNote className="h-3.5 w-3.5" aria-hidden="true" />
        </button>

        {onReadFromSelection && (
          <button
            type="button"
            onClick={() => onReadFromSelection(selection.pageNumber, selection.selectedText)}
            title="Read aloud from selection"
            aria-label="Read aloud from selection"
            className="rounded-lg p-1 text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
          >
            <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        )}

        <button
          type="button"
          onClick={onDismiss}
          aria-label="Close selection actions"
          className="rounded-lg p-1 text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)]"
        >
          <X className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>

      {lookupError && (
        <div
          role="alert"
          className="mt-2 rounded-lg border border-[var(--danger-border)] bg-[var(--danger-bg)] px-2.5 py-1.5 text-xs text-[var(--danger-text)]"
        >
          {lookupError}
        </div>
      )}

      {lookupResult && (
        <div className="mt-2 max-h-40 space-y-1.5 overflow-y-auto border-t border-[var(--border-subtle)] pt-2 text-xs">
          <div className="flex items-center justify-between gap-2">
            <div>
              <span className="font-semibold capitalize">{lookupResult.word}</span>
              {lookupResult.phonetic && (
                <span className="ml-1.5 text-[11px] text-[var(--text-secondary)]">
                  {lookupResult.phonetic}
                </span>
              )}
            </div>
            <span className="rounded-full bg-[var(--success-bg)] px-2 py-0.5 text-[10px] font-medium text-[var(--success-text)]">
              Underlined
            </span>
          </div>
          {lookupResult.meanings.slice(0, 2).map((meaning, idx) => (
            <div key={`${meaning.partOfSpeech}-${idx}`} className="space-y-0.5">
              <span className="text-[10px] font-semibold uppercase tracking-wide text-[var(--accent-primary)]">
                {meaning.partOfSpeech}
              </span>
              <p className="leading-snug text-[var(--text-primary)]">
                {meaning.definitions[0]?.definition}
              </p>
              {meaning.definitions[0]?.example && (
                <p className="text-[11px] italic text-[var(--text-secondary)]">
                  “{meaning.definitions[0].example}”
                </p>
              )}
            </div>
          ))}
          <p className="text-[10px] text-[var(--text-secondary)]">
            Hover over the underlined word anytime to view this definition.
          </p>
        </div>
      )}

      {showNoteInput && (
        <div className="mt-2 space-y-2 border-t border-[var(--border-subtle)] pt-2">
          <textarea
            rows={2}
            value={noteText}
            onChange={(e) => setNoteText(e.target.value)}
            placeholder="Write a note for this highlight..."
            className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-xs outline-none focus:border-[var(--accent-primary)]"
          />
          <div className="flex justify-end gap-1.5">
            <button
              type="button"
              onClick={() => setShowNoteInput(false)}
              className="rounded-md px-2 py-1 text-xs text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)]"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSave(selectedColor, noteText)}
              className="rounded-md bg-[var(--accent-primary)] px-2.5 py-1 text-xs font-medium text-white disabled:opacity-60"
            >
              {saving ? 'Saving...' : 'Save highlight'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
