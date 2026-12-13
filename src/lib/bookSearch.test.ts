import { describe, expect, it } from 'vitest';
import { searchIndexedBook, type IndexedBookPage } from './bookSearch';

describe('searchIndexedBook', () => {
  it('finds matching snippets and reports unprocessed scanned pages accurately', () => {
    const index = new Map<number, IndexedBookPage>([
      [1, { pageNumber: 1, text: 'The stoic habit begins every morning.', source: 'pdf' }],
      [2, { pageNumber: 2, text: '', source: 'unprocessed' }],
      [3, { pageNumber: 3, text: 'OCR recognized habit on scanned page three.', source: 'ocr' }],
      [4, { pageNumber: 4, text: '', source: 'unprocessed' }],
    ]);

    const result = searchIndexedBook(index, 4, 'habit');
    expect(result.searchedPages).toBe(2);
    expect(result.totalPages).toBe(4);
    expect(result.unprocessedScannedPages).toBe(2);
    expect(result.matches).toHaveLength(2);
    expect(result.matches[0].pageNumber).toBe(1);
    expect(result.matches[1].pageNumber).toBe(3);
  });
});
