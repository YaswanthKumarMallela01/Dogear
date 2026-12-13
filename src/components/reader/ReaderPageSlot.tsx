import { useEffect, useRef, useState } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { renderPdfPageToImageAndText } from '../../lib/pdfEngine';
import type { Highlight, OcrWordBox } from '../../types/domain';
import { HighlightLayer } from './HighlightLayer';
import { OcrTextOverlay } from './OcrTextOverlay';

interface ReaderPageSlotProps {
  pdfDoc: PDFDocumentProxy;
  pageNumber: number;
  isActive: boolean;
  targetWidth: number;
  highlights?: Highlight[];
  ocrWords?: OcrWordBox[];
  searchQuery?: string;
}

export function ReaderPageSlot({
  pdfDoc,
  pageNumber,
  isActive,
  targetWidth,
  highlights = [],
  ocrWords = [],
  searchQuery = '',
}: ReaderPageSlotProps) {
  const textLayerRef = useRef<HTMLDivElement | null>(null);
  const activeUrlRef = useRef<string | null>(null);
  const [rendered, setRendered] = useState<{
    page: number;
    url: string;
    hasTextLayer: boolean;
  } | null>(null);

  useEffect(() => {
    const textEl = textLayerRef.current;

    if (!isActive) {
      if (activeUrlRef.current?.startsWith('blob:')) {
        URL.revokeObjectURL(activeUrlRef.current);
      }
      activeUrlRef.current = null;
      if (textEl) {
        textEl.innerHTML = '';
      }
      return;
    }

    const controller = new AbortController();
    let mounted = true;

    renderPdfPageToImageAndText({
      pdfDoc,
      pageNumber,
      targetCssWidth: targetWidth,
      textLayerContainer: textEl,
      signal: controller.signal,
    })
      .then((result) => {
        if (!mounted || controller.signal.aborted) {
          if (result.imageUrl.startsWith('blob:')) {
            URL.revokeObjectURL(result.imageUrl);
          }
          return;
        }
        if (activeUrlRef.current?.startsWith('blob:')) {
          URL.revokeObjectURL(activeUrlRef.current);
        }
        activeUrlRef.current = result.imageUrl;
        setRendered({
          page: pageNumber,
          url: result.imageUrl,
          hasTextLayer: result.hasTextLayer,
        });
      })
      .catch((err: unknown) => {
        if (!mounted) return;
        if (err instanceof DOMException && err.name === 'AbortError') return;
      });

    return () => {
      mounted = false;
      controller.abort();
      if (activeUrlRef.current?.startsWith('blob:')) {
        URL.revokeObjectURL(activeUrlRef.current);
        activeUrlRef.current = null;
      }
    };
  }, [isActive, pageNumber, pdfDoc, targetWidth]);

  // Highlight search matches inside native PDF TextLayer spans.
  useEffect(() => {
    const textEl = textLayerRef.current;
    if (!textEl) return;
    const q = searchQuery.trim().toLowerCase();
    for (const span of textEl.querySelectorAll<HTMLSpanElement>('span')) {
      if (q.length >= 2 && (span.textContent ?? '').toLowerCase().includes(q)) {
        span.dataset.searchMatch = 'true';
      } else {
        delete span.dataset.searchMatch;
      }
    }
  }, [rendered, searchQuery]);

  const showArtwork = isActive && rendered !== null && rendered.page === pageNumber;
  const showOcrOverlay = isActive && (!rendered || !rendered.hasTextLayer) && ocrWords.length > 0;

  return (
    <div className="dogear-page-sheet" data-page-number={pageNumber}>
      {showArtwork ? (
        <img
          src={rendered.url}
          alt={`Page ${pageNumber}`}
          draggable={false}
          className="dogear-page-artwork"
        />
      ) : (
        <div className="flex h-full w-full items-center justify-center text-xs text-[var(--text-secondary)]">
          {isActive ? `Rendering page ${pageNumber}...` : `Page ${pageNumber}`}
        </div>
      )}

      <HighlightLayer highlights={highlights} />
      <div ref={textLayerRef} className="textLayer" />
      {showOcrOverlay && <OcrTextOverlay words={ocrWords} searchQuery={searchQuery} />}

      <span className="pointer-events-none absolute bottom-2 right-3 text-[10px] font-medium text-[var(--text-secondary)] opacity-70">
        {pageNumber}
      </span>
    </div>
  );
}
