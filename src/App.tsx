import React, { useCallback, useEffect, useMemo, useState } from 'react';
import type { Book } from './types';
import { SAMPLE_CLASSICS } from './data/sampleBooks';
import { deleteBookById, getAllBooks, saveBook, saveBooks } from './utils/db';
import { loadFullEnglishCallOfTheWild, loadFullSpanishClassic } from './utils/classics';
import { useTTS, type NarrationUnit } from './hooks/useTTS';
import { LibraryView } from './components/LibraryView';
import { MemoryCardScanner } from './components/MemoryCardScanner';
import { BasicReaderView } from './components/BasicReaderView';
import { canAutoScanDevicePdfs, fileFromBase64, PdfLibrary } from './utils/pdfLibrary';
import { parseEbookFile } from './utils/ebookParser';

type AppView = 'library' | 'scanner' | 'reader';

export default function App() {
  const [books, setBooks] = useState<Book[]>(SAMPLE_CLASSICS);
  const [view, setView] = useState<AppView>('library');
  const [activeBookId, setActiveBookId] = useState<string>(SAMPLE_CLASSICS[0].id);
  const [readerChapterIndex, setReaderChapterIndex] = useState(0);
  const [folderStatus, setFolderStatus] = useState('');

  const scanAndImportPdfs = useCallback(async (chooseFolder: boolean) => {
    if (!canAutoScanDevicePdfs()) {
      setFolderStatus('Folder selection for PDF books and DaveFX voice is available in the Android app.');
      return;
    }
    setFolderStatus(chooseFolder ? 'Choose the folder containing your PDFs and DaveFX voice archive…' : 'Checking the selected books and voice folder…');
    try {
      const result = chooseFolder ? await PdfLibrary.selectFolder() : await PdfLibrary.scan();
      const stored = await getAllBooks();
      const known = new Set(stored.map((book) => `${book.fileName.toLowerCase()}::${book.fileSizeBytes}`));
      const newBooks: Book[] = [];
      for (const item of result.files) {
        const key = `${item.name.toLowerCase()}::${item.size}`;
        if (known.has(key)) continue;
        try {
          const data = await PdfLibrary.readPdf({ uri: item.uri });
          const file = fileFromBase64(data.base64, item.name, item.lastModified || Date.now());
          const folder = item.relativePath.includes('/')
            ? item.relativePath.slice(0, item.relativePath.lastIndexOf('/'))
            : result.rootName;
          const book = await parseEbookFile(file, folder);
          newBooks.push(book);
          known.add(key);
        } catch (error) {
          console.warn(`Could not import PDF ${item.name}:`, error);
        }
      }
      if (newBooks.length > 0) {
        await saveBooks(newBooks);
        setBooks((current) => [...newBooks, ...current.filter((book) =>
          !newBooks.some((added) => added.id === book.id)
        )]);
      }
      setFolderStatus(`${result.rootName}: ${result.files.length} PDF file(s) found; ${newBooks.length} new book(s) imported. DaveFX looks for its voice archive in this folder.`);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Folder selection or scanning failed.';
      setFolderStatus(message);
      console.warn('Folio folder scan failed:', error);
    }
  }, []);


  useEffect(() => {
    let alive = true;
    void (async () => {
      const stored = await getAllBooks();
      if (!alive) return;
      let library = stored.length > 0 ? stored : [...SAMPLE_CLASSICS];
      if (stored.length === 0) await saveBooks(SAMPLE_CLASSICS).catch(() => undefined);
      setBooks(library);

      // Complete classic texts are upgraded once and then remain in IndexedDB.
      const candidates = library.filter((book) =>
        (book.id === 'classic-call-wild' ||
          book.id === 'classic-eighty-days' ||
          book.id === 'classic-alice-wonderland') && book.totalWords < 20000
      );
      if (candidates.length > 0) {
        void Promise.all(candidates.map(async (book) => {
          try {
            return book.id === 'classic-call-wild'
              ? await loadFullEnglishCallOfTheWild(book)
              : await loadFullSpanishClassic(book);
          } catch (error) {
            console.warn(`Could not load complete edition for ${book.id}:`, error);
            return null;
          }
        })).then(async (results) => {
          const updates = results.filter((book): book is Book => book !== null);
          if (!alive || updates.length === 0) return;
          for (const updated of updates) await saveBook(updated);
          if (!alive) return;
          const byId = new Map(updates.map((book) => [book.id, book]));
          library = library.map((book) => byId.get(book.id) ?? book);
          setBooks([...library]);
        }).catch((error) => console.warn('Classic text upgrade failed:', error));
      }
    })();
    return () => { alive = false; };
  }, []);

  useEffect(() => {
    void scanAndImportPdfs(false);
  }, [scanAndImportPdfs]);

  useEffect(() => {
    document.documentElement.classList.add('dark');
    document.documentElement.style.backgroundColor = '#080B10';
    document.body.style.backgroundColor = '#080B10';
  }, []);

  const activeBook = useMemo(
    () => books.find((book) => book.id === activeBookId) ?? books[0],
    [activeBookId, books]
  );

  const narrationUnits = useMemo<NarrationUnit[]>(() => {
    if (!activeBook) return [];
    const result: NarrationUnit[] = [];
    const punctuation = new Set(['.', '?', '!', '…', ',', ';', ':']);
    const closingMarks = new Set(['"', "'", '”', '’', ')', ']', '}', '»']);
    const abbreviations = new Set([
      'sr', 'sra', 'srta', 'dr', 'dra', 'd', 'don', 'doña',
      'etc', 'núm', 'n.º', 'pág', 'págs', 'ud', 'uds', 'aprox',
    ]);

    activeBook.chapters.forEach((chapter, chapterIndex) => {
      const ranges: Array<{ start: number; end: number; paragraphIndex: number }> = [];
      let combined = '';
      chapter.paragraphs.forEach((text, paragraphIndex) => {
        const part = text.replace(/\s+/g, ' ').trim();
        if (!part) return;
        if (combined) combined += ' ';
        const start = combined.length;
        combined += part;
        ranges.push({ start, end: combined.length, paragraphIndex });
      });
      if (!combined) return;

      let rangeCursor = 0;
      const paragraphAt = (offset: number) => {
        while (rangeCursor < ranges.length - 1 && offset >= ranges[rangeCursor].end) rangeCursor += 1;
        return ranges[rangeCursor].paragraphIndex;
      };

      let chunkStart = 0;
      let index = 0;
      while (index < combined.length) {
        const mark = combined[index];
        if (!punctuation.has(mark)) {
          index += 1;
          continue;
        }

        if (mark === '.') {
          const previous = combined[index - 1] ?? '';
          const next = combined[index + 1] ?? '';
          const tokenStart = combined.lastIndexOf(' ', index - 1) + 1;
          const token = combined.slice(tokenStart, index).toLowerCase();
          if ((/\d/.test(previous) && /\d/.test(next)) || abbreviations.has(token)) {
            index += 1;
            continue;
          }
        }

        let end = index + 1;
        while (end < combined.length && closingMarks.has(combined[end])) end += 1;
        if (end === combined.length || /\s/.test(combined[end])) {
          const phrase = combined.slice(chunkStart, end).trim();
          if (phrase) {
            result.push({
              chapterIndex,
              paragraphIndex: paragraphAt(chunkStart),
              text: phrase,
            });
          }
          while (end < combined.length && /\s/.test(combined[end])) end += 1;
          chunkStart = end;
          index = end;
        } else {
          index += 1;
        }
      }

      const remainder = combined.slice(chunkStart).trim();
      if (remainder) {
        result.push({
          chapterIndex,
          paragraphIndex: paragraphAt(chunkStart),
          text: remainder,
        });
      }
    });
    return result;
  }, [activeBook]);

  const handleUnitChange = useCallback((unit: NarrationUnit) => {
    setReaderChapterIndex((current) => current === unit.chapterIndex ? current : unit.chapterIndex);
  }, []);

  const tts = useTTS({
    units: narrationUnits,
    speed: 0.7,
    onUnitChange: handleUnitChange,
  });

  // Prepare the native voice in the background after the reader opens.
  useEffect(() => {
    if (view === 'reader') void tts.prepare();
  }, [view, tts.prepare]);

  const openBook = useCallback((bookId: string) => {
    const book = books.find((item) => item.id === bookId);
    tts.stop();
    setActiveBookId(bookId);
    setReaderChapterIndex(book?.currentChapterIndex ?? 0);
    if (book) void saveBook({ ...book, lastReadAt: Date.now() }).catch(() => undefined);
    setView('reader');
  }, [books, tts.stop]);

  const handleChapterChange = useCallback((index: number) => {
    if (!activeBook) return;
    tts.stop();
    const safeIndex = Math.max(0, Math.min(activeBook.chapters.length - 1, index));
    setReaderChapterIndex(safeIndex);
    void saveBook({
      ...activeBook,
      currentChapterIndex: safeIndex,
      currentPageInChapter: 0,
      lastReadAt: Date.now(),
    }).catch(() => undefined);
  }, [activeBook, tts.stop]);

  const handleBooksImported = useCallback(async (imported: Book[], openFirst = false) => {
    await saveBooks(imported).catch(() => undefined);
    setBooks((current) => [...imported, ...current]);
    if (openFirst && imported[0]) {
      tts.stop();
      setActiveBookId(imported[0].id);
      setReaderChapterIndex(imported[0].currentChapterIndex ?? 0);
      setView('reader');
    } else {
      setView('library');
    }
  }, [tts.stop]);

  const handleDeleteBook = useCallback(async (bookId: string) => {
    tts.stop();
    setBooks((current) => current.filter((book) => book.id !== bookId));
    await deleteBookById(bookId).catch(() => undefined);
  }, [tts.stop]);

  const leaveReader = useCallback((destination: AppView) => {
    tts.stop();
    setView(destination);
  }, [tts.stop]);

  const startUnitIndex = useMemo(() => {
    const index = narrationUnits.findIndex((unit) => unit.chapterIndex === readerChapterIndex);
    return index < 0 ? 0 : index;
  }, [narrationUnits, readerChapterIndex]);

  const activeParagraphIndex = tts.activeUnit?.chapterIndex === readerChapterIndex
    ? tts.activeUnit.paragraphIndex
    : null;

  return (
    <div className="min-h-[100dvh] w-full bg-[#080B10] text-[#E6E2D8]">
      {view === 'library' && (
        <LibraryView
          books={books}
          onOpenBook={openBook}
          onDeleteBook={handleDeleteBook}
          onGoScanner={() => setView('scanner')}
          onSelectFolder={() => { void scanAndImportPdfs(true); }}
          folderStatus={folderStatus}
        />
      )}

      {view === 'scanner' && (
        <div className="min-h-[100dvh] bg-[#080B10]">
          <header className="px-4 pb-3 pt-[max(0.75rem,env(safe-area-inset-top))]">
            <button type="button" onClick={() => setView('library')} className="h-10 text-sm text-white">
              Back to library
            </button>
          </header>
          <MemoryCardScanner
            existingBooks={books}
            onBooksImported={handleBooksImported}
          />
        </div>
      )}

      {view === 'reader' && activeBook && (
        <BasicReaderView
          book={activeBook}
          chapterIndex={Math.min(readerChapterIndex, Math.max(0, activeBook.chapters.length - 1))}
          activeParagraphIndex={activeParagraphIndex}
          ttsActive={tts.status !== 'idle'}
          ttsLoading={tts.status === 'loading'}
          error={tts.error}
          onBack={() => leaveReader('library')}
          onChapterChange={handleChapterChange}
          onToggleTts={(visibleParagraphIndex) => {
            const visibleUnitIndex = narrationUnits.findIndex((unit) =>
              unit.chapterIndex === readerChapterIndex &&
              unit.paragraphIndex === visibleParagraphIndex
            );
            tts.togglePlayPause(visibleUnitIndex >= 0 ? visibleUnitIndex : startUnitIndex);
          }}
        />
      )}
    </div>
  );
}
