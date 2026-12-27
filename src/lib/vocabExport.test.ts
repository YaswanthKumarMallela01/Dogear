import { describe, expect, it } from 'vitest';
import { formatVocabularyCsv } from './vocabExport';
import type { BookWithProgress } from './libraryApi';
import type { WordDefinition } from '../types/domain';

describe('formatVocabularyCsv', () => {
  it('escapes quotes/commas properly and outputs Anki/Excel-ready CSV with BOM', () => {
    const books: BookWithProgress[] = [
      {
        id: 'b1',
        userId: 'u1',
        title: 'Project Hail Mary, "Deluxe"',
        author: 'Andy Weir',
        storagePath: 'u1/b1.pdf',
        fileSizeBytes: 1000,
        totalPages: 496,
        coverDataUrl: null,
        createdAt: '',
        updatedAt: '',
        progress: null,
      },
    ];
    const definitions: WordDefinition[] = [
      {
        id: 'd1',
        userId: 'u1',
        bookId: 'b1',
        pageNumber: 9,
        word: 'assortment',
        phonetic: '/əˈsɔːtmənt/',
        meanings: [
          {
            partOfSpeech: 'noun',
            definitions: [
              { definition: 'A varied, related group.', example: 'A box of chocolates.' },
            ],
          },
        ],
        rects: [],
        createdAt: '',
      },
    ];

    const csv = formatVocabularyCsv({ definitions, books });
    expect(csv.startsWith('\uFEFFWord,Phonetic,Part of Speech,Meaning,Example,Book,Page')).toBe(true);
    expect(csv).toContain('"noun: A varied, related group."');
    expect(csv).toContain('"Project Hail Mary, ""Deluxe"""');
    expect(csv).toContain(',9');
  });
});
