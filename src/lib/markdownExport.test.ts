import { describe, expect, it } from 'vitest';
import type { Highlight, Note } from '../types/domain';
import { formatAnnotationsMarkdown } from './markdownExport';

describe('formatAnnotationsMarkdown', () => {
  it('exports highlights, attached notes, and standalone notes ordered by page', () => {
    const highlights: Highlight[] = [
      {
        id: 'h1',
        userId: 'u1',
        bookId: 'b1',
        pageNumber: 14,
        selectedText: 'Waste no more time arguing what a good man should be.',
        color: 'amber',
        rects: [{ x: 0.1, y: 0.2, width: 0.5, height: 0.03 }],
        createdAt: '2026-12-12T10:00:00Z',
      },
    ];
    const notes: Note[] = [
      {
        id: 'n1',
        userId: 'u1',
        bookId: 'b1',
        highlightId: 'h1',
        pageNumber: 14,
        content: 'Action over endless debate.',
        createdAt: '2026-12-12T10:01:00Z',
        updatedAt: '2026-12-12T10:01:00Z',
      },
      {
        id: 'n2',
        userId: 'u1',
        bookId: 'b1',
        highlightId: null,
        pageNumber: 3,
        content: 'Opening preface summary.',
        createdAt: '2026-12-12T09:00:00Z',
        updatedAt: '2026-12-12T09:00:00Z',
      },
    ];

    const md = formatAnnotationsMarkdown({
      book: { title: 'Meditations', author: 'Marcus Aurelius' },
      highlights,
      notes,
    });

    expect(md).toContain('# Meditations');
    expect(md).toContain('*by Marcus Aurelius*');
    expect(md.indexOf('## Page 3')).toBeLessThan(md.indexOf('## Page 14'));
    expect(md).toContain('- **Note:** Opening preface summary.');
    expect(md).toContain('> Waste no more time arguing what a good man should be.');
    expect(md).toContain('- **Note:** Action over endless debate.');
  });
});
