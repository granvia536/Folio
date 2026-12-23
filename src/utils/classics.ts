import type { Book, Chapter } from '../types';

const GUTENBERG_TEXT_URL = 'https://www.gutenberg.org/cache/epub/215/pg215.txt';
const GUTENBERG_FALLBACK_URL = 'https://www.gutenberg.org/files/215/215-0.txt';

function wordCount(paragraphs: string[]): number {
  return paragraphs.reduce(
    (total, paragraph) => total + (paragraph.match(/\S+/g)?.length ?? 0),
    0
  );
}

function paragraphsFromChapter(raw: string): string[] {
  return raw
    .split(/\n\s*\n+/)
    .map((block) => {
      const lines = block
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter(Boolean);
      let paragraph = '';
      for (const line of lines) {
        if (!paragraph) {
          paragraph = line;
        } else if (paragraph.endsWith('-')) {
          paragraph = paragraph.slice(0, -1) + line;
        } else {
          paragraph += ' ' + line;
        }
      }
      return paragraph.replace(/_(.*?)_/g, '$1').trim();
    })
    .filter((paragraph) => paragraph.length > 0);
}

async function downloadText(url: string): Promise<string> {
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 20000);
  try {
    const response = await fetch(url, {
      signal: controller.signal,
      cache: 'force-cache',
    });
    if (!response.ok) {
      throw new Error(`Project Gutenberg returned HTTP ${response.status}`);
    }
    return await response.text();
  } finally {
    window.clearTimeout(timeout);
  }
}

async function fetchGutenbergText(): Promise<string> {
  try {
    return await downloadText(GUTENBERG_TEXT_URL);
  } catch {
    return downloadText(GUTENBERG_FALLBACK_URL);
  }
}


interface BundledSpanishClassic {
  title: string;
  author: string;
  translator: string;
  source: string;
  sourceUrl: string;
  license: string;
  totalWords: number;
  chapters: Chapter[];
}

/**
 * Replaces the two short English demonstration extracts with the complete
 * Spanish editions bundled into the APK by scripts/prepare_spanish_classics.py.
 * Existing book IDs, covers and opening illustrations are retained.
 */
export async function loadFullSpanishClassic(book: Book): Promise<Book | null> {
  const minimumWords = book.id === 'classic-eighty-days' ? 35000
    : book.id === 'classic-alice-wonderland' ? 15000
    : Number.POSITIVE_INFINITY;
  if (book.totalWords >= minimumWords) return null;

  const response = await fetch('/classics/spanish-classics.json', { cache: 'no-cache' });
  if (!response.ok) {
    throw new Error(`Bundled Spanish classics are unavailable (HTTP ${response.status}).`);
  }
  const editions = await response.json() as Record<string, BundledSpanishClassic>;
  const edition = editions[book.id];
  if (!edition || !Array.isArray(edition.chapters)) {
    throw new Error(`The Spanish edition for ${book.id} is missing from this build.`);
  }

  const totalWords = edition.chapters.reduce((total, chapter) => total + chapter.wordCount, 0);
  if (totalWords < minimumWords || edition.chapters.length < (book.id === 'classic-eighty-days' ? 37 : 12)) {
    throw new Error(`The Spanish edition failed completeness checks (${edition.chapters.length} chapters, ${totalWords} words).`);
  }

  const chapters = edition.chapters.map((chapter, index) => ({
    ...chapter,
    illustrations: (
      book.id === 'classic-alice-wonderland'
        ? chapter.id === 'alice-es-ch-1'
        : index === 0
    ) ? (book.chapters[0]?.illustrations ?? []) : [],
  }));

  return {
    ...book,
    title: edition.title,
    author: edition.author,
    format: 'TXT',
    fileName: book.id === 'classic-eighty-days'
      ? 'la-vuelta-al-mundo-en-ochenta-dias-completa.txt'
      : 'alicia-en-el-pais-de-las-maravillas-completa.txt',
    fileSizeBytes: new TextEncoder().encode(JSON.stringify(edition)).length,
    description: `Texto completo en español. Traducción: ${edition.translator}. Fuente: ${edition.source}. ${edition.sourceUrl}. ${edition.license}.`,
    chapters,
    totalWords,
    currentChapterIndex: 0,
    currentPageInChapter: 0,
  };
}

/**
 * Replaces Folio's short demonstration extract with the complete original
 * English text from Project Gutenberg #215. The existing book ID and cover
 * are retained, and the result is saved locally by the caller.
 */
export async function loadFullEnglishCallOfTheWild(book: Book): Promise<Book | null> {
  if (book.id !== 'classic-call-wild' || book.totalWords >= 20000) {
    return null;
  }

  const source = await fetchGutenbergText();
  const startMarker = source.indexOf('*** START OF THE PROJECT GUTENBERG EBOOK');
  const endMarker = source.indexOf('*** END OF THE PROJECT GUTENBERG EBOOK');
  const bodyStart = startMarker >= 0
    ? source.indexOf('\n', startMarker) + 1
    : 0;
  const bodyEnd = endMarker > bodyStart ? endMarker : source.length;
  const body = source.slice(bodyStart, bodyEnd);

  const headings = Array.from(
    body.matchAll(/^Chapter\s+([IVXLCDM]+)\.\s*(.+?)\s*$/gim)
  );
  if (headings.length !== 7) {
    throw new Error(`Expected 7 chapters in Project Gutenberg text; found ${headings.length}.`);
  }

  const chapters: Chapter[] = headings.map((heading, index) => {
    const start = (heading.index ?? 0) + heading[0].length;
    const end = index + 1 < headings.length
      ? (headings[index + 1].index ?? body.length)
      : body.length;
    const paragraphs = paragraphsFromChapter(body.slice(start, end));
    return {
      id: `cw-ch-${index + 1}`,
      index,
      title: heading[2].trim(),
      paragraphs,
      wordCount: wordCount(paragraphs),
      illustrations: index === 0 ? (book.chapters[0]?.illustrations ?? []) : [],
    };
  });

  const totalWords = chapters.reduce((total, chapter) => total + chapter.wordCount, 0);
  if (totalWords < 25000 || chapters.some((chapter) => chapter.paragraphs.length === 0)) {
    throw new Error(`Downloaded text failed completeness checks (${totalWords} words).`);
  }

  return {
    ...book,
    title: 'The Call of the Wild',
    author: 'Jack London',
    format: 'TXT',
    fileName: 'the-call-of-the-wild-full-english.txt',
    fileSizeBytes: new TextEncoder().encode(source).length,
    description: 'Complete original English text. Source: Project Gutenberg eBook #215.',
    chapters,
    totalWords,
    currentChapterIndex: 0,
    currentPageInChapter: 0,
  };
}
