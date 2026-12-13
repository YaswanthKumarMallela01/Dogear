import type { PDFDocumentProxy } from 'pdfjs-dist';
import type { PageText } from '../types/domain';

export interface IndexedBookPage {
  pageNumber: number;
  text: string;
  source: 'pdf' | 'ocr' | 'unprocessed';
}

export interface SearchMatch {
  pageNumber: number;
  snippet: string;
  matchCount: number;
}

export interface BookSearchResult {
  matches: SearchMatch[];
  searchedPages: number;
  totalPages: number;
  unprocessedScannedPages: number;
}

export const MIN_USABLE_TEXT_CHARS = 15;

export async function buildBookTextIndex(params: {
  pdfDoc: PDFDocumentProxy;
  cachedPageTexts: Map<number, PageText>;
  signal: AbortSignal;
}): Promise<Map<number, IndexedBookPage>> {
  const index = new Map<number, IndexedBookPage>();
  const total = params.pdfDoc.numPages;

  for (let pageNumber = 1; pageNumber <= total; pageNumber += 1) {
    if (params.signal.aborted) break;

    const cached = params.cachedPageTexts.get(pageNumber);
    if (cached && cached.text.trim().length > 0) {
      index.set(pageNumber, {
        pageNumber,
        text: cached.text,
        source: cached.source,
      });
      continue;
    }

    try {
      const page = await params.pdfDoc.getPage(pageNumber);
      const textContent = await page.getTextContent();
      page.cleanup();

      const extracted = textContent.items
        .map((item) => ('str' in item ? item.str : ''))
        .join(' ')
        .replace(/\s+/g, ' ')
        .trim();

      if (extracted.length >= MIN_USABLE_TEXT_CHARS) {
        index.set(pageNumber, { pageNumber, text: extracted, source: 'pdf' });
      } else if (cached) {
        index.set(pageNumber, { pageNumber, text: cached.text, source: cached.source });
      } else {
        index.set(pageNumber, { pageNumber, text: '', source: 'unprocessed' });
      }
    } catch {
      index.set(pageNumber, { pageNumber, text: '', source: 'unprocessed' });
    }

    // Yield periodically to keep UI interactions responsive on 500-page PDFs.
    if (pageNumber % 15 === 0) {
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
  }

  return index;
}

export function searchIndexedBook(
  index: Map<number, IndexedBookPage>,
  totalPages: number,
  rawQuery: string,
): BookSearchResult {
  const query = rawQuery.trim().toLowerCase();
  if (!query) {
    return {
      matches: [],
      searchedPages: 0,
      totalPages,
      unprocessedScannedPages: 0,
    };
  }

  const matches: SearchMatch[] = [];
  let searchedPages = 0;
  let unprocessedScannedPages = 0;

  for (let p = 1; p <= totalPages; p += 1) {
    const entry = index.get(p);
    if (!entry || entry.source === 'unprocessed') {
      unprocessedScannedPages += 1;
      continue;
    }

    searchedPages += 1;
    const lower = entry.text.toLowerCase();
    const firstIdx = lower.indexOf(query);
    if (firstIdx === -1) continue;

    let count = 0;
    let cursor = firstIdx;
    while (cursor !== -1) {
      count += 1;
      cursor = lower.indexOf(query, cursor + query.length);
    }

    const snippetStart = Math.max(0, firstIdx - 42);
    const snippetEnd = Math.min(entry.text.length, firstIdx + query.length + 64);
    const prefix = snippetStart > 0 ? '...' : '';
    const suffix = snippetEnd < entry.text.length ? '...' : '';

    matches.push({
      pageNumber: p,
      snippet: `${prefix}${entry.text.slice(snippetStart, snippetEnd)}${suffix}`,
      matchCount: count,
    });
  }

  return {
    matches,
    searchedPages,
    totalPages,
    unprocessedScannedPages,
  };
}
