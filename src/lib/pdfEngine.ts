import { getDocument, TextLayer, type PDFDocumentProxy, type PDFPageProxy } from 'pdfjs-dist';
import { classifyPdfLoadError, ensurePdfWorkerConfigured } from './pdfMetadata';

export interface PageRenderResult {
  imageUrl: string;
  aspectRatio: number;
  cssWidth: number;
  cssHeight: number;
  hasTextLayer: boolean;
  extractedText: string;
}

export interface OutlineNode {
  title: string;
  pageNumber: number | null;
  children: OutlineNode[];
}

export function getActivePageWindow(
  currentPage: number,
  totalPages: number,
  radius: number = 3,
): number[] {
  const safeTotal = Math.max(1, totalPages);
  const start = Math.max(1, currentPage - radius);
  const end = Math.min(safeTotal, currentPage + radius + 1);
  const pages: number[] = [];
  for (let p = start; p <= end; p += 1) {
    pages.push(p);
  }
  return pages;
}

export function isPageInWindow(
  pageNumber: number,
  currentPage: number,
  totalPages: number,
  radius: number = 3,
): boolean {
  const start = Math.max(1, currentPage - radius);
  const end = Math.min(Math.max(1, totalPages), currentPage + radius + 1);
  return pageNumber >= start && pageNumber <= end;
}

export async function openPdfDocument(bytes: ArrayBuffer): Promise<PDFDocumentProxy> {
  ensurePdfWorkerConfigured();
  const copy = new Uint8Array(bytes.slice(0));
  const task = getDocument({ data: copy, isEvalSupported: false, enableXfa: false });
  try {
    return await task.promise;
  } catch (error) {
    await task.destroy();
    throw classifyPdfLoadError(error);
  }
}

export async function getPageAspectRatio(
  pdfDoc: PDFDocumentProxy,
  pageNumber: number = 1,
): Promise<number> {
  const page = await pdfDoc.getPage(pageNumber);
  try {
    const viewport = page.getViewport({ scale: 1 });
    return viewport.height > 0 ? viewport.width / viewport.height : 0.72;
  } finally {
    page.cleanup();
  }
}

/**
 * Renders a PDF page into an offscreen bitmap image URL (so @openpageflip/core
 * cloneNode(true) preserves page pixels during 3D curls) and renders its TextLayer
 * cleanly inside the provided container.
 */
export async function renderPdfPageToImageAndText(params: {
  pdfDoc: PDFDocumentProxy;
  pageNumber: number;
  targetCssWidth: number;
  textLayerContainer: HTMLElement | null;
  signal: AbortSignal;
}): Promise<PageRenderResult> {
  const page: PDFPageProxy = await params.pdfDoc.getPage(params.pageNumber);
  const baseViewport = page.getViewport({ scale: 1 });
  const aspectRatio = baseViewport.height > 0 ? baseViewport.width / baseViewport.height : 0.72;

  const safeCssWidth = Math.max(200, params.targetCssWidth);
  const rawDpr = Math.min(2.5, typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1);
  // Keep zoomed bitmaps razor-sharp while capping total width to stay smooth across active spreads.
  const cssScale = safeCssWidth / Math.max(1, baseViewport.width);
  const maxPixelWidth = 2600;
  const pixelScale = Math.min(
    cssScale * rawDpr,
    baseViewport.width > 0 ? maxPixelWidth / baseViewport.width : cssScale * rawDpr,
  );
  const pixelViewport = page.getViewport({ scale: Math.max(cssScale, pixelScale) });
  const cssViewport = page.getViewport({ scale: cssScale });

  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(pixelViewport.width));
  canvas.height = Math.max(1, Math.round(pixelViewport.height));

  const context = canvas.getContext('2d');
  if (!context) {
    page.cleanup();
    throw new Error('Could not obtain canvas 2D context.');
  }

  const renderTask = page.render({ canvas, canvasContext: context, viewport: pixelViewport });

  const abortHandler = () => {
    renderTask.cancel();
  };
  params.signal.addEventListener('abort', abortHandler, { once: true });

  try {
    await renderTask.promise;
    if (params.signal.aborted) {
      throw new DOMException('Aborted', 'AbortError');
    }

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((result) => resolve(result), 'image/webp', 0.92),
    );
    const imageUrl = blob ? URL.createObjectURL(blob) : canvas.toDataURL('image/png');

    // Release bitmap memory immediately after encoding.
    canvas.width = 0;
    canvas.height = 0;

    const textContent = await page.getTextContent();
    if (params.signal.aborted) {
      URL.revokeObjectURL(imageUrl);
      throw new DOMException('Aborted', 'AbortError');
    }

    const extractedText = textContent.items
      .map((item) => ('str' in item ? item.str : ''))
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim();

    if (params.textLayerContainer) {
      params.textLayerContainer.innerHTML = '';
      params.textLayerContainer.style.setProperty('--scale-factor', String(cssViewport.scale));
      const textLayer = new TextLayer({
        textContentSource: textContent,
        container: params.textLayerContainer,
        viewport: cssViewport,
      });
      await textLayer.render();
    }

    return {
      imageUrl,
      aspectRatio,
      cssWidth: cssViewport.width,
      cssHeight: cssViewport.height,
      hasTextLayer: extractedText.length >= 15,
      extractedText,
    };
  } finally {
    params.signal.removeEventListener('abort', abortHandler);
    page.cleanup();
  }
}

/**
 * Renders a PDF page directly onto a target <canvas> at exact zoom * DPR resolution
 * so zoomed text never stretches or blurs.
 */
export async function renderPdfPageToSharpCanvas(params: {
  pdfDoc: PDFDocumentProxy;
  pageNumber: number;
  targetCssWidth: number;
  canvas: HTMLCanvasElement;
  textLayerContainer: HTMLElement | null;
  signal: AbortSignal;
}): Promise<{ cssWidth: number; cssHeight: number; extractedText: string; hasTextLayer: boolean }> {
  const page = await params.pdfDoc.getPage(params.pageNumber);
  const baseViewport = page.getViewport({ scale: 1 });
  const safeCssWidth = Math.max(200, params.targetCssWidth);
  const dpr = Math.min(2.5, typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1);
  const cssScale = safeCssWidth / Math.max(1, baseViewport.width);

  const cssViewport = page.getViewport({ scale: cssScale });
  const pixelViewport = page.getViewport({ scale: cssScale * dpr });

  params.canvas.width = Math.max(1, Math.round(pixelViewport.width));
  params.canvas.height = Math.max(1, Math.round(pixelViewport.height));
  params.canvas.style.width = `${cssViewport.width}px`;
  params.canvas.style.height = `${cssViewport.height}px`;

  const context = params.canvas.getContext('2d');
  if (!context) {
    page.cleanup();
    throw new Error('Could not obtain canvas 2D context.');
  }

  const renderTask = page.render({ canvas: params.canvas, canvasContext: context, viewport: pixelViewport });
  const abortHandler = () => renderTask.cancel();
  params.signal.addEventListener('abort', abortHandler, { once: true });

  try {
    await renderTask.promise;
    if (params.signal.aborted) {
      throw new DOMException('Aborted', 'AbortError');
    }

    const textContent = await page.getTextContent();
    if (params.signal.aborted) {
      throw new DOMException('Aborted', 'AbortError');
    }

    const extractedText = textContent.items
      .map((item) => ('str' in item ? item.str : ''))
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim();

    if (params.textLayerContainer) {
      params.textLayerContainer.innerHTML = '';
      params.textLayerContainer.style.setProperty('--scale-factor', String(cssViewport.scale));
      const textLayer = new TextLayer({
        textContentSource: textContent,
        container: params.textLayerContainer,
        viewport: cssViewport,
      });
      await textLayer.render();
    }

    return {
      cssWidth: cssViewport.width,
      cssHeight: cssViewport.height,
      extractedText,
      hasTextLayer: extractedText.length >= 15,
    };
  } finally {
    params.signal.removeEventListener('abort', abortHandler);
    page.cleanup();
  }
}

type PdfOutlineRawItem = {
  title: string;
  dest: string | unknown[] | null;
  items?: PdfOutlineRawItem[];
};

async function resolveDestinationPage(
  pdfDoc: PDFDocumentProxy,
  dest: string | unknown[] | null,
): Promise<number | null> {
  if (!dest) return null;
  try {
    const resolved = typeof dest === 'string' ? await pdfDoc.getDestination(dest) : dest;
    if (!Array.isArray(resolved) || resolved.length === 0) return null;
    const ref = resolved[0];
    if (typeof ref === 'number') {
      return ref + 1;
    }
    if (ref && typeof ref === 'object') {
      const pageIndex = await pdfDoc.getPageIndex(ref as Parameters<PDFDocumentProxy['getPageIndex']>[0]);
      return pageIndex + 1;
    }
    return null;
  } catch {
    return null;
  }
}

export async function extractPdfOutline(pdfDoc: PDFDocumentProxy): Promise<OutlineNode[]> {
  const rawOutline = (await pdfDoc.getOutline()) as PdfOutlineRawItem[] | null;
  if (!rawOutline || rawOutline.length === 0) return [];

  async function mapItems(items: PdfOutlineRawItem[]): Promise<OutlineNode[]> {
    const mapped: OutlineNode[] = [];
    for (const item of items) {
      const pageNumber = await resolveDestinationPage(pdfDoc, item.dest);
      const children = item.items && item.items.length > 0 ? await mapItems(item.items) : [];
      mapped.push({
        title: item.title?.trim() || 'Untitled section',
        pageNumber,
        children,
      });
    }
    return mapped;
  }

  return mapItems(rawOutline);
}
