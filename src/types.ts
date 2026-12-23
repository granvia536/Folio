export type BookFormat = 'EPUB' | 'PDF' | 'TXT' | 'MD' | 'HTML' | 'FB2';

export interface ChapterIllustration {
  id: string;
  title: string;
  artist?: string;
  sourceName: 'Wikimedia Commons' | 'Art Institute of Chicago' | 'Archival Plate' | 'Embedded';
  url: string;
  sourceUrl?: string;
  license?: string;
  caption: string;
  /** Where inside the chapter paragraphs this drawing appears (0 = top plate before prose) */
  afterParagraphIndex: number;
}

export interface Chapter {
  id: string;
  index: number;
  title: string;
  paragraphs: string[];
  wordCount: number;
  illustrations: ChapterIllustration[];
}

export interface Book {
  id: string;
  title: string;
  author: string;
  format: BookFormat;
  fileName: string;
  fileSizeBytes: number;
  sourceType: 'classic' | 'imported';
  folderPath?: string;
  coverUrl?: string;
  coverLookupAttempted?: boolean;
  coverLookupVersion?: number;
  accentColor: string;
  description?: string;
  addedAt: number;
  lastReadAt?: number;
  currentChapterIndex: number;
  currentPageInChapter: number;
  chapters: Chapter[];
  totalWords: number;
}

export interface ScannedFileItem {
  id: string;
  file: File;
  name: string;
  relativePath: string;
  format: BookFormat;
  sizeBytes: number;
  lastModified: number;
  alreadyImported: boolean;
}

export type ThemeMode = 'normal' | 'dark';
export type FontFamilyMode = 'serif' | 'sans';
export type SpreadMode = 'auto' | 'single' | 'spread';
export type TTSEngine = 'device' | 'studio';

export type TranslationSourceLanguage = 'es' | 'ca';

export interface ReadingSettings {
  translationSourceLanguage: TranslationSourceLanguage;
  theme: ThemeMode;
  fontSize: number; // 15 - 24
  lineHeight: number; // 1.55 - 1.95
  fontFamily: FontFamilyMode;
  spreadMode: SpreadMode;
  invertPlatesInDark: boolean;
  ttsEngine: TTSEngine;
  ttsVoice: string; // Gemini voice name or device voice URI
  ttsRate: number; // Piper speed: 0.7 (slower) - 1.3 (faster)
  autoTurnPage: boolean;
}

export interface IllustrationSearchResult {
  queries: string[];
  candidates: Array<{
    id: string;
    title: string;
    artist?: string;
    sourceName: 'Wikimedia Commons' | 'Art Institute of Chicago';
    imageUrl: string;
    proxiedUrl: string;
    sourceUrl: string;
    license?: string;
    width?: number;
    height?: number;
    caption: string;
    queryUsed: string;
  }>;
  citations: Array<{ url: string; title?: string }>;
  note?: string;
}

export type PageBlock =
  | {
      kind: 'heading';
      chapterIndex: number;
      chapterNumber: string;
      title: string;
    }
  | {
      kind: 'paragraph';
      text: string;
      paragraphIndex: number;
      isDropCap: boolean;
    }
  | {
      kind: 'illustration';
      illustration: ChapterIllustration;
      figureNumber: number;
    };

export interface BookPage {
  globalIndex: number;
  chapterIndex: number;
  chapterTitle: string;
  pageInChapter: number;
  totalPagesInChapter: number;
  blocks: PageBlock[];
}
