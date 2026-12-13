import { describe, expect, it } from 'vitest';
import { clampZoom, getVisibleSpreadPages, stepZoom } from './zoom';

describe('zoom helpers', () => {
  it('clamps zoom levels cleanly between 1x and 3x', () => {
    expect(clampZoom(0.5)).toBe(1);
    expect(clampZoom(4)).toBe(3);
    expect(clampZoom(1.5)).toBe(1.5);
    expect(stepZoom(1, 1)).toBe(1.25);
    expect(stepZoom(1, -1)).toBe(1);
  });

  it('calculates visible pages for single-page and two-page spreads', () => {
    expect(getVisibleSpreadPages(3, 10, true)).toEqual([3]);
    expect(getVisibleSpreadPages(3, 10, false)).toEqual([3, 4]);
    expect(getVisibleSpreadPages(4, 10, false)).toEqual([3, 4]);
    expect(getVisibleSpreadPages(9, 9, false)).toEqual([9]);
  });
});
