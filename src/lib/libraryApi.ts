import * as tus from 'tus-js-client';
import type { Book, ReadingProgress } from '../types/domain';
import { getEnvConfig } from './env';
import { removeBookCollections } from './collections';
import { clearBookWordDefinitionsCache } from './dictionaryApi';
import { deleteCachedPdf, getCachedPdf, setCachedPdf } from './pdfCache';
import { verifyPdfReadable } from './pdfMetadata';
import { validatePdfForUpload } from './storageLimits';
import { getStorageTusEndpoint, getSupabaseClient } from './supabase';

export interface BookWithProgress extends Book {
  progress: ReadingProgress | null;
}

const BOOKS_CACHE_PREFIX = 'dogear:books_cache:';

export function readCachedBooks(userId: string): BookWithProgress[] {
  if (typeof window === 'undefined' || !window.localStorage) return [];
  try {
    const raw = window.localStorage.getItem(`${BOOKS_CACHE_PREFIX}${userId}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as BookWithProgress[]) : [];
  } catch {
    return [];
  }
}

export function writeCachedBooks(userId: string, books: BookWithProgress[]): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  const key = `${BOOKS_CACHE_PREFIX}${userId}`;
  try {
    window.localStorage.setItem(key, JSON.stringify(books));
  } catch {
    // Fallback without cover data URLs if localStorage quota is tight.
    try {
      const compact = books.map((b) => ({ ...b, coverDataUrl: null }));
      window.localStorage.setItem(key, JSON.stringify(compact));
    } catch {
      // Ignore quota failures cleanly.
    }
  }
}

export function clearAllCachedBooks(): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    const keysToRemove: string[] = [];
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const key = window.localStorage.key(i);
      if (key && key.startsWith(BOOKS_CACHE_PREFIX)) {
        keysToRemove.push(key);
      }
    }
    for (const key of keysToRemove) {
      window.localStorage.removeItem(key);
    }
  } catch {
    // Ignore storage cleanup issues.
  }
}

interface BookRow {
  id: string;
  user_id: string;
  title: string;
  author: string;
  storage_path: string;
  file_size_bytes: number;
  total_pages: number;
  cover_data_url: string | null;
  created_at: string;
  updated_at: string;
}

interface ReadingProgressRow {
  id: string;
  user_id: string;
  book_id: string;
  current_page: number;
  last_read_at: string;
}

function mapBookRow(row: BookRow): Book {
  return {
    id: row.id,
    userId: row.user_id,
    title: row.title,
    author: row.author,
    storagePath: row.storage_path,
    fileSizeBytes: Number(row.file_size_bytes),
    totalPages: Number(row.total_pages),
    coverDataUrl: row.cover_data_url,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapProgressRow(row: ReadingProgressRow): ReadingProgress {
  return {
    id: row.id,
    userId: row.user_id,
    bookId: row.book_id,
    currentPage: Number(row.current_page),
    lastReadAt: row.last_read_at,
  };
}

const BOOK_METADATA_COLUMNS =
  'id, user_id, title, author, storage_path, file_size_bytes, total_pages, created_at, updated_at';

export async function fetchBooksWithProgress(userId: string): Promise<BookWithProgress[]> {
  const supabase = getSupabaseClient();
  const cachedCovers = new Map<string, string | null>();
  for (const cached of readCachedBooks(userId)) {
    cachedCovers.set(cached.id, cached.coverDataUrl ?? null);
  }
  const reuseCachedCovers = cachedCovers.size > 0;

  const [booksResult, progressResult] = await Promise.all([
    supabase
      .from('books')
      .select(reuseCachedCovers ? BOOK_METADATA_COLUMNS : '*')
      .eq('user_id', userId)
      .order('updated_at', { ascending: false }),
    supabase.from('reading_progress').select('*').eq('user_id', userId),
  ]);

  if (booksResult.error) {
    throw new Error(`Failed to load your library: ${booksResult.error.message}`);
  }
  if (progressResult.error) {
    throw new Error(`Failed to load reading progress: ${progressResult.error.message}`);
  }

  const rows = (booksResult.data ?? []) as unknown as BookRow[];
  if (reuseCachedCovers) {
    const missingCoverIds = rows.filter((row) => !cachedCovers.has(row.id)).map((row) => row.id);
    if (missingCoverIds.length > 0) {
      const { data: coverRows } = await supabase
        .from('books')
        .select('id, cover_data_url')
        .eq('user_id', userId)
        .in('id', missingCoverIds);
      for (const coverRow of (coverRows ?? []) as { id: string; cover_data_url: string | null }[]) {
        cachedCovers.set(coverRow.id, coverRow.cover_data_url);
      }
    }
  }

  const progressByBookId = new Map<string, ReadingProgress>();
  for (const row of (progressResult.data ?? []) as ReadingProgressRow[]) {
    progressByBookId.set(row.book_id, mapProgressRow(row));
  }

  return rows.map((row) => {
    const book = mapBookRow({
      ...row,
      cover_data_url: reuseCachedCovers ? (cachedCovers.get(row.id) ?? null) : row.cover_data_url,
    });
    return {
      ...book,
      progress: progressByBookId.get(book.id) ?? null,
    };
  });
}

function uploadFileViaTus(params: {
  file: File;
  storagePath: string;
  accessToken: string;
  endpoint: string;
  onProgress: (percent: number) => void;
}): Promise<void> {
  return new Promise((resolve, reject) => {
    const upload = new tus.Upload(params.file, {
      endpoint: params.endpoint,
      chunkSize: 6 * 1024 * 1024,
      retryDelays: [0, 1500, 3000, 5000],
      headers: {
        authorization: `Bearer ${params.accessToken}`,
        'x-upsert': 'true',
      },
      metadata: {
        bucketName: 'books',
        objectName: params.storagePath,
        contentType: 'application/pdf',
        cacheControl: '3600',
      },
      uploadDataDuringCreation: true,
      removeFingerprintOnSuccess: true,
      onProgress: (bytesSent, bytesTotal) => {
        if (bytesTotal > 0) {
          params.onProgress(Math.min(100, Math.round((bytesSent / bytesTotal) * 100)));
        }
      },
      onError: (err) => {
        reject(new Error(`Upload failed: ${err.message}`));
      },
      onSuccess: () => {
        params.onProgress(100);
        resolve();
      },
    });

    upload.start();
  });
}

export interface UploadBookParams {
  userId: string;
  file: File;
  bytes: ArrayBuffer;
  title: string;
  author: string;
  totalPages: number;
  coverDataUrl: string | null;
  currentUsedBytes: number;
  onProgress: (percent: number) => void;
}

export async function uploadBookWithProgress(params: UploadBookParams): Promise<BookWithProgress> {
  const validation = validatePdfForUpload(params.file, params.currentUsedBytes);
  if (!validation.valid) {
    throw new Error(validation.error ?? 'Invalid file for upload.');
  }

  const trimmedTitle = params.title.trim();
  if (!trimmedTitle) {
    throw new Error('Please enter a book title.');
  }

  const supabase = getSupabaseClient();
  const {
    data: { session },
    error: sessionError,
  } = await supabase.auth.getSession();

  if (sessionError || !session?.access_token) {
    throw new Error('Your session expired. Please sign in again before uploading.');
  }

  const bookId = crypto.randomUUID().toLowerCase();
  const ownerId = params.userId.toLowerCase();
  const storagePath = `${ownerId}/${bookId}.pdf`;
  const env = getEnvConfig();
  const endpoint = getStorageTusEndpoint(env.supabaseUrl);

  await uploadFileViaTus({
    file: params.file,
    storagePath,
    accessToken: session.access_token,
    endpoint,
    onProgress: params.onProgress,
  });

  const { data, error } = await supabase
    .from('books')
    .insert({
      id: bookId,
      user_id: ownerId,
      title: trimmedTitle,
      author: params.author.trim(),
      storage_path: storagePath,
      file_size_bytes: params.file.size,
      total_pages: params.totalPages,
      cover_data_url: params.coverDataUrl,
    })
    .select('*')
    .single();

  if (error || !data) {
    // Clean up orphaned storage file if metadata insert fails (for instance, DB quota trigger).
    await supabase.storage.from('books').remove([storagePath]);
    throw new Error(`Could not save book metadata: ${error?.message ?? 'Unknown error'}`);
  }

  const book = mapBookRow(data as BookRow);
  await setCachedPdf(ownerId, book.id, params.bytes);

  return {
    ...book,
    progress: null,
  };
}

export async function updateBookMetadata(params: {
  userId: string;
  bookId: string;
  title: string;
  author: string;
}): Promise<Book> {
  const trimmedTitle = params.title.trim();
  if (!trimmedTitle) {
    throw new Error('Book title cannot be empty.');
  }

  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from('books')
    .update({
      title: trimmedTitle,
      author: params.author.trim(),
    })
    .eq('id', params.bookId)
    .eq('user_id', params.userId)
    .select('*')
    .single();

  if (error || !data) {
    throw new Error(`Could not update book details: ${error?.message ?? 'Unknown error'}`);
  }

  return mapBookRow(data as BookRow);
}

export async function deleteBookComplete(params: {
  userId: string;
  book: Pick<Book, 'id' | 'storagePath'>;
}): Promise<void> {
  const supabase = getSupabaseClient();

  const { error: storageError } = await supabase.storage
    .from('books')
    .remove([params.book.storagePath]);

  if (storageError && !/not found/i.test(storageError.message)) {
    throw new Error(`Could not delete PDF file from storage: ${storageError.message}`);
  }

  const { error: dbError } = await supabase
    .from('books')
    .delete()
    .eq('id', params.book.id)
    .eq('user_id', params.userId);

  if (dbError) {
    throw new Error(`Could not delete book record: ${dbError.message}`);
  }

  await deleteCachedPdf(params.userId, params.book.id);
  clearBookWordDefinitionsCache(params.userId, params.book.id);
  removeBookCollections(params.userId, params.book.id);
}

export interface LoadedBookPdf {
  bytes: ArrayBuffer;
  totalPages: number;
  source: 'cache' | 'network';
}

/**
 * Loads PDF bytes from IndexedDB cache when available; otherwise downloads once from
 * private Supabase Storage, validates readability, and caches locally.
 */
export async function loadBookPdfBytes(params: {
  userId: string;
  book: Pick<Book, 'id' | 'storagePath'>;
}): Promise<LoadedBookPdf> {
  const ownerId = params.userId.toLowerCase();
  const cached = await getCachedPdf(ownerId, params.book.id);

  if (cached && cached.byteLength > 0) {
    try {
      const totalPages = await verifyPdfReadable(cached);
      return { bytes: cached, totalPages, source: 'cache' };
    } catch {
      // Evict corrupted cache entry and re-fetch cleanly from storage.
      await deleteCachedPdf(ownerId, params.book.id);
    }
  }

  const supabase = getSupabaseClient();
  const { data, error } = await supabase.storage.from('books').download(params.book.storagePath);
  if (error || !data) {
    throw new Error(`Could not download book PDF: ${error?.message ?? 'File missing from storage'}`);
  }

  const bytes = await data.arrayBuffer();
  const totalPages = await verifyPdfReadable(bytes);
  await setCachedPdf(ownerId, params.book.id, bytes);

  return { bytes, totalPages, source: 'network' };
}
