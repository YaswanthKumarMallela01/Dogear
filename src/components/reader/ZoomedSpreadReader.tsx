import { useCallback, useEffect, useImperativeHandle, useRef, useState, type Ref } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { ChevronLeft, ChevronRight, Hand } from 'lucide-react';
import type { ActiveSpeechState } from '../../hooks/useReadAloud';
import { renderPdfPageToSharpCanvas } from '../../lib/pdfEngine';
import { findMatchingSpanIndices } from '../../lib/speech';
import { getVisibleSpreadPages } from '../../lib/zoom';
import type { Highlight, OcrWordBox, PageText, WordDefinition } from '../../types/domain';
import { HighlightLayer } from './HighlightLayer';
import { OcrTextOverlay } from './OcrTextOverlay';

export interface ZoomedSpreadHandle {
  flipNext: () => void;
  flipPrev: () => void;
}

interface ZoomedPageCanvasProps {
  pdfDoc: PDFDocumentProxy;
  pageNumber: number;
  targetWidth: number;
  aspectRatio: number;
  highlights?: Highlight[];
  wordDefinitions?: WordDefinition[];
  ocrWords?: OcrWordBox[];
  searchQuery?: string;
  activeSpeechSentence?: string | null;
}

function ZoomedPageCanvas({
  pdfDoc,
  pageNumber,
  targetWidth,
  aspectRatio,
  highlights = [],
  wordDefinitions = [],
  ocrWords = [],
  searchQuery = '',
  activeSpeechSentence = null,
}: ZoomedPageCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const textLayerRef = useRef<HTMLDivElement | null>(null);
  const [size, setSize] = useState<{ w: number; h: number }>({
    w: targetWidth,
    h: Math.round(targetWidth / Math.max(0.4, aspectRatio)),
  });
  const [hasTextLayer, setHasTextLayer] = useState(true);

  useEffect(() => {
    const canvas = canvasRef.current;
    const textEl = textLayerRef.current;
    if (!canvas) return;

    const controller = new AbortController();
    let mounted = true;

    renderPdfPageToSharpCanvas({
      pdfDoc,
      pageNumber,
      targetCssWidth: targetWidth,
      canvas,
      textLayerContainer: textEl,
      signal: controller.signal,
    })
      .then((res) => {
        if (!mounted || controller.signal.aborted) return;
        setSize({ w: res.cssWidth, h: res.cssHeight });
        setHasTextLayer(res.hasTextLayer);
      })
      .catch((err: unknown) => {
        if (!mounted) return;
        if (err instanceof DOMException && err.name === 'AbortError') return;
      });

    return () => {
      mounted = false;
      controller.abort();
      canvas.width = 0;
      canvas.height = 0;
      if (textEl) textEl.innerHTML = '';
    };
  }, [pageNumber, pdfDoc, targetWidth]);

  useEffect(() => {
    const textEl = textLayerRef.current;
    if (!textEl) return;
    const spans = Array.from(textEl.querySelectorAll<HTMLSpanElement>('span'));
    const q = searchQuery.trim().toLowerCase();
    const speechMatches = activeSpeechSentence
      ? findMatchingSpanIndices(
          spans.map((s) => s.textContent ?? ''),
          activeSpeechSentence,
        )
      : new Set<number>();

    spans.forEach((span, idx) => {
      if (q.length >= 2 && (span.textContent ?? '').toLowerCase().includes(q)) {
        span.dataset.searchMatch = 'true';
      } else {
        delete span.dataset.searchMatch;
      }

      if (speechMatches.has(idx)) {
        span.dataset.speechActive = 'true';
      } else {
        delete span.dataset.speechActive;
      }
    });
  }, [activeSpeechSentence, hasTextLayer, searchQuery, size]);

  return (
    <div
      className="dogear-page-sheet relative shrink-0 shadow-md"
      data-page-number={pageNumber}
      style={{ width: `${size.w}px`, height: `${size.h}px` }}
    >
      <canvas ref={canvasRef} className="block" style={{ filter: 'var(--page-filter)' }} />
      <HighlightLayer highlights={highlights} wordDefinitions={wordDefinitions} />
      <div ref={textLayerRef} className="textLayer" />
      {!hasTextLayer && ocrWords.length > 0 && (
        <OcrTextOverlay
          words={ocrWords}
          searchQuery={searchQuery}
          activeSpeechSentence={activeSpeechSentence}
        />
      )}
      <span className="pointer-events-none absolute bottom-2 right-3 text-[11px] font-medium text-[var(--text-secondary)] opacity-75">
        {pageNumber}
      </span>
    </div>
  );
}

interface ZoomedSpreadReaderProps {
  ref?: Ref<ZoomedSpreadHandle>;
  pdfDoc: PDFDocumentProxy;
  totalPages: number;
  currentPage: number;
  aspectRatio: number;
  zoom: number;
  highlightsByPage?: Map<number, Highlight[]>;
  wordDefinitionsByPage?: Map<number, WordDefinition[]>;
  pageTexts?: Map<number, PageText>;
  searchQuery?: string;
  activeSpeech?: ActiveSpeechState | null;
  onPageChange: (nextPage: number) => void;
  onFlipSound: () => void;
}

export function ZoomedSpreadReader({
  ref,
  pdfDoc,
  totalPages,
  currentPage,
  aspectRatio,
  zoom,
  highlightsByPage,
  wordDefinitionsByPage,
  pageTexts,
  searchQuery,
  activeSpeech,
  onPageChange,
  onFlipSound,
}: ZoomedSpreadReaderProps) {
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const [isSinglePage, setIsSinglePage] = useState(
    () => typeof window !== 'undefined' && window.innerWidth < 900,
  );
  const [panToolActive, setPanToolActive] = useState(false);
  const [turnAnim, setTurnAnim] = useState<{
    direction: 'next' | 'prev';
    seq: number;
  } | null>(null);
  const turnTimerRef = useRef<number | null>(null);
  const turnSeqRef = useRef(0);
  const dragOriginRef = useRef<{ x: number; y: number; scrollLeft: number; scrollTop: number } | null>(
    null,
  );

  useEffect(() => {
    const onResize = () => {
      setIsSinglePage(window.innerWidth < 900);
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const visiblePages = getVisibleSpreadPages(currentPage, totalPages, isSinglePage);
  const basePageWidth = isSinglePage ? 420 : 460;
  const targetWidth = Math.round(basePageWidth * zoom);
  const step = isSinglePage ? 1 : 2;
  const spreadStart = visiblePages[0];
  const lastSpreadStartRef = useRef(spreadStart);

  const triggerTurnAnimation = useCallback((direction: 'next' | 'prev') => {
    if (turnTimerRef.current !== null) {
      window.clearTimeout(turnTimerRef.current);
    }
    turnSeqRef.current += 1;
    setTurnAnim({ direction, seq: turnSeqRef.current });
    turnTimerRef.current = window.setTimeout(() => {
      setTurnAnim(null);
      turnTimerRef.current = null;
    }, 480);
  }, []);

  useEffect(() => {
    return () => {
      if (turnTimerRef.current !== null) {
        window.clearTimeout(turnTimerRef.current);
      }
    };
  }, []);

  // Animate external page jumps (e.g., TOC, bookmarks, jump-to-page, read-aloud auto-turn).
  useEffect(() => {
    const prevStart = lastSpreadStartRef.current;
    if (prevStart === spreadStart) return;
    lastSpreadStartRef.current = spreadStart;
    const direction: 'next' | 'prev' = spreadStart > prevStart ? 'next' : 'prev';
    const raf = window.requestAnimationFrame(() => {
      triggerTurnAnimation(direction);
    });
    return () => window.cancelAnimationFrame(raf);
  }, [spreadStart, triggerTurnAnimation]);

  const handlePrev = useCallback(() => {
    const prev = Math.max(1, visiblePages[0] - step);
    if (prev !== currentPage) {
      lastSpreadStartRef.current = getVisibleSpreadPages(prev, totalPages, isSinglePage)[0];
      onFlipSound();
      triggerTurnAnimation('prev');
      onPageChange(prev);
      scrollContainerRef.current?.scrollTo({ top: 0, left: 0 });
    }
  }, [currentPage, isSinglePage, onFlipSound, onPageChange, step, totalPages, triggerTurnAnimation, visiblePages]);

  const handleNext = useCallback(() => {
    const next = Math.min(totalPages, visiblePages[0] + step);
    if (next !== currentPage) {
      lastSpreadStartRef.current = getVisibleSpreadPages(next, totalPages, isSinglePage)[0];
      onFlipSound();
      triggerTurnAnimation('next');
      onPageChange(next);
      scrollContainerRef.current?.scrollTo({ top: 0, left: 0 });
    }
  }, [currentPage, isSinglePage, onFlipSound, onPageChange, step, totalPages, triggerTurnAnimation, visiblePages]);

  useImperativeHandle(
    ref,
    () => ({
      flipNext: handleNext,
      flipPrev: handlePrev,
    }),
    [handleNext, handlePrev],
  );

  return (
    <div className="relative flex h-full w-full flex-1 flex-col overflow-hidden">
      <div className="z-20 flex shrink-0 items-center justify-between border-b border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-4 py-1.5 text-xs text-[var(--text-secondary)]">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handlePrev}
            disabled={visiblePages[0] <= 1}
            className="inline-flex items-center gap-1 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-1 text-[var(--text-primary)] disabled:opacity-40"
          >
            <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
            Prev
          </button>
          <span className="font-medium text-[var(--text-primary)]">
            {visiblePages.length === 2
              ? `Pages ${visiblePages[0]}–${visiblePages[1]} of ${totalPages}`
              : `Page ${visiblePages[0]} of ${totalPages}`}
          </span>
          <button
            type="button"
            onClick={handleNext}
            disabled={visiblePages[visiblePages.length - 1] >= totalPages}
            className="inline-flex items-center gap-1 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-1 text-[var(--text-primary)] disabled:opacity-40"
          >
            Next
            <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>

        <button
          type="button"
          onClick={() => setPanToolActive((p) => !p)}
          aria-pressed={panToolActive}
          className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 font-medium transition ${
            panToolActive
              ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)] text-[var(--accent-primary)]'
              : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)]'
          }`}
          title="Toggle drag-to-pan (turn off to select text)"
        >
          <Hand className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{panToolActive ? 'Pan mode (drag)' : 'Select text (drag)'}</span>
        </button>
      </div>

      {/* Persistent floating arrows so page turning always remains accessible when zoomed or in fullscreen */}
      <button
        type="button"
        onClick={handlePrev}
        disabled={visiblePages[0] <= 1}
        aria-label="Previous page"
        title="Previous page (Left arrow)"
        className="absolute left-3 top-1/2 z-30 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)]/90 text-[var(--text-primary)] shadow-md backdrop-blur-xs transition hover:bg-[var(--bg-elevated)] disabled:pointer-events-none disabled:opacity-25 sm:h-11 sm:w-11"
      >
        <ChevronLeft className="h-5 w-5" aria-hidden="true" />
      </button>

      <button
        type="button"
        onClick={handleNext}
        disabled={visiblePages[visiblePages.length - 1] >= totalPages}
        aria-label="Next page"
        title="Next page (Right arrow)"
        className="absolute right-3 top-1/2 z-30 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)]/90 text-[var(--text-primary)] shadow-md backdrop-blur-xs transition hover:bg-[var(--bg-elevated)] disabled:pointer-events-none disabled:opacity-25 sm:h-11 sm:w-11"
      >
        <ChevronRight className="h-5 w-5" aria-hidden="true" />
      </button>

      <div
        ref={scrollContainerRef}
        onMouseDown={(e) => {
          if (!panToolActive && e.button !== 1) return;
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
        className={`dogear-zoom-stage flex-1 overflow-auto p-6 ${panToolActive ? 'cursor-grab active:cursor-grabbing' : ''}`}
      >
        <div
          className={`relative mx-auto flex w-max items-start gap-2 ${
            turnAnim
              ? turnAnim.direction === 'next'
                ? 'dogear-zoom-spread-next'
                : 'dogear-zoom-spread-prev'
              : ''
          } ${panToolActive ? 'pointer-events-none select-none' : ''}`}
        >
          {turnAnim && (
            <div
              key={`leaf-${turnAnim.seq}`}
              aria-hidden="true"
              data-testid="zoomed-turn-leaf"
              className={`${
                turnAnim.direction === 'next' ? 'dogear-page-leaf-next' : 'dogear-page-leaf-prev'
              } ${visiblePages.length === 1 ? 'dogear-page-leaf-single' : ''}`}
            />
          )}
          {visiblePages.map((pageNum) => (
            <ZoomedPageCanvas
              key={pageNum}
              pdfDoc={pdfDoc}
              pageNumber={pageNum}
              targetWidth={targetWidth}
              aspectRatio={aspectRatio}
              highlights={highlightsByPage?.get(pageNum)}
              wordDefinitions={wordDefinitionsByPage?.get(pageNum)}
              ocrWords={pageTexts?.get(pageNum)?.words}
              searchQuery={searchQuery}
              activeSpeechSentence={
                activeSpeech?.pageNumber === pageNum ? activeSpeech.sentence : null
              }
            />
          ))}
        </div>
      </div>
    </div>
  );
}
