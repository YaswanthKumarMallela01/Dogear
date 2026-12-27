import { describe, expect, it } from 'vitest';
import { filterAndSortBooks } from './bookFilters';
import type { BookWithProgress } from './libraryApi';

function makeBook(overrides: Partial<BookWithProgress>): BookWithProgress {
  return {
    id: overrides.id ?? 'b1',
    userId: 'u1',
    title: overrides.title ?? 'Book',
    author: overrides.author ?? 'Author',
    storagePath: 'u1/b1.pdf',
    fileSizeBytes: 1000,
    totalPages: overrides.totalPages ?? 100,
    coverDataUrl: null,
    createdAt: overrides.createdAt ?? '2026-12-01T00:00:00Z',
    updatedAt: overrides.updatedAt ?? '2026-12-01T00:00:00Z',
    progress: overrides.progress ?? null,
  };
}

describe('filterAndSortBooks', () => {
  const books: BookWithProgress[] = [
    makeBook({
      id: 'b-reading',
      title: 'Project Hail Mary',
      author: 'Andy Weir',
      createdAt: '2026-12-20T00:00:00Z',
      progress: { id: 'p1', userId: 'u1', bookId: 'b-reading', currentPage: 25, lastReadAt: '2026-12-27T00:00:00Z' },
    }),
    makeBook({
      id: 'b-done',
      title: 'Inner Game of Tennis',
      author: 'Timothy Gallwey',
      createdAt: '2026-12-10T00:00:00Z',
      progress: { id: 'p2', userId: 'u1', bookId: 'b-done', currentPage: 100, lastReadAt: '2026-12-26T00:00:00Z' },
    }),
    makeBook({
      id: 'b-unread',
      title: 'Atomic Habits',
      author: 'James Clear',
      createdAt: '2026-12-25T00:00:00Z',
      progress: null,
    }),
  ];

  const collections = {
    'b-reading': ['Sci-Fi', 'Favorites'],
    'b-done': ['Sports'],
  };

  it('filters by status, collection, and search query', () => {
    expect(
      filterAndSortBooks({ books, status: 'reading', searchQuery: '', collection: null, sortBy: 'last_read', collectionsByBookId: collections }).map((b) => b.id),
    ).toEqual(['b-reading']);

    expect(
      filterAndSortBooks({ books, status: 'finished', searchQuery: '', collection: null, sortBy: 'last_read', collectionsByBookId: collections }).map((b) => b.id),
    ).toEqual(['b-done']);

    expect(
      filterAndSortBooks({ books, status: 'unread', searchQuery: '', collection: null, sortBy: 'last_read', collectionsByBookId: collections }).map((b) => b.id),
    ).toEqual(['b-unread']);

    expect(
      filterAndSortBooks({ books, status: 'all', searchQuery: '', collection: 'Sci-Fi', sortBy: 'last_read', collectionsByBookId: collections }).map((b) => b.id),
    ).toEqual(['b-reading']);

    expect(
      filterAndSortBooks({ books, status: 'all', searchQuery: 'weir', collection: null, sortBy: 'last_read', collectionsByBookId: collections }).map((b) => b.id),
    ).toEqual(['b-reading']);
  });

  it('sorts by last_read, title_asc, progress_desc, and recent_added', () => {
    expect(
      filterAndSortBooks({ books, status: 'all', searchQuery: '', collection: null, sortBy: 'last_read', collectionsByBookId: collections }).map((b) => b.id),
    ).toEqual(['b-reading', 'b-done', 'b-unread']);

    expect(
      filterAndSortBooks({ books, status: 'all', searchQuery: '', collection: null, sortBy: 'title_asc', collectionsByBookId: collections }).map((b) => b.id),
    ).toEqual(['b-unread', 'b-done', 'b-reading']);

    expect(
      filterAndSortBooks({ books, status: 'all', searchQuery: '', collection: null, sortBy: 'progress_desc', collectionsByBookId: collections }).map((b) => b.id),
    ).toEqual(['b-done', 'b-reading', 'b-unread']);

    expect(
      filterAndSortBooks({ books, status: 'all', searchQuery: '', collection: null, sortBy: 'recent_added', collectionsByBookId: collections }).map((b) => b.id),
    ).toEqual(['b-unread', 'b-reading', 'b-done']);
  });
});
