import { getSupabaseClient } from './supabase';

function storageKey(userId: string): string {
  return `dogear:collections:${userId}`;
}

export function normalizeCollectionName(raw: string): string {
  return raw.replace(/\s+/g, ' ').trim().slice(0, 32);
}

export function readCollectionsMap(userId: string): Record<string, string[]> {
  if (typeof window === 'undefined' || !window.localStorage) return {};
  try {
    const raw = window.localStorage.getItem(storageKey(userId));
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return {};
    const result: Record<string, string[]> = {};
    for (const [bookId, value] of Object.entries(parsed as Record<string, unknown>)) {
      if (Array.isArray(value)) {
        result[bookId] = value
          .filter((item): item is string => typeof item === 'string')
          .map(normalizeCollectionName)
          .filter(Boolean);
      }
    }
    return result;
  } catch {
    return {};
  }
}

export function writeCollectionsMap(userId: string, map: Record<string, string[]>): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(storageKey(userId), JSON.stringify(map));
  } catch {
    // Ignore storage quota errors cleanly.
  }
}

export function getAllCollectionNames(map: Record<string, string[]>): string[] {
  const seen = new Map<string, string>();
  for (const tags of Object.values(map)) {
    for (const tag of tags) {
      const norm = normalizeCollectionName(tag);
      if (norm && !seen.has(norm.toLowerCase())) {
        seen.set(norm.toLowerCase(), norm);
      }
    }
  }
  return [...seen.values()].sort((a, b) => a.localeCompare(b));
}

export function removeBookCollections(userId: string, bookId: string): void {
  const current = readCollectionsMap(userId);
  if (!(bookId in current)) return;
  delete current[bookId];
  writeCollectionsMap(userId, current);
}

/**
 * Syncs collection tags from public.books.collections when the optional migration is applied,
 * falling back cleanly to localStorage otherwise.
 */
export async function syncCollectionsFromRemote(userId: string): Promise<Record<string, string[]>> {
  const local = readCollectionsMap(userId);
  try {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from('books')
      .select('id, collections')
      .eq('user_id', userId);
    if (error || !Array.isArray(data)) {
      return local;
    }

    const merged: Record<string, string[]> = { ...local };
    for (const row of data as { id: string; collections?: unknown }[]) {
      if (Array.isArray(row.collections)) {
        const remoteTags = row.collections
          .filter((item): item is string => typeof item === 'string')
          .map(normalizeCollectionName)
          .filter(Boolean);
        if (remoteTags.length > 0 || !(row.id in local)) {
          merged[row.id] = remoteTags;
        }
      }
    }
    writeCollectionsMap(userId, merged);
    return merged;
  } catch {
    return local;
  }
}

export async function saveBookCollections(params: {
  userId: string;
  bookId: string;
  collections: string[];
}): Promise<string[]> {
  const seen = new Set<string>();
  const cleaned: string[] = [];
  for (const raw of params.collections) {
    const name = normalizeCollectionName(raw);
    if (!name) continue;
    const key = name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    cleaned.push(name);
  }

  const current = readCollectionsMap(params.userId);
  if (cleaned.length === 0) {
    delete current[params.bookId];
  } else {
    current[params.bookId] = cleaned;
  }
  writeCollectionsMap(params.userId, current);

  try {
    const supabase = getSupabaseClient();
    await supabase
      .from('books')
      .update({ collections: cleaned })
      .eq('id', params.bookId)
      .eq('user_id', params.userId);
  } catch {
    // Kept locally if offline or migration isn't applied yet.
  }

  return cleaned;
}
