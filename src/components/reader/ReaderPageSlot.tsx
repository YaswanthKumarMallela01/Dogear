import { useEffect, useRef, useState } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { renderPdfPageToImageAndText } from '../../lib/pdfEngine';
import type { Highlight } from '../../types/domain';
import { HighlightLayer } from './HighlightLayer';

interface ReaderPageSlotProps {
  pdfDoc: PDFDocumentProxy;
  pageNumber: number;
  isActive: boolean;
  targetWidth: number;
  highlights?: Highlight[];
}

export function ReaderPageSlot({
  pdfDoc,
  pageNumber,
  isActive,
  targetWidth,
  highlights = [],
}: ReaderPageSlotProps) {
  const textLayerRef = useRef<HTMLDivElement | null>(null);
  const activeUrlRef = useRef<string | null>(null);
  const [rendered, setRendered] = useState<{ page: number; width: number; url: string } | null>(
    null,
  );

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
        setRendered({ page: pageNumber, width: targetWidth, url: result.imageUrl });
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

  const showArtwork = isActive && rendered !== null && rendered.page === pageNumber;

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

      <span className="pointer-events-none absolute bottom-2 right-3 text-[10px] font-medium text-[var(--text-secondary)] opacity-70">
        {pageNumber}
      </span>
    </div>
  );
}
