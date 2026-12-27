import { useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState, type Ref } from 'react';
import { createPortal } from 'react-dom';
import { createBook, type Book as FlipBookInstance } from '@openpageflip/core';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { ChevronLeft, ChevronRight, Hand } from 'lucide-react';
import type { ActiveSpeechState } from '../../hooks/useReadAloud';
import { isPageInWindow } from '../../lib/pdfEngine';
import { getVisibleSpreadPages, MIN_ZOOM } from '../../lib/zoom';
import type { Highlight, PageText, WordDefinition } from '../../types/domain';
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
  zoom?: number;
  highlightsByPage?: Map<number, Highlight[]>;
  wordDefinitionsByPage?: Map<number, WordDefinition[]>;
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
  zoom = MIN_ZOOM,
  highlightsByPage,
  wordDefinitionsByPage,
  pageTexts,
  searchQuery,
  activeSpeech,
  onPageChange,
  onFlipSound,
}: FlipBookReaderProps) {
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const bookRef = useRef<FlipBookInstance | null>(null);
  const onPageChangeRef = useRef(onPageChange);
  const onFlipSoundRef = useRef(onFlipSound);
  const lastReportedPageRef = useRef(currentPage);
  const dragOriginRef = useRef<{
    x: number;
    y: number;
    scrollLeft: number;
    scrollTop: number;
  } | null>(null);

  const isZoomed = zoom > MIN_ZOOM;
  const [pageRenderWidth, setPageRenderWidth] = useState(480);
  const [isSingleViewport, setIsSingleViewport] = useState(
    () => typeof window !== 'undefined' && window.innerWidth < 900,
  );
  const [isPortrait, setIsPortrait] = useState(false);
  const [panToolActive, setPanToolActive] = useState(false);
  const effectivePanActive = isZoomed && panToolActive;

  useEffect(() => {
    onPageChangeRef.current = onPageChange;
    onFlipSoundRef.current = onFlipSound;
  }, [onFlipSound, onPageChange]);

  useEffect(() => {
    const onResize = () => {
      setIsSingleViewport(window.innerWidth < 900);
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const slotElements = useMemo(() => {
    if (typeof document === 'undefined' || totalPages <= 0) return [];
    return Array.from({ length: totalPages }, (_, index) => {
      const div = document.createElement('div');
      div.dataset.pageNumber = String(index + 1);
      return div;
    });
  }, [totalPages]);

  const handlePrev = useCallback(() => {
    void bookRef.current?.flipPrev('top');
    if (isZoomed) {
      scrollContainerRef.current?.scrollTo({ top: 0 });
    }
  }, [isZoomed]);

  const handleNext = useCallback(() => {
    void bookRef.current?.flipNext('top');
    if (isZoomed) {
      scrollContainerRef.current?.scrollTo({ top: 0 });
    }
  }, [isZoomed]);

  useImperativeHandle(
    ref,
    () => ({
      flipNext: handleNext,
      flipPrev: handlePrev,
    }),
    [handleNext, handlePrev],
  );

  // Attach @openpageflip/core instance at both 100% and zoomed sizes so every zoom level uses the exact same real curling page turn.
  useEffect(() => {
    const container = stageRef.current;
    if (!container || slotElements.length === 0) return;

    container.replaceChildren(...slotElements);

    const safeRatio = Math.min(1.2, Math.max(0.55, aspectRatio));
    const zoomed = zoom > MIN_ZOOM;

    const baseWidth = zoomed ? (isSingleViewport ? 420 : 460) : 480;
    const pageWidth = zoomed ? Math.round(baseWidth * zoom) : baseWidth;
    const pageHeight = Math.round(pageWidth / safeRatio);

    if (zoomed) {
      const spreadWidth = isSingleViewport ? pageWidth : pageWidth * 2;
      container.style.width = `${spreadWidth}px`;
      container.style.minWidth = `${spreadWidth}px`;
      container.style.height = `${pageHeight}px`;
      container.style.minHeight = `${pageHeight}px`;
    } else {
      container.style.width = '';
      container.style.minWidth = '';
      container.style.height = '';
      container.style.minHeight = '';
    }

    const book = createBook(container, {
      width: pageWidth,
      height: pageHeight,
      size: zoomed ? 'fixed' : 'stretch',
      autoSize: !zoomed,
      minWidth: zoomed ? pageWidth : 260,
      maxWidth: zoomed ? pageWidth : 720,
      layout: zoomed ? (isSingleViewport ? 'single' : 'spread') : 'auto',
      cover: false,
      startPage: Math.min(Math.max(0, lastReportedPageRef.current - 1), slotElements.length - 1),
      flipDuration: 450,
      // Disable library's wide ~25–33% edge hover/click/drag zone so reading and selecting stay calm.
      // Outer 93–100% page strips and floating arrows/keys trigger the exact same real curl animation.
      click: 'off',
      drag: false,
      swipe: false,
      hover: false,
      ignoreDragOn: 'a, button, input, textarea, select, .textLayer span, [data-opf-no-flip]',
      pages: slotElements,
    });

    bookRef.current = book;

    const unsubInit = book.on('init', (event) => {
      setIsPortrait(event.orientation === 'portrait');
      setPageRenderWidth(Math.max(320, Math.round(zoomed ? pageWidth : book.rect.pageWidth || pageWidth)));
    });

    const unsubState = book.on('changeState', (event) => {
      if (event.state === 'flipping') {
        onFlipSoundRef.current();
      }
    });

    const unsubFlip = book.on('flip', (event) => {
      const nextOneBased = event.page + 1;
      lastReportedPageRef.current = nextOneBased;
      onPageChangeRef.current(nextOneBased);
    });

    const unsubOrientation = book.on('changeOrientation', (event) => {
      setIsPortrait(event.orientation === 'portrait');
      setPageRenderWidth(Math.max(320, Math.round(zoomed ? pageWidth : book.rect.pageWidth || pageWidth)));
    });

    return () => {
      unsubInit();
      unsubState();
      unsubFlip();
      unsubOrientation();
      book.destroy();
      bookRef.current = null;
    };
  }, [aspectRatio, isSingleViewport, pdfDoc, slotElements, zoom]);

  // Synchronize external page jumps (e.g. jump-to-page, TOC, bookmarks) into OpenPageFlip.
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

  const effectiveSinglePage = isZoomed ? isSingleViewport : isPortrait;
  const visiblePages = getVisibleSpreadPages(currentPage, totalPages, effectiveSinglePage);
  const atStart = visiblePages[0] <= 1;
  const atEnd = visiblePages[visiblePages.length - 1] >= totalPages;

  return (
    <div className="relative flex h-full w-full flex-1 flex-col overflow-hidden">
      {/* Persistent floating arrows remain pinned on-screen across all zoom levels and fullscreen */}
      <button
        type="button"
        onClick={handlePrev}
        disabled={atStart}
        aria-label="Previous page"
        title="Previous page (Left arrow)"
        className="absolute left-2 top-1/2 z-30 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)]/90 text-[var(--text-primary)] shadow-md backdrop-blur-xs transition hover:bg-[var(--bg-elevated)] disabled:pointer-events-none disabled:opacity-25 sm:left-4 sm:h-11 sm:w-11"
      >
        <ChevronLeft className="h-5 w-5" aria-hidden="true" />
      </button>

      <button
        type="button"
        onClick={handleNext}
        disabled={atEnd}
        aria-label="Next page"
        title="Next page (Right arrow)"
        className="absolute right-2 top-1/2 z-30 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)]/90 text-[var(--text-primary)] shadow-md backdrop-blur-xs transition hover:bg-[var(--bg-elevated)] disabled:pointer-events-none disabled:opacity-25 sm:right-4 sm:h-11 sm:w-11"
      >
        <ChevronRight className="h-5 w-5" aria-hidden="true" />
      </button>

      {isZoomed && (
        <button
          type="button"
          onClick={() => setPanToolActive((p) => !p)}
          aria-pressed={effectivePanActive}
          className={`fixed bottom-4 right-4 z-30 inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium shadow-md backdrop-blur-xs transition ${
            effectivePanActive
              ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)] text-[var(--accent-primary)]'
              : 'border-[var(--border-subtle)] bg-[var(--bg-surface)]/95 text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]'
          }`}
          title="Toggle drag-to-pan (turn off to select text)"
        >
          <Hand className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{effectivePanActive ? 'Pan mode (drag)' : 'Select text (drag)'}</span>
        </button>
      )}

      <div
        ref={scrollContainerRef}
        onMouseDown={(e) => {
          if (!effectivePanActive && e.button !== 1) return;
          const el = scrollContainerRef.current;
          if (!el) return;
          e.preventDefault();
          dragOriginRef.current = {
            x: e.clientX,
            y: e.clientY,
            scrollLeft: el.scrollLeft,
            scrollTop: el.scrollTop,
          };
        }}
        onMouseMove={(e) => {
          const origin = dragOriginRef.current;
          const el = scrollContainerRef.current;
          if (!origin || !el) return;
          el.scrollLeft = origin.scrollLeft - (e.clientX - origin.x);
          el.scrollTop = origin.scrollTop - (e.clientY - origin.y);
        }}
        onMouseUp={() => {
          dragOriginRef.current = null;
        }}
        onMouseLeave={() => {
          dragOriginRef.current = null;
        }}
        className={
          isZoomed
            ? `flex-1 overflow-auto px-4 py-3 ${effectivePanActive ? 'cursor-grab active:cursor-grabbing' : ''}`
            : 'relative flex h-full w-full flex-1 items-center justify-center overflow-hidden px-2 py-3 sm:px-14'
        }
      >
        <div
          className={
            isZoomed
              ? `dogear-book-frame relative mx-auto w-max overflow-hidden rounded-sm ${effectivePanActive ? 'pointer-events-none select-none' : ''}`
              : 'dogear-book-frame relative flex w-full max-w-[1040px] flex-col items-center justify-center overflow-hidden rounded-sm'
          }
        >
          <div
            ref={stageRef}
            className={
              isZoomed
                ? 'relative select-none'
                : 'relative mx-auto h-[68vh] min-h-[400px] w-full max-w-[1040px] select-none'
            }
          />

          {/* Thin outer-edge turn zones: active only at 93–100% of a page (0–7% on left page) */}
          {!effectivePanActive && !atStart && (
            <button
              type="button"
              onClick={handlePrev}
              aria-label="Turn to previous page"
              title="Click outer edge to turn back"
              data-opf-no-flip="true"
              className={`absolute inset-y-0 left-0 z-20 cursor-pointer bg-transparent transition-colors hover:bg-[var(--text-primary)]/[0.05] focus:outline-none ${
                visiblePages.length === 2 ? 'w-[3.5%]' : 'w-[7%]'
              }`}
            />
          )}
          {!effectivePanActive && !atEnd && (
            <button
              type="button"
              onClick={handleNext}
              aria-label="Turn to next page"
              title="Click outer edge to turn forward"
              data-opf-no-flip="true"
              className={`absolute inset-y-0 right-0 z-20 cursor-pointer bg-transparent transition-colors hover:bg-[var(--text-primary)]/[0.05] focus:outline-none ${
                visiblePages.length === 2 ? 'w-[3.5%]' : 'w-[7%]'
              }`}
            />
          )}
        </div>

        {!isZoomed && (
          <div className="pointer-events-none absolute bottom-1 inset-x-0 text-center text-[11px] text-[var(--text-secondary)] sm:hidden">
            {isPortrait
              ? `Page ${currentPage} of ${totalPages}`
              : `Pages ${currentPage}–${Math.min(totalPages, currentPage + 1)} of ${totalPages}`}
          </div>
        )}
      </div>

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
            wordDefinitions={wordDefinitionsByPage?.get(pageNumber)}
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
