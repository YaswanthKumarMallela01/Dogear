import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { calculateProgressPercent, formatLastReadDate } from '../../lib/bookFormatters';
import type { BookWithProgress } from '../../lib/libraryApi';
import { BookCard } from './BookCard';

const sampleBook: BookWithProgress = {
  id: 'book-1',
  userId: 'user-1',
  title: 'The Art of Reading',
  author: 'Mortimer Adler',
  storagePath: 'user-1/book-1.pdf',
  fileSizeBytes: 5 * 1024 * 1024,
  totalPages: 200,
  coverDataUrl: null,
  createdAt: '2026-12-10T10:00:00Z',
  updatedAt: '2026-12-12T10:00:00Z',
  progress: {
    id: 'prog-1',
    userId: 'user-1',
    bookId: 'book-1',
    currentPage: 50,
    lastReadAt: '2026-12-12T15:30:00Z',
  },
};

describe('BookCard', () => {
  it('computes progress percentage and last read label', () => {
    expect(calculateProgressPercent(50, 200)).toBe(25);
    expect(calculateProgressPercent(null, 200)).toBe(0);
    expect(formatLastReadDate(null)).toBe('Not opened yet');
  });

  it('renders book metadata, progress, cached indicator, and action buttons', async () => {
    const user = userEvent.setup();
    const onOpen = vi.fn();
    const onEdit = vi.fn();
    const onDelete = vi.fn();

    render(
      <BookCard
        book={sampleBook}
        isCached={true}
        opening={false}
        onOpen={onOpen}
        onEdit={onEdit}
        onDelete={onDelete}
      />,
    );

    expect(screen.getByRole('heading', { name: 'The Art of Reading' })).toBeInTheDocument();
    expect(screen.getByText('Mortimer Adler')).toBeInTheDocument();
    expect(screen.getByText('25% read')).toBeInTheDocument();
    expect(screen.getByText('Page 50 of 200')).toBeInTheDocument();
    expect(screen.getByText('Cached')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Open' }));
    expect(onOpen).toHaveBeenCalledWith(sampleBook);

    await user.click(screen.getByRole('button', { name: /Edit details/i }));
    expect(onEdit).toHaveBeenCalledWith(sampleBook);

    await user.click(screen.getByRole('button', { name: /Delete The Art of Reading/i }));
    expect(onDelete).toHaveBeenCalledWith(sampleBook);
  });
});
