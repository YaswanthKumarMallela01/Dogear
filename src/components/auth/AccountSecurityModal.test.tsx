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
    vi.spyOn(dictionaryApi, 'fetchAllUserWordDefinitionsWithStatus').mockResolvedValue({
      items: DEFINITIONS,
      syncStatus: 'synced',
      unsyncedCount: 0,
      orphanedItems: [],
    });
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
        onDeleteAccount={vi.fn()}
      />,
    );

    expect(screen.getByText('Yaswanth')).toBeInTheDocument();

    await waitFor(() => {
      expect(screen.getByRole('tab', { name: /Saved meanings \(2\)/i })).toBeInTheDocument();
    });

    await user.click(screen.getByRole('tab', { name: /Saved meanings \(2\)/i }));

    expect(screen.getByText('Synced')).toBeInTheDocument();
    expect(screen.getByText('Meditations')).toBeInTheDocument();
    expect(screen.getByText('Walden')).toBeInTheDocument();
    expect(screen.getByText('equanimity')).toBeInTheDocument();
    expect(screen.getByText('solitude')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Remove meaning for equanimity' }));
    expect(deleteSpy).toHaveBeenCalledWith('u1', 'b1', 'd1');
    expect(screen.queryByText('equanimity')).not.toBeInTheDocument();
    expect(screen.getByText('solitude')).toBeInTheDocument();
  });

  it('shows migration warning and retries sync when word_definitions table is missing', async () => {
    const user = userEvent.setup();
    const fetchSpy = vi
      .spyOn(dictionaryApi, 'fetchAllUserWordDefinitionsWithStatus')
      .mockResolvedValueOnce({
        items: [DEFINITIONS[0]],
        syncStatus: 'migration_missing',
        unsyncedCount: 1,
        orphanedItems: [],
        syncError: 'relation "word_definitions" does not exist',
      })
      .mockResolvedValueOnce({
        items: [DEFINITIONS[0]],
        syncStatus: 'synced',
        unsyncedCount: 0,
        orphanedItems: [],
      });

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
        onClose={vi.fn()}
        onUpdateName={vi.fn()}
        onDeleteAccount={vi.fn()}
      />,
    );

    const meaningsTab = await screen.findByRole('tab', { name: /Saved meanings \(1\)/i });
    await user.click(meaningsTab);
    expect(await screen.findByText(/202612200002_word_definitions\.sql/i)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Retry sync/i }));
    await waitFor(() => expect(fetchSpy).toHaveBeenCalledTimes(2));
    expect(await screen.findByText('Synced')).toBeInTheDocument();
  });

  it('allows one-click cleanup of orphaned local meanings from deleted books', async () => {
    const user = userEvent.setup();
    const clearSpy = vi.spyOn(dictionaryApi, 'clearOrphanedWordDefinitionsCache').mockImplementation(() => undefined);
    const orphan: WordDefinition = {
      id: 'd-orphan',
      userId: 'u1',
      bookId: 'deleted-book-id',
      pageNumber: 5,
      word: 'scruples',
      meanings: [{ partOfSpeech: 'noun', definitions: [{ definition: 'Moral hesitation.' }] }],
      rects: [],
      createdAt: '2026-12-20T00:00:00Z',
    };
    vi.spyOn(dictionaryApi, 'fetchAllUserWordDefinitionsWithStatus')
      .mockResolvedValueOnce({
        items: [DEFINITIONS[0], orphan],
        syncStatus: 'offline_or_error',
        unsyncedCount: 1,
        orphanedItems: [orphan],
        syncError: '1 saved meaning belongs to a deleted book.',
      })
      .mockResolvedValueOnce({
        items: [DEFINITIONS[0]],
        syncStatus: 'synced',
        unsyncedCount: 0,
        orphanedItems: [],
      });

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
        onClose={vi.fn()}
        onUpdateName={vi.fn()}
        onDeleteAccount={vi.fn()}
      />,
    );

    const meaningsTab = await screen.findByRole('tab', { name: /Saved meanings \(2\)/i });
    await user.click(meaningsTab);
    expect(await screen.findByText(/belongs? to a deleted book/i)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Remove deleted-book words/i }));
    expect(clearSpy).toHaveBeenCalledWith('u1', [orphan]);
    expect(await screen.findByText('Synced')).toBeInTheDocument();
  });
});
