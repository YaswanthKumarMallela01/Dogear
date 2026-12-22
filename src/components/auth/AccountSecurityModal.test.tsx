import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as dictionaryApi from '../../lib/dictionaryApi';
import type { BookWithProgress } from '../../lib/libraryApi';
import type { WordDefinition } from '../../types/domain';
import { AccountSecurityModal } from './AccountSecurityModal';

const BOOKS: BookWithProgress[] = [
  {
    id: 'b1',
    userId: 'u1',
    title: 'Meditations',
    author: 'Marcus Aurelius',
    storagePath: 'u1/b1.pdf',
    fileSizeBytes: 1000,
    totalPages: 200,
    coverDataUrl: null,
    createdAt: '2026-12-01T00:00:00Z',
    updatedAt: '2026-12-01T00:00:00Z',
    progress: null,
  },
  {
    id: 'b2',
    userId: 'u1',
    title: 'Walden',
    author: 'Henry David Thoreau',
    storagePath: 'u1/b2.pdf',
    fileSizeBytes: 1000,
    totalPages: 300,
    coverDataUrl: null,
    createdAt: '2026-12-01T00:00:00Z',
    updatedAt: '2026-12-01T00:00:00Z',
    progress: null,
  },
];

const DEFINITIONS: WordDefinition[] = [
  {
    id: 'd1',
    userId: 'u1',
    bookId: 'b1',
    pageNumber: 14,
    word: 'equanimity',
    meanings: [{ partOfSpeech: 'noun', definitions: [{ definition: 'Mental calmness.' }] }],
    rects: [],
    createdAt: '2026-12-20T00:00:00Z',
  },
  {
    id: 'd2',
    userId: 'u1',
    bookId: 'b2',
    pageNumber: 8,
    word: 'solitude',
    meanings: [{ partOfSpeech: 'noun', definitions: [{ definition: 'State of being alone.' }] }],
    rects: [],
    createdAt: '2026-12-20T00:00:00Z',
  },
];

describe('AccountSecurityModal saved meanings tab', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('displays synced name and groups saved meanings separated by book', async () => {
    const user = userEvent.setup();
    vi.spyOn(dictionaryApi, 'fetchAllUserWordDefinitions').mockResolvedValue(DEFINITIONS);
    const deleteSpy = vi.spyOn(dictionaryApi, 'deleteWordDefinition').mockResolvedValue();
    const onOpenBook = vi.fn();

    render(
      <AccountSecurityModal
        amygdalaUser={{
          id: 'amyg_1',
          email: 'reader@example.com',
          name: 'Yaswanth',
          email_verified: true,
          mfa_enabled: false,
        }}
        userId="u1"
        books={BOOKS}
        onOpenBook={onOpenBook}
        onClose={vi.fn()}
        onUpdateName={vi.fn()}
        onEnrollMfa={vi.fn()}
        onConfirmMfaEnrollment={vi.fn()}
        onDisableMfa={vi.fn()}
        onDeleteAccount={vi.fn()}
      />,
    );

    expect(screen.getByText('Yaswanth')).toBeInTheDocument();

    await waitFor(() => {
      expect(screen.getByRole('tab', { name: /Saved meanings \(2\)/i })).toBeInTheDocument();
    });

    await user.click(screen.getByRole('tab', { name: /Saved meanings \(2\)/i }));

    expect(screen.getByText('Meditations')).toBeInTheDocument();
    expect(screen.getByText('Walden')).toBeInTheDocument();
    expect(screen.getByText('equanimity')).toBeInTheDocument();
    expect(screen.getByText('solitude')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Remove meaning for equanimity' }));
    expect(deleteSpy).toHaveBeenCalledWith('u1', 'b1', 'd1');
    expect(screen.queryByText('equanimity')).not.toBeInTheDocument();
    expect(screen.getByText('solitude')).toBeInTheDocument();
  });
});
