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

export async function fetchReadingSessions(userId: string): Promise<ReadingSession[]> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from('reading_sessions')
    .select('*')
    .eq('user_id', userId)
    .order('local_date', { ascending: false });

  if (error) {
    throw new Error(`Could not load reading sessions: ${error.message}`);
  }

  return ((data ?? []) as ReadingSessionRow[]).map(mapSessionRow);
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
