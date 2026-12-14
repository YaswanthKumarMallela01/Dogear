import { describe, expect, it } from 'vitest';
import { computeMagnifierSourceRect } from './magnifierMath';

describe('computeMagnifierSourceRect', () => {
  it('scales crop size down proportionally as page zoom increases', () => {
    const at100 = computeMagnifierSourceRect({
      sourceWidth: 2400,
      sourceHeight: 3200,
      renderedPageWidth: 460,
      normX: 0.5,
      normY: 0.5,
      lensCssSize: 180,
      lensPixelSize: 360,
      magnification: 2.5,
    });

    const at150 = computeMagnifierSourceRect({
      sourceWidth: 2400,
      sourceHeight: 3200,
      renderedPageWidth: 460 * 1.5,
      normX: 0.5,
      normY: 0.5,
      lensCssSize: 180,
      lensPixelSize: 360,
      magnification: 2.5,
    });

    // At 150% zoom, the lens must crop a smaller area of the source canvas to keep 2.5x magnification.
    expect(at150.srcW).toBeCloseTo(at100.srcW / 1.5, 1);
    expect(at100.destX).toBeCloseTo(0, 1);
    expect(at100.destW).toBeCloseTo(360, 1);
  });

  it('keeps cursor centered inside the lens near page edges', () => {
    const atTopLeftEdge = computeMagnifierSourceRect({
      sourceWidth: 2000,
      sourceHeight: 2800,
      renderedPageWidth: 575,
      normX: 0,
      normY: 0,
      lensCssSize: 180,
      lensPixelSize: 360,
      magnification: 2.5,
    });

    expect(atTopLeftEdge.srcX).toBe(0);
    expect(atTopLeftEdge.srcY).toBe(0);
    expect(atTopLeftEdge.destX).toBeCloseTo(180, 1);
    expect(atTopLeftEdge.destY).toBeCloseTo(180, 1);
  });
});
