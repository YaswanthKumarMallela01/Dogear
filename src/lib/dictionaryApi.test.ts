import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  extractLookupWord,
  fetchAllUserWordDefinitions,
  findHoveredDefinition,
  lookupWordDefinition,
} from './dictionaryApi';
import * as supabaseModule from './supabase';
import type { WordDefinition } from '../types/domain';

describe('dictionaryApi', () => {
  beforeEach(() => {
    window.localStorage.clear();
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

  it('aggregates saved word definitions across multiple books from local cache when table is unavailable', async () => {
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

    const all = await fetchAllUserWordDefinitions('u1');
    expect(all.map((d) => `${d.bookId}:${d.word}`)).toEqual([
      'book-b:lucid',
      'book-a:ephemeral',
    ]);
  });
});
