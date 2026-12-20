import type { Highlight, HighlightColor, WordDefinition } from '../../types/domain';

const COLOR_STYLES: Record<HighlightColor, string> = {
  amber: 'rgba(245, 194, 66, 0.36)',
  sage: 'rgba(116, 184, 129, 0.36)',
  sky: 'rgba(94, 169, 232, 0.36)',
  rose: 'rgba(235, 118, 142, 0.36)',
};

interface HighlightLayerProps {
  highlights: Highlight[];
  wordDefinitions?: WordDefinition[];
}

export function HighlightLayer({ highlights, wordDefinitions = [] }: HighlightLayerProps) {
  if (highlights.length === 0 && wordDefinitions.length === 0) return null;

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 z-[1] overflow-hidden"
    >
      {highlights.map((highlight) =>
        highlight.rects.map((rect, idx) => (
          <div
            key={`${highlight.id}-${idx}`}
            style={{
              left: `${rect.x * 100}%`,
              top: `${rect.y * 100}%`,
              width: `${rect.width * 100}%`,
              height: `${rect.height * 100}%`,
              backgroundColor: COLOR_STYLES[highlight.color],
            }}
            className="absolute rounded-[2px]"
          />
        )),
      )}

      {wordDefinitions.map((def) =>
        def.rects.map((rect, idx) => (
          <div
            key={`def-${def.id}-${idx}`}
            data-word-underline={def.word}
            style={{
              left: `${rect.x * 100}%`,
              top: `${rect.y * 100}%`,
              width: `${rect.width * 100}%`,
              height: `${rect.height * 100}%`,
              borderBottom: '2px dotted var(--accent-primary)',
              backgroundColor: 'color-mix(in srgb, var(--accent-primary) 10%, transparent)',
            }}
            className="absolute rounded-[1px]"
          />
        )),
      )}
    </div>
  );
}
