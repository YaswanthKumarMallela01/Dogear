import { describe, expect, it } from 'vitest';
import {
  mergeLineRects,
  normalizedRectToPixel,
  pixelRectToNormalized,
} from './coordinates';

describe('normalized coordinates across zoom levels', () => {
  it('maps selection rects to [0..1] and scales back accurately at multiple zoom levels', () => {
    const basePage = { left: 100, top: 50, width: 500, height: 700 };
    const selectionPx = { left: 200, top: 190, width: 150, height: 21 };

    const normalized = pixelRectToNormalized(selectionPx, basePage);
    expect(normalized).toEqual({
      x: 0.2,
      y: 0.2,
      width: 0.3,
      height: 0.03,
    });

    // Verify mapped position stays exact at 1x, 1.5x, 2x, and 3x zoom sizes.
    for (const zoom of [1, 1.5, 2, 3]) {
      const scaledPage = { width: basePage.width * zoom, height: basePage.height * zoom };
      const pixel = normalizedRectToPixel(normalized!, scaledPage);
      expect(pixel.left).toBeCloseTo(100 * zoom, 1);
      expect(pixel.top).toBeCloseTo(140 * zoom, 1);
      expect(pixel.width).toBeCloseTo(150 * zoom, 1);
      expect(pixel.height).toBeCloseTo(21 * zoom, 1);
    }
  });

  it('merges contiguous word rectangles on the same line', () => {
    const merged = mergeLineRects([
      { x: 0.1, y: 0.2, width: 0.1, height: 0.02 },
      { x: 0.205, y: 0.201, width: 0.12, height: 0.02 },
      { x: 0.1, y: 0.3, width: 0.25, height: 0.02 },
    ]);

    expect(merged).toHaveLength(2);
    expect(merged[0].x).toBe(0.1);
    expect(merged[0].width).toBeCloseTo(0.225, 3);
    expect(merged[1].y).toBe(0.3);
  });
});
