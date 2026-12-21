import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  HardDrive,
  ImagePlus,
  Library,
  Moon,
  SlidersHorizontal,
  Sun,
} from 'lucide-react';
import type { Book, ChapterIllustration, ReadingSettings } from './types';
import { SAMPLE_CLASSICS } from './data/sampleBooks';
import { deleteBookById, getAllBooks, saveBook, saveBooks } from './utils/db';
import { paginateBook } from './utils/pagination';
import { useTTS, type NarrationUnit } from './hooks/useTTS';
import { useOnlineStatus } from './hooks/usePWAInstall';
import { LibraryView } from './components/LibraryView';
import { MemoryCardScanner } from './components/MemoryCardScanner';
import { FoldableBookView } from './components/FoldableBookView';
import { AudioBar } from './components/AudioBar';
import { ReaderSettingsSheet } from './components/ReaderSettingsSheet';
import { IllustrationsDrawer } from './components/IllustrationsDrawer';

type AppView = 'library' | 'scanner' | 'reader';

const SETTINGS_KEY = 'folio_reader_settings_v1';

const DEFAULT_SETTINGS: ReadingSettings = {
  theme: 'normal',
  fontSize: 17,
  lineHeight: 1.72,
  fontFamily: 'serif',
  spreadMode: 'auto',
  invertPlatesInDark: true,
  ttsEngine: 'device',
  ttsVoice: '',
  ttsRate: 1.0,
  autoTurnPage: true,
};

function loadSettings(): ReadingSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    return { ...DEFAULT_SETTINGS, ...(JSON.parse(raw) as Partial<ReadingSettings>) };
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
      metaTheme.setAttribute('content', settings.theme === 'dark' ? '#0E1014' : '#F7F4EE');
    }
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
    } catch {
      // ignore storage errors
    }
  }, [settings]);

  // Hydrate books from IndexedDB (seeding sample classics once)
  useEffect(() => {
    let alive = true;
    (async () => {
      const stored = await getAllBooks();
      if (!alive) return;
      if (stored.length > 0) {
        setBooks(stored);
        setActiveBookId(stored[0].id);
      } else {
        await saveBooks(SAMPLE_CLASSICS).catch(() => undefined);
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  // Track viewport size for responsive Apple Duo dual-leaf vs mobile single-leaf fold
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

  const pageDims = useMemo(() => {
    if (isSpread) {
      const bookWidth = Math.min(980, viewport.width - 140);
      return {
        pageWidthPx: Math.max(280, Math.floor(bookWidth / 2)),
        pageHeightPx: Math.min(640, Math.max(460, Math.floor(viewport.height * 0.72))),
      };
    }
    return {
      pageWidthPx: Math.min(460, Math.max(300, viewport.width - 24)),
      pageHeightPx: Math.min(620, Math.max(440, Math.floor(viewport.height * 0.70))),
    };
  }, [isSpread, viewport.height, viewport.width]);

  const pages = useMemo(() => {
    if (!activeBook) return [];
    return paginateBook(activeBook, {
      fontSize: settings.fontSize,
      lineHeight: settings.lineHeight,
      pageWidthPx: pageDims.pageWidthPx,
      pageHeightPx: pageDims.pageHeightPx,
    });
  }, [activeBook, pageDims.pageHeightPx, pageDims.pageWidthPx, settings.fontSize, settings.lineHeight]);

  // Compute current global page index from book's saved chapter + intra-chapter page
  const currentPageIndex = useMemo(() => {
    if (!activeBook || pages.length === 0) return 0;
    const match = pages.findIndex(
      (p) =>
        p.chapterIndex === activeBook.currentChapterIndex &&
        p.pageInChapter === activeBook.currentPageInChapter
    );
    if (match >= 0) return match;
    const chapterStart = pages.findIndex((p) => p.chapterIndex === activeBook.currentChapterIndex);
    return chapterStart >= 0 ? chapterStart : 0;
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

  // Build narration units across the entire active book for continuous listening
  const narrationUnits = useMemo<NarrationUnit[]>(() => {
    if (!activeBook) return [];
    const list: NarrationUnit[] = [];
    activeBook.chapters.forEach((ch, chIdx) => {
      ch.paragraphs.forEach((text, pIdx) => {
        if (text.trim().length > 0) {
          list.push({ chapterIndex: chIdx, paragraphIndex: pIdx, text });
        }
      });
    });
    return list;
  }, [activeBook]);

  const handleUnitChange = useCallback(
    (unit: NarrationUnit) => {
      if (!settings.autoTurnPage) return;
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
    [currentPageIndex, handlePageIndexChange, isSpread, pages, settings.autoTurnPage]
  );

  const tts = useTTS({
    engine: settings.ttsEngine,
    voice: settings.ttsVoice,
    rate: settings.ttsRate,
    autoTurnPage: settings.autoTurnPage,
    units: narrationUnits,
    onUnitChange: handleUnitChange,
  });

  // Stop narration when switching books or leaving reader
  const openBook = (bookId: string) => {
    tts.stop();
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

  // Starting narration index matching the first visible paragraph on screen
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

  const leaveReader = (dest: AppView) => {
    tts.stop();
    setView(dest);
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F2EFE8] text-[#1C1917] dark:bg-[#0E1014] dark:text-[#E6E2D8] transition-colors duration-200">
      {/* Top Bar — 3-Zone Contract on Library/Scanner, compact reader toolbar when reading */}
      {view !== 'reader' ? (
        <header className="sticky top-0 z-30 h-14 border-b border-[#E2DDD2] dark:border-[#232832] bg-[#F2EFE8]/90 dark:bg-[#0E1014]/90 backdrop-blur-md">
          <div className="mx-auto flex h-full max-w-6xl items-center justify-between gap-8 px-4 sm:px-8">
            {/* Zone 1: Single-line brand wordmark */}
            <button
              type="button"
              onClick={() => leaveReader('library')}
              className="font-editorial text-xl font-semibold tracking-tight text-[#1C1917] dark:text-[#F0EDE4] whitespace-nowrap shrink-0"
            >
              Folio
            </button>

            {/* Zone 2: Clean single-line navigation links */}
            <nav className="hidden sm:flex items-center gap-7 text-sm font-medium text-[#666057] dark:text-[#9BA0A8]">
              <button
                type="button"
                onClick={() => leaveReader('library')}
                className={`whitespace-nowrap shrink-0 underline-offset-4 hover:text-[#1C1917] dark:hover:text-[#F0EDE4] ${
                  view === 'library'
                    ? 'text-[#1C1917] dark:text-[#F0EDE4] underline'
                    : ''
                }`}
              >
                Library
              </button>
              <button
                type="button"
                onClick={() => leaveReader('scanner')}
                className={`whitespace-nowrap shrink-0 underline-offset-4 hover:text-[#1C1917] dark:hover:text-[#F0EDE4] ${
                  view === 'scanner'
                    ? 'text-[#1C1917] dark:text-[#F0EDE4] underline'
                    : ''
                }`}
              >
                Memory Card
              </button>
              {activeBook && (
                <button
                  type="button"
                  onClick={() => openBook(activeBook.id)}
                  className="whitespace-nowrap shrink-0 underline-offset-4 hover:text-[#1C1917] dark:hover:text-[#F0EDE4] hover:underline"
                >
                  Read Now
                </button>
              )}
            </nav>

            {/* Zone 3: Single primary action */}
            <button
              type="button"
              onClick={() => leaveReader('scanner')}
              className="inline-flex h-9 items-center justify-center rounded-lg bg-[#1E3A5F] dark:bg-[#8FB4D9] px-4 text-xs font-medium text-white dark:text-[#0E1014] hover:opacity-92 transition-opacity whitespace-nowrap shrink-0"
            >
              Import Books
            </button>
          </div>
        </header>
      ) : (
        <header className="sticky top-0 z-30 h-13 border-b border-[#E2DDD2]/80 dark:border-[#232832] bg-[#F2EFE8]/92 dark:bg-[#0E1014]/92 backdrop-blur-md">
          <div className="mx-auto flex h-full max-w-[1220px] items-center justify-between gap-2 px-2 sm:px-6">
            <button
              type="button"
              onClick={() => leaveReader('library')}
              aria-label="Back to library"
              className="inline-flex h-10 items-center gap-1.5 rounded-lg px-2 text-xs font-medium text-[#1C1917] dark:text-[#E6E2D8] hover:bg-black/5 dark:hover:bg-white/5 whitespace-nowrap shrink-0"
            >
              <ArrowLeft className="h-4 w-4" />
              <span className="hidden sm:inline">Library</span>
            </button>

            <p className="truncate text-center font-editorial text-sm font-medium text-[#1C1917] dark:text-[#E6E2D8] px-2">
              {activeBook?.title}
            </p>

            <div className="flex items-center gap-0.5 sm:gap-1 shrink-0">
              <button
                type="button"
                onClick={() => setIllustrationsOpen(true)}
                aria-label="Search chapter drawings"
                title="Chapter drawings"
                className="inline-flex h-10 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium text-[#1C1917] dark:text-[#E6E2D8] hover:bg-black/5 dark:hover:bg-white/5 whitespace-nowrap"
              >
                <ImagePlus className="h-4 w-4" />
                <span className="hidden md:inline">Drawings</span>
              </button>

              <button
                type="button"
                onClick={() => updateSettings({ theme: settings.theme === 'dark' ? 'normal' : 'dark' })}
                aria-label={settings.theme === 'dark' ? 'Switch to normal mode' : 'Switch to dark mode'}
                title={settings.theme === 'dark' ? 'Normal mode' : 'Dark mode'}
                className="flex h-10 w-10 items-center justify-center rounded-lg text-[#1C1917] dark:text-[#E6E2D8] hover:bg-black/5 dark:hover:bg-white/5"
              >
                {settings.theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
              </button>

              <button
                type="button"
                onClick={() => setSettingsOpen(true)}
                aria-label="Reading settings and chapters"
                title="Settings & chapters"
                className="flex h-10 w-10 items-center justify-center rounded-lg text-[#1C1917] dark:text-[#E6E2D8] hover:bg-black/5 dark:hover:bg-white/5"
              >
                <SlidersHorizontal className="h-4 w-4" />
              </button>
            </div>
          </div>
        </header>
      )}

      {/* Main Content */}
      <div className="flex-1 flex flex-col">
        {view === 'library' && (
          <LibraryView
            books={books}
            theme={settings.theme}
            onToggleTheme={() =>
              updateSettings({ theme: settings.theme === 'dark' ? 'normal' : 'dark' })
            }
            onOpenBook={openBook}
            onDeleteBook={handleDeleteBook}
            onGoScanner={() => leaveReader('scanner')}
          />
        )}

        {view === 'scanner' && (
          <MemoryCardScanner
            existingBooks={books}
            onBooksImported={handleBooksImported}
          />
        )}

        {view === 'reader' && activeBook && (
          <div className="flex flex-1 flex-col justify-between">
            <div className="flex flex-1 items-center justify-center py-3 sm:py-6">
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
                onOpenIllustrations={() => setIllustrationsOpen(true)}
              />
            </div>

            <AudioBar
              status={tts.status}
              chapterTitle={currentPage?.chapterTitle || activeBook.chapters[0]?.title || ''}
              currentParagraphLabel={
                tts.activeUnit
                  ? `Paragraph ${tts.activeUnit.paragraphIndex + 1}`
                  : 'Ready'
              }
              settings={settings}
              deviceVoices={tts.deviceVoices}
              error={tts.error}
              onClearError={tts.clearError}
              onTogglePlay={() => tts.togglePlayPause(visibleStartUnitIndex)}
              onStop={tts.stop}
              onSkipPrev={() => tts.skipParagraph(-1)}
              onSkipNext={() => tts.skipParagraph(1)}
              onUpdateSettings={updateSettings}
            />
          </div>
        )}
      </div>

      {/* Mobile Bottom Tab Bar (outside reader) */}
      {view !== 'reader' && (
        <nav
          aria-label="Primary navigation"
          className="sm:hidden fixed bottom-0 inset-x-0 z-40 grid grid-cols-3 h-15 border-t border-[#E2DDD2] dark:border-[#232832] bg-[#FBF9F4]/95 dark:bg-[#14171D]/95 backdrop-blur-md pb-safe"
        >
          <button
            type="button"
            onClick={() => leaveReader('library')}
            className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium ${
              view === 'library'
                ? 'text-[#1E3A5F] dark:text-[#8FB4D9]'
                : 'text-[#666057] dark:text-[#9BA0A8]'
            }`}
          >
            <Library className="h-5 w-5" />
            Library
          </button>
          <button
            type="button"
            onClick={() => leaveReader('scanner')}
            className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium ${
              view === 'scanner'
                ? 'text-[#1E3A5F] dark:text-[#8FB4D9]'
                : 'text-[#666057] dark:text-[#9BA0A8]'
            }`}
          >
            <HardDrive className="h-5 w-5" />
            SD Card
          </button>
          <button
            type="button"
            onClick={() => activeBook && openBook(activeBook.id)}
            className="flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium text-[#666057] dark:text-[#9BA0A8]"
          >
            <BookOpen className="h-5 w-5" />
            Read
          </button>
        </nav>
      )}

      {/* Drawers & Sheets */}
      {activeBook && (
        <>
          <ReaderSettingsSheet
            open={settingsOpen}
            book={activeBook}
            currentChapterIndex={currentChapterIndex}
            settings={settings}
            onClose={() => setSettingsOpen(false)}
            onUpdateSettings={updateSettings}
            onSelectChapter={handleSelectChapter}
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

      {/* Quiet Toast Notification */}
      {toast && (
        <div className="fixed top-18 left-1/2 z-50 -translate-x-1/2 rounded-lg bg-[#1C1917] dark:bg-[#E6E2D8] px-4 py-2.5 text-xs font-medium text-[#FBF9F4] dark:text-[#111419] shadow-lg whitespace-nowrap">
          {toast}
        </div>
      )}

      {/* Subtle Offline Notice */}
      {!isOnline && (
        <div className="fixed bottom-20 left-4 z-40 rounded-lg border border-[#D6CEBE] dark:border-[#3A404D] bg-[#FBF9F4] dark:bg-[#181B21] px-3 py-1.5 text-xs text-[#666057] dark:text-[#9BA0A8] shadow-md">
          Offline mode · Library & device narration available
        </div>
      )}
    </div>
  );
}
