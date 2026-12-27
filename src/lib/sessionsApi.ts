import type { ReadingSession } from '../types/domain';
import { enqueueOfflineSessionDelta, isLikelyNetworkError } from './offlineQueue';
import { getSupabaseClient } from './supabase';

interface ReadingSessionRow {
  id: string;
  user_id: string;
  book_id: string;
  local_date: string;
  active_seconds: number;
  pages_read: number;
  updated_at: string;
}

function mapSessionRow(row: ReadingSessionRow): ReadingSession {
  return {
    id: row.id,
    userId: row.user_id,
    bookId: row.book_id,
    localDate: row.local_date,
    activeSeconds: Number(row.active_seconds),
    pagesRead: Number(row.pages_read),
    updatedAt: row.updated_at,
  };
}

function sessionsCacheKey(userId: string): string {
  return `dogear:sessions_cache:${userId}`;
}

export function clearAllCachedSessions(): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    const keysToRemove: string[] = [];
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const key = window.localStorage.key(i);
      if (key && key.startsWith('dogear:sessions_cache:')) {
        keysToRemove.push(key);
      }
    }
    for (const key of keysToRemove) {
      window.localStorage.removeItem(key);
    }
  } catch {
    // Ignore storage cleanup issues.
  }
}

export function readCachedSessions(userId: string): ReadingSession[] {
  if (typeof window === 'undefined' || !window.localStorage) return [];
  try {
    const raw = window.localStorage.getItem(sessionsCacheKey(userId));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as ReadingSession[]) : [];
  } catch {
    return [];
  }
}

function writeCachedSessions(userId: string, sessions: ReadingSession[]): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(sessionsCacheKey(userId), JSON.stringify(sessions));
  } catch {
    // Ignore storage quota issues cleanly.
  }
}

export async function fetchReadingSessions(userId: string): Promise<ReadingSession[]> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return readCachedSessions(userId);
  }
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from('reading_sessions')
    .select('*')
    .eq('user_id', userId)
    .order('local_date', { ascending: false });

  if (error) {
    if (isLikelyNetworkError(error.message)) {
      return readCachedSessions(userId);
    }
    throw new Error(`Could not load reading sessions: ${error.message}`);
  }

  const mapped = ((data ?? []) as ReadingSessionRow[]).map(mapSessionRow);
  writeCachedSessions(userId, mapped);
  return mapped;
}

export async function recordReadingSessionDelta(params: {
  userId: string;
  bookId: string;
  localDate: string;
  deltaSeconds: number;
  deltaPages: number;
}): Promise<void> {
  const safeSeconds = Math.max(0, Math.floor(params.deltaSeconds));
  const safePages = Math.max(0, Math.floor(params.deltaPages));
  if (safeSeconds === 0 && safePages === 0) return;

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    enqueueOfflineSessionDelta({ ...params, deltaSeconds: safeSeconds, deltaPages: safePages });
    return;
  }

  try {
    const supabase = getSupabaseClient();

    const { error: rpcError } = await supabase.rpc('increment_reading_session', {
      p_book_id: params.bookId,
      p_local_date: params.localDate,
      p_seconds: safeSeconds,
      p_pages: safePages,
    });

    if (!rpcError) return;

    // Fallback if RPC migration hasn't been applied yet.
    const { data: existing, error: fetchError } = await supabase
      .from('reading_sessions')
      .select('*')
      .eq('user_id', params.userId)
      .eq('book_id', params.bookId)
      .eq('local_date', params.localDate)
      .maybeSingle();

    if (fetchError) {
      if (isLikelyNetworkError(fetchError.message)) {
        enqueueOfflineSessionDelta({ ...params, deltaSeconds: safeSeconds, deltaPages: safePages });
        return;
      }
      throw new Error(`Could not update reading session: ${fetchError.message}`);
    }

    const prev = existing as ReadingSessionRow | null;
    const { error: upsertError } = await supabase.from('reading_sessions').upsert(
      {
        user_id: params.userId,
        book_id: params.bookId,
        local_date: params.localDate,
        active_seconds: (prev ? Number(prev.active_seconds) : 0) + safeSeconds,
        pages_read: (prev ? Number(prev.pages_read) : 0) + safePages,
      },
      { onConflict: 'user_id,book_id,local_date' },
    );

    if (upsertError) {
      if (isLikelyNetworkError(upsertError.message)) {
        enqueueOfflineSessionDelta({ ...params, deltaSeconds: safeSeconds, deltaPages: safePages });
        return;
      }
      throw new Error(`Could not save reading session: ${upsertError.message}`);
    }
  } catch (err: unknown) {
    if (isLikelyNetworkError(err)) {
      enqueueOfflineSessionDelta({ ...params, deltaSeconds: safeSeconds, deltaPages: safePages });
      return;
    }
    throw err;
  }
}
