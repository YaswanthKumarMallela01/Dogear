import { describe, expect, it } from 'vitest';
import type { Block } from 'tesseract.js';
import { extractOcrWordsFromBlocks, getOcrTargetPages } from './ocrWorker';

describe('ocrWorker helpers', () => {
  it('computes rolling OCR queue for current and next few pages', () => {
    expect(getOcrTargetPages(1, 100, 2)).toEqual([1, 2, 3]);
    expect(getOcrTargetPages(99, 100, 2)).toEqual([99, 100]);
    expect(getOcrTargetPages(100, 100, 2)).toEqual([100]);
  });

  it('extracts and normalizes word bounding boxes from Tesseract v7 blocks', () => {
    const fakeBlocks = [
      {
        paragraphs: [
          {
            lines: [
              {
                words: [
                  {
                    text: 'Dogear',
                    confidence: 96.4,
                    bbox: { x0: 100, y0: 200, x1: 300, y1: 240 },
                  },
                  {
                    text: '   ',
                    confidence: 10,
                    bbox: { x0: 0, y0: 0, x1: 10, y1: 10 },
                  },
                ],
              },
            ],
          },
        ],
      },
    ] as unknown as Block[];

    const words = extractOcrWordsFromBlocks(fakeBlocks, 1000, 1000);
    expect(words).toEqual([
      {
        text: 'Dogear',
        confidence: 96,
        rect: { x: 0.1, y: 0.2, width: 0.2, height: 0.04 },
      },
    ]);
  });
});
