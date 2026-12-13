export const MIN_ZOOM = 1;
export const MAX_ZOOM = 3;
export const ZOOM_STEP = 0.25;

export function clampZoom(zoom: number): number {
  if (!Number.isFinite(zoom)) return MIN_ZOOM;
  const rounded = Math.round(zoom * 100) / 100;
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, rounded));
}

export function stepZoom(currentZoom: number, delta: 1 | -1): number {
  return clampZoom(currentZoom + delta * ZOOM_STEP);
}

/**
 * Computes the 1 or 2 visible 1-based page numbers for a spread.
 */
export function getVisibleSpreadPages(
  currentPage: number,
  totalPages: number,
  isSinglePage: boolean,
): number[] {
  const safeTotal = Math.max(1, totalPages);
  const clamped = Math.min(Math.max(1, currentPage), safeTotal);
  if (isSinglePage) {
    return [clamped];
  }
  const left = clamped % 2 === 1 ? clamped : clamped - 1;
  const pages = [left];
  if (left + 1 <= safeTotal) {
    pages.push(left + 1);
  }
  return pages;
}
