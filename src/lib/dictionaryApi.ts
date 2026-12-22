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
    window.localStorage.setItem(cacheKey(userId, bookId), JSON.stringify(items));
  } catch {
    // Ignore storage quota issues cleanly.
  }
}

function isMissingTableError(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  return (
    error.code === '42P01' ||
    error.code === 'PGRST205' ||
    /word_definitions|schema cache|does not exist/i.test(error.message ?? '')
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
      if (isMissingTableError(error)) {
        return local;
      }
      return local;
    }

    const mapped = ((data ?? []) as WordDefinitionRow[]).map(mapRow);
    // Keep any local-only definitions that haven't synced yet alongside remote rows.
    const remoteIds = new Set(mapped.map((item) => item.id));
    const merged = [...mapped, ...local.filter((item) => !remoteIds.has(item.id))];
    writeLocalCache(userId, bookId, mapped.length > 0 ? mapped : merged);
    return mapped.length > 0 ? mapped : merged;
  } catch {
    return local;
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
 * Fetches all saved word definitions across every book for a user, merging remote Supabase
 * rows with any locally cached entries (so it still works before applying the SQL migration).
 */
export async function fetchAllUserWordDefinitions(userId: string): Promise<WordDefinition[]> {
  const local = readAllLocalUserCache(userId);
  const sortDefinitions = (items: WordDefinition[]) =>
    [...items].sort((a, b) => a.pageNumber - b.pageNumber || a.word.localeCompare(b.word));

  try {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from('word_definitions')
      .select('*')
      .eq('user_id', userId)
      .order('page_number', { ascending: true });

    if (error) {
      return sortDefinitions(local);
    }

    const mapped = ((data ?? []) as WordDefinitionRow[]).map(mapRow);
    const byId = new Map<string, WordDefinition>();
    for (const item of local) {
      byId.set(item.id, item);
    }
    for (const item of mapped) {
      byId.set(item.id, item);
    }
    return sortDefinitions([...byId.values()]);
  } catch {
    return sortDefinitions(local);
  }
}

export async function saveWordDefinition(params: {
  userId: string;
  bookId: string;
  pageNumber: number;
  lookup: DictionaryLookupResult;
  rects: NormalizedRect[];
}): Promise<WordDefinition> {
  const newId =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(16).slice(2)}`;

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
      if (isMissingTableError(error)) {
        return optimistic;
      }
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
