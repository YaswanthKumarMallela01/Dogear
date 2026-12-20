import { describe, expect, it, vi } from 'vitest';
import {
  extractLookupWord,
  findHoveredDefinition,
  lookupWordDefinition,
} from './dictionaryApi';
import type { WordDefinition } from '../types/domain';

describe('dictionaryApi', () => {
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
});
