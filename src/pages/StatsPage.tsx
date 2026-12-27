import { useEffect, useMemo, useState } from 'react';
import type { User } from '@supabase/supabase-js';
import {
  ArrowLeft,
  Award,
  BookA,
  BookOpen,
  CalendarCheck2,
  CheckCircle2,
  Clock,
  Flame,
  Loader2,
  Sparkles,
  Target,
  Trophy,
} from 'lucide-react';
import { calculateProgressPercent, isBookCompleted } from '../lib/bookFormatters';
import { fetchAllUserWordDefinitions } from '../lib/dictionaryApi';
import type { BookWithProgress } from '../lib/libraryApi';
import {
  buildLast30DaysChartData,
  buildYearlyHeatmapData,
  computeExtendedStats,
  computeStreaks,
  formatDurationShort,
  readYearlyBookGoal,
  writeYearlyBookGoal,
} from '../lib/habitStats';
import { fetchReadingSessions } from '../lib/sessionsApi';
import { createDefaultUserSettings, fetchUserSettings, saveUserSettings } from '../lib/settingsApi';
import { ThemeToggle } from '../components/layout/ThemeToggle';
import type { HabitGoalUnit, ReaderTheme, ReadingSession, UserSettings } from '../types/domain';

interface StatsPageProps {
  user: User;
  books: BookWithProgress[];
  theme?: ReaderTheme;
  onThemeChange?: (nextTheme: ReaderTheme) => void;
  onBack: () => void;
}

export function StatsPage({ user, books, theme = 'day', onThemeChange, onBack }: StatsPageProps) {
  const [sessions, setSessions] = useState<ReadingSession[]>([]);
  const [settings, setSettings] = useState<UserSettings>(() => createDefaultUserSettings(user.id));
  const [savedWordsCount, setSavedWordsCount] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [savingGoal, setSavingGoal] = useState(false);

  const [goalUnit, setGoalUnit] = useState<HabitGoalUnit>('minutes');
  const [goalTarget, setGoalTarget] = useState('20');
  const [yearlyGoal, setYearlyGoal] = useState(() => readYearlyBookGoal(user.id));
  const [yearlyGoalDraft, setYearlyGoalDraft] = useState(() => String(readYearlyBookGoal(user.id)));

  useEffect(() => {
    let active = true;
    Promise.all([
      fetchReadingSessions(user.id),
      fetchUserSettings(user.id).catch(() => createDefaultUserSettings(user.id)),
    ])
      .then(([loadedSessions, loadedSettings]) => {
        if (!active) return;
        setSessions(loadedSessions);
        setSettings(loadedSettings);
        setGoalUnit(loadedSettings.dailyGoalUnit);
        setGoalTarget(String(loadedSettings.dailyGoalTarget));
        setLoading(false);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Could not load reading stats.');
        setLoading(false);
      });

    void fetchAllUserWordDefinitions(user.id)
      .then((items) => {
        if (active) setSavedWordsCount(items.length);
      })
      .catch(() => null);

    return () => {
      active = false;
    };
  }, [user.id]);

  const streaks = useMemo(
    () =>
      computeStreaks({
        sessions,
        goalUnit: settings.dailyGoalUnit,
        goalTarget: settings.dailyGoalTarget,
      }),
    [sessions, settings.dailyGoalTarget, settings.dailyGoalUnit],
  );

  const chartData = useMemo(
    () =>
      buildLast30DaysChartData({
        sessions,
        goalUnit: settings.dailyGoalUnit,
        goalTarget: settings.dailyGoalTarget,
      }),
    [sessions, settings.dailyGoalTarget, settings.dailyGoalUnit],
  );

  const extended = useMemo(
    () => computeExtendedStats({ chartData, sessions }),
    [chartData, sessions],
  );

  const heatmapCells = useMemo(
    () =>
      buildYearlyHeatmapData({
        sessions,
        goalUnit: settings.dailyGoalUnit,
        goalTarget: settings.dailyGoalTarget,
      }),
    [sessions, settings.dailyGoalTarget, settings.dailyGoalUnit],
  );

  const heatmapWeeks = useMemo(() => {
    const weeks: (typeof heatmapCells)[] = [];
    for (let i = 0; i < heatmapCells.length; i += 7) {
      weeks.push(heatmapCells.slice(i, i + 7));
    }
    return weeks;
  }, [heatmapCells]);

  const currentYear = new Date().getFullYear();

  const chartMax = useMemo(() => {
    const values = chartData.map((d) =>
      settings.dailyGoalUnit === 'minutes' ? d.minutes : d.pagesRead,
    );
    return Math.max(settings.dailyGoalTarget, ...values, 1);
  }, [chartData, settings.dailyGoalTarget, settings.dailyGoalUnit]);

  const goalLineBottomPercent = Math.min(
    100,
    Math.max(4, Math.round((settings.dailyGoalTarget / chartMax) * 100)),
  );

  const totalSecondsAllTime = useMemo(
    () => sessions.reduce((sum, s) => sum + s.activeSeconds, 0),
    [sessions],
  );
  const totalPagesAllTime = useMemo(
    () => sessions.reduce((sum, s) => sum + s.pagesRead, 0),
    [sessions],
  );

  const completedBooksCount = useMemo(
    () => books.filter((b) => isBookCompleted(b.progress?.currentPage ?? null, b.totalPages)).length,
    [books],
  );
  const inProgressBooksCount = useMemo(
    () =>
      books.filter(
        (b) =>
          (b.progress?.currentPage ?? 0) > 0 &&
          !isBookCompleted(b.progress?.currentPage ?? null, b.totalPages),
      ).length,
    [books],
  );

  const bookMap = useMemo(() => new Map(books.map((b) => [b.id, b])), [books]);

  const perBookTotals = useMemo(() => {
    const map = new Map<string, { seconds: number; pages: number }>();
    for (const s of sessions) {
      const prev = map.get(s.bookId) ?? { seconds: 0, pages: 0 };
      map.set(s.bookId, {
        seconds: prev.seconds + s.activeSeconds,
        pages: prev.pages + s.pagesRead,
      });
    }
    return Array.from(map.entries())
      .map(([bookId, stats]) => {
        const book = bookMap.get(bookId) ?? null;
        const currentPage = book?.progress?.currentPage ?? null;
        const totalPages = book?.totalPages ?? 0;
        return {
          bookId,
          title: book?.title ?? 'Removed book',
          percent: calculateProgressPercent(currentPage, totalPages),
          completed: isBookCompleted(currentPage, totalPages),
          ...stats,
        };
      })
      .sort((a, b) => b.seconds - a.seconds);
  }, [bookMap, sessions]);

  async function handleSaveGoal(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsed = Number.parseInt(goalTarget, 10);
    if (!Number.isFinite(parsed) || parsed < 1) return;

    setSavingGoal(true);
    setError(null);
    try {
      const updated = await saveUserSettings({
        ...settings,
        dailyGoalUnit: goalUnit,
        dailyGoalTarget: parsed,
      });
      setSettings(updated);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to save goal.');
    } finally {
      setSavingGoal(false);
    }
  }

  const todayCurrentValue =
    settings.dailyGoalUnit === 'minutes' ? streaks.todayMinutes : streaks.todayPages;
  const todayPercent = Math.min(
    100,
    Math.round((todayCurrentValue / Math.max(1, settings.dailyGoalTarget)) * 100),
  );
  const remainingToday = Math.max(0, settings.dailyGoalTarget - todayCurrentValue);
  const isPersonalBest =
    streaks.currentStreak > 0 && streaks.currentStreak === streaks.longestStreak;

  const insightLine = useMemo(() => {
    if (extended.goalHitDaysLast30 >= 20) {
      return `Steady rhythm — you met your goal on ${extended.goalHitDaysLast30} of the last 30 days.`;
    }
    if (streaks.todayGoalMet) {
      return extended.averagePagesPerHour !== null
        ? `Today's goal is locked in. Your average reading pace is ${extended.averagePagesPerHour} pages/hr.`
        : "Today's goal is locked in — enjoy your next chapter at your own pace.";
    }
    if (streaks.currentStreak > 0) {
      return `${remainingToday} more ${settings.dailyGoalUnit === 'minutes' ? 'min' : 'pages'} today keeps your ${streaks.currentStreak}-day streak going.`;
    }
    if (extended.activeDaysLast30 > 0) {
      return `You read on ${extended.activeDaysLast30} days in the last month. A short session today starts a new streak.`;
    }
    return 'Open any book for a few quiet minutes to begin tracking your habit.';
  }, [
    extended.activeDaysLast30,
    extended.averagePagesPerHour,
    extended.goalHitDaysLast30,
    remainingToday,
    settings.dailyGoalUnit,
    streaks.currentStreak,
    streaks.todayGoalMet,
  ]);

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      <header className="border-b border-[var(--border-subtle)] bg-[var(--bg-surface)]">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onBack}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] px-3 py-1.5 text-xs font-medium hover:bg-[var(--bg-elevated)]"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              Library
            </button>
            <h1 className="font-serif text-lg font-medium tracking-tight">
              Reading Habit &amp; Stats
            </h1>
          </div>
          <div className="flex items-center gap-3">
            <span className="hidden text-xs text-[var(--text-secondary)] sm:inline">
              Local dates
            </span>
            {onThemeChange && <ThemeToggle theme={theme} onChange={onThemeChange} />}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl space-y-4 px-4 py-5 sm:px-6">
        {error && (
          <div
            role="alert"
            className="rounded-xl border border-[var(--danger-border)] bg-[var(--danger-bg)] px-4 py-3 text-sm text-[var(--danger-text)]"
          >
            {error}
          </div>
        )}

        {loading ? (
          <div className="flex justify-center py-20">
            <Loader2 className="h-7 w-7 animate-spin text-[var(--accent-primary)]" />
          </div>
        ) : (
          <>
            {/* Hero summary row */}
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
                <div className="flex items-center justify-between text-xs text-[var(--text-secondary)]">
                  <span>Today&apos;s goal</span>
                  <Target className="h-4 w-4 text-[var(--accent-primary)]" aria-hidden="true" />
                </div>
                <p className="mt-1.5 text-2xl font-semibold">
                  {todayCurrentValue} / {settings.dailyGoalTarget}{' '}
                  <span className="text-xs font-normal text-[var(--text-secondary)]">
                    {settings.dailyGoalUnit}
                  </span>
                </p>
                <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-elevated)]">
                  <div
                    className={`h-full rounded-full transition-all ${
                      streaks.todayGoalMet
                        ? 'bg-emerald-600 dark:bg-emerald-400'
                        : 'bg-[var(--accent-primary)]'
                    }`}
                    style={{ width: `${todayPercent}%` }}
                  />
                </div>
                {streaks.todayGoalMet && (
                  <p className="mt-1.5 inline-flex items-center gap-1 text-[11px] font-medium text-[var(--success-text)]">
                    <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                    Goal complete today
                  </p>
                )}
              </div>

              <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
                <div className="flex items-center justify-between text-xs text-[var(--text-secondary)]">
                  <span>Current streak</span>
                  <Flame className="h-4 w-4 text-amber-600" aria-hidden="true" />
                </div>
                <p className="mt-1.5 text-2xl font-semibold">
                  {streaks.currentStreak}{' '}
                  <span className="text-xs font-normal text-[var(--text-secondary)]">
                    {streaks.currentStreak === 1 ? 'day' : 'days'}
                  </span>
                </p>
                {isPersonalBest && (
                  <p className="mt-1.5 inline-flex items-center gap-1 text-[11px] font-medium text-amber-700 dark:text-amber-400">
                    <Sparkles className="h-3 w-3" aria-hidden="true" />
                    Personal best!
                  </p>
                )}
              </div>

              <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
                <div className="flex items-center justify-between text-xs text-[var(--text-secondary)]">
                  <span>Longest streak</span>
                  <Award className="h-4 w-4 text-[var(--accent-primary)]" aria-hidden="true" />
                </div>
                <p className="mt-1.5 text-2xl font-semibold">
                  {streaks.longestStreak}{' '}
                  <span className="text-xs font-normal text-[var(--text-secondary)]">
                    {streaks.longestStreak === 1 ? 'day' : 'days'}
                  </span>
                </p>
                <p className="mt-1.5 text-[11px] text-[var(--text-secondary)]">
                  All-time record
                </p>
              </div>

              <div
                className={`rounded-2xl border bg-[var(--bg-surface)] p-4 ${
                  completedBooksCount > 0
                    ? 'border-[var(--success-border)]'
                    : 'border-[var(--border-subtle)]'
                }`}
              >
                <div className="flex items-center justify-between text-xs text-[var(--text-secondary)]">
                  <span>Books finished</span>
                  <Trophy
                    className={`h-4 w-4 ${
                      completedBooksCount > 0
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-[var(--accent-primary)]'
                    }`}
                    aria-hidden="true"
                  />
                </div>
                <p className="mt-1.5 text-2xl font-semibold">
                  {completedBooksCount}{' '}
                  <span className="text-xs font-normal text-[var(--text-secondary)]">
                    of {books.length}
                  </span>
                </p>
                <p className="mt-1.5 text-[11px] text-[var(--text-secondary)]">
                  {books.length === 0
                    ? 'Upload a book to begin'
                    : `${inProgressBooksCount} currently reading`}
                </p>
              </div>
            </div>

            {/* Insight metrics row */}
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
                <div className="flex items-center justify-between text-xs text-[var(--text-secondary)]">
                  <span>30-day consistency</span>
                  <CalendarCheck2 className="h-4 w-4 text-[var(--accent-primary)]" aria-hidden="true" />
                </div>
                <p className="mt-1.5 text-xl font-semibold">{extended.consistencyPercentLast30}%</p>
                <p className="mt-1 text-[11px] text-[var(--text-secondary)]">
                  {extended.goalHitDaysLast30}/30 goal days · {extended.activeDaysLast30} active
                </p>
              </div>

              <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
                <div className="flex items-center justify-between text-xs text-[var(--text-secondary)]">
                  <span>Avg / reading day</span>
                  <Clock className="h-4 w-4 text-[var(--accent-primary)]" aria-hidden="true" />
                </div>
                <p className="mt-1.5 text-xl font-semibold">
                  {extended.averageMinutesPerActiveDay}{' '}
                  <span className="text-xs font-normal text-[var(--text-secondary)]">min</span>
                </p>
                <p className="mt-1 text-[11px] text-[var(--text-secondary)]">
                  Last 7d: {formatDurationShort(extended.totalSecondsLast7)} ·{' '}
                  {extended.totalPagesLast7}p
                </p>
              </div>

              <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
                <div className="flex items-center justify-between text-xs text-[var(--text-secondary)]">
                  <span>Best day (30d)</span>
                  <Sparkles className="h-4 w-4 text-amber-600" aria-hidden="true" />
                </div>
                <p className="mt-1.5 text-xl font-semibold">
                  {extended.bestDayLast30 ? `${extended.bestDayLast30.minutes} min` : '—'}
                </p>
                <p className="mt-1 text-[11px] text-[var(--text-secondary)]">
                  {extended.bestDayLast30
                    ? `${extended.bestDayLast30.label} · ${extended.bestDayLast30.pagesRead} pages`
                    : 'Log a session to set one'}
                </p>
              </div>

              <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
                <div className="flex items-center justify-between text-xs text-[var(--text-secondary)]">
                  <span>Total logged</span>
                  <BookOpen className="h-4 w-4 text-[var(--accent-primary)]" aria-hidden="true" />
                </div>
                <p className="mt-1.5 text-xl font-semibold">
                  {formatDurationShort(totalSecondsAllTime)}
                </p>
                <p className="mt-1 flex flex-wrap items-center gap-x-2 text-[11px] text-[var(--text-secondary)]">
                  <span>{totalPagesAllTime} pages read</span>
                  {extended.averagePagesPerHour !== null && (
                    <span>· {extended.averagePagesPerHour} p/hr</span>
                  )}
                  {savedWordsCount !== null && savedWordsCount > 0 && (
                    <span className="inline-flex items-center gap-0.5">
                      · <BookA className="h-3 w-3" aria-hidden="true" /> {savedWordsCount}{' '}
                      {savedWordsCount === 1 ? 'word' : 'words'}
                    </span>
                  )}
                </p>
              </div>
            </div>

            {/* Calm insight line */}
            <div className="flex items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--accent-soft)]/50 px-4 py-2.5 text-xs text-[var(--text-primary)]">
              <Sparkles className="h-3.5 w-3.5 shrink-0 text-[var(--accent-primary)]" aria-hidden="true" />
              <span>{insightLine}</span>
            </div>

            {/* 30-Day Activity Chart */}
            <section
              aria-label="30-day reading chart"
              className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-semibold">Last 30 days</h2>
                <div className="flex flex-wrap items-center gap-3 text-[11px] text-[var(--text-secondary)]">
                  <span className="inline-flex items-center gap-1">
                    <span className="h-2.5 w-2.5 rounded-xs bg-[var(--accent-primary)]" />
                    Goal met
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="h-2.5 w-2.5 rounded-xs bg-[var(--accent-soft)]" />
                    Some reading
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="h-2.5 w-2.5 rounded-xs bg-[var(--bg-elevated)]" />
                    No reading
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="w-3 border-t border-dashed border-[var(--accent-primary)]" />
                    Target ({settings.dailyGoalTarget} {settings.dailyGoalUnit})
                  </span>
                </div>
              </div>

              <div className="relative mt-5 h-44">
                {/* Dashed target line */}
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-0 z-10 border-t border-dashed border-[var(--accent-primary)]/60"
                  style={{ bottom: `${goalLineBottomPercent}%` }}
                />

                <div
                  className="relative flex h-full items-end gap-1"
                  role="img"
                  aria-label="30 day reading bar chart"
                >
                  {chartData.map((day) => {
                    const val =
                      settings.dailyGoalUnit === 'minutes' ? day.minutes : day.pagesRead;
                    const heightPercent = Math.max(4, Math.round((val / chartMax) * 100));
                    return (
                      <div
                        key={day.localDate}
                        className="group relative flex flex-1 flex-col items-center justify-end"
                        style={{ height: '100%' }}
                      >
                        <div
                          title={`${day.localDate}: ${day.minutes} min, ${day.pagesRead} pages${day.goalMet ? ' (goal met)' : ''}`}
                          className={`w-full rounded-t-sm transition-all group-hover:opacity-85 ${
                            day.goalMet
                              ? 'bg-[var(--accent-primary)]'
                              : val > 0
                                ? 'bg-[var(--accent-soft)]'
                                : 'bg-[var(--bg-elevated)]'
                          }`}
                          style={{ height: `${heightPercent}%` }}
                        />
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="mt-2 flex justify-between text-[10px] text-[var(--text-secondary)]">
                <span>{chartData[0]?.label}</span>
                <span>{chartData[14]?.label}</span>
                <span>Today ({chartData[29]?.label})</span>
              </div>
            </section>

            {/* Full-width 52-Week Reading Heatmap (zero scrollbar across desktop & tablet) */}
            <section
              aria-label="365-day reading heatmap"
              className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-semibold">Reading consistency (52 weeks)</h2>
                  <p className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
                    Every square represents one day in your local timezone.
                  </p>
                </div>
                <div className="flex items-center gap-1 text-[10px] text-[var(--text-secondary)]">
                  <span>Less</span>
                  <span
                    title="No reading"
                    className="h-2.5 w-2.5 rounded-[2px] border border-[var(--border-subtle)]/80 bg-transparent"
                  />
                  <span
                    title="Under 50% of daily goal"
                    className="h-2.5 w-2.5 rounded-[2px] bg-[var(--heatmap-1)]"
                  />
                  <span
                    title="50–99% of daily goal"
                    className="h-2.5 w-2.5 rounded-[2px] bg-[var(--heatmap-2)]"
                  />
                  <span
                    title="Goal met (100–149%)"
                    className="h-2.5 w-2.5 rounded-[2px] bg-[var(--heatmap-3)]"
                  />
                  <span
                    title="150%+ of daily goal"
                    className="h-2.5 w-2.5 rounded-[2px] bg-[var(--heatmap-4)]"
                  />
                  <span>More</span>
                </div>
              </div>

              <div
                className="mt-4 grid w-full gap-[2px] sm:gap-[3px]"
                style={{ gridTemplateColumns: `repeat(${heatmapWeeks.length}, minmax(0, 1fr))` }}
                role="img"
                aria-label="52 week reading heatmap"
              >
                {heatmapWeeks.map((week, wIdx) => (
                  <div key={wIdx} className="grid gap-[2px] sm:gap-[3px]">
                    {week.map((cell) => {
                      const toneClass =
                        cell.level === 0
                          ? 'border border-[var(--border-subtle)]/80 bg-transparent'
                          : cell.level === 1
                            ? 'bg-[var(--heatmap-1)]'
                            : cell.level === 2
                              ? 'bg-[var(--heatmap-2)]'
                              : cell.level === 3
                                ? 'bg-[var(--heatmap-3)]'
                                : 'bg-[var(--heatmap-4)]';
                      return (
                        <span
                          key={cell.localDate}
                          title={
                            cell.level === 0
                              ? `${cell.localDate}: No reading`
                              : `${cell.localDate}: ${cell.minutes} min, ${cell.pagesRead} pages`
                          }
                          className={`block aspect-square w-full rounded-[2px] ${toneClass}`}
                        />
                      );
                    })}
                  </div>
                ))}
              </div>
            </section>

            {/* Yearly Reading Goal Ring + Daily Goal Configuration */}
            <div className="grid gap-4 lg:grid-cols-2">
              <section
                aria-label="Yearly reading goal"
                className="flex flex-col items-center justify-between gap-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 text-center"
              >
                <div className="w-full text-left">
                  <h2 className="text-sm font-semibold">{currentYear} Reading Goal</h2>
                  <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                    Finished books across your bookshelf this year.
                  </p>
                </div>

                {(() => {
                  const pct = Math.min(
                    100,
                    Math.round((completedBooksCount / Math.max(1, yearlyGoal)) * 100),
                  );
                  const r = 44;
                  const circ = 2 * Math.PI * r;
                  const offset = circ * (1 - pct / 100);
                  return (
                    <div className="relative flex h-28 w-28 items-center justify-center">
                      <svg className="h-28 w-28 -rotate-90" viewBox="0 0 112 112" aria-hidden="true">
                        <circle
                          cx="56"
                          cy="56"
                          r={r}
                          fill="none"
                          stroke="var(--bg-elevated)"
                          strokeWidth="10"
                        />
                        <circle
                          cx="56"
                          cy="56"
                          r={r}
                          fill="none"
                          stroke={pct >= 100 ? '#10b981' : 'var(--accent-primary)'}
                          strokeWidth="10"
                          strokeLinecap="round"
                          strokeDasharray={circ}
                          strokeDashoffset={offset}
                        />
                      </svg>
                      <div className="absolute inset-0 flex flex-col items-center justify-center">
                        <span className="text-xl font-semibold">
                          {completedBooksCount}/{yearlyGoal}
                        </span>
                        <span className="text-[10px] text-[var(--text-secondary)]">{pct}%</span>
                      </div>
                    </div>
                  );
                })()}

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    const parsed = Number.parseInt(yearlyGoalDraft, 10);
                    if (!Number.isFinite(parsed) || parsed < 1) return;
                    const saved = writeYearlyBookGoal(user.id, parsed);
                    setYearlyGoal(saved);
                    setYearlyGoalDraft(String(saved));
                  }}
                  className="flex items-center gap-2 text-xs"
                >
                  <label htmlFor="yearly-goal-input" className="text-[var(--text-secondary)]">
                    Target
                  </label>
                  <input
                    id="yearly-goal-input"
                    type="number"
                    min={1}
                    max={365}
                    value={yearlyGoalDraft}
                    onChange={(e) => setYearlyGoalDraft(e.target.value)}
                    className="w-16 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2 py-1 text-center outline-none focus:border-[var(--accent-primary)]"
                  />
                  <button
                    type="submit"
                    className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-1 font-medium hover:opacity-90"
                  >
                    Save
                  </button>
                </form>
              </section>

              {/* Daily Goal Configuration */}
              <form
                onSubmit={(e) => void handleSaveGoal(e)}
                className="flex flex-col justify-between gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5"
              >
                <div>
                  <h2 className="text-sm font-semibold">Daily reading goal</h2>
                  <p className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)]">
                    Streaks count days where you meet this goal in your local timezone.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <label htmlFor="goal-target-input" className="sr-only">
                    Daily goal amount
                  </label>
                  <input
                    id="goal-target-input"
                    type="number"
                    min={1}
                    max={600}
                    value={goalTarget}
                    onChange={(e) => setGoalTarget(e.target.value)}
                    className="w-20 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-center outline-none focus:border-[var(--accent-primary)]"
                  />

                  <label htmlFor="goal-unit-select" className="sr-only">
                    Daily goal unit
                  </label>
                  <select
                    id="goal-unit-select"
                    value={goalUnit}
                    onChange={(e) => setGoalUnit(e.target.value as HabitGoalUnit)}
                    className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-1.5 outline-none"
                  >
                    <option value="minutes">Minutes / day</option>
                    <option value="pages">Pages / day</option>
                  </select>

                  <button
                    type="submit"
                    disabled={savingGoal}
                    className="rounded-lg bg-[var(--accent-primary)] px-3.5 py-1.5 font-medium text-white disabled:opacity-60"
                  >
                    {savingGoal ? 'Saving...' : 'Update goal'}
                  </button>
                </div>
              </form>
            </div>

            {/* Per-book time breakdown (full width, clean & spacious) */}
            <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5">
              <h2 className="text-sm font-semibold">Time by book</h2>
              {perBookTotals.length === 0 ? (
                <p className="mt-3 text-xs text-[var(--text-secondary)]">
                  Reading sessions will appear here once you spend time inside a book.
                </p>
              ) : (
                <ul className="mt-3 space-y-3 text-xs">
                  {perBookTotals.map((row) => (
                    <li key={row.bookId} className="space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-1.5">
                          <span className="truncate font-medium text-[var(--text-primary)]">
                            {row.title}
                          </span>
                          {row.completed && (
                            <span className="inline-flex shrink-0 items-center gap-0.5 rounded-full border border-[var(--success-border)] bg-[var(--success-bg)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--success-text)]">
                              <Trophy className="h-2.5 w-2.5" aria-hidden="true" />
                              Finished
                            </span>
                          )}
                        </div>
                        <span className="shrink-0 text-[var(--text-secondary)]">
                          {formatDurationShort(row.seconds)} · {row.pages} pages
                        </span>
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-elevated)]">
                        <div
                          className={`h-full rounded-full transition-all ${
                            row.completed
                              ? 'bg-emerald-600 dark:bg-emerald-400'
                              : 'bg-[var(--accent-primary)]'
                          }`}
                          style={{ width: `${row.percent}%` }}
                        />
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </>
        )}
      </main>
    </div>
  );
}
