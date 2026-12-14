export interface MagnifierSourceRect {
  srcX: number;
  srcY: number;
  srcW: number;
  srcH: number;
  destX: number;
  destY: number;
  destW: number;
  destH: number;
}

/**
 * Computes exact source crop coordinates from the high-res offscreen page canvas
 * and destination coordinates inside the circular lens canvas so magnification stays
 * proportional to the visible zoomed page and centered on the cursor even near page edges.
 */
export function computeMagnifierSourceRect(params: {
  sourceWidth: number;
  sourceHeight: number;
  renderedPageWidth: number;
  normX: number;
  normY: number;
  lensCssSize: number;
  lensPixelSize: number;
  magnification: number;
}): MagnifierSourceRect {
  const safeRenderedWidth = Math.max(100, params.renderedPageWidth);
  const safeMag = Math.max(1.2, params.magnification);

  const visibleFractionOfPageWidth = params.lensCssSize / safeRenderedWidth;
  const desiredSrcSize = (params.sourceWidth * visibleFractionOfPageWidth) / safeMag;

  const centerX = params.normX * params.sourceWidth;
  const centerY = params.normY * params.sourceHeight;

  const idealLeft = centerX - desiredSrcSize / 2;
  const idealTop = centerY - desiredSrcSize / 2;
  const idealRight = idealLeft + desiredSrcSize;
  const idealBottom = idealTop + desiredSrcSize;

  const clampedLeft = Math.max(0, idealLeft);
  const clampedTop = Math.max(0, idealTop);
  const clampedRight = Math.min(params.sourceWidth, idealRight);
  const clampedBottom = Math.min(params.sourceHeight, idealBottom);

  const srcW = Math.max(0, clampedRight - clampedLeft);
  const srcH = Math.max(0, clampedBottom - clampedTop);

  const scaleToLens = params.lensPixelSize / Math.max(1, desiredSrcSize);

  return {
    srcX: clampedLeft,
    srcY: clampedTop,
    srcW,
    srcH,
    destX: (clampedLeft - idealLeft) * scaleToLens,
    destY: (clampedTop - idealTop) * scaleToLens,
    destW: srcW * scaleToLens,
    destH: srcH * scaleToLens,
  };
}
