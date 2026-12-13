import type { Bookmark } from '../types/domain';
import { getSupabaseClient } from './supabase';

interface BookmarkRow {
  id: string;
  user_id: string;
  book_id: string;
  page_number: number;
  label: string;
  created_at: string;
}

function mapBookmarkRow(row: BookmarkRow): Bookmark {
  return {
    id: row.id,
    userId: row.user_id,
    bookId: row.book_id,
    pageNumber: Number(row.page_number),
    label: row.label,
    createdAt: row.created_at,
  };
}

export async function fetchBookmarks(userId: string, bookId: string): Promise<Bookmark[]> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from('bookmarks')
    .select('*')
    .eq('user_id', userId)
    .eq('book_id', bookId)
    .order('page_number', { ascending: true });

  if (error) {
    throw new Error(`Could not load bookmarks: ${error.message}`);
  }

  return ((data ?? []) as BookmarkRow[]).map(mapBookmarkRow);
}

export async function upsertBookmark(params: {
  userId: string;
  bookId: string;
  pageNumber: number;
  label?: string;
}): Promise<Bookmark> {
  const supabase = getSupabaseClient();
  const safeLabel = (params.label ?? `Page ${params.pageNumber}`).trim();

  const { data, error } = await supabase
    .from('bookmarks')
    .upsert(
      {
        user_id: params.userId,
        book_id: params.bookId,
        page_number: params.pageNumber,
        label: safeLabel,
      },
      { onConflict: 'user_id,book_id,page_number' },
    )
    .select('*')
    .single();

  if (error || !data) {
    throw new Error(`Could not save bookmark: ${error?.message ?? 'Unknown error'}`);
  }

  return mapBookmarkRow(data as BookmarkRow);
}

export async function deleteBookmark(userId: string, bookmarkId: string): Promise<void> {
  const supabase = getSupabaseClient();
  const { error } = await supabase
    .from('bookmarks')
    .delete()
    .eq('id', bookmarkId)
    .eq('user_id', userId);

  if (error) {
    throw new Error(`Could not delete bookmark: ${error.message}`);
  }
}
