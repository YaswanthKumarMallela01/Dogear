import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { User } from '@supabase/supabase-js';
import { getLocalDateKey } from '../lib/habitStats';
import { StatsPage } from './StatsPage';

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
  it('renders streak cards and the 30-day activity chart', async () => {
    const fakeUser = { id: 'u1', email: 'reader@example.com' } as User;

    render(<StatsPage user={fakeUser} books={[]} onBack={vi.fn()} />);

    expect(await screen.findByText('Last 30 days')).toBeInTheDocument();
    expect(screen.getByRole('img', { name: '30 day reading bar chart' })).toBeInTheDocument();
    expect(screen.getByText('30 min')).toBeInTheDocument();
    expect(screen.getByText('15 pages read')).toBeInTheDocument();
  });
});
