import { describe, expect, it } from 'vitest';
import {
  findMatchingSpanIndices,
  findStartingSentenceIndex,
  splitIntoSentences,
} from './speech';

describe('speech helpers', () => {
  it('splits paragraphs into sentences without breaking abbreviations or decimals', () => {
    const text =
      'Dr. Smith measured 3.14 meters today. Was that accurate? Yes! Every habit builds slowly.';
    expect(splitIntoSentences(text)).toEqual([
      'Dr. Smith measured 3.14 meters today.',
      'Was that accurate?',
      'Yes!',
      'Every habit builds slowly.',
    ]);
  });

  it('splits overly long clauses at punctuation or word boundaries', () => {
    const longSentence =
      'Reading every morning gives your mind a quiet sanctuary before notifications begin, ' +
      'helping you focus deeply on complex arguments, retain vivid stories, and carry calm focus throughout the entire afternoon.';
    const parts = splitIntoSentences(longSentence);
    expect(parts.length).toBeGreaterThan(1);
    for (const part of parts) {
      expect(part.length).toBeLessThanOrEqual(180);
    }
  });

  it('matches active sentence span indices and locates starting sentence from selection', () => {
    const spans = ['Chapter', 'One.', 'Reading', 'is', 'an', 'active', 'craft.', 'Practice', 'helps.'];
    const indices = findMatchingSpanIndices(spans, 'Reading is an active craft.');
    expect(Array.from(indices)).toEqual([2, 3, 4, 5, 6]);

    const sentences = ['Chapter One.', 'Reading is an active craft.', 'Practice helps.'];
    expect(findStartingSentenceIndex(sentences, 'an active craft')).toBe(1);
  });
});
