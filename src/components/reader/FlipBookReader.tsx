import { useEffect, useImperativeHandle, useMemo, useRef, useState, type Ref } from 'react';
import { createPortal } from 'react-dom';
import { createBook, type Book as FlipBookInstance } from '@openpageflip/core';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { ActiveSpeechState } from '../../hooks/useReadAloud';
import { isPageInWindow } from '../../lib/pdfEngine';
import type { Highlight, PageText } from '../../types/domain';
import { ReaderPageSlot } from './ReaderPageSlot';

export interface FlipBookHandle {
  flipNext: () => void;
  flipPrev: () => void;
}

interface FlipBookReaderProps {
  ref?: Ref<FlipBookHandle>;
  pdfDoc: PDFDocumentProxy;
  totalPages: number;
  currentPage: number;
  aspectRatio: number;
  highlightsByPage?: Map<number, Highlight[]>;
  pageTexts?: Map<number, PageText>;
  searchQuery?: string;
  activeSpeech?: ActiveSpeechState | null;
  onPageChange: (pageNumber: number) => void;
  onFlipSound: () => void;
}

export function FlipBookReader({
  ref,
  pdfDoc,
  totalPages,
  currentPage,
  aspectRatio,
  highlightsByPage,
  pageTexts,
  searchQuery,
  activeSpeech,
  onPageChange,
  onFlipSound,
}: FlipBookReaderProps) {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const bookRef = useRef<FlipBookInstance | null>(null);
  const onPageChangeRef = useRef(onPageChange);
  const onFlipSoundRef = useRef(onFlipSound);
  const lastReportedPageRef = useRef(currentPage);

  const [pageRenderWidth, setPageRenderWidth] = useState(480);
  const [isPortrait, setIsPortrait] = useState(false);

  useEffect(() => {
    onPageChangeRef.current = onPageChange;
    onFlipSoundRef.current = onFlipSound;
  }, [onFlipSound, onPageChange]);

  const slotElements = useMemo(() => {
    if (typeof document === 'undefined' || totalPages <= 0) return [];
    return Array.from({ length: totalPages }, (_, index) => {
      const div = document.createElement('div');
      div.dataset.pageNumber = String(index + 1);
      return div;
    });
  }, [totalPages]);

  useImperativeHandle(
    ref,
    () => ({
      flipNext: () => {
        void bookRef.current?.flipNext('top');
      },
      flipPrev: () => {
        void bookRef.current?.flipPrev('top');
      },
    }),
    [],
  );

  // Attach @openpageflip/core instance to the slot elements.
  useEffect(() => {
    const container = stageRef.current;
    if (!container || slotElements.length === 0) return;

    container.replaceChildren(...slotElements);

    const baseWidth = 480;
    const safeRatio = Math.min(1.2, Math.max(0.55, aspectRatio));
    const baseHeight = Math.round(baseWidth / safeRatio);

    const book = createBook(container, {
      width: baseWidth,
      height: baseHeight,
      size: 'stretch',
      minWidth: 260,
      maxWidth: 720,
      layout: 'auto',
      cover: false,
      startPage: Math.min(Math.max(0, lastReportedPageRef.current - 1), slotElements.length - 1),
      flipDuration: 650,
      click: 'edges',
      drag: true,
      swipe: false,
      hover: true,
      ignoreDragOn: 'a, button, input, textarea, select, .textLayer span, [data-opf-no-flip]',
      pages: slotElements,
    });

    bookRef.current = book;

    const unsubInit = book.on('init', (event) => {
      setIsPortrait(event.orientation === 'portrait');
      setPageRenderWidth(Math.max(320, Math.round(book.rect.pageWidth || baseWidth)));
    });

    const unsubFlip = book.on('flip', (event) => {
      const nextOneBased = event.page + 1;
      lastReportedPageRef.current = nextOneBased;
      onFlipSoundRef.current();
      onPageChangeRef.current(nextOneBased);
    });

    const unsubOrientation = book.on('changeOrientation', (event) => {
      setIsPortrait(event.orientation === 'portrait');
      setPageRenderWidth(Math.max(320, Math.round(book.rect.pageWidth || baseWidth)));
    });

    return () => {
      unsubInit();
      unsubFlip();
      unsubOrientation();
      book.destroy();
      bookRef.current = null;
    };
  }, [aspectRatio, pdfDoc, slotElements]);

  // Synchronize external page jumps (e.g. jump-to-page, TOC, bookmarks) into PageFlip.
  useEffect(() => {
    const book = bookRef.current;
    if (!book) return;
    const targetIndex = Math.min(Math.max(0, currentPage - 1), totalPages - 1);
    if (lastReportedPageRef.current !== currentPage && book.page !== targetIndex) {
      lastReportedPageRef.current = currentPage;
      if (Math.abs(book.page - targetIndex) <= 2) {
        void book.flipTo(targetIndex, 'top');
      } else {
        book.turnTo(targetIndex);
      }
    }
  }, [currentPage, totalPages]);

  const handlePrev = () => {
    void bookRef.current?.flipPrev('top');
  };

  const handleNext = () => {
    void bookRef.current?.flipNext('top');
  };

  return (
    <div className="relative flex w-full flex-1 items-center justify-center px-2 py-4 sm:px-10">
      <button
        type="button"
        onClick={handlePrev}
        disabled={currentPage <= 1}
        aria-label="Previous page"
        className="z-20 mr-2 hidden h-11 w-11 shrink-0 items-center justify-center rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm transition hover:bg-[var(--bg-elevated)] disabled:opacity-30 sm:flex"
      >
        <ChevronLeft className="h-5 w-5" aria-hidden="true" />
      </button>

      <div className="relative flex w-full max-w-5xl flex-col items-center justify-center">
        <div
          ref={stageRef}
          className="relative mx-auto h-[68vh] min-h-[420px] w-full max-w-[1040px] select-none"
        />

        <div className="mt-3 flex items-center gap-4 sm:hidden">
          <button
            type="button"
            onClick={handlePrev}
            disabled={currentPage <= 1}
            className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-medium disabled:opacity-40"
          >
            <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            Prev
          </button>
          <span className="text-xs text-[var(--text-secondary)]">
            {isPortrait
              ? `Page ${currentPage} of ${totalPages}`
              : `Pages ${currentPage}–${Math.min(totalPages, currentPage + 1)} of ${totalPages}`}
          </span>
          <button
            type="button"
            onClick={handleNext}
            disabled={currentPage >= totalPages}
            className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-medium disabled:opacity-40"
          >
            Next
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      <button
        type="button"
        onClick={handleNext}
        disabled={currentPage >= totalPages}
        aria-label="Next page"
        className="z-20 ml-2 hidden h-11 w-11 shrink-0 items-center justify-center rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm transition hover:bg-[var(--bg-elevated)] disabled:opacity-30 sm:flex"
      >
        <ChevronRight className="h-5 w-5" aria-hidden="true" />
      </button>

      {slotElements.map((el, index) => {
        const pageNumber = index + 1;
        return createPortal(
          <ReaderPageSlot
            key={pageNumber}
            pdfDoc={pdfDoc}
            pageNumber={pageNumber}
            isActive={isPageInWindow(pageNumber, currentPage, totalPages, 3)}
            targetWidth={pageRenderWidth}
            highlights={highlightsByPage?.get(pageNumber)}
            ocrWords={pageTexts?.get(pageNumber)?.words}
            searchQuery={searchQuery}
            activeSpeechSentence={
              activeSpeech?.pageNumber === pageNumber ? activeSpeech.sentence : null
            }
          />,
          el,
        );
      })}
    </div>
  );
}
