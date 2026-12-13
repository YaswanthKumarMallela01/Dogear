import { useMemo } from 'react';
import { findMatchingSpanIndices } from '../../lib/speech';
import type { OcrWordBox } from '../../types/domain';

interface OcrTextOverlayProps {
  words: OcrWordBox[];
  searchQuery?: string;
  activeSpeechSentence?: string | null;
}

/**
 * Renders transparent selectable word spans over scanned PDF pages using cached
 * normalized OCR bounding boxes, enabling selection, copy, highlights, search, and read aloud.
 */
export function OcrTextOverlay({
  words,
  searchQuery,
  activeSpeechSentence,
}: OcrTextOverlayProps) {
  const speechMatches = useMemo(
    () =>
      activeSpeechSentence
        ? findMatchingSpanIndices(
            words.map((w) => w.text),
            activeSpeechSentence,
          )
        : new Set<number>(),
    [activeSpeechSentence, words],
  );

  if (words.length === 0) return null;

  const trimmedQuery = searchQuery?.trim().toLowerCase() ?? '';

  return (
    <div
      className="ocrTextLayer"
      aria-label="OCR text layer"
      data-opf-no-flip="true"
    >
      {words.map((word, index) => {
        const isSearchMatch =
          trimmedQuery.length >= 2 && word.text.toLowerCase().includes(trimmedQuery);
        const isSpeechMatch = speechMatches.has(index);
        return (
          <span
            key={`${index}-${word.text}`}
            data-speech-active={isSpeechMatch ? 'true' : undefined}
            style={{
              left: `${word.rect.x * 100}%`,
              top: `${word.rect.y * 100}%`,
              width: `${word.rect.width * 100}%`,
              height: `${word.rect.height * 100}%`,
              fontSize: `${Math.max(1.1, word.rect.height * 82).toFixed(2)}cqh`,
              lineHeight: 1,
              display: 'inline-flex',
              alignItems: 'center',
              backgroundColor: isSpeechMatch
                ? 'rgba(56, 189, 248, 0.34)'
                : isSearchMatch
                  ? 'rgba(250, 204, 21, 0.45)'
                  : 'transparent',
              borderRadius: isSearchMatch || isSpeechMatch ? '2px' : undefined,
            }}
          >
            {word.text}{' '}
          </span>
        );
      })}
    </div>
  );
}
