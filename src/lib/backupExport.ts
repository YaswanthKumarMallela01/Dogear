import { readCollectionsMap } from './collections';
import { fetchAllUserWordDefinitions } from './dictionaryApi';
import { readLocalReviewProgress } from './flashcards';
import type { BookWithProgress } from './libraryApi';
import { fetchReadingSessions } from './sessionsApi';
import { createDefaultUserSettings, fetchUserSettings } from './settingsApi';
import { getSupabaseClient } from './supabase';
import { downloadTextFile } from './vocabExport';

/**
 * Exports a portable JSON snapshot of the user's entire reading metadata
 * (excluding heavy PDF binaries, which remain safe in Supabase Storage).
 */
export async function exportUserBackupJson(params: {
  userId: string;
  books: BookWithProgress[];
}): Promise<string> {
  const supabase = getSupabaseClient();
  const [highlightsRes, notesRes, bookmarksRes, sessions, settings, wordDefinitions] =
    await Promise.all([
      supabase.from('highlights').select('*').eq('user_id', params.userId),
      supabase.from('notes').select('*').eq('user_id', params.userId),
      supabase.from('bookmarks').select('*').eq('user_id', params.userId),
      fetchReadingSessions(params.userId).catch(() => []),
      fetchUserSettings(params.userId).catch(() => createDefaultUserSettings(params.userId)),
      fetchAllUserWordDefinitions(params.userId).catch(() => []),
    ]);

  const payload = {
    schema: 'dogear-backup-v1',
    exportedAt: new Date().toISOString(),
    books: params.books.map((b) => ({
      id: b.id,
      title: b.title,
      author: b.author,
      totalPages: b.totalPages,
      fileSizeBytes: b.fileSizeBytes,
      progress: b.progress,
      collections: readCollectionsMap(params.userId)[b.id] ?? [],
    })),
    highlights: highlightsRes.data ?? [],
    notes: notesRes.data ?? [],
    bookmarks: bookmarksRes.data ?? [],
    wordDefinitions,
    flashcardReviews: readLocalReviewProgress(params.userId),
    readingSessions: sessions,
    settings,
  };

  const json = JSON.stringify(payload, null, 2);
  const dateStamp = new Date().toISOString().slice(0, 10);
  const filename = `dogear-backup-${dateStamp}.json`;
  downloadTextFile(filename, json, 'application/json;charset=utf-8');
  return filename;
}
