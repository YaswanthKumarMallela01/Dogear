import type { ReadingProgress } from '../types/domain';
import { enqueueOfflineProgress, isLikelyNetworkError } from './offlineQueue';
import { getSupabaseClient } from './supabase';

interface ReadingProgressRow {
  id: string;
  user_id: string;
  book_id: string;
  current_page: number;
  last_read_at: string;
}

function mapProgressRow(row: ReadingProgressRow): ReadingProgress {
  return {
    id: row.id,
    userId: row.user_id,
    bookId: row.book_id,
    currentPage: Number(row.current_page),
    lastReadAt: row.last_read_at,
  };
}

export async function fetchBookProgress(
  userId: string,
  bookId: string,
): Promise<ReadingProgress | null> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from('reading_progress')
    .select('*')
    .eq('user_id', userId)
    .eq('book_id', bookId)
    .maybeSingle();

  if (error) {
    throw new Error(`Could not load reading progress: ${error.message}`);
  }

  return data ? mapProgressRow(data as ReadingProgressRow) : null;
}

export async function saveBookProgress(params: {
  userId: string;
  bookId: string;
  currentPage: number;
}): Promise<ReadingProgress> {
  const clampedPage = Math.max(1, Math.floor(params.currentPage));
  const nowIso = new Date().toISOString();
  const offlineFallback: ReadingProgress = {
    id: `offline-${params.bookId}`,
    userId: params.userId,
    bookId: params.bookId,
    currentPage: clampedPage,
    lastReadAt: nowIso,
  };

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    enqueueOfflineProgress(params.userId, params.bookId, clampedPage);
    return offlineFallback;
  }

  try {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from('reading_progress')
      .upsert(
        {
          user_id: params.userId,
          book_id: params.bookId,
          current_page: clampedPage,
          last_read_at: nowIso,
        },
        { onConflict: 'user_id,book_id' },
      )
      .select('*')
      .single();

    if (error || !data) {
      if (isLikelyNetworkError(error?.message)) {
        enqueueOfflineProgress(params.userId, params.bookId, clampedPage);
        return offlineFallback;
      }
      throw new Error(`Could not save reading progress: ${error?.message ?? 'Unknown error'}`);
    }

    return mapProgressRow(data as ReadingProgressRow);
  } catch (err: unknown) {
    if (isLikelyNetworkError(err)) {
      enqueueOfflineProgress(params.userId, params.bookId, clampedPage);
      return offlineFallback;
    }
    throw err;
  }
}
