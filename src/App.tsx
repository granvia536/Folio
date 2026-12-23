import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft } from 'lucide-react';
import type { Book, ChapterIllustration, ReadingSettings } from './types';
import { SAMPLE_CLASSICS } from './data/sampleBooks';
import { deleteBookById, getAllBooks, saveBook, saveBooks } from './utils/db';
import { loadFullEnglishCallOfTheWild, loadFullSpanishClassic } from './utils/classics';
import { paginateBook } from './utils/pagination';
import { lookupBookCover } from './utils/coverLookup';
import { parseEbookFile } from './utils/ebookParser';
import { canAutoScanDevicePdfs, fileFromBase64, PdfLibrary } from './utils/pdfLibrary';
import { canUseFolioWidget, FolioWidget, makeWidgetCoverBase64 } from './utils/homeWidget';
import { useTTS, type NarrationUnit } from './hooks/useTTS';
import { useOnlineStatus } from './hooks/usePWAInstall';
import { LibraryView } from './components/LibraryView';
import { MemoryCardScanner } from './components/MemoryCardScanner';
import { FoldableBookView } from './components/FoldableBookView';
import { ReaderSettingsSheet } from './components/ReaderSettingsSheet';
import { IllustrationsDrawer } from './components/IllustrationsDrawer';

type AppView = 'library' | 'scanner' | 'reader';

const SETTINGS_KEY = 'folio_reader_settings_v1';

const DEFAULT_SETTINGS: ReadingSettings = {
  theme: 'dark',
  translationSourceLanguage: 'es',
  fontSize: 17,
  lineHeight: 1.7,
  fontFamily: 'serif',
  spreadMode: 'auto',
  invertPlatesInDark: true,
  ttsEngine: 'device',
  ttsVoice: '',
  ttsRate: 0.9,
  autoTurnPage: true,
};

function loadSettings(): ReadingSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const saved = JSON.parse(raw) as Partial<ReadingSettings>;
    return {
      ...DEFAULT_SETTINGS,
      ...saved,
      // Start every app launch in dark mode at the requested DaveFX speed.
      // The user can still change either setting during the session.
      theme: 'dark',
      ttsRate: 0.7,
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export default function App() {
  const [settings, setSettings] = useState<ReadingSettings>(loadSettings);
  const [books, setBooks] = useState<Book[]>(SAMPLE_CLASSICS);
  const [view, setView] = useState<AppView>('library');
  const [activeBookId, setActiveBookId] = useState<string>(SAMPLE_CLASSICS[0].id);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [illustrationsOpen, setIllustrationsOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [viewport, setViewport] = useState(() => ({
    width: typeof window !== 'undefined' ? window.innerWidth : 1280,
    height: typeof window !== 'undefined' ? window.innerHeight : 800,
  }));

  const [fontsReady, setFontsReady] = useState(false);
  const widgetCoverCache = useRef<{ key: string; data?: string }>({ key: '' });

  // Wait for the actual reader fonts before measuring pages. This prevents
  // fallback-font metrics from creating page breaks that change after loading.
  useEffect(() => {
    let alive = true;
    if (!('fonts' in document)) {
      setFontsReady(true);
      return;
    }
    document.fonts.ready.then(() => {
      if (alive) setFontsReady(true);
    });
    return () => {
      alive = false;
    };
  }, []);

  const isOnline = useOnlineStatus();

  // Sync Tailwind v4 `.dark` class & mobile status bar theme color
  useEffect(() => {
    const root = document.documentElement;
    if (settings.theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    const metaTheme = document.getElementById('meta-theme-color');
    if (metaTheme) {
      metaTheme.setAttribute('content', settings.theme === 'dark' ? '#0E1014' : '#FBF9F4');
    }
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
    } catch {
      // ignore storage errors
    }
  }, [settings]);

  // Restore the library, repair old covers, then scan the previously approved
  // Android folder for PDFs whenever the app starts.
  useEffect(() => {
    let alive = true;
    (async () => {
      const stored = await getAllBooks();
      if (!alive) return;
      let library = stored.length > 0 ? stored : [...SAMPLE_CLASSICS];
      if (stored.length === 0) await saveBooks(SAMPLE_CLASSICS).catch(() => undefined);
      setBooks(library);

      // Replace the two short English demonstration extracts with the full
      // Spanish editions bundled into this APK. Their existing IDs and covers
      // are retained, and the complete text is cached in the local library.
      const spanishIds = ['classic-eighty-days', 'classic-alice-wonderland'];
      void Promise.allSettled(spanishIds.map(async (id) => {
        const original = library.find((book) => book.id === id);
        if (!original) return null;
        const updated = await loadFullSpanishClassic(original);
        if (!updated || !alive) return null;
        await saveBook(updated);
        return updated;
      })).then((results) => {
        if (!alive) return;
        const updates = results
          .filter((result): result is PromiseFulfilledResult<Book | null> => result.status === 'fulfilled')
          .map((result) => result.value)
          .filter((book): book is Book => book !== null);
        if (updates.length > 0) {
          library = library.map((book) => updates.find((updated) => updated.id === book.id) ?? book);
          setBooks([...library]);
        }
        results.filter((result) => result.status === 'rejected').forEach((result) => {
          console.warn('A complete Spanish classic could not be installed:', result.reason);
        });
      });

      // The Call of the Wild remains the complete original English edition,
      // as requested separately. Its existing cover and book ID are retained.
      const callWild = library.find((book) => book.id === 'classic-call-wild');
      if (callWild && callWild.totalWords < 20000) {
        void loadFullEnglishCallOfTheWild(callWild).then(async (updated) => {
          if (!updated || !alive) return;
          await saveBook(updated);
          if (!alive) return;
          library = library.map((book) => book.id === updated.id ? updated : book);
          setBooks([...library]);
        }).catch((error) => {
          console.info('The full English Call of the Wild edition could not be loaded yet:', error);
        });
      }
      const widgetLaunch: { bookId?: string } = canUseFolioWidget()
        ? await FolioWidget.consumeWidgetLaunch().catch(() => ({}))
        : {};
      const widgetBook = widgetLaunch.bookId
        ? library.find((book) => book.id === widgetLaunch.bookId)
        : undefined;
      if (widgetBook) {
        setActiveBookId(widgetBook.id);
        setView('reader');
      } else if (library[0]) {
        setActiveBookId(library[0].id);
      }

      // Start the saved-folder scan immediately. Its voiceFolderReady event
      // starts DaveFX preparation before the potentially slower cover repairs.
      const scanPromise = alive && canAutoScanDevicePdfs()
        ? PdfLibrary.scan().then((scan) => ({ scan }), (error) => ({ error }))
        : null;

      // Retry records created by the previous cover-search version exactly once.
      const needsCoverRepair = library.filter(
        (book) => book.sourceType === 'imported' && !book.coverUrl && (book.coverLookupVersion ?? 0) < 2
      );
      for (const book of needsCoverRepair) {
        if (!alive) return;
        const coverUrl = await lookupBookCover(book.title, book.author);
        const updated = { ...book, coverUrl, coverLookupAttempted: true, coverLookupVersion: 2 };
        await saveBook(updated).catch(() => undefined);
        library = library.map((item) => item.id === updated.id ? updated : item);
        if (alive) setBooks([...library]);
      }

      if (!alive || !scanPromise) return;
      try {
        // First run asks for one folder. Android remembers that permission for
        // later launches, so subsequent scans happen automatically.
        const scanResult = await scanPromise;
        if ('error' in scanResult) throw scanResult.error;
        const scan = scanResult.scan;
        for (const item of scan.files ?? []) {
          if (!alive) return;
          const folderPath = item.relativePath.includes('/')
            ? item.relativePath.slice(0, item.relativePath.lastIndexOf('/'))
            : undefined;
          const existing = library.find((book) =>
            book.format === 'PDF' &&
            book.fileName.toLowerCase() === item.name.toLowerCase() &&
            (item.size <= 0 || book.fileSizeBytes === item.size)
          );

          // Existing PDFs without a cover are reparsed so the first PDF page
          // can restore the missing cover even if catalogue lookup fails.
          if (existing?.coverUrl) continue;
          try {
            const downloaded = await PdfLibrary.readPdf({ uri: item.uri });
            const file = fileFromBase64(downloaded.base64, item.name, item.lastModified || Date.now());
            const parsed = await parseEbookFile(file, folderPath);

            if (existing) {
              const repaired = {
                ...existing,
                coverUrl: parsed.coverUrl,
                coverLookupAttempted: true,
                coverLookupVersion: 2,
              };
              await saveBook(repaired).catch(() => undefined);
              library = library.map((book) => book.id === repaired.id ? repaired : book);
            } else {
              await saveBook(parsed);
              library = [parsed, ...library];
            }
            if (alive) setBooks([...library]);
          } catch (fileError) {
            // A damaged or image-only PDF must not stop later PDFs being imported.
            console.warn(`Could not import PDF ${item.name}:`, fileError);
          }
        }
      } catch (error) {
        // Folder selection can be cancelled; the existing library remains usable.
        console.info('Automatic PDF scan was not completed:', error);
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  // Track viewport size for full-screen responsive pagination
  useEffect(() => {
    const onResize = () => {
      setViewport({ width: window.innerWidth, height: window.innerHeight });
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // Auto-dismiss transient toast
  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 3200);
    return () => window.clearTimeout(t);
  }, [toast]);

  const activeBook = useMemo(
    () => books.find((b) => b.id === activeBookId) ?? books[0],
    [activeBookId, books]
  );

  const isSpread = useMemo(() => {
    if (settings.spreadMode === 'spread') return viewport.width >= 600;
    if (settings.spreadMode === 'single') return false;
    return viewport.width >= 768;
  }, [settings.spreadMode, viewport.width]);

  // True full-screen page dimensions matching FoldableBookView (no chrome subtracted!)
  const pageDims = useMemo(() => {
    if (isSpread) {
      return {
        pageWidthPx: Math.max(280, Math.floor(viewport.width / 2)),
        pageHeightPx: Math.max(400, viewport.height),
      };
    }
    return {
      pageWidthPx: Math.max(280, viewport.width),
      pageHeightPx: Math.max(400, viewport.height),
    };
  }, [isSpread, viewport.height, viewport.width]);

  const pages = useMemo(() => {
    if (!activeBook) return [];
    return paginateBook(activeBook, {
      fontSize: settings.fontSize,
      lineHeight: settings.lineHeight,
      fontFamily: settings.fontFamily,
      pageWidthPx: pageDims.pageWidthPx,
      pageHeightPx: pageDims.pageHeightPx,
      isSpread,
    });
  }, [
    activeBook,
    isSpread,
    pageDims.pageHeightPx,
    pageDims.pageWidthPx,
    settings.fontFamily,
    settings.fontSize,
    settings.lineHeight,
    fontsReady,
  ]);

  const currentPageIndex = useMemo(() => {
    if (!activeBook || pages.length === 0) return 0;
    const match = pages.findIndex(
      (p) =>
        p.chapterIndex === activeBook.currentChapterIndex &&
        p.pageInChapter === activeBook.currentPageInChapter
    );
    if (match >= 0) return match;
    const chapterStart = pages.findIndex((p) => p.chapterIndex === activeBook.currentChapterIndex);
    if (chapterStart < 0) return 0;
    let chapterEnd = chapterStart;
    while (chapterEnd + 1 < pages.length && pages[chapterEnd + 1].chapterIndex === activeBook.currentChapterIndex) {
      chapterEnd += 1;
    }
    return Math.min(chapterStart + activeBook.currentPageInChapter, chapterEnd);
  }, [activeBook, pages]);

  const currentPage = pages[currentPageIndex] ?? pages[0];
  const currentChapterIndex = currentPage?.chapterIndex ?? 0;

  const updateSettings = useCallback((patch: Partial<ReadingSettings>) => {
    setSettings((prev) => ({ ...prev, ...patch }));
  }, []);

  const persistBook = useCallback((updated: Book) => {
    setBooks((prev) => prev.map((b) => (b.id === updated.id ? updated : b)));
    void saveBook(updated).catch(() => undefined);
  }, []);

  const handlePageIndexChange = useCallback(
    (nextGlobalIndex: number) => {
      if (!activeBook || pages.length === 0) return;
      const clamped = Math.max(0, Math.min(pages.length - 1, nextGlobalIndex));
      const target = pages[clamped];
      if (!target) return;
      persistBook({
        ...activeBook,
        currentChapterIndex: target.chapterIndex,
        currentPageInChapter: target.pageInChapter,
        lastReadAt: Date.now(),
      });
    },
    [activeBook, pages, persistBook]
  );

  const handleSelectChapter = useCallback(
    (chIdx: number) => {
      if (!activeBook) return;
      persistBook({
        ...activeBook,
        currentChapterIndex: chIdx,
        currentPageInChapter: 0,
        lastReadAt: Date.now(),
      });
    },
    [activeBook, persistBook]
  );

  const narrationUnits = useMemo<NarrationUnit[]>(() => {
    if (!activeBook) return [];

    // EPUB/TXT paragraphs are often structural markup, while PDF paragraphs
    // are also split by page layout. Build speech from continuous chapter text
    // and divide it only at Spanish punctuation, never at visual line/page ends.
    const groups = activeBook.format === 'PDF'
      ? [activeBook.chapters.flatMap((chapter, chapterIndex) =>
          chapter.paragraphs.map((text, paragraphIndex) => ({
            chapterIndex,
            paragraphIndex,
            text,
          }))
        )]
      : activeBook.chapters.map((chapter, chapterIndex) =>
          chapter.paragraphs.map((text, paragraphIndex) => ({
            chapterIndex,
            paragraphIndex,
            text,
          }))
        );

    const result: NarrationUnit[] = [];
    const punctuation = new Set(['.', '?', '!', '…', ',', ';', ':']);
    const closingMarks = new Set(['"', "'", '”', '’', ')', ']', '}', '»']);
    const abbreviations = new Set([
      'sr', 'sra', 'srta', 'dr', 'dra', 'd', 'don', 'doña',
      'etc', 'núm', 'n.º', 'pág', 'págs', 'ud', 'uds', 'aprox',
    ]);

    for (const group of groups) {
      let combined = '';
      const ranges: Array<{ start: number; end: number; chapterIndex: number; paragraphIndex: number }> = [];

      for (const item of group) {
        const part = item.text.replace(/\s+/g, ' ').trim();
        if (!part) continue;
        if (combined) combined += ' ';
        const start = combined.length;
        combined += part;
        ranges.push({
          start,
          end: combined.length,
          chapterIndex: item.chapterIndex,
          paragraphIndex: item.paragraphIndex,
        });
      }

      if (!combined) continue;

      const paragraphAt = (offset: number) =>
        ranges.find((range) => offset >= range.start && offset < range.end) ?? ranges[ranges.length - 1];

      let chunkStart = 0;
      let index = 0;
      while (index < combined.length) {
        const mark = combined[index];
        if (!punctuation.has(mark)) {
          index += 1;
          continue;
        }

        // Do not split decimal numbers or common Spanish abbreviations at a dot.
        if (mark === '.') {
          const previous = combined[index - 1] ?? '';
          const next = combined[index + 1] ?? '';
          const tokenStart = combined.slice(0, index).search(/\S+$/);
          const token = combined.slice(tokenStart < 0 ? 0 : tokenStart, index).toLowerCase();
          if (/\d/.test(previous) && /\d/.test(next)) {
            index += 1;
            continue;
          }
          if (abbreviations.has(token)) {
            index += 1;
            continue;
          }
        }

        let end = index + 1;
        while (end < combined.length && closingMarks.has(combined[end])) end += 1;
        if (end === combined.length || /\s/.test(combined[end])) {
          const phrase = combined.slice(chunkStart, end).trim();
          if (phrase) {
            const source = paragraphAt(chunkStart);
            result.push({
              chapterIndex: source.chapterIndex,
              paragraphIndex: source.paragraphIndex,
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
        const source = paragraphAt(chunkStart);
        result.push({
          chapterIndex: source.chapterIndex,
          paragraphIndex: source.paragraphIndex,
          text: remainder,
        });
      }
    }

    return result;
  }, [activeBook]);

  const handleUnitChange = useCallback(
    (unit: NarrationUnit) => {
      const pageIdx = pages.findIndex((p) =>
        p.blocks.some(
          (blk) =>
            blk.kind === 'paragraph' &&
            p.chapterIndex === unit.chapterIndex &&
            blk.paragraphIndex === unit.paragraphIndex
        )
      );
      if (pageIdx >= 0) {
        const isAlreadyVisible = isSpread
          ? pageIdx === Math.floor(currentPageIndex / 2) * 2 ||
            pageIdx === Math.floor(currentPageIndex / 2) * 2 + 1
          : pageIdx === currentPageIndex;
        if (!isAlreadyVisible) {
          handlePageIndexChange(pageIdx);
        }
      }
    },
    [currentPageIndex, handlePageIndexChange, isSpread, pages]
  );

  const tts = useTTS({
    units: narrationUnits,
    speed: settings.ttsRate,
    onUnitChange: handleUnitChange,
  });

  // Prepare DaveFX whenever the cover/library screen is shown, before a
  // book is opened. Returning to covers is safe: the native module reuses the
  // already-initialised engine instead of loading the model again.
  useEffect(() => {
    if (view === 'library' && canAutoScanDevicePdfs()) void tts.prepare();
  }, [view, tts.prepare]);

  useEffect(() => {
    if (tts.error) setToast(tts.error);
  }, [tts.error]);

  // Keep the Android home-screen widget in sync with the current book and saved page.
  useEffect(() => {
    if (!activeBook || !canUseFolioWidget()) return;
    let cancelled = false;
    const coverKey = `${activeBook.id}:${activeBook.coverUrl ?? ''}`;
    (async () => {
      if (widgetCoverCache.current.key !== coverKey) {
        const data = activeBook.coverUrl
          ? await makeWidgetCoverBase64(activeBook.coverUrl)
          : undefined;
        widgetCoverCache.current = { key: coverKey, data };
      }
      if (cancelled) return;
      await FolioWidget.updateWidget({
        bookId: activeBook.id,
        title: activeBook.title,
        author: activeBook.author,
        chapter: (currentPage?.chapterIndex ?? activeBook.currentChapterIndex) + 1,
        page: (currentPage?.pageInChapter ?? activeBook.currentPageInChapter) + 1,
        coverBase64: widgetCoverCache.current.data,
      }).catch((error) => console.warn('Could not refresh Folio home widget:', error));
    })();
    return () => { cancelled = true; };
  }, [activeBook, currentPage?.chapterIndex, currentPage?.pageInChapter]);

  // A widget tap while Folio is already open brings the selected book to the reader.
  useEffect(() => {
    const onWidgetOpen = (event: Event) => {
      const raw = (event as CustomEvent).detail;
      try {
        const detail = typeof raw === 'string' ? JSON.parse(raw) : raw;
        if (detail?.bookId) {
          tts.stop();
          setActiveBookId(String(detail.bookId));
          setView('reader');
          setSettingsOpen(false);
          setIllustrationsOpen(false);
        }
      } catch {
        // Ignore malformed widget intents.
      }
    };
    window.addEventListener('folioWidgetOpen', onWidgetOpen);
    return () => window.removeEventListener('folioWidgetOpen', onWidgetOpen);
  }, [tts]);


  const openBook = (bookId: string) => {
    tts.stop();
    setSettingsOpen(false);
    setIllustrationsOpen(false);
    setActiveBookId(bookId);
    const found = books.find((b) => b.id === bookId);
    if (found) {
      persistBook({ ...found, lastReadAt: Date.now() });
    }
    setView('reader');
  };

  const handleBooksImported = async (imported: Book[], openFirst = false) => {
    await saveBooks(imported).catch(() => undefined);
    setBooks((prev) => [...imported, ...prev]);
    setToast(`Imported ${imported.length} book${imported.length > 1 ? 's' : ''} to your offline library.`);
    if (openFirst && imported[0]) {
      tts.stop();
      setActiveBookId(imported[0].id);
      setView('reader');
    } else {
      setView('library');
    }
  };

  const handleDeleteBook = async (bookId: string) => {
    tts.stop();
    setBooks((prev) => prev.filter((b) => b.id !== bookId));
    await deleteBookById(bookId).catch(() => undefined);
    setToast('Removed book from your library.');
  };

  const handleUpdateChapterIllustrations = useCallback(
    (bookId: string, chapterIndex: number, illustrations: ChapterIllustration[]) => {
      setBooks((prev) =>
        prev.map((b) => {
          if (b.id !== bookId) return b;
          const nextChapters = b.chapters.map((ch, idx) =>
            idx === chapterIndex ? { ...ch, illustrations } : ch
          );
          const updated = { ...b, chapters: nextChapters };
          void saveBook(updated).catch(() => undefined);
          return updated;
        })
      );
    },
    []
  );

  const visibleStartUnitIndex = useMemo(() => {
    if (!currentPage) return 0;
    const firstPara = currentPage.blocks.find((blk) => blk.kind === 'paragraph');
    if (!firstPara || firstPara.kind !== 'paragraph') {
      const chStart = narrationUnits.findIndex((u) => u.chapterIndex === currentPage.chapterIndex);
      return chStart >= 0 ? chStart : 0;
    }
    const idx = narrationUnits.findIndex(
      (u) =>
        u.chapterIndex === currentPage.chapterIndex &&
        u.paragraphIndex === firstPara.paragraphIndex
    );
    return idx >= 0 ? idx : 0;
  }, [currentPage, narrationUnits]);

  const handleParagraphTap = (chIdx: number, pIdx: number) => {
    if (tts.status === 'idle') return;
    const idx = narrationUnits.findIndex(
      (u) => u.chapterIndex === chIdx && u.paragraphIndex === pIdx
    );
    if (idx >= 0) tts.playFromIndex(idx);
  };

  const leaveTo = (dest: AppView) => {
    tts.stop();
    setSettingsOpen(false);
    setView(dest);
  };

  return (
    <div className="min-h-[100dvh] w-full bg-[#F2EFE8] text-[#1C1917] dark:bg-[#0E1014] dark:text-[#E6E2D8] transition-colors duration-200">
      {view === 'library' && (
        <LibraryView
          books={books}
          theme={settings.theme}
          onToggleTheme={() =>
            updateSettings({ theme: settings.theme === 'dark' ? 'normal' : 'dark' })
          }
          onOpenBook={openBook}
          onDeleteBook={handleDeleteBook}
          onGoScanner={() => leaveTo('scanner')}
          voicePreparationStage={tts.speechProgress?.stage ?? null}
        />
      )}

      {view === 'scanner' && (
        <div className="min-h-[100dvh] bg-[#F2EFE8] dark:bg-[#0E1014]">
          <header className="sticky top-0 z-30 h-14 border-b border-[#E2DDD2] dark:border-[#232832] bg-[#F2EFE8]/92 dark:bg-[#0E1014]/92 backdrop-blur-md">
            <div className="mx-auto flex h-full max-w-5xl items-center justify-between px-4 sm:px-8">
              <button
                type="button"
                onClick={() => leaveTo('library')}
                className="inline-flex h-10 items-center gap-2 text-sm font-medium text-[#1C1917] dark:text-[#E6E2D8] hover:opacity-75"
              >
                <ArrowLeft className="h-4 w-4" />
                Back to covers
              </button>
              <span className="font-ui text-sm font-semibold tracking-tight">Folio</span>
            </div>
          </header>
          <MemoryCardScanner
            existingBooks={books}
            onBooksImported={handleBooksImported}
          />
        </div>
      )}

      {view === 'reader' && activeBook && (
        <FoldableBookView
          book={activeBook}
          pages={pages}
          currentPageIndex={currentPageIndex}
          isSpread={isSpread}
          settings={settings}
          activeNarrationParagraph={
            tts.activeUnit
              ? {
                  chapterIndex: tts.activeUnit.chapterIndex,
                  paragraphIndex: tts.activeUnit.paragraphIndex,
                }
              : null
          }
          onPageIndexChange={handlePageIndexChange}
          onParagraphTap={handleParagraphTap}
          onRevealControls={() => setSettingsOpen(true)}
          ttsActive={tts.status !== 'idle'}
          ttsLoading={tts.status === 'loading'}
          ttsProgress={tts.speechProgress?.stage ?? ''}
          onToggleTts={() => tts.togglePlayPause(visibleStartUnitIndex)}
        />
      )}

      {/* Unified Swipe-Up Reader Sheet (all settings, TTS narration, TOC, drawings, covers) */}
      {activeBook && (
        <>
          <ReaderSettingsSheet
            open={settingsOpen}
            book={activeBook}
            currentChapterIndex={currentChapterIndex}
            currentPageIndex={currentPageIndex}
            totalPages={pages.length}
            settings={settings}
            onClose={() => setSettingsOpen(false)}
            onUpdateSettings={updateSettings}
            onSelectChapter={handleSelectChapter}
            onScrubPage={handlePageIndexChange}
            onOpenIllustrations={() => setIllustrationsOpen(true)}
            onGoLibrary={() => leaveTo('library')}
            onGoScanner={() => leaveTo('scanner')}
          />
          <IllustrationsDrawer
            open={illustrationsOpen}
            book={activeBook}
            chapterIndex={currentChapterIndex}
            invertInDark={settings.invertPlatesInDark}
            onClose={() => setIllustrationsOpen(false)}
            onUpdateChapterIllustrations={handleUpdateChapterIllustrations}
          />
        </>
      )}

      {toast && (
        <div className="fixed top-6 left-1/2 z-50 -translate-x-1/2 rounded-full bg-[#1C1917] dark:bg-white px-4 py-2 text-xs font-medium text-white dark:text-[#111419] shadow-xl whitespace-nowrap">
          {toast}
        </div>
      )}

      {!isOnline && view !== 'reader' && (
        <div className="fixed bottom-12 left-4 z-40 rounded-full border border-white/15 bg-black/65 px-3 py-1 text-[11px] text-white/90 backdrop-blur-md">
          Offline · Local library ready
        </div>
      )}
    </div>
  );
}
