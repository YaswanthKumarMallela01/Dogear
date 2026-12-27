import { calculateProgressPercent, isBookCompleted } from './bookFormatters';
import type { BookWithProgress } from './libraryApi';

export type BookshelfFilterStatus = 'all' | 'reading' | 'finished' | 'unread';
export type BookshelfSortOption = 'last_read' | 'recent_added' | 'title_asc' | 'progress_desc';

export function filterAndSortBooks(params: {
  books: BookWithProgress[];
  status: BookshelfFilterStatus;
  searchQuery: string;
  collection: string | null;
  sortBy: BookshelfSortOption;
  collectionsByBookId: Record<string, string[]>;
}): BookWithProgress[] {
  const query = params.searchQuery.trim().toLowerCase();

  const filtered = params.books.filter((book) => {
    const currentPage = book.progress?.currentPage ?? null;
    const completed = isBookCompleted(currentPage, book.totalPages);
    const hasStarted = (currentPage ?? 0) > 0;

    if (params.status === 'finished' && !completed) return false;
    if (params.status === 'reading' && (!hasStarted || completed)) return false;
    if (params.status === 'unread' && hasStarted) return false;

    const tags = params.collectionsByBookId[book.id] ?? [];
    if (params.collection && !tags.some((t) => t.toLowerCase() === params.collection!.toLowerCase())) {
      return false;
    }

    if (query) {
      const matchesTitle = book.title.toLowerCase().includes(query);
      const matchesAuthor = (book.author ?? '').toLowerCase().includes(query);
      const matchesTag = tags.some((t) => t.toLowerCase().includes(query));
      if (!matchesTitle && !matchesAuthor && !matchesTag) return false;
    }

    return true;
  });

  return [...filtered].sort((a, b) => {
    if (params.sortBy === 'title_asc') {
      return a.title.localeCompare(b.title);
    }
    if (params.sortBy === 'recent_added') {
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    }
    if (params.sortBy === 'progress_desc') {
      const pctA = calculateProgressPercent(a.progress?.currentPage ?? null, a.totalPages);
      const pctB = calculateProgressPercent(b.progress?.currentPage ?? null, b.totalPages);
      return pctB - pctA || a.title.localeCompare(b.title);
    }
    // Default: last_read (most recently opened first, then recently added)
    const timeA = a.progress?.lastReadAt ? new Date(a.progress.lastReadAt).getTime() : 0;
    const timeB = b.progress?.lastReadAt ? new Date(b.progress.lastReadAt).getTime() : 0;
    return timeB - timeA || new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
  });
}
