import { describe, expect, it } from 'vitest';
import { getActivePageWindow, isPageInWindow } from './pdfEngine';

describe('pdfEngine windowing', () => {
  it('computes bounded active page windows for large books', () => {
    expect(getActivePageWindow(1, 500, 3)).toEqual([1, 2, 3, 4, 5]);
    expect(getActivePageWindow(250, 500, 3)).toEqual([247, 248, 249, 250, 251, 252, 253, 254]);
    expect(getActivePageWindow(500, 500, 3)).toEqual([497, 498, 499, 500]);
  });

  it('checks whether a page falls inside the active render window', () => {
    expect(isPageInWindow(246, 250, 500, 3)).toBe(false);
    expect(isPageInWindow(247, 250, 500, 3)).toBe(true);
    expect(isPageInWindow(254, 250, 500, 3)).toBe(true);
    expect(isPageInWindow(255, 250, 500, 3)).toBe(false);
  });
});
