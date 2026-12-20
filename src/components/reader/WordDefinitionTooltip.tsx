import { BookA, Trash2 } from 'lucide-react';
import type { WordDefinition } from '../../types/domain';

interface WordDefinitionTooltipProps {
  definition: WordDefinition;
  anchorX: number;
  anchorY: number;
  onMouseEnter: () => void;
  onMouseLeave: () => void;
  onRemove: (definitionId: string) => void;
}

export function WordDefinitionTooltip({
  definition,
  anchorX,
  anchorY,
  onMouseEnter,
  onMouseLeave,
  onRemove,
}: WordDefinitionTooltipProps) {
  const clampedLeft =
    typeof window !== 'undefined'
      ? Math.min(Math.max(16, anchorX), Math.max(16, window.innerWidth - 336))
      : anchorX;
  const openBelow = typeof window !== 'undefined' && anchorY < 220;
  const top = openBelow ? anchorY + 18 : Math.max(16, anchorY - 12);

  return (
    <div
      data-opf-no-flip="true"
      data-word-tooltip="true"
      data-selection-popover="true"
      role="tooltip"
      aria-label={`Definition of ${definition.word}`}
      onMouseEnter={onMouseEnter}
      onMouseLeave={onMouseLeave}
      style={{
        left: `${clampedLeft}px`,
        top: `${top}px`,
        transform: openBelow ? 'translateX(-50%)' : 'translate(-50%, -100%)',
      }}
      className="fixed z-50 w-[300px] max-w-[calc(100vw-2rem)] rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3.5 text-[var(--text-primary)] shadow-xl"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <BookA className="h-3.5 w-3.5 shrink-0 text-[var(--accent-primary)]" aria-hidden="true" />
            <span className="truncate text-sm font-semibold capitalize">{definition.word}</span>
          </div>
          {definition.phonetic && (
            <p className="mt-0.5 text-[11px] font-medium text-[var(--text-secondary)]">
              {definition.phonetic}
            </p>
          )}
        </div>
        <button
          type="button"
          onClick={() => onRemove(definition.id)}
          title="Remove underline"
          aria-label={`Remove definition underline for ${definition.word}`}
          className="shrink-0 rounded-lg p-1 text-[var(--text-secondary)] transition hover:bg-[var(--danger-bg)] hover:text-[var(--danger-text)]"
        >
          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>

      <div className="mt-2.5 max-h-48 space-y-2 overflow-y-auto pr-1 text-xs">
        {definition.meanings.map((meaning, mIdx) => (
          <div key={`${meaning.partOfSpeech}-${mIdx}`} className="space-y-1">
            <span className="inline-block rounded-md bg-[var(--accent-soft)] px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-[var(--accent-primary)]">
              {meaning.partOfSpeech}
            </span>
            <ul className="space-y-1 pl-0.5 text-[var(--text-primary)]">
              {meaning.definitions.map((item, dIdx) => (
                <li key={dIdx} className="leading-snug">
                  <span>{item.definition}</span>
                  {item.example && (
                    <p className="mt-0.5 text-[11px] italic text-[var(--text-secondary)]">
                      “{item.example}”
                    </p>
                  )}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </div>
  );
}
