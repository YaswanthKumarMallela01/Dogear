import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { User } from '@supabase/supabase-js';
import type { BookWithProgress } from '../lib/libraryApi';
import { getLocalDateKey } from '../lib/habitStats';
import { StatsPage } from './StatsPage';

vi.mock('../lib/dictionaryApi', () => ({
  fetchAllUserWordDefinitions: vi.fn().mockResolvedValue([
    {
      id: 'w1',
      userId: 'u1',
      bookId: 'b1',
      pageNumber: 2,
      word: 'equanimity',
      meanings: [],
      rects: [],
      createdAt: '2026-12-26T10:00:00Z',
    },
  ]),
}));

vi.mock('../lib/sessionsApi', () => ({
  fetchReadingSessions: vi.fn().mockImplementation(async () => [
    {
      id: 's1',
      userId: 'u1',
      bookId: 'b1',
      localDate: getLocalDateKey(),
      activeSeconds: 1800,
      pagesRead: 15,
      updatedAt: new Date().toISOString(),
    },
  ]),
}));

vi.mock('../lib/settingsApi', () => ({
  createDefaultUserSettings: () => ({
    userId: 'u1',
    theme: 'day',
    soundEnabled: true,
    soundVolume: 0.5,
    dailyGoalUnit: 'minutes',
    dailyGoalTarget: 20,
    speechRate: 1,
    speechVoiceUri: null,
    updatedAt: '2026-12-13T10:00:00Z',
  }),
  fetchUserSettings: vi.fn().mockResolvedValue({
    userId: 'u1',
    theme: 'day',
    soundEnabled: true,
    soundVolume: 0.5,
    dailyGoalUnit: 'minutes',
    dailyGoalTarget: 20,
    speechRate: 1,
    speechVoiceUri: null,
    updatedAt: '2026-12-13T10:00:00Z',
  }),
  saveUserSettings: vi.fn(),
}));

describe('StatsPage', () => {
  it('renders streak cards, extended metrics, finished books count, and 30-day chart', async () => {
    const fakeUser = { id: 'u1', email: 'reader@example.com' } as User;
    const books: BookWithProgress[] = [
      {
        id: 'b1',
        userId: 'u1',
        title: 'Inner Game of Tennis',
        author: 'W. Timothy Gallwey',
        storagePath: 'u1/b1.pdf',
        fileSizeBytes: 1200000,
        totalPages: 145,
        coverDataUrl: null,
        createdAt: '2026-12-01T00:00:00Z',
        updatedAt: '2026-12-26T00:00:00Z',
        progress: {
          id: 'p1',
          userId: 'u1',
          bookId: 'b1',
          currentPage: 145,
          lastReadAt: '2026-12-26T00:00:00Z',
        },
      },
    ];

    render(<StatsPage user={fakeUser} books={books} onBack={vi.fn()} />);

    expect(await screen.findByText('Last 30 days')).toBeInTheDocument();
    expect(screen.getByRole('img', { name: '30 day reading bar chart' })).toBeInTheDocument();
    expect(screen.getByText('Books finished')).toBeInTheDocument();
    expect(screen.getByText('30-day consistency')).toBeInTheDocument();
    expect(screen.getByText('Avg / reading day')).toBeInTheDocument();
    expect(screen.getByText('Best day (30d)')).toBeInTheDocument();
    expect(screen.getAllByText('30 min').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('15 pages read')).toBeInTheDocument();
    expect(screen.getByText('Finished')).toBeInTheDocument();
    expect(await screen.findByText(/1 word\b/i)).toBeInTheDocument();

    const emptyLegend = screen.getByTitle('No reading');
    expect(emptyLegend.className).toContain('bg-transparent');
    expect(screen.getByTitle('Goal met (100–149%)').className).toContain('--heatmap-3');
    expect(screen.getByTitle('150%+ of daily goal').className).toContain('--heatmap-4');
  });
});
