import type { PDFDocumentProxy } from 'pdfjs-dist';
import { createWorker, type Block, type Worker } from 'tesseract.js';
import tesseractWorkerUrl from 'tesseract.js/dist/worker.min.js?url';
import type { OcrWordBox } from '../types/domain';
import { roundCoord } from './coordinates';

let activeWorkerPromise: Promise<Worker> | null = null;

async function getEnglishOcrWorker(): Promise<Worker> {
  if (!activeWorkerPromise) {
    activeWorkerPromise = createWorker('eng', 1, {
      workerPath: tesseractWorkerUrl,
    });
  }
  return activeWorkerPromise;
}

export async function terminateOcrWorker(): Promise<void> {
  if (!activeWorkerPromise) return;
  const workerPromise = activeWorkerPromise;
  activeWorkerPromise = null;
  try {
    const worker = await workerPromise;
    await worker.terminate();
  } catch {
    // Ignore errors during worker shutdown.
  }
}

export function getOcrTargetPages(
  currentPage: number,
  totalPages: number,
  lookahead: number = 2,
): number[] {
  const safeTotal = Math.max(1, totalPages);
  const start = Math.min(Math.max(1, currentPage), safeTotal);
  const end = Math.min(safeTotal, start + lookahead);
  const pages: number[] = [];
  for (let p = start; p <= end; p += 1) {
    pages.push(p);
  }
  return pages;
}

export function extractOcrWordsFromBlocks(
  blocks: Block[] | null,
  imageWidth: number,
  imageHeight: number,
): OcrWordBox[] {
  if (!blocks || imageWidth <= 0 || imageHeight <= 0) return [];

  const words: OcrWordBox[] = [];
  for (const block of blocks) {
    for (const paragraph of block.paragraphs ?? []) {
      for (const line of paragraph.lines ?? []) {
        for (const word of line.words ?? []) {
          const text = (word.text ?? '').trim();
          if (!text) continue;

          const x = roundCoord(word.bbox.x0 / imageWidth);
          const y = roundCoord(word.bbox.y0 / imageHeight);
          const right = roundCoord(word.bbox.x1 / imageWidth);
          const bottom = roundCoord(word.bbox.y1 / imageHeight);
          const width = roundCoord(Math.max(0.002, right - x));
          const height = roundCoord(Math.max(0.002, bottom - y));

          words.push({
            text,
            confidence: Math.round(word.confidence ?? 0),
            rect: { x, y, width, height },
          });
        }
      }
    }
  }
  return words;
}

export async function recognizePdfPageWithOcr(
  pdfDoc: PDFDocumentProxy,
  pageNumber: number,
): Promise<{ text: string; words: OcrWordBox[] }> {
  const page = await pdfDoc.getPage(pageNumber);
  const baseViewport = page.getViewport({ scale: 1 });
  const targetWidth = 1400;
  const scale = baseViewport.width > 0 ? Math.min(3, Math.max(1.5, targetWidth / baseViewport.width)) : 2;
  const viewport = page.getViewport({ scale });

  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(viewport.width));
  canvas.height = Math.max(1, Math.round(viewport.height));

  const context = canvas.getContext('2d');
  if (!context) {
    page.cleanup();
    throw new Error('Could not obtain canvas context for OCR.');
  }

  try {
    await page.render({ canvas, canvasContext: context, viewport }).promise;
    const worker = await getEnglishOcrWorker();
    const result = await worker.recognize(canvas, {}, { text: true, blocks: true });
    const words = extractOcrWordsFromBlocks(result.data.blocks, canvas.width, canvas.height);
    const cleanText = (result.data.text ?? '').replace(/\s+/g, ' ').trim();
    return { text: cleanText, words };
  } finally {
    canvas.width = 0;
    canvas.height = 0;
    page.cleanup();
  }
}
