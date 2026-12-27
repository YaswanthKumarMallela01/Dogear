import type { HabitGoalUnit, ReadingSession } from '../types/domain';
import type { OutlineNode } from './pdfEngine';

export interface DailyHabitDatum {
  localDate: string;
  label: string;
  activeSeconds: number;
  minutes: number;
  pagesRead: number;
  goalMet: boolean;
}

export interface StreakSummary {
  currentStreak: number;
  longestStreak: number;
  todaySeconds: number;
  todayMinutes: number;
  todayPages: number;
  todayGoalMet: boolean;
}

export interface ReadingEstimate {
  secondsPerPage: number;
  isCalibrated: boolean;
  bookSecondsLeft: number;
  chapterSecondsLeft: number | null;
  chapterTitle: string | null;
}

/**
 * Formats a calendar date in the user's local timezone as YYYY-MM-DD.
 */
export function getLocalDateKey(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function addDaysToLocalKey(dateKey: string, deltaDays: number): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  const dt = new Date(y, (m || 1) - 1, d || 1);
  dt.setDate(dt.getDate() + deltaDays);
  return getLocalDateKey(dt);
}

export function isGoalMetForTotals(
  activeSeconds: number,
  pagesRead: number,
  goalUnit: HabitGoalUnit,
  goalTarget: number,
): boolean {
  const safeTarget = Math.max(1, goalTarget);
  if (goalUnit === 'minutes') {
    return activeSeconds >= safeTarget * 60;
  }
  return pagesRead >= safeTarget;
}

export function aggregateDailySessions(
  sessions: ReadingSession[],
): Map<string, { activeSeconds: number; pagesRead: number }> {
  const totals = new Map<string, { activeSeconds: number; pagesRead: number }>();
  for (const session of sessions) {
    const existing = totals.get(session.localDate) ?? { activeSeconds: 0, pagesRead: 0 };
    totals.set(session.localDate, {
      activeSeconds: existing.activeSeconds + session.activeSeconds,
      pagesRead: existing.pagesRead + session.pagesRead,
    });
  }
  return totals;
}

export function computeStreaks(params: {
  sessions: ReadingSession[];
  goalUnit: HabitGoalUnit;
  goalTarget: number;
  todayDate?: Date;
}): StreakSummary {
  const todayKey = getLocalDateKey(params.todayDate);
  const yesterdayKey = addDaysToLocalKey(todayKey, -1);
  const dailyTotals = aggregateDailySessions(params.sessions);

  const todayStats = dailyTotals.get(todayKey) ?? { activeSeconds: 0, pagesRead: 0 };
  const todayGoalMet = isGoalMetForTotals(
    todayStats.activeSeconds,
    todayStats.pagesRead,
    params.goalUnit,
    params.goalTarget,
  );

  const metDays = Array.from(dailyTotals.entries())
    .filter(([, totals]) =>
      isGoalMetForTotals(totals.activeSeconds, totals.pagesRead, params.goalUnit, params.goalTarget),
    )
    .map(([dateKey]) => dateKey)
    .sort();

  const metSet = new Set(metDays);

  let currentStreak = 0;
  let cursor = metSet.has(todayKey) ? todayKey : metSet.has(yesterdayKey) ? yesterdayKey : null;
  while (cursor && metSet.has(cursor)) {
    currentStreak += 1;
    cursor = addDaysToLocalKey(cursor, -1);
  }

  let longestStreak = 0;
  let run = 0;
  let prevDay: string | null = null;
  for (const day of metDays) {
    if (prevDay !== null && addDaysToLocalKey(prevDay, 1) === day) {
      run += 1;
    } else {
      run = 1;
    }
    if (run > longestStreak) {
      longestStreak = run;
    }
    prevDay = day;
  }

  return {
    currentStreak,
    longestStreak,
    todaySeconds: todayStats.activeSeconds,
    todayMinutes: Math.floor(todayStats.activeSeconds / 60),
    todayPages: todayStats.pagesRead,
    todayGoalMet,
  };
}

export function buildLast30DaysChartData(params: {
  sessions: ReadingSession[];
  goalUnit: HabitGoalUnit;
  goalTarget: number;
  todayDate?: Date;
}): DailyHabitDatum[] {
  const todayKey = getLocalDateKey(params.todayDate);
  const dailyTotals = aggregateDailySessions(params.sessions);
  const days: DailyHabitDatum[] = [];

  for (let offset = -29; offset <= 0; offset += 1) {
    const key = addDaysToLocalKey(todayKey, offset);
    const totals = dailyTotals.get(key) ?? { activeSeconds: 0, pagesRead: 0 };
    const [, month, day] = key.split('-');
    days.push({
      localDate: key,
      label: `${month}/${day}`,
      activeSeconds: totals.activeSeconds,
      minutes: Math.round((totals.activeSeconds / 60) * 10) / 10,
      pagesRead: totals.pagesRead,
      goalMet: isGoalMetForTotals(
        totals.activeSeconds,
        totals.pagesRead,
        params.goalUnit,
        params.goalTarget,
      ),
    });
  }

  return days;
}

function flattenOutline(nodes: OutlineNode[]): { title: string; pageNumber: number }[] {
  const flat: { title: string; pageNumber: number }[] = [];
  for (const node of nodes) {
    if (node.pageNumber !== null) {
      flat.push({ title: node.title, pageNumber: node.pageNumber });
    }
    if (node.children.length > 0) {
      flat.push(...flattenOutline(node.children));
    }
  }
  return flat.sort((a, b) => a.pageNumber - b.pageNumber);
}

const DEFAULT_SECONDS_PER_PAGE = 110;

export function estimateReadingTimeLeft(params: {
  sessions: ReadingSession[];
  currentPage: number;
  totalPages: number;
  outline: OutlineNode[];
}): ReadingEstimate {
  let totalSeconds = 0;
  let totalPagesRead = 0;

  for (const s of params.sessions) {
    totalSeconds += s.activeSeconds;
    totalPagesRead += s.pagesRead;
  }

  const isCalibrated = totalPagesRead >= 3 && totalSeconds >= 30;
  const rawPace = isCalibrated ? totalSeconds / totalPagesRead : DEFAULT_SECONDS_PER_PAGE;
  const secondsPerPage = Math.min(600, Math.max(15, Math.round(rawPace)));

  const remainingBookPages = Math.max(0, params.totalPages - params.currentPage);
  const bookSecondsLeft = remainingBookPages * secondsPerPage;

  const flatOutline = flattenOutline(params.outline);
  let chapterTitle: string | null = null;
  let chapterSecondsLeft: number | null = null;

  if (flatOutline.length > 0) {
    let activeIdx = -1;
    for (let i = 0; i < flatOutline.length; i += 1) {
      if (flatOutline[i].pageNumber <= params.currentPage) {
        activeIdx = i;
      } else {
        break;
      }
    }

    if (activeIdx >= 0) {
      chapterTitle = flatOutline[activeIdx].title;
      const nextChapter = flatOutline
        .slice(activeIdx + 1)
        .find((item) => item.pageNumber > params.currentPage);
      const chapterEndPage = nextChapter ? nextChapter.pageNumber - 1 : params.totalPages;
      const remainingChapterPages = Math.max(0, chapterEndPage - params.currentPage);
      chapterSecondsLeft = remainingChapterPages * secondsPerPage;
    }
  }

  return {
    secondsPerPage,
    isCalibrated,
    bookSecondsLeft,
    chapterSecondsLeft,
    chapterTitle,
  };
}

export interface ExtendedReadingMetrics {
  activeDaysLast30: number;
  goalHitDaysLast30: number;
  consistencyPercentLast30: number;
  totalSecondsLast7: number;
  totalPagesLast7: number;
  totalSecondsLast30: number;
  totalPagesLast30: number;
  averageMinutesPerActiveDay: number;
  averagePagesPerHour: number | null;
  bestDayLast30: {
    localDate: string;
    label: string;
    minutes: number;
    pagesRead: number;
  } | null;
}

export function computeExtendedStats(params: {
  chartData: DailyHabitDatum[];
  sessions: ReadingSession[];
}): ExtendedReadingMetrics {
  let activeDaysLast30 = 0;
  let goalHitDaysLast30 = 0;
  let totalSecondsLast30 = 0;
  let totalPagesLast30 = 0;
  let bestDayLast30: ExtendedReadingMetrics['bestDayLast30'] = null;

  for (const day of params.chartData) {
    totalSecondsLast30 += day.activeSeconds;
    totalPagesLast30 += day.pagesRead;
    if (day.activeSeconds > 0 || day.pagesRead > 0) {
      activeDaysLast30 += 1;
    }
    if (day.goalMet) {
      goalHitDaysLast30 += 1;
    }
    if (
      day.activeSeconds > 0 &&
      (!bestDayLast30 || day.activeSeconds > bestDayLast30.minutes * 60)
    ) {
      bestDayLast30 = {
        localDate: day.localDate,
        label: day.label,
        minutes: Math.round(day.activeSeconds / 60),
        pagesRead: day.pagesRead,
      };
    }
  }

  const last7 = params.chartData.slice(-7);
  const totalSecondsLast7 = last7.reduce((sum, d) => sum + d.activeSeconds, 0);
  const totalPagesLast7 = last7.reduce((sum, d) => sum + d.pagesRead, 0);

  const denominator = Math.max(1, params.chartData.length);
  const consistencyPercentLast30 = Math.round((goalHitDaysLast30 / denominator) * 100);
  const averageMinutesPerActiveDay =
    activeDaysLast30 > 0 ? Math.round(totalSecondsLast30 / 60 / activeDaysLast30) : 0;

  const allSeconds = params.sessions.reduce((sum, s) => sum + s.activeSeconds, 0);
  const allPages = params.sessions.reduce((sum, s) => sum + s.pagesRead, 0);
  const averagePagesPerHour =
    allSeconds >= 60 && allPages >= 2
      ? Math.round((allPages / (allSeconds / 3600)) * 10) / 10
      : null;

  return {
    activeDaysLast30,
    goalHitDaysLast30,
    consistencyPercentLast30,
    totalSecondsLast7,
    totalPagesLast7,
    totalSecondsLast30,
    totalPagesLast30,
    averageMinutesPerActiveDay,
    averagePagesPerHour,
    bestDayLast30,
  };
}

export function formatDurationShort(totalSeconds: number): string {
  const safe = Math.max(0, Math.round(totalSeconds));
  if (safe < 60) return '< 1 min';
  const totalMinutes = Math.round(safe / 60);
  if (totalMinutes < 60) return `${totalMinutes} min`;
  const hours = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;
  return mins > 0 ? `${hours}h ${mins}m` : `${hours}h`;
}

export interface HeatmapDayCell {
  localDate: string;
  activeSeconds: number;
  minutes: number;
  pagesRead: number;
  level: 0 | 1 | 2 | 3 | 4;
}

/**
 * Builds 364/365 local calendar cells (52–53 weeks) for a GitHub-style reading heatmap.
 */
export function buildYearlyHeatmapData(params: {
  sessions: ReadingSession[];
  goalUnit: HabitGoalUnit;
  goalTarget: number;
  todayDate?: Date;
}): HeatmapDayCell[] {
  const todayKey = getLocalDateKey(params.todayDate);
  const dailyTotals = aggregateDailySessions(params.sessions);
  const safeTarget = Math.max(1, params.goalTarget);
  const cells: HeatmapDayCell[] = [];

  for (let offset = -363; offset <= 0; offset += 1) {
    const key = addDaysToLocalKey(todayKey, offset);
    const totals = dailyTotals.get(key) ?? { activeSeconds: 0, pagesRead: 0 };
    const minutes = Math.round(totals.activeSeconds / 60);
    const metricValue = params.goalUnit === 'minutes' ? totals.activeSeconds / 60 : totals.pagesRead;
    const ratio = metricValue / safeTarget;

    let level: 0 | 1 | 2 | 3 | 4;
    if (metricValue <= 0) level = 0;
    else if (ratio < 0.5) level = 1;
    else if (ratio < 1) level = 2;
    else if (ratio < 1.5) level = 3;
    else level = 4;

    cells.push({
      localDate: key,
      activeSeconds: totals.activeSeconds,
      minutes,
      pagesRead: totals.pagesRead,
      level,
    });
  }

  return cells;
}

export function readYearlyBookGoal(userId: string): number {
  if (typeof window === 'undefined' || !window.localStorage) return 12;
  try {
    const raw = window.localStorage.getItem(`dogear:yearly_goal:${userId}`);
    const parsed = raw ? Number.parseInt(raw, 10) : NaN;
    return Number.isFinite(parsed) && parsed >= 1 && parsed <= 365 ? parsed : 12;
  } catch {
    return 12;
  }
}

export function writeYearlyBookGoal(userId: string, goal: number): number {
  const clamped = Math.min(365, Math.max(1, Math.round(goal)));
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.setItem(`dogear:yearly_goal:${userId}`, String(clamped));
    } catch {
      // Ignore storage quota issues cleanly.
    }
  }
  return clamped;
}
