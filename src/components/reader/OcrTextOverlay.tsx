import type { OcrWordBox } from '../../types/domain';

interface OcrTextOverlayProps {
  words: OcrWordBox[];
  searchQuery?: string;
}

/**
 * Renders transparent selectable word spans over scanned PDF pages using cached
 * normalized OCR bounding boxes, enabling selection, copy, highlights, and search badges.
 */
export function OcrTextOverlay({ words, searchQuery }: OcrTextOverlayProps) {
  if (words.length === 0) return null;

  const trimmedQuery = searchQuery?.trim().toLowerCase() ?? '';

  return (
    <div
      className="ocrTextLayer"
      aria-label="OCR text layer"
      data-opf-no-flip="true"
    >
      {words.map((word, index) => {
        const isMatch =
          trimmedQuery.length >= 2 && word.text.toLowerCase().includes(trimmedQuery);
        return (
          <span
            key={`${index}-${word.text}`}
            style={{
              left: `${word.rect.x * 100}%`,
              top: `${word.rect.y * 100}%`,
              width: `${word.rect.width * 100}%`,
              height: `${word.rect.height * 100}%`,
              fontSize: `${Math.max(1.1, word.rect.height * 82).toFixed(2)}cqh`,
              lineHeight: 1,
              display: 'inline-flex',
              alignItems: 'center',
              backgroundColor: isMatch ? 'rgba(250, 204, 21, 0.45)' : 'transparent',
              borderRadius: isMatch ? '2px' : undefined,
            }}
          >
            {word.text}{' '}
          </span>
        );
      })}
    </div>
  );
}
