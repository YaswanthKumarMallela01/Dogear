import { describe, expect, it } from 'vitest';
import type { ReadingSession } from '../types/domain';
import type { OutlineNode } from './pdfEngine';
import {
  buildLast30DaysChartData,
  computeStreaks,
  estimateReadingTimeLeft,
  formatDurationShort,
  getLocalDateKey,
} from './habitStats';

function makeSession(localDate: string, minutes: number, pagesRead: number): ReadingSession {
  return {
    id: `s-${localDate}`,
    userId: 'u1',
    bookId: 'b1',
    localDate,
    activeSeconds: minutes * 60,
    pagesRead,
    updatedAt: `${localDate}T12:00:00Z`,
  };
}

describe('habitStats', () => {
  it('formats local calendar dates and computes current and longest streaks', () => {
    const today = new Date(2026, 11, 13, 18, 0, 0); // Dec 13, 2026 local
    expect(getLocalDateKey(today)).toBe('2026-12-13');

    const sessions: ReadingSession[] = [
      makeSession('2026-12-01', 25, 10),
      makeSession('2026-12-02', 20, 8),
      makeSession('2026-12-03', 30, 12),
      makeSession('2026-12-04', 22, 9),
      // break on Dec 5
      makeSession('2026-12-11', 20, 8),
      makeSession('2026-12-12', 25, 10),
      makeSession('2026-12-13', 10, 4), // today not yet met 20 min, yesterday met -> streak stays 2
    ];

    const summary = computeStreaks({
      sessions,
      goalUnit: 'minutes',
      goalTarget: 20,
      todayDate: today,
    });

    expect(summary.currentStreak).toBe(2);
    expect(summary.longestStreak).toBe(4);
    expect(summary.todayMinutes).toBe(10);
    expect(summary.todayGoalMet).toBe(false);
  });

  it('builds a 30-day series ending on local today', () => {
    const today = new Date(2026, 11, 13);
    const chart = buildLast30DaysChartData({
      sessions: [makeSession('2026-12-13', 30, 15)],
      goalUnit: 'pages',
      goalTarget: 10,
      todayDate: today,
    });

    expect(chart).toHaveLength(30);
    expect(chart[29].localDate).toBe('2026-12-13');
    expect(chart[29].goalMet).toBe(true);
    expect(chart[0].localDate).toBe('2026-11-14');
  });

  it('estimates time left in chapter and book from calibrated reading speed', () => {
    const outline: OutlineNode[] = [
      { title: 'Chapter 1', pageNumber: 1, children: [] },
      { title: 'Chapter 2', pageNumber: 11, children: [] },
    ];

    const sessions = [makeSession('2026-12-12', 20, 20)]; // 60 sec / page
    const est = estimateReadingTimeLeft({
      sessions,
      currentPage: 5,
      totalPages: 50,
      outline,
    });

    expect(est.isCalibrated).toBe(true);
    expect(est.secondsPerPage).toBe(60);
    expect(est.chapterTitle).toBe('Chapter 1');
    expect(est.chapterSecondsLeft).toBe(5 * 60); // pages 6..10
    expect(est.bookSecondsLeft).toBe(45 * 60);
    expect(formatDurationShort(est.bookSecondsLeft)).toBe('45 min');
    expect(formatDurationShort(5400)).toBe('1h 30m');
  });
});
