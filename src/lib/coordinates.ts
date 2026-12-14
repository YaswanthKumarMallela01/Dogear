import type { NormalizedRect } from '../types/domain';

export interface BoxRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

export function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(1, Math.max(0, value));
}

export function roundCoord(value: number): number {
  return Math.round(clamp01(value) * 10000) / 10000;
}

export function pixelRectToNormalized(
  rect: BoxRect,
  pageBounds: { left: number; top: number; width: number; height: number },
): NormalizedRect | null {
  if (pageBounds.width <= 0 || pageBounds.height <= 0) return null;
  if (rect.width <= 0 || rect.height <= 0) return null;

  const x = clamp01((rect.left - pageBounds.left) / pageBounds.width);
  const y = clamp01((rect.top - pageBounds.top) / pageBounds.height);
  const maxWidth = 1 - x;
  const maxHeight = 1 - y;
  const width = Math.min(maxWidth, clamp01(rect.width / pageBounds.width));
  const height = Math.min(maxHeight, clamp01(rect.height / pageBounds.height));

  if (width <= 0.001 || height <= 0.001) return null;

  return {
    x: roundCoord(x),
    y: roundCoord(y),
    width: roundCoord(width),
    height: roundCoord(height),
  };
}

export function normalizedRectToPixel(
  rect: NormalizedRect,
  pageSize: { width: number; height: number },
): BoxRect {
  return {
    left: rect.x * pageSize.width,
    top: rect.y * pageSize.height,
    width: rect.width * pageSize.width,
    height: rect.height * pageSize.height,
  };
}

/**
 * Merges adjacent or overlapping rects on the same line to keep stored highlights compact.
 */
export function mergeLineRects(rects: NormalizedRect[]): NormalizedRect[] {
  if (rects.length <= 1) return rects;

  const sorted = [...rects].sort((a, b) => (Math.abs(a.y - b.y) < 0.008 ? a.x - b.x : a.y - b.y));
  const merged: NormalizedRect[] = [];

  for (const current of sorted) {
    const prev = merged[merged.length - 1];
    if (!prev) {
      merged.push(current);
      continue;
    }

    const sameLine =
      Math.abs(prev.y - current.y) < Math.max(prev.height, current.height) * 0.6 &&
      Math.abs(prev.height - current.height) < 0.02;
    const closeHorizontally = current.x <= prev.x + prev.width + 0.015;

    if (sameLine && closeHorizontally) {
      const top = Math.min(prev.y, current.y);
      const bottom = Math.max(prev.y + prev.height, current.y + current.height);
      const left = Math.min(prev.x, current.x);
      const right = Math.max(prev.x + prev.width, current.x + current.width);
      merged[merged.length - 1] = {
        x: roundCoord(left),
        y: roundCoord(top),
        width: roundCoord(right - left),
        height: roundCoord(bottom - top),
      };
    } else {
      merged.push(current);
    }
  }

  return merged;
}

export interface CapturedSelection {
  pageNumber: number;
  selectedText: string;
  rects: NormalizedRect[];
  anchorX: number;
  anchorY: number;
}

export function captureSelectionFromDocument(): CapturedSelection | null {
  if (typeof window === 'undefined') return null;
  const selection = window.getSelection();
  if (!selection || selection.isCollapsed || selection.rangeCount === 0) {
    return null;
  }

  const selectedText = selection
    .toString()
    .replace(/\0/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!selectedText) return null;

  const range = selection.getRangeAt(0);
  const ancestorEl =
    range.commonAncestorContainer instanceof Element
      ? range.commonAncestorContainer
      : range.commonAncestorContainer.parentElement;

  const pageEl = ancestorEl?.closest<HTMLElement>('[data-page-number]');
  if (!pageEl) return null;

  const pageNumber = Number.parseInt(pageEl.dataset.pageNumber ?? '', 10);
  if (!Number.isFinite(pageNumber) || pageNumber < 1) return null;

  const pageBounds = pageEl.getBoundingClientRect();
  const clientRects = Array.from(range.getClientRects());
  const normalizedRects = clientRects
    .filter((r) => r.width >= 1.5 && r.height >= 1.5)
    .map((r) =>
      pixelRectToNormalized(
        { left: r.left, top: r.top, width: r.width, height: r.height },
        pageBounds,
      ),
    )
    .filter((r): r is NormalizedRect => r !== null);

  if (normalizedRects.length === 0) return null;

  const rangeBounds = range.getBoundingClientRect();
  return {
    pageNumber,
    selectedText,
    rects: mergeLineRects(normalizedRects),
    anchorX: rangeBounds.left + rangeBounds.width / 2,
    anchorY: rangeBounds.top,
  };
}
