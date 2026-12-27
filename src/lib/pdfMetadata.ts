import { GlobalWorkerOptions, getDocument } from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

let workerConfigured = false;

export function ensurePdfWorkerConfigured(): void {
  if (!workerConfigured) {
    GlobalWorkerOptions.workerSrc = pdfWorkerUrl;
    workerConfigured = true;
  }
}

export type PdfValidationCode = 'password-protected' | 'corrupted' | 'empty';

export class PdfValidationError extends Error {
  readonly code: PdfValidationCode;

  constructor(code: PdfValidationCode, message: string) {
    super(message);
    this.name = 'PdfValidationError';
    this.code = code;
  }
}

export interface InspectedPdfMetadata {
  title: string;
  author: string;
  totalPages: number;
  coverDataUrl: string | null;
}

export function deriveTitleFromFilename(filename: string): string {
  const withoutExt = filename.trim().replace(/\.pdf$/i, '').trim();
  const normalized = withoutExt.replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim();
  return normalized || 'Untitled Book';
}

export function classifyPdfLoadError(error: unknown): PdfValidationError {
  if (error instanceof PdfValidationError) {
    return error;
  }

  if (error && typeof error === 'object' && 'name' in error) {
    const errName = String((error as { name: unknown }).name);
    if (errName === 'PasswordException') {
      return new PdfValidationError(
        'password-protected',
        'This PDF is password-protected. Please remove the password lock before uploading.',
      );
    }
    if (errName === 'InvalidPDFException' || errName === 'FormatError') {
      return new PdfValidationError(
        'corrupted',
        'This PDF appears to be corrupted or unreadable. Please check the file and try again.',
      );
    }
  }

  return new PdfValidationError(
    'corrupted',
    'Could not read this PDF file. It may be corrupted or use an unsupported format.',
  );
}

/**
 * Parses PDF metadata, validates against password protection or corruption,
 * and renders page 1 to a lightweight JPEG cover thumbnail.
 */
export async function inspectPdfBytes(
  bytes: ArrayBuffer,
  fallbackFilename: string,
): Promise<InspectedPdfMetadata> {
  if (bytes.byteLength === 0) {
    throw new PdfValidationError('empty', 'This PDF file is empty.');
  }

  ensurePdfWorkerConfigured();

  // Copy before passing to PDF.js so the caller's ArrayBuffer is never detached.
  const copy = new Uint8Array(bytes.slice(0));
  const loadingTask = getDocument({ data: copy, isEvalSupported: false, enableXfa: false });
  let pdfDoc: Awaited<typeof loadingTask.promise> | null = null;

  try {
    pdfDoc = await loadingTask.promise;
    const totalPages = pdfDoc.numPages;
    if (!Number.isFinite(totalPages) || totalPages < 1) {
      throw new PdfValidationError('corrupted', 'This PDF has no readable pages.');
    }

    let rawTitle = '';
    let rawAuthor = '';
    try {
      const metadataResult = await pdfDoc.getMetadata();
      const info = metadataResult.info as Record<string, unknown> | undefined;
      if (info) {
        rawTitle = typeof info.Title === 'string' ? info.Title.trim() : '';
        rawAuthor = typeof info.Author === 'string' ? info.Author.trim() : '';
      }
    } catch {
      // Metadata dictionary is optional in PDFs; fallback to filename.
    }

    let coverDataUrl: string | null = null;
    try {
      const firstPage = await pdfDoc.getPage(1);
      const baseViewport = firstPage.getViewport({ scale: 1 });
      const targetWidth = 320;
      const scale = baseViewport.width > 0 ? targetWidth / baseViewport.width : 1;
      const viewport = firstPage.getViewport({ scale });

      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(viewport.width));
      canvas.height = Math.max(1, Math.round(viewport.height));

      const context = canvas.getContext('2d');
      if (context) {
        await firstPage.render({ canvas, canvasContext: context, viewport }).promise;
        coverDataUrl = canvas.toDataURL('image/jpeg', 0.82);
      }
      firstPage.cleanup();
    } catch {
      // Cover generation failure should not block valid PDFs from uploading.
      coverDataUrl = null;
    }

    return {
      title: rawTitle || deriveTitleFromFilename(fallbackFilename),
      author: rawAuthor,
      totalPages,
      coverDataUrl,
    };
  } catch (error) {
    throw classifyPdfLoadError(error);
  } finally {
    if (pdfDoc) {
      await pdfDoc.destroy();
    } else {
      await loadingTask.destroy();
    }
  }
}

/**
 * Verifies a cached or downloaded PDF opens cleanly with pdfjs-dist.
 */
export async function verifyPdfReadable(bytes: ArrayBuffer): Promise<number> {
  if (bytes.byteLength === 0) {
    throw new PdfValidationError('empty', 'This PDF file is empty.');
  }
  ensurePdfWorkerConfigured();

  const copy = new Uint8Array(bytes.slice(0));
  const loadingTask = getDocument({ data: copy, isEvalSupported: false, enableXfa: false });
  let pdfDoc: Awaited<typeof loadingTask.promise> | null = null;

  try {
    pdfDoc = await loadingTask.promise;
    return pdfDoc.numPages;
  } catch (error) {
    throw classifyPdfLoadError(error);
  } finally {
    if (pdfDoc) {
      await pdfDoc.destroy();
    } else {
      await loadingTask.destroy();
    }
  }
}
