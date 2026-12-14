import type { Highlight, HighlightColor, NormalizedRect, Note } from '../types/domain';
import { getSupabaseClient } from './supabase';

interface HighlightRow {
  id: string;
  user_id: string;
  book_id: string;
  page_number: number;
  selected_text: string;
  color: HighlightColor;
  rects: NormalizedRect[];
  created_at: string;
}

interface NoteRow {
  id: string;
  user_id: string;
  book_id: string;
  highlight_id: string | null;
  page_number: number;
  content: string;
  created_at: string;
  updated_at: string;
}

function mapHighlightRow(row: HighlightRow): Highlight {
  return {
    id: row.id,
    userId: row.user_id,
    bookId: row.book_id,
    pageNumber: Number(row.page_number),
    selectedText: row.selected_text,
    color: row.color,
    rects: Array.isArray(row.rects) ? row.rects : [],
    createdAt: row.created_at,
  };
}

function mapNoteRow(row: NoteRow): Note {
  return {
    id: row.id,
    userId: row.user_id,
    bookId: row.book_id,
    highlightId: row.highlight_id,
    pageNumber: Number(row.page_number),
    content: row.content,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function fetchBookAnnotations(
  userId: string,
  bookId: string,
): Promise<{ highlights: Highlight[]; notes: Note[] }> {
  const supabase = getSupabaseClient();
  const [highlightsRes, notesRes] = await Promise.all([
    supabase
      .from('highlights')
      .select('*')
      .eq('user_id', userId)
      .eq('book_id', bookId)
      .order('page_number', { ascending: true }),
    supabase
      .from('notes')
      .select('*')
      .eq('user_id', userId)
      .eq('book_id', bookId)
      .order('page_number', { ascending: true }),
  ]);

  if (highlightsRes.error) {
    throw new Error(`Could not load highlights: ${highlightsRes.error.message}`);
  }
  if (notesRes.error) {
    throw new Error(`Could not load notes: ${notesRes.error.message}`);
  }

  return {
    highlights: ((highlightsRes.data ?? []) as HighlightRow[]).map(mapHighlightRow),
    notes: ((notesRes.data ?? []) as NoteRow[]).map(mapNoteRow),
  };
}

function sanitizePgText(value: string): string {
  return value.replace(/\0/g, '').trim();
}

export async function createHighlight(params: {
  userId: string;
  bookId: string;
  pageNumber: number;
  selectedText: string;
  color: HighlightColor;
  rects: NormalizedRect[];
}): Promise<Highlight> {
  const cleanText = sanitizePgText(params.selectedText);
  if (!cleanText) {
    throw new Error('Selected text is empty.');
  }

  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from('highlights')
    .insert({
      user_id: params.userId,
      book_id: params.bookId,
      page_number: params.pageNumber,
      selected_text: cleanText,
      color: params.color,
      rects: params.rects,
    })
    .select('*')
    .single();

  if (error || !data) {
    throw new Error(`Could not save highlight: ${error?.message ?? 'Unknown error'}`);
  }

  return mapHighlightRow(data as HighlightRow);
}

export async function updateHighlightColor(params: {
  userId: string;
  highlightId: string;
  color: HighlightColor;
}): Promise<Highlight> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from('highlights')
    .update({ color: params.color })
    .eq('id', params.highlightId)
    .eq('user_id', params.userId)
    .select('*')
    .single();

  if (error || !data) {
    throw new Error(`Could not update highlight color: ${error?.message ?? 'Unknown error'}`);
  }

  return mapHighlightRow(data as HighlightRow);
}

export async function deleteHighlight(userId: string, highlightId: string): Promise<void> {
  const supabase = getSupabaseClient();
  const { error } = await supabase
    .from('highlights')
    .delete()
    .eq('id', highlightId)
    .eq('user_id', userId);

  if (error) {
    throw new Error(`Could not delete highlight: ${error.message}`);
  }
}

export async function createNote(params: {
  userId: string;
  bookId: string;
  highlightId: string | null;
  pageNumber: number;
  content: string;
}): Promise<Note> {
  const cleanContent = sanitizePgText(params.content);
  if (!cleanContent) {
    throw new Error('Note content cannot be empty.');
  }

  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from('notes')
    .insert({
      user_id: params.userId,
      book_id: params.bookId,
      highlight_id: params.highlightId,
      page_number: params.pageNumber,
      content: cleanContent,
    })
    .select('*')
    .single();

  if (error || !data) {
    throw new Error(`Could not save note: ${error?.message ?? 'Unknown error'}`);
  }

  return mapNoteRow(data as NoteRow);
}

export async function updateNote(params: {
  userId: string;
  noteId: string;
  content: string;
}): Promise<Note> {
  const cleanContent = sanitizePgText(params.content);
  if (!cleanContent) {
    throw new Error('Note content cannot be empty.');
  }

  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from('notes')
    .update({ content: cleanContent })
    .eq('id', params.noteId)
    .eq('user_id', params.userId)
    .select('*')
    .single();

  if (error || !data) {
    throw new Error(`Could not update note: ${error?.message ?? 'Unknown error'}`);
  }

  return mapNoteRow(data as NoteRow);
}

export async function deleteNote(userId: string, noteId: string): Promise<void> {
  const supabase = getSupabaseClient();
  const { error } = await supabase
    .from('notes')
    .delete()
    .eq('id', noteId)
    .eq('user_id', userId);

  if (error) {
    throw new Error(`Could not delete note: ${error.message}`);
  }
}
