export type ReaderTheme = 'day' | 'sepia' | 'night';

export type HighlightColor = 'amber' | 'sage' | 'sky' | 'rose';

export type HabitGoalUnit = 'minutes' | 'pages';

export interface NormalizedRect {
  /** Left offset normalized to [0, 1] relative to page width. */
  x: number;
  /** Top offset normalized to [0, 1] relative to page height. */
  y: number;
  /** Width normalized to [0, 1] relative to page width. */
  width: number;
  /** Height normalized to [0, 1] relative to page height. */
  height: number;
}

export interface Book {
  id: string;
  userId: string;
  title: string;
  author: string;
  storagePath: string;
  fileSizeBytes: number;
  totalPages: number;
  coverDataUrl: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ReadingProgress {
  id: string;
  userId: string;
  bookId: string;
  currentPage: number;
  lastReadAt: string;
}

export interface Highlight {
  id: string;
  userId: string;
  bookId: string;
  pageNumber: number;
  selectedText: string;
  color: HighlightColor;
  rects: NormalizedRect[];
  createdAt: string;
}

export interface Note {
  id: string;
  userId: string;
  bookId: string;
  highlightId: string | null;
  pageNumber: number;
  content: string;
  createdAt: string;
  updatedAt: string;
}

export interface Bookmark {
  id: string;
  userId: string;
  bookId: string;
  pageNumber: number;
  label: string;
  createdAt: string;
}

export interface OcrWordBox {
  text: string;
  confidence: number;
  rect: NormalizedRect;
}

export interface PageText {
  id: string;
  userId: string;
  bookId: string;
  pageNumber: number;
  text: string;
  words: OcrWordBox[];
  source: 'pdf' | 'ocr';
  createdAt: string;
}

export interface ReadingSession {
  id: string;
  userId: string;
  bookId: string;
  localDate: string;
  activeSeconds: number;
  pagesRead: number;
  updatedAt: string;
}

export interface UserSettings {
  userId: string;
  theme: ReaderTheme;
  soundEnabled: boolean;
  soundVolume: number;
  dailyGoalUnit: HabitGoalUnit;
  dailyGoalTarget: number;
  speechRate: number;
  speechVoiceUri: string | null;
  updatedAt: string;
}

export interface DictionaryDefinitionItem {
  definition: string;
  example?: string;
}

export interface DictionaryMeaning {
  partOfSpeech: string;
  definitions: DictionaryDefinitionItem[];
}

export interface WordDefinition {
  id: string;
  userId: string;
  bookId: string;
  pageNumber: number;
  word: string;
  phonetic?: string;
  meanings: DictionaryMeaning[];
  rects: NormalizedRect[];
  createdAt: string;
}
