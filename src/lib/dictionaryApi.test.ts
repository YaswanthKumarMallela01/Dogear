import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  extractLookupWord,
  fetchAllUserWordDefinitions,
  fetchAllUserWordDefinitionsWithStatus,
  findHoveredDefinition,
  lookupWordDefinition,
} from './dictionaryApi';
import * as supabaseModule from './supabase';
import type { WordDefinition } from '../types/domain';

describe('dictionaryApi', () => {
  beforeEach(() => {
    window.localStorage.clear();
    vi.restoreAllMocks();
  });

  it('extracts clean lookup words and rejects multi-sentence selections', () => {
    expect(extractLookupWord('“Serendipity,”')).toBe('serendipity');
    expect(extractLookupWord(' hot streak! ')).toBe('hot streak');
    expect(extractLookupWord('one two three four')).toBeNull();
    expect(extractLookupWord('...')).toBeNull();
  });

  it('parses Free Dictionary API meanings and handles 404 cleanly', async () => {
    const fetchMock = vi.fn(async (url: RequestInfo | URL) => {
      if (url.toString().includes('serendipity')) {
        return new Response(
          JSON.stringify([
            {
              word: 'serendipity',
              phonetic: '/ˌsɛ.ɹən.ˈdɪ.pɪ.ti/',
              meanings: [
                {
                  partOfSpeech: 'noun',
                  definitions: [
                    {
                      definition: 'A fortunate discovery made by chance.',
                      example: 'Meeting her was pure serendipity.',
                    },
                  ],
                },
              ],
            },
          ]),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }
      return new Response('{}', { status: 404 });
    });

    const found = await lookupWordDefinition('"Serendipity."', fetchMock as typeof fetch);
    expect(found.word).toBe('serendipity');
    expect(found.phonetic).toBe('/ˌsɛ.ɹən.ˈdɪ.pɪ.ti/');
    expect(found.meanings[0].partOfSpeech).toBe('noun');
    expect(found.meanings[0].definitions[0].definition).toContain('fortunate discovery');

    await expect(lookupWordDefinition('zzzznonexistent', fetchMock as typeof fetch)).rejects.toThrow(
      /No definition found/i,
    );
  });

  it('hit-tests hovered pointer coordinates against normalized underline rects', () => {
    const defs: WordDefinition[] = [
      {
        id: 'd1',
        userId: 'u1',
        bookId: 'b1',
        pageNumber: 3,
        word: 'serendipity',
        meanings: [{ partOfSpeech: 'noun', definitions: [{ definition: 'Luck' }] }],
        rects: [{ x: 0.2, y: 0.4, width: 0.15, height: 0.03 }],
        createdAt: '2026-12-20T00:00:00Z',
      },
    ];

    expect(findHoveredDefinition(defs, 0.25, 0.41)?.word).toBe('serendipity');
    expect(findHoveredDefinition(defs, 0.25, 0.435)?.word).toBe('serendipity');
    expect(findHoveredDefinition(defs, 0.8, 0.1)).toBeNull();
  });

  it('aggregates saved word definitions across multiple books and reports migration_missing when table is unavailable', async () => {
    vi.spyOn(supabaseModule, 'getSupabaseClient').mockReturnValue({
      from: () => ({
        select: () => ({
          eq: () => ({
            order: async () => ({
              data: null,
              error: { code: '42P01', message: 'relation "word_definitions" does not exist' },
            }),
          }),
        }),
      }),
    } as unknown as ReturnType<typeof supabaseModule.getSupabaseClient>);

    const defBookA: WordDefinition = {
      id: 'd1',
      userId: 'u1',
      bookId: 'book-a',
      pageNumber: 5,
      word: 'ephemeral',
      meanings: [{ partOfSpeech: 'adjective', definitions: [{ definition: 'Lasting briefly.' }] }],
      rects: [],
      createdAt: '2026-12-20T00:00:00Z',
    };
    const defBookB: WordDefinition = {
      id: 'd2',
      userId: 'u1',
      bookId: 'book-b',
      pageNumber: 2,
      word: 'lucid',
      meanings: [{ partOfSpeech: 'adjective', definitions: [{ definition: 'Clear.' }] }],
      rects: [],
      createdAt: '2026-12-21T00:00:00Z',
    };
    window.localStorage.setItem('dogear:word_definitions:u1:book-a', JSON.stringify([defBookA]));
    window.localStorage.setItem('dogear:word_definitions:u1:book-b', JSON.stringify([defBookB]));

    const result = await fetchAllUserWordDefinitionsWithStatus('u1');
    expect(result.syncStatus).toBe('migration_missing');
    expect(result.unsyncedCount).toBe(2);
    expect(result.items.map((d) => `${d.bookId}:${d.word}`)).toEqual([
      'book-b:lucid',
      'book-a:ephemeral',
    ]);

    const all = await fetchAllUserWordDefinitions('u1');
    expect(all).toHaveLength(2);
  });

  it('auto-backfills local-only definitions and replaces legacy non-UUID IDs without duplicating', async () => {
    const upsertSpy = vi.fn((row: Record<string, unknown>) => ({
      select: () => ({
        single: async () => ({
          data: {
            ...row,
            created_at: '2026-12-26T10:00:00Z',
          },
          error: null,
        }),
      }),
    }));

    vi.spyOn(supabaseModule, 'getSupabaseClient').mockReturnValue({
      from: () => ({
        select: () => ({
          eq: () => ({
            order: async () => ({ data: [], error: null }),
          }),
        }),
        upsert: upsertSpy,
      }),
    } as unknown as ReturnType<typeof supabaseModule.getSupabaseClient>);

    const legacyLocal: WordDefinition = {
      id: 'legacy-non-uuid',
      userId: 'u1',
      bookId: '11111111-1111-4111-8111-111111111111',
      pageNumber: 7,
      word: 'resilience',
      meanings: [{ partOfSpeech: 'noun', definitions: [{ definition: 'Capacity to recover.' }] }],
      rects: [],
      createdAt: '2026-12-20T00:00:00Z',
    };
    window.localStorage.setItem('dogear:word_definitions:u1:book-a', JSON.stringify([legacyLocal]));

    const result = await fetchAllUserWordDefinitionsWithStatus('u1');
    expect(upsertSpy).toHaveBeenCalledTimes(1);
    expect(result.syncStatus).toBe('synced');
    expect(result.unsyncedCount).toBe(0);
    expect(result.items).toHaveLength(1);
    expect(result.items[0].word).toBe('resilience');
    expect(result.items[0].id).not.toBe('legacy-non-uuid');
  });

  it('does not misclassify RLS/policy errors mentioning word_definitions as migration_missing and continues syncing other words', async () => {
    const validBookId = '11111111-1111-4111-8111-111111111111';
    const deletedBookId = '22222222-2222-4222-8222-222222222222';

    const upsertSpy = vi.fn((row: Record<string, unknown>) => ({
      select: () => ({
        single: async () => {
          if (row.book_id === deletedBookId) {
            return {
              data: null,
              error: {
                code: '42501',
                message: 'new row violates row-level security policy for table "word_definitions"',
              },
            };
          }
          return {
            data: { ...row, created_at: '2026-12-27T10:00:00Z' },
            error: null,
          };
        },
      }),
    }));

    vi.spyOn(supabaseModule, 'getSupabaseClient').mockReturnValue({
      from: () => ({
        select: () => ({
          eq: () => ({
            order: async () => ({ data: [], error: null }),
          }),
        }),
        upsert: upsertSpy,
      }),
    } as unknown as ReturnType<typeof supabaseModule.getSupabaseClient>);

    const orphaned: WordDefinition = {
      id: '33333333-3333-4333-8333-333333333333',
      userId: 'u1',
      bookId: deletedBookId,
      pageNumber: 3,
      word: 'orphan',
      meanings: [{ partOfSpeech: 'noun', definitions: [{ definition: 'From deleted book.' }] }],
      rects: [],
      createdAt: '2026-12-20T00:00:00Z',
    };
    const valid: WordDefinition = {
      id: '44444444-4444-4444-8444-444444444444',
      userId: 'u1',
      bookId: validBookId,
      pageNumber: 9,
      word: 'assortment',
      meanings: [{ partOfSpeech: 'noun', definitions: [{ definition: 'A varied group.' }] }],
      rects: [],
      createdAt: '2026-12-21T00:00:00Z',
    };

    window.localStorage.setItem('dogear:word_definitions:u1:deleted', JSON.stringify([orphaned]));
    window.localStorage.setItem('dogear:word_definitions:u1:valid', JSON.stringify([valid]));

    const result = await fetchAllUserWordDefinitionsWithStatus('u1');
    expect(upsertSpy).toHaveBeenCalledTimes(2);
    expect(result.syncStatus).toBe('offline_or_error');
    expect(result.unsyncedCount).toBe(1);
    expect(result.syncError).toMatch(/orphan/i);
  });

  it('detects orphaned local-only meanings from deleted books without spamming RLS-failing upserts', async () => {
    const validBookId = '11111111-1111-4111-8111-111111111111';
    const deletedBookId = '22222222-2222-4222-8222-222222222222';
    const upsertSpy = vi.fn((row: Record<string, unknown>) => ({
      select: () => ({
        single: async () => ({
          data: { ...row, created_at: '2026-12-27T10:00:00Z' },
          error: null,
        }),
      }),
    }));

    vi.spyOn(supabaseModule, 'getSupabaseClient').mockReturnValue({
      from: (table: string) => {
        if (table === 'books') {
          return {
            select: () => ({
              eq: async () => ({ data: [{ id: validBookId }], error: null }),
            }),
          };
        }
        return {
          select: () => ({
            eq: () => ({
              order: async () => ({ data: [], error: null }),
            }),
          }),
          upsert: upsertSpy,
        };
      },
    } as unknown as ReturnType<typeof supabaseModule.getSupabaseClient>);

    const orphaned: WordDefinition = {
      id: '33333333-3333-4333-8333-333333333333',
      userId: 'u1',
      bookId: deletedBookId,
      pageNumber: 3,
      word: 'scruples',
      meanings: [{ partOfSpeech: 'noun', definitions: [{ definition: 'Hesitation from ethics.' }] }],
      rects: [],
      createdAt: '2026-12-20T00:00:00Z',
    };
    const valid: WordDefinition = {
      id: '44444444-4444-4444-8444-444444444444',
      userId: 'u1',
      bookId: validBookId,
      pageNumber: 9,
      word: 'assortment',
      meanings: [{ partOfSpeech: 'noun', definitions: [{ definition: 'A varied group.' }] }],
      rects: [],
      createdAt: '2026-12-21T00:00:00Z',
    };

    window.localStorage.setItem('dogear:word_definitions:u1:deleted', JSON.stringify([orphaned]));
    window.localStorage.setItem('dogear:word_definitions:u1:valid', JSON.stringify([valid]));

    const result = await fetchAllUserWordDefinitionsWithStatus('u1');
    expect(upsertSpy).toHaveBeenCalledTimes(1);
    expect(result.orphanedItems.map((i) => i.word)).toEqual(['scruples']);
    expect(result.unsyncedCount).toBe(1);
    expect(result.syncError).toMatch(/deleted book/i);
  });
});
