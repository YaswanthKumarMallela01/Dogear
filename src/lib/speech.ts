const ABBREVIATIONS = new Set([
  'mr',
  'mrs',
  'ms',
  'dr',
  'prof',
  'sr',
  'jr',
  'st',
  'vs',
  'etc',
  'e.g',
  'i.e',
  'fig',
  'vol',
  'no',
  'pp',
  'p',
]);

const MAX_UTTERANCE_CHARS = 180;

function splitLongClause(clause: string): string[] {
  const trimmed = clause.trim();
  if (trimmed.length <= MAX_UTTERANCE_CHARS) {
    return trimmed ? [trimmed] : [];
  }

  const parts: string[] = [];
  let remaining = trimmed;
  while (remaining.length > MAX_UTTERANCE_CHARS) {
    const windowSlice = remaining.slice(0, MAX_UTTERANCE_CHARS);
    let splitIdx = Math.max(
      windowSlice.lastIndexOf('; '),
      windowSlice.lastIndexOf(', '),
      windowSlice.lastIndexOf(': '),
    );
    if (splitIdx < 40) {
      splitIdx = windowSlice.lastIndexOf(' ');
    }
    if (splitIdx < 20) {
      splitIdx = MAX_UTTERANCE_CHARS;
    }
    parts.push(remaining.slice(0, splitIdx + 1).trim());
    remaining = remaining.slice(splitIdx + 1).trim();
  }
  if (remaining) {
    parts.push(remaining);
  }
  return parts;
}

/**
 * Splits page text into manageable sentence-sized chunks so Web Speech API
 * utterances are never silently cut off by browser length/timeout limits.
 */
export function splitIntoSentences(rawText: string): string[] {
  const text = rawText.replace(/\s+/g, ' ').trim();
  if (!text) return [];

  const sentences: string[] = [];
  let start = 0;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (ch !== '.' && ch !== '!' && ch !== '?') continue;

    const nextChar = text[i + 1];
    const prevChar = text[i - 1];
    const atEnd = i === text.length - 1;

    // Avoid splitting decimals like 3.14
    if (ch === '.' && prevChar && /\d/.test(prevChar) && nextChar && /\d/.test(nextChar)) {
      continue;
    }

    if (!atEnd && nextChar && !/\s|["')\]]/.test(nextChar)) {
      continue;
    }

    // Check common English abbreviations before '.'
    if (ch === '.') {
      const beforeDot = text.slice(start, i);
      const lastWordMatch = beforeDot.match(/([A-Za-z.]+)$/);
      const token = lastWordMatch ? lastWordMatch[1].toLowerCase() : '';
      if (ABBREVIATIONS.has(token)) {
        continue;
      }
    }

    // Advance past trailing closing quote/paren if immediately attached.
    let endIdx = i + 1;
    while (endIdx < text.length && /["')\]]/.test(text[endIdx])) {
      endIdx += 1;
    }

    const chunk = text.slice(start, endIdx).trim();
    if (chunk) {
      sentences.push(...splitLongClause(chunk));
    }
    start = endIdx;
  }

  const tail = text.slice(start).trim();
  if (tail) {
    sentences.push(...splitLongClause(tail));
  }

  return sentences;
}

function normalizeWordsForMatch(input: string): string {
  return input
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Finds the span indices inside a page's text layer (PDF or OCR) that correspond
 * to the currently spoken sentence so the reader highlights it live.
 */
export function findMatchingSpanIndices(spanTexts: string[], sentence: string): Set<number> {
  const matched = new Set<number>();
  const target = normalizeWordsForMatch(sentence);
  if (!target || spanTexts.length === 0) return matched;

  const spanEntries: { index: number; norm: string; start: number; end: number }[] = [];
  let joined = '';

  for (let i = 0; i < spanTexts.length; i += 1) {
    const norm = normalizeWordsForMatch(spanTexts[i]);
    if (!norm) continue;
    if (joined.length > 0) joined += ' ';
    const start = joined.length;
    joined += norm;
    const end = joined.length;
    spanEntries.push({ index: i, norm, start, end });
  }

  if (!joined) return matched;

  let matchStart = joined.indexOf(target);
  let matchLength = target.length;

  // Fallback: match the opening 6 words if minor spacing differences appear.
  if (matchStart === -1) {
    const firstWords = target.split(' ').slice(0, 6).join(' ');
    if (firstWords.length >= 6) {
      matchStart = joined.indexOf(firstWords);
      matchLength = Math.min(target.length, firstWords.length + 24);
    }
  }

  if (matchStart === -1) return matched;
  const matchEnd = matchStart + matchLength;

  for (const entry of spanEntries) {
    if (entry.end > matchStart && entry.start < matchEnd) {
      matched.add(entry.index);
    }
  }

  return matched;
}

export function findStartingSentenceIndex(sentences: string[], selectedSnippet: string): number {
  const target = normalizeWordsForMatch(selectedSnippet);
  if (!target || sentences.length === 0) return 0;

  const snippetHead = target.split(' ').slice(0, 5).join(' ');
  for (let i = 0; i < sentences.length; i += 1) {
    const norm = normalizeWordsForMatch(sentences[i]);
    if (norm.includes(target) || (snippetHead && norm.includes(snippetHead))) {
      return i;
    }
  }
  return 0;
}

export function isSpeechSynthesisSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    'speechSynthesis' in window &&
    typeof SpeechSynthesisUtterance !== 'undefined'
  );
}
