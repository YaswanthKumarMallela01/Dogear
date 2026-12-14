import { useEffect, useRef, useState } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { computeMagnifierSourceRect } from '../../lib/magnifierMath';

interface MagnifierLensProps {
  enabled: boolean;
  pdfDoc: PDFDocumentProxy;
  containerRef: React.RefObject<HTMLElement | null>;
  magnification?: number;
  lensSize?: number;
}

interface LensPointerState {
  visible: boolean;
  clientX: number;
  clientY: number;
  pageNumber: number;
  pageWidth: number;
  normX: number;
  normY: number;
}

/**
 * Floating cursor-following magnifying lens that renders the hovered PDF page at high
 * resolution on an offscreen canvas cache and draws a crisp zoomed crop centered at the cursor.
 */
export function MagnifierLens({
  enabled,
  pdfDoc,
  containerRef,
  magnification = 2.5,
  lensSize = 180,
}: MagnifierLensProps) {
  const lensCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const pageCacheRef = useRef<Map<number, HTMLCanvasElement>>(new Map());
  const inFlightRef = useRef<Set<number>>(new Set());
  const [pointer, setPointer] = useState<LensPointerState | null>(null);
  const [cacheVersion, setCacheVersion] = useState(0);

  // Clear offscreen high-res page cache when magnifier disables or document changes.
  useEffect(() => {
    const cache = pageCacheRef.current;
    const inFlight = inFlightRef.current;
    if (!enabled) {
      for (const c of cache.values()) {
        c.width = 0;
        c.height = 0;
      }
      cache.clear();
      inFlight.clear();
    }
    return () => {
      for (const c of cache.values()) {
        c.width = 0;
        c.height = 0;
      }
      cache.clear();
      inFlight.clear();
    };
  }, [enabled, pdfDoc]);

  useEffect(() => {
    const container = containerRef.current;
    if (!enabled || !container) return;

    const handleMouseMove = (event: MouseEvent) => {
      const target = event.target as HTMLElement | null;
      const pageEl = target?.closest<HTMLElement>('[data-page-number]');
      if (!pageEl) {
        setPointer(null);
        return;
      }

      const pageNumber = Number.parseInt(pageEl.dataset.pageNumber ?? '', 10);
      if (!Number.isFinite(pageNumber) || pageNumber < 1) {
        setPointer(null);
        return;
      }

      const rect = pageEl.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) {
        setPointer(null);
        return;
      }

      const normX = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width));
      const normY = Math.min(1, Math.max(0, (event.clientY - rect.top) / rect.height));

      const desiredSourceWidth = Math.min(
        3400,
        Math.max(1900, Math.round(rect.width * magnification)),
      );
      const cachedCanvas = pageCacheRef.current.get(pageNumber);
      const needsRender =
        !cachedCanvas || cachedCanvas.width < desiredSourceWidth * 0.85;

      if (needsRender && !inFlightRef.current.has(pageNumber)) {
        inFlightRef.current.add(pageNumber);
        pdfDoc
          .getPage(pageNumber)
          .then(async (page) => {
            try {
              const base = page.getViewport({ scale: 1 });
              const scale =
                base.width > 0
                  ? Math.min(4.5, Math.max(2.2, desiredSourceWidth / base.width))
                  : 2.5;
              const viewport = page.getViewport({ scale });
              const offscreen = document.createElement('canvas');
              offscreen.width = Math.max(1, Math.round(viewport.width));
              offscreen.height = Math.max(1, Math.round(viewport.height));
              const ctx = offscreen.getContext('2d');
              if (!ctx) return;
              await page.render({ canvas: offscreen, canvasContext: ctx, viewport }).promise;

              const prevCanvas = pageCacheRef.current.get(pageNumber);
              if (prevCanvas) {
                prevCanvas.width = 0;
                prevCanvas.height = 0;
                pageCacheRef.current.delete(pageNumber);
              }

              if (pageCacheRef.current.size >= 3) {
                const oldestKey = pageCacheRef.current.keys().next().value;
                if (oldestKey !== undefined) {
                  const old = pageCacheRef.current.get(oldestKey);
                  if (old) {
                    old.width = 0;
                    old.height = 0;
                  }
                  pageCacheRef.current.delete(oldestKey);
                }
              }
              pageCacheRef.current.set(pageNumber, offscreen);
              setCacheVersion((v) => v + 1);
            } finally {
              page.cleanup();
              inFlightRef.current.delete(pageNumber);
            }
          })
          .catch(() => {
            inFlightRef.current.delete(pageNumber);
          });
      }

      setPointer({
        visible: true,
        clientX: event.clientX,
        clientY: event.clientY,
        pageNumber,
        pageWidth: rect.width,
        normX,
        normY,
      });
    };

    const handleMouseLeave = () => {
      setPointer(null);
    };

    container.addEventListener('mousemove', handleMouseMove);
    container.addEventListener('mouseleave', handleMouseLeave);
    return () => {
      container.removeEventListener('mousemove', handleMouseMove);
      container.removeEventListener('mouseleave', handleMouseLeave);
    };
  }, [containerRef, enabled, magnification, pdfDoc]);

  useEffect(() => {
    if (!enabled || !pointer?.visible || !lensCanvasRef.current) return;
    const lensCanvas = lensCanvasRef.current;
    const ctx = lensCanvas.getContext('2d');
    const source = pageCacheRef.current.get(pointer.pageNumber);
    if (!ctx) return;

    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const pixelSize = Math.round(lensSize * dpr);
    if (lensCanvas.width !== pixelSize || lensCanvas.height !== pixelSize) {
      lensCanvas.width = pixelSize;
      lensCanvas.height = pixelSize;
    }

    ctx.clearRect(0, 0, pixelSize, pixelSize);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, pixelSize, pixelSize);

    if (!source || source.width === 0 || source.height === 0) {
      ctx.fillStyle = '#666666';
      ctx.font = `${12 * dpr}px sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillText('Enhancing...', pixelSize / 2, pixelSize / 2);
      return;
    }

    const crop = computeMagnifierSourceRect({
      sourceWidth: source.width,
      sourceHeight: source.height,
      renderedPageWidth: pointer.pageWidth,
      normX: pointer.normX,
      normY: pointer.normY,
      lensCssSize: lensSize,
      lensPixelSize: pixelSize,
      magnification,
    });

    if (crop.srcW > 0 && crop.srcH > 0) {
      ctx.drawImage(
        source,
        crop.srcX,
        crop.srcY,
        crop.srcW,
        crop.srcH,
        crop.destX,
        crop.destY,
        crop.destW,
        crop.destH,
      );
    }
  }, [cacheVersion, enabled, lensSize, magnification, pointer]);

  if (!enabled || !pointer?.visible) {
    return null;
  }

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed z-50 overflow-hidden rounded-full border-2 border-[var(--accent-primary)] shadow-2xl"
      style={{
        width: `${lensSize}px`,
        height: `${lensSize}px`,
        left: `${pointer.clientX - lensSize / 2}px`,
        top: `${pointer.clientY - lensSize / 2}px`,
      }}
    >
      <canvas
        ref={lensCanvasRef}
        className="h-full w-full"
        style={{ filter: 'var(--page-filter)' }}
      />
    </div>
  );
}
