import type { OcrWordBox, PageText } from '../types/domain';
import { getSupabaseClient } from './supabase';

interface PageTextRow {
  id: string;
  user_id: string;
  book_id: string;
  page_number: number;
  text: string;
  words: OcrWordBox[];
  source: 'pdf' | 'ocr';
  created_at: string;
}

function mapPageTextRow(row: PageTextRow): PageText {
  return {
    id: row.id,
    userId: row.user_id,
    bookId: row.book_id,
    pageNumber: Number(row.page_number),
    text: row.text,
    words: Array.isArray(row.words) ? row.words : [],
    source: row.source,
    createdAt: row.created_at,
  };
}

export async function fetchBookPageTexts(
  userId: string,
  bookId: string,
): Promise<Map<number, PageText>> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from('page_text')
    .select('*')
    .eq('user_id', userId)
    .eq('book_id', bookId);

  if (error) {
    throw new Error(`Could not load cached OCR pages: ${error.message}`);
  }

  const map = new Map<number, PageText>();
  for (const row of (data ?? []) as PageTextRow[]) {
    const mapped = mapPageTextRow(row);
    map.set(mapped.pageNumber, mapped);
  }
  return map;
}

export async function savePageText(params: {
  userId: string;
  bookId: string;
  pageNumber: number;
  text: string;
  words: OcrWordBox[];
  source: 'pdf' | 'ocr';
}): Promise<PageText> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from('page_text')
    .upsert(
      {
        user_id: params.userId,
        book_id: params.bookId,
        page_number: params.pageNumber,
        text: params.text,
        words: params.words,
        source: params.source,
      },
      { onConflict: 'user_id,book_id,page_number' },
    )
    .select('*')
    .single();

  if (error || !data) {
    throw new Error(`Could not save OCR text for page ${params.pageNumber}: ${error?.message ?? 'Unknown error'}`);
  }

  return mapPageTextRow(data as PageTextRow);
}
