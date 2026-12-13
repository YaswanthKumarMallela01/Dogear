import type { Book, Highlight, Note } from '../types/domain';

export function formatAnnotationsMarkdown(params: {
  book: Pick<Book, 'title' | 'author'>;
  highlights: Highlight[];
  notes: Note[];
}): string {
  const lines: string[] = [];
  lines.push(`# ${params.book.title}`);
  if (params.book.author.trim()) {
    lines.push(`*by ${params.book.author.trim()}*`);
  }
  lines.push('');

  const notesByHighlightId = new Map<string, Note[]>();
  const standaloneNotes: Note[] = [];

  for (const note of params.notes) {
    if (note.highlightId) {
      const list = notesByHighlightId.get(note.highlightId) ?? [];
      list.push(note);
      notesByHighlightId.set(note.highlightId, list);
    } else {
      standaloneNotes.push(note);
    }
  }

  type Entry =
    | { kind: 'highlight'; page: number; createdAt: string; highlight: Highlight }
    | { kind: 'note'; page: number; createdAt: string; note: Note };

  const entries: Entry[] = [
    ...params.highlights.map((highlight) => ({
      kind: 'highlight' as const,
      page: highlight.pageNumber,
      createdAt: highlight.createdAt,
      highlight,
    })),
    ...standaloneNotes.map((note) => ({
      kind: 'note' as const,
      page: note.pageNumber,
      createdAt: note.createdAt,
      note,
    })),
  ].sort((a, b) => (a.page !== b.page ? a.page - b.page : a.createdAt.localeCompare(b.createdAt)));

  if (entries.length === 0) {
    lines.push('_No highlights or notes yet._');
    return lines.join('\n');
  }

  let activePage: number | null = null;
  for (const entry of entries) {
    if (entry.page !== activePage) {
      activePage = entry.page;
      lines.push(`## Page ${activePage}`);
      lines.push('');
    }

    if (entry.kind === 'highlight') {
      lines.push(`> ${entry.highlight.selectedText}`);
      lines.push('');
      const attached = notesByHighlightId.get(entry.highlight.id) ?? [];
      for (const note of attached) {
        lines.push(`- **Note:** ${note.content}`);
      }
      if (attached.length > 0) lines.push('');
    } else {
      lines.push(`- **Note:** ${entry.note.content}`);
      lines.push('');
    }
  }

  return lines.join('\n').trimEnd() + '\n';
}

export function downloadMarkdownFile(filename: string, content: string): void {
  const blob = new Blob([content], { type: 'text/markdown;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}
