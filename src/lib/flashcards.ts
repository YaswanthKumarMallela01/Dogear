import type { WordDefinition } from '../types/domain';
import { getSupabaseClient } from './supabase';

export type ReviewRating = 'again' | 'hard' | 'good' | 'easy';

export interface WordReviewState {
  definitionId: string;
  reps: number;
  lapses: number;
  intervalDays: number;
  easeFactor: number;
  dueAt: string;
  lastReviewedAt: string | null;
}

interface ReviewRow {
  definition_id: string;
  reps: number;
  lapses: number;
  interval_days: number;
  ease_factor: number;
  due_at: string;
  last_reviewed_at: string | null;
}

function cacheKey(userId: string): string {
  return `dogear:word_reviews:${userId}`;
}

export function createInitialReviewState(definitionId: string, now: Date = new Date()): WordReviewState {
  return {
    definitionId,
    reps: 0,
    lapses: 0,
    intervalDays: 0,
    easeFactor: 2.5,
    dueAt: now.toISOString(),
    lastReviewedAt: null,
  };
}

/**
 * Pure SM-2 spaced-repetition scheduler (deterministic, zero AI).
 */
export function reviewCard(
  current: WordReviewState,
  rating: ReviewRating,
  now: Date = new Date(),
): WordReviewState {
  let reps = current.reps;
  let lapses = current.lapses;
  let intervalDays = current.intervalDays;
  let easeFactor = current.easeFactor;

  if (rating === 'again') {
    reps = 0;
    lapses += 1;
    intervalDays = 0;
    easeFactor = Math.max(1.3, Number((easeFactor - 0.2).toFixed(2)));
  } else if (rating === 'hard') {
    reps += 1;
    intervalDays = reps === 1 ? 1 : Math.max(2, Math.round(intervalDays * 1.2));
    easeFactor = Math.max(1.3, Number((easeFactor - 0.15).toFixed(2)));
  } else if (rating === 'good') {
    reps += 1;
    if (reps === 1) intervalDays = 1;
    else if (reps === 2) intervalDays = 4;
    else intervalDays = Math.max(5, Math.round(intervalDays * easeFactor));
  } else {
    // easy
    reps += 1;
    if (reps === 1) intervalDays = 4;
    else if (reps === 2) intervalDays = 7;
    else intervalDays = Math.max(8, Math.round(intervalDays * easeFactor * 1.3));
    easeFactor = Math.min(3.5, Number((easeFactor + 0.15).toFixed(2)));
  }

  const nextDue = new Date(now.getTime());
  if (intervalDays === 0) {
    // Re-queue soon (10 minutes) for immediate review reinforcement.
    nextDue.setMinutes(nextDue.getMinutes() + 10);
  } else {
    nextDue.setDate(nextDue.getDate() + intervalDays);
  }

  return {
    definitionId: current.definitionId,
    reps,
    lapses,
    intervalDays,
    easeFactor,
    dueAt: nextDue.toISOString(),
    lastReviewedAt: now.toISOString(),
  };
}

export function getDueDefinitions(
  definitions: WordDefinition[],
  progressMap: Record<string, WordReviewState>,
  now: Date = new Date(),
): WordDefinition[] {
  const nowMs = now.getTime();
  return definitions
    .filter((def) => {
      const state = progressMap[def.id];
      if (!state) return true;
      const dueMs = new Date(state.dueAt).getTime();
      return Number.isNaN(dueMs) || dueMs <= nowMs;
    })
    .sort((a, b) => {
      const dueA = progressMap[a.id] ? new Date(progressMap[a.id].dueAt).getTime() : 0;
      const dueB = progressMap[b.id] ? new Date(progressMap[b.id].dueAt).getTime() : 0;
      return dueA - dueB || a.word.localeCompare(b.word);
    });
}

export function readLocalReviewProgress(userId: string): Record<string, WordReviewState> {
  if (typeof window === 'undefined' || !window.localStorage) return {};
  try {
    const raw = window.localStorage.getItem(cacheKey(userId));
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, WordReviewState>) : {};
  } catch {
    return {};
  }
}

function writeLocalReviewProgress(userId: string, map: Record<string, WordReviewState>): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(cacheKey(userId), JSON.stringify(map));
  } catch {
    // Ignore storage quota issues cleanly.
  }
}

export async function fetchWordReviewProgress(
  userId: string,
): Promise<Record<string, WordReviewState>> {
  const local = readLocalReviewProgress(userId);
  try {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from('word_review_progress')
      .select('definition_id,reps,lapses,interval_days,ease_factor,due_at,last_reviewed_at')
      .eq('user_id', userId);
    if (error || !Array.isArray(data)) {
      return local;
    }

    const merged: Record<string, WordReviewState> = { ...local };
    for (const row of data as ReviewRow[]) {
      merged[row.definition_id] = {
        definitionId: row.definition_id,
        reps: Number(row.reps),
        lapses: Number(row.lapses),
        intervalDays: Number(row.interval_days),
        easeFactor: Number(row.ease_factor),
        dueAt: row.due_at,
        lastReviewedAt: row.last_reviewed_at,
      };
    }
    writeLocalReviewProgress(userId, merged);
    return merged;
  } catch {
    return local;
  }
}

export async function saveWordReviewProgress(
  userId: string,
  state: WordReviewState,
): Promise<void> {
  const current = readLocalReviewProgress(userId);
  current[state.definitionId] = state;
  writeLocalReviewProgress(userId, current);

  try {
    const supabase = getSupabaseClient();
    await supabase.from('word_review_progress').upsert(
      {
        user_id: userId,
        definition_id: state.definitionId,
        reps: state.reps,
        lapses: state.lapses,
        interval_days: state.intervalDays,
        ease_factor: state.easeFactor,
        due_at: state.dueAt,
        last_reviewed_at: state.lastReviewedAt,
      },
      { onConflict: 'user_id,definition_id' },
    );
  } catch {
    // Local cache keeps review state even offline or before optional migration.
  }
}
