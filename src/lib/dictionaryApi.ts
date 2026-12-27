import type { DictionaryMeaning, NormalizedRect, WordDefinition } from '../types/domain';
import { getSupabaseClient } from './supabase';

export interface DictionaryLookupResult {
  word: string;
  phonetic?: string;
  meanings: DictionaryMeaning[];
}

interface RawDictionaryEntry {
  word?: string;
  phonetic?: string;
  phonetics?: { text?: string }[];
  meanings?: {
    partOfSpeech?: string;
    definitions?: {
      definition?: string;
      example?: string;
    }[];
  }[];
}

interface WordDefinitionRow {
  id: string;
  user_id: string;
  book_id: string;
  page_number: number;
  word: string;
  phonetic: string | null;
  meanings: DictionaryMeaning[];
  rects: NormalizedRect[];
  created_at: string;
}

function cacheKey(userId: string, bookId: string): string {
  return `dogear:word_definitions:${userId}:${bookId}`;
}

function readLocalCache(userId: string, bookId: string): WordDefinition[] {
  if (typeof window === 'undefined' || !window.localStorage) return [];
  try {
    const raw = window.localStorage.getItem(cacheKey(userId, bookId));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as WordDefinition[]) : [];
  } catch {
    return [];
  }
}

function writeLocalCache(userId: string, bookId: string, items: WordDefinition[]): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    if (items.length === 0) {
      window.localStorage.removeItem(cacheKey(userId, bookId));
    } else {
      window.localStorage.setItem(cacheKey(userId, bookId), JSON.stringify(items));
    }
  } catch {
    // Ignore storage quota issues cleanly.
  }
}

export function clearBookWordDefinitionsCache(userId: string, bookId: string): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.removeItem(cacheKey(userId, bookId));
  } catch {
    // Ignore storage errors cleanly.
  }
}

export function clearOrphanedWordDefinitionsCache(
  userId: string,
  orphanedDefinitions: Pick<WordDefinition, 'id' | 'bookId'>[],
): void {
  if (orphanedDefinitions.length === 0) return;
  const idsByBook = new Map<string, Set<string>>();
  for (const def of orphanedDefinitions) {
    const set = idsByBook.get(def.bookId) ?? new Set<string>();
    set.add(def.id);
    idsByBook.set(def.bookId, set);
  }
  for (const [bookId, idsToRemove] of idsByBook.entries()) {
    const remaining = readLocalCache(userId, bookId).filter((item) => !idsToRemove.has(item.id));
    writeLocalCache(userId, bookId, remaining);
  }
}

function isMissingTableError(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  if (error.code === '42P01' || error.code === 'PGRST205') {
    return true;
  }
  const msg = error.message ?? '';
  return (
    /relation\s+["']?(?:public\.)?word_definitions["']?\s+does not exist/i.test(msg) ||
    /could not find the table\s+["']?(?:public\.)?word_definitions["']?/i.test(msg) ||
    /table\s+["']?(?:public\.)?word_definitions["']?\s+in the schema cache/i.test(msg)
  );
}

function mapRow(row: WordDefinitionRow): WordDefinition {
  return {
    id: row.id,
    userId: row.user_id,
    bookId: row.book_id,
    pageNumber: Number(row.page_number),
    word: row.word,
    phonetic: row.phonetic ?? undefined,
    meanings: Array.isArray(row.meanings) ? row.meanings : [],
    rects: Array.isArray(row.rects) ? row.rects : [],
    createdAt: row.created_at,
  };
}

/**
 * Extracts a clean lookup word from selected book text (stripping surrounding quotes/punctuation).
 */
export function extractLookupWord(rawText: string): string | null {
  const cleaned = rawText
    .replace(/\0/g, '')
    .trim()
    .replace(/^[^a-zA-Z]+|[^a-zA-Z]+$/g, '');
  if (!cleaned) return null;

  const words = cleaned.split(/\s+/).filter(Boolean);
  if (words.length > 3) {
    return null;
  }

  const target = words.join(' ').toLowerCase();
  return target.length >= 1 ? target : null;
}

/**
 * Fetches concise English word meanings & definitions from the free public Dictionary API.
 */
export async function lookupWordDefinition(
  rawText: string,
  fetchImpl: typeof fetch = fetch,
): Promise<DictionaryLookupResult> {
  const word = extractLookupWord(rawText);
  if (!word) {
    throw new Error('Select a single word (or up to 3 words) to look up its definition.');
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10_000);
  let res: Response;
  try {
    res = await fetchImpl(
      `https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(word)}`,
      { signal: controller.signal },
    );
  } catch {
    throw new Error('Could not reach dictionary service. Check your connection and try again.');
  } finally {
    clearTimeout(timer);
  }

  if (res.status === 404) {
    throw new Error(`No definition found for "${word}".`);
  }
  if (!res.ok) {
    throw new Error(`Dictionary lookup failed (HTTP ${res.status}).`);
  }

  const data = (await res.json()) as RawDictionaryEntry[];
  const entry = Array.isArray(data) ? data[0] : undefined;
  if (!entry || !Array.isArray(entry.meanings) || entry.meanings.length === 0) {
    throw new Error(`No definition found for "${word}".`);
  }

  const phonetic =
    entry.phonetic?.trim() ||
    entry.phonetics?.find((p) => typeof p.text === 'string' && p.text.trim())?.text?.trim() ||
    undefined;

  const meanings: DictionaryMeaning[] = entry.meanings
    .filter((m) => typeof m.partOfSpeech === 'string' && Array.isArray(m.definitions))
    .slice(0, 3)
    .map((m) => ({
      partOfSpeech: m.partOfSpeech!.trim(),
      definitions: m
        .definitions!.filter((d) => typeof d.definition === 'string' && d.definition.trim())
        .slice(0, 2)
        .map((d) => ({
          definition: d.definition!.trim(),
          ...(d.example?.trim() ? { example: d.example.trim() } : {}),
        })),
    }))
    .filter((m) => m.definitions.length > 0);

  if (meanings.length === 0) {
    throw new Error(`No definition found for "${word}".`);
  }

  return {
    word: (entry.word ?? word).trim(),
    ...(phonetic ? { phonetic } : {}),
    meanings,
  };
}

export type WordDefinitionsSyncStatus = 'synced' | 'migration_missing' | 'offline_or_error';

export interface WordDefinitionsSyncResult {
  items: WordDefinition[];
  syncStatus: WordDefinitionsSyncStatus;
  unsyncedCount: number;
  orphanedItems: WordDefinition[];
  syncError?: string;
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function generateDefinitionId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = Math.floor(Math.random() * 16);
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

function sortDefinitions(items: WordDefinition[]): WordDefinition[] {
  return [...items].sort((a, b) => a.pageNumber - b.pageNumber || a.word.localeCompare(b.word));
}

async function backfillLocalDefinitions(
  userId: string,
  localOnly: WordDefinition[],
): Promise<{
  syncedItems: WordDefinition[];
  replacedIds: Set<string>;
  remainingUnsynced: number;
  syncStatus: WordDefinitionsSyncStatus;
  syncError?: string;
}> {
  if (localOnly.length === 0) {
    return {
      syncedItems: [],
      replacedIds: new Set<string>(),
      remainingUnsynced: 0,
      syncStatus: 'synced',
    };
  }

  const supabase = getSupabaseClient();
  const syncedItems: WordDefinition[] = [];
  const replacedIds = new Set<string>();
  let remainingUnsynced = 0;
  let syncStatus: WordDefinitionsSyncStatus = 'synced';
  let syncError: string | undefined;

  for (const item of localOnly) {
    const safeId = UUID_REGEX.test(item.id) ? item.id : generateDefinitionId();
    const safeWord = String(item.word ?? '').trim();
    const safePage = Math.max(1, Math.round(Number(item.pageNumber) || 1));
    if (!safeWord || !UUID_REGEX.test(item.bookId)) {
      remainingUnsynced += 1;
      syncStatus = 'offline_or_error';
      syncError = syncError ?? 'Skipped a locally cached entry with an invalid word or book ID.';
      continue;
    }

    try {
      const { data, error } = await supabase
        .from('word_definitions')
        .upsert(
          {
            id: safeId,
            user_id: userId,
            book_id: item.bookId,
            page_number: safePage,
            word: safeWord,
            phonetic: item.phonetic ?? null,
            meanings: Array.isArray(item.meanings) ? item.meanings : [],
            rects: Array.isArray(item.rects) ? item.rects : [],
          },
          { onConflict: 'id' },
        )
        .select('*')
        .single();

      if (error) {
        if (isMissingTableError(error)) {
          return {
            syncedItems,
            replacedIds,
            remainingUnsynced: localOnly.length - syncedItems.length,
            syncStatus: 'migration_missing',
            syncError: error.message,
          };
        }
        // Keep syncing remaining valid items even if one entry fails (e.g., deleted book FK/RLS).
        remainingUnsynced += 1;
        syncStatus = 'offline_or_error';
        if (error.code === '23503') {
          syncError = 'One or more locally saved words belong to a deleted book.';
        } else if (error.code === '42501') {
          syncError = `Permission or deleted-book policy rejected "${safeWord}" (${error.message}).`;
        } else {
          syncError = error.message;
        }
        continue;
      }

      if (data) {
        const saved = mapRow(data as WordDefinitionRow);
        syncedItems.push(saved);
        if (item.id !== saved.id) {
          replacedIds.add(item.id);
        }
      }
    } catch (err: unknown) {
      remainingUnsynced += 1;
      syncStatus = 'offline_or_error';
      syncError = err instanceof Error ? err.message : 'Network error during sync.';
    }
  }

  return { syncedItems, replacedIds, remainingUnsynced, syncStatus, syncError };
}

export async function fetchBookWordDefinitions(
  userId: string,
  bookId: string,
): Promise<WordDefinition[]> {
  const local = readLocalCache(userId, bookId);
  try {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from('word_definitions')
      .select('*')
      .eq('user_id', userId)
      .eq('book_id', bookId)
      .order('page_number', { ascending: true });

    if (error) {
      return sortDefinitions(local);
    }

    const mapped = ((data ?? []) as WordDefinitionRow[]).map(mapRow);
    const remoteIds = new Set(mapped.map((item) => item.id));
    const localOnly = local.filter((item) => !remoteIds.has(item.id));

    // Automatically push any laptop/local-only saved meanings to Supabase so phones see them too.
    let pushed: WordDefinition[] = [];
    let replacedIds = new Set<string>();
    if (localOnly.length > 0 && typeof supabase.from('word_definitions').upsert === 'function') {
      const backfill = await backfillLocalDefinitions(userId, localOnly);
      pushed = backfill.syncedItems;
      replacedIds = backfill.replacedIds;
    }

    const mergedById = new Map<string, WordDefinition>();
    for (const item of localOnly) {
      if (!replacedIds.has(item.id)) mergedById.set(item.id, item);
    }
    for (const item of mapped) mergedById.set(item.id, item);
    for (const item of pushed) mergedById.set(item.id, item);

    const merged = sortDefinitions([...mergedById.values()]);
    writeLocalCache(userId, bookId, merged);
    return merged;
  } catch {
    return sortDefinitions(local);
  }
}

function readAllLocalUserCache(userId: string): WordDefinition[] {
  if (typeof window === 'undefined' || !window.localStorage) return [];
  const prefix = `dogear:word_definitions:${userId}:`;
  const collected: WordDefinition[] = [];
  try {
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const key = window.localStorage.key(i);
      if (!key || !key.startsWith(prefix)) continue;
      const raw = window.localStorage.getItem(key);
      if (!raw) continue;
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        collected.push(...(parsed as WordDefinition[]));
      }
    }
  } catch {
    return collected;
  }
  return collected;
}

/**
 * Fetches all saved word definitions across every book for a user, backfilling any local-only
 * entries into Supabase so definitions saved on one device appear on every other device.
 */
export async function fetchAllUserWordDefinitionsWithStatus(
  userId: string,
): Promise<WordDefinitionsSyncResult> {
  const local = readAllLocalUserCache(userId);

  try {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from('word_definitions')
      .select('*')
      .eq('user_id', userId)
      .order('page_number', { ascending: true });

    if (error) {
      return {
        items: sortDefinitions(local),
        syncStatus: isMissingTableError(error) ? 'migration_missing' : 'offline_or_error',
        unsyncedCount: local.length,
        orphanedItems: [],
        syncError: error.message,
      };
    }

    const mapped = ((data ?? []) as WordDefinitionRow[]).map(mapRow);
    const remoteIds = new Set(mapped.map((item) => item.id));
    const rawLocalOnly = local.filter((item) => !remoteIds.has(item.id));

    // Separate local-only entries whose parent book was deleted so they don't trigger RLS errors.
    let liveBookIds: Set<string> | null = null;
    if (rawLocalOnly.length > 0) {
      try {
        const booksTable = supabase.from('books');
        if (booksTable && typeof booksTable.select === 'function') {
          const { data: bookRows, error: booksError } = await booksTable
            .select('id')
            .eq('user_id', userId);
          if (
            !booksError &&
            Array.isArray(bookRows) &&
            bookRows.every(
              (r): r is { id: string } =>
                typeof r === 'object' &&
                r !== null &&
                'id' in r &&
                typeof (r as { id: unknown }).id === 'string' &&
                !('word' in r),
            )
          ) {
            liveBookIds = new Set(bookRows.map((r) => r.id));
          }
        }
      } catch {
        liveBookIds = null;
      }
    }

    const orphanedItems: WordDefinition[] = [];
    const localOnly: WordDefinition[] = [];
    for (const item of rawLocalOnly) {
      if (liveBookIds !== null && !liveBookIds.has(item.bookId)) {
        orphanedItems.push(item);
      } else {
        localOnly.push(item);
      }
    }

    let syncStatus: WordDefinitionsSyncStatus = 'synced';
    let unsyncedCount = 0;
    let syncError: string | undefined;
    let pushed: WordDefinition[] = [];
    let replacedIds = new Set<string>();

    if (localOnly.length > 0 && typeof supabase.from('word_definitions').upsert === 'function') {
      const backfill = await backfillLocalDefinitions(userId, localOnly);
      pushed = backfill.syncedItems;
      replacedIds = backfill.replacedIds;
      unsyncedCount = backfill.remainingUnsynced;
      syncStatus = backfill.syncStatus;
      syncError = backfill.syncError;
    } else if (localOnly.length > 0) {
      unsyncedCount = localOnly.length;
    }

    if (syncStatus === 'synced' && orphanedItems.length > 0) {
      syncStatus = 'offline_or_error';
      unsyncedCount = orphanedItems.length;
      syncError = `${orphanedItems.length} saved meaning${orphanedItems.length === 1 ? '' : 's'} belong${orphanedItems.length === 1 ? 's' : ''} to a deleted book.`;
    }

    const byId = new Map<string, WordDefinition>();
    for (const item of local) {
      if (!replacedIds.has(item.id)) byId.set(item.id, item);
    }
    for (const item of mapped) byId.set(item.id, item);
    for (const item of pushed) byId.set(item.id, item);

    const allItems = sortDefinitions([...byId.values()]);

    // Refresh per-book local caches from the authoritative merged list.
    const byBook = new Map<string, WordDefinition[]>();
    for (const item of allItems) {
      const arr = byBook.get(item.bookId) ?? [];
      arr.push(item);
      byBook.set(item.bookId, arr);
    }
    for (const [bookId, bookItems] of byBook.entries()) {
      writeLocalCache(userId, bookId, bookItems);
    }

    return {
      items: allItems,
      syncStatus,
      unsyncedCount,
      orphanedItems,
      ...(syncError ? { syncError } : {}),
    };
  } catch (err: unknown) {
    return {
      items: sortDefinitions(local),
      syncStatus: 'offline_or_error',
      unsyncedCount: local.length,
      orphanedItems: [],
      syncError: err instanceof Error ? err.message : 'Unable to reach Supabase.',
    };
  }
}

export async function fetchAllUserWordDefinitions(userId: string): Promise<WordDefinition[]> {
  const result = await fetchAllUserWordDefinitionsWithStatus(userId);
  return result.items;
}

export async function saveWordDefinition(params: {
  userId: string;
  bookId: string;
  pageNumber: number;
  lookup: DictionaryLookupResult;
  rects: NormalizedRect[];
}): Promise<WordDefinition> {
  const newId = generateDefinitionId();

  const optimistic: WordDefinition = {
    id: newId,
    userId: params.userId,
    bookId: params.bookId,
    pageNumber: params.pageNumber,
    word: params.lookup.word,
    phonetic: params.lookup.phonetic,
    meanings: params.lookup.meanings,
    rects: params.rects,
    createdAt: new Date().toISOString(),
  };

  const existingLocal = readLocalCache(params.userId, params.bookId);
  const nextLocal = [...existingLocal, optimistic];
  writeLocalCache(params.userId, params.bookId, nextLocal);

  try {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from('word_definitions')
      .insert({
        id: newId,
        user_id: params.userId,
        book_id: params.bookId,
        page_number: params.pageNumber,
        word: params.lookup.word,
        phonetic: params.lookup.phonetic ?? null,
        meanings: params.lookup.meanings,
        rects: params.rects,
      })
      .select('*')
      .single();

    if (error) {
      return optimistic;
    }

    const saved = mapRow(data as WordDefinitionRow);
    writeLocalCache(
      params.userId,
      params.bookId,
      nextLocal.map((item) => (item.id === newId ? saved : item)),
    );
    return saved;
  } catch {
    return optimistic;
  }
}

export async function deleteWordDefinition(
  userId: string,
  bookId: string,
  definitionId: string,
): Promise<void> {
  const nextLocal = readLocalCache(userId, bookId).filter((item) => item.id !== definitionId);
  writeLocalCache(userId, bookId, nextLocal);

  try {
    const supabase = getSupabaseClient();
    await supabase
      .from('word_definitions')
      .delete()
      .eq('id', definitionId)
      .eq('user_id', userId);
  } catch {
    // Local cache already updated.
  }
}

/**
 * Hit-tests a normalized page pointer coordinate [0..1] against saved underlined words.
 */
export function findHoveredDefinition(
  definitions: WordDefinition[],
  normX: number,
  normY: number,
): WordDefinition | null {
  for (let i = definitions.length - 1; i >= 0; i -= 1) {
    const def = definitions[i];
    for (const rect of def.rects) {
      if (
        normX >= rect.x - 0.004 &&
        normX <= rect.x + rect.width + 0.004 &&
        normY >= rect.y - 0.004 &&
        normY <= rect.y + rect.height + 0.008
      ) {
        return def;
      }
    }
  }
  return null;
}
