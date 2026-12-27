import type { BookWithProgress } from './libraryApi';
import type { WordDefinition } from '../types/domain';

function escapeCsvCell(value: string): string {
  const safe = value.replace(/\r?\n/g, ' ').trim();
  if (/[",]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

/**
 * Formats saved vocabulary definitions into an Excel/Anki-ready CSV string with UTF-8 BOM.
 */
export function formatVocabularyCsv(params: {
  definitions: WordDefinition[];
  books: BookWithProgress[];
}): string {
  const bookMap = new Map(params.books.map((b) => [b.id, b]));
  const header = ['Word', 'Phonetic', 'Part of Speech', 'Meaning', 'Example', 'Book', 'Page'];
  const lines = [header.join(',')];

  const sorted = [...params.definitions].sort(
    (a, b) => a.word.localeCompare(b.word) || a.pageNumber - b.pageNumber,
  );

  for (const def of sorted) {
    const bookTitle = bookMap.get(def.bookId)?.title ?? 'Removed book';
    const firstMeaning = def.meanings[0];
    const partOfSpeech = firstMeaning?.partOfSpeech ?? '';
    const firstDef = firstMeaning?.definitions[0];
    const meaningText = def.meanings
      .map((m) => `${m.partOfSpeech}: ${m.definitions.map((d) => d.definition).join(' / ')}`)
      .join(' | ');
    const exampleText = firstDef?.example ?? '';

    lines.push(
      [
        def.word,
        def.phonetic ?? '',
        partOfSpeech,
        meaningText,
        exampleText,
        bookTitle,
        String(def.pageNumber),
      ]
        .map(escapeCsvCell)
        .join(','),
    );
  }

  return `\uFEFF${lines.join('\r\n')}`;
}

export function downloadTextFile(filename: string, content: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
