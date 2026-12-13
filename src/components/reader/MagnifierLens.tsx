import { useEffect, useRef, useState } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';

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
  normX: number;
  normY: number;
}

/**
 * Floating cursor-following magnifying lens that renders the hovered PDF page at high
 * resolution on an offscreen canvas cache and draws a crisp zoomed crop inside the lens.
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

      if (!pageCacheRef.current.has(pageNumber) && !inFlightRef.current.has(pageNumber)) {
        inFlightRef.current.add(pageNumber);
        pdfDoc
          .getPage(pageNumber)
          .then(async (page) => {
            try {
              const base = page.getViewport({ scale: 1 });
              const scale =
                base.width > 0 ? Math.min(3.5, Math.max(2.2, 1900 / base.width)) : 2.5;
              const viewport = page.getViewport({ scale });
              const offscreen = document.createElement('canvas');
              offscreen.width = Math.max(1, Math.round(viewport.width));
              offscreen.height = Math.max(1, Math.round(viewport.height));
              const ctx = offscreen.getContext('2d');
              if (!ctx) return;
              await page.render({ canvas: offscreen, canvasContext: ctx, viewport }).promise;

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
  }, [containerRef, enabled, pdfDoc]);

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

    const srcW = source.width / (magnification * 1.35);
    const srcH = srcW;
    const centerX = pointer.normX * source.width;
    const centerY = pointer.normY * source.height;
    const srcX = Math.max(0, Math.min(source.width - srcW, centerX - srcW / 2));
    const srcY = Math.max(0, Math.min(source.height - srcH, centerY - srcH / 2));

    ctx.drawImage(source, srcX, srcY, srcW, srcH, 0, 0, pixelSize, pixelSize);
  }, [enabled, lensSize, magnification, pointer]);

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
