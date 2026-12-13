import { useEffect, useMemo, useState } from 'react';
import type { User } from '@supabase/supabase-js';
import { ArrowLeft, BookOpen, CheckCircle2, Flame, Loader2, Target, Trophy } from 'lucide-react';
import type { BookWithProgress } from '../lib/libraryApi';
import {
  buildLast30DaysChartData,
  computeStreaks,
  formatDurationShort,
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
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [savingGoal, setSavingGoal] = useState(false);

  const [goalUnit, setGoalUnit] = useState<HabitGoalUnit>('minutes');
  const [goalTarget, setGoalTarget] = useState('20');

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

  const chartMax = useMemo(() => {
    const values = chartData.map((d) =>
      settings.dailyGoalUnit === 'minutes' ? d.minutes : d.pagesRead,
    );
    return Math.max(settings.dailyGoalTarget, ...values, 1);
  }, [chartData, settings.dailyGoalTarget, settings.dailyGoalUnit]);

  const totalSecondsAllTime = useMemo(
    () => sessions.reduce((sum, s) => sum + s.activeSeconds, 0),
    [sessions],
  );
  const totalPagesAllTime = useMemo(
    () => sessions.reduce((sum, s) => sum + s.pagesRead, 0),
    [sessions],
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
      .map(([bookId, stats]) => ({
        bookId,
        title: bookMap.get(bookId)?.title ?? 'Removed book',
        ...stats,
      }))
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

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      <header className="border-b border-[var(--border-subtle)] bg-[var(--bg-surface)]">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-6 py-4">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onBack}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] px-3 py-1.5 text-xs font-medium hover:bg-[var(--bg-elevated)]"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              Library
            </button>
            <h1 className="text-lg font-semibold tracking-tight">Reading Habit &amp; Stats</h1>
          </div>
          <div className="flex items-center gap-3">
            <span className="text-xs text-[var(--text-secondary)]">Local dates</span>
            {onThemeChange && <ThemeToggle theme={theme} onChange={onThemeChange} />}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl space-y-6 px-6 py-8">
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
            {/* Summary Cards */}
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5">
                <div className="flex items-center justify-between text-xs text-[var(--text-secondary)]">
                  <span>Today&apos;s goal</span>
                  <Target className="h-4 w-4 text-[var(--accent-primary)]" aria-hidden="true" />
                </div>
                <p className="mt-2 text-2xl font-semibold">
                  {todayCurrentValue} / {settings.dailyGoalTarget}{' '}
                  <span className="text-sm font-normal text-[var(--text-secondary)]">
                    {settings.dailyGoalUnit}
                  </span>
                </p>
                <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-elevated)]">
                  <div
                    className="h-full rounded-full bg-[var(--accent-primary)] transition-all"
                    style={{ width: `${todayPercent}%` }}
                  />
                </div>
                {streaks.todayGoalMet && (
                  <p className="mt-2 inline-flex items-center gap-1 text-[11px] font-medium text-[var(--success-text)]">
                    <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                    Goal complete today
                  </p>
                )}
              </div>

              <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5">
                <div className="flex items-center justify-between text-xs text-[var(--text-secondary)]">
                  <span>Current streak</span>
                  <Flame className="h-4 w-4 text-amber-600" aria-hidden="true" />
                </div>
                <p className="mt-2 text-2xl font-semibold">
                  {streaks.currentStreak}{' '}
                  <span className="text-sm font-normal text-[var(--text-secondary)]">
                    {streaks.currentStreak === 1 ? 'day' : 'days'}
                  </span>
                </p>
              </div>

              <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5">
                <div className="flex items-center justify-between text-xs text-[var(--text-secondary)]">
                  <span>Longest streak</span>
                  <Trophy className="h-4 w-4 text-[var(--accent-primary)]" aria-hidden="true" />
                </div>
                <p className="mt-2 text-2xl font-semibold">
                  {streaks.longestStreak}{' '}
                  <span className="text-sm font-normal text-[var(--text-secondary)]">
                    {streaks.longestStreak === 1 ? 'day' : 'days'}
                  </span>
                </p>
              </div>

              <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5">
                <div className="flex items-center justify-between text-xs text-[var(--text-secondary)]">
                  <span>Total logged</span>
                  <BookOpen className="h-4 w-4 text-[var(--accent-primary)]" aria-hidden="true" />
                </div>
                <p className="mt-2 text-2xl font-semibold">
                  {formatDurationShort(totalSecondsAllTime)}
                </p>
                <p className="mt-1 text-xs text-[var(--text-secondary)]">
                  {totalPagesAllTime} pages read
                </p>
              </div>
            </div>

            {/* Daily Goal Configuration */}
            <form
              onSubmit={(e) => void handleSaveGoal(e)}
              className="flex flex-wrap items-end justify-between gap-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5"
            >
              <div>
                <h2 className="text-sm font-semibold">Daily reading goal</h2>
                <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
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

            {/* 30-Day Activity Chart */}
            <section
              aria-label="30-day reading chart"
              className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5"
            >
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold">Last 30 days</h2>
                <span className="text-xs text-[var(--text-secondary)]">
                  Target: {settings.dailyGoalTarget} {settings.dailyGoalUnit}
                </span>
              </div>

              <div className="mt-6 flex h-44 items-end gap-1" role="img" aria-label="30 day reading bar chart">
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
                        title={`${day.localDate}: ${day.minutes} min, ${day.pagesRead} pages`}
                        className={`w-full rounded-t-sm transition-all ${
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

              <div className="mt-2 flex justify-between text-[10px] text-[var(--text-secondary)]">
                <span>{chartData[0]?.label}</span>
                <span>{chartData[14]?.label}</span>
                <span>Today ({chartData[29]?.label})</span>
              </div>
            </section>

            {/* Per-book time breakdown */}
            {perBookTotals.length > 0 && (
              <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5">
                <h2 className="text-sm font-semibold">Time by book</h2>
                <ul className="mt-3 divide-y divide-[var(--border-subtle)] text-xs">
                  {perBookTotals.map((row) => (
                    <li key={row.bookId} className="flex items-center justify-between py-2.5">
                      <span className="font-medium text-[var(--text-primary)]">{row.title}</span>
                      <span className="text-[var(--text-secondary)]">
                        {formatDurationShort(row.seconds)} · {row.pages} pages
                      </span>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </>
        )}
      </main>
    </div>
  );
}
