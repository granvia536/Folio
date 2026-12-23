import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Download,
  FolderSearch,
  Grid2X2,
  HardDrive,
  Layers,
  Moon,
  Sun,
  Trash2,
  X,
} from 'lucide-react';
import type { Book, ThemeMode } from '../types';
import { getBookProgressPercent } from '../utils/pagination';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface LibraryViewProps {
  books: Book[];
  theme: ThemeMode;
  onToggleTheme: () => void;
  onOpenBook: (bookId: string) => void;
  onDeleteBook: (bookId: string) => void;
  onGoScanner: () => void;
  voicePreparationStage?: string | null;
}

/**
 * Full-bleed cover surface: uses the book's actual cover artwork when present,
 * or renders a rich, tactile linen hardcover artwork canvas with subtle geometric embossing.
 */
const FullCoverArt: React.FC<{ book: Book }> = ({ book }) => {
  const [imgErr, setImgErr] = useState(false);

  if (book.coverUrl && !imgErr) {
    return (
      <>
        {/* Ambient blurred backdrop so portrait covers feel full-bleed on wide desktop screens */}
        <img
          src={book.coverUrl}
          alt=""
          aria-hidden="true"
          referrerPolicy="no-referrer"
          className="absolute inset-0 h-full w-full scale-110 object-cover blur-2xl opacity-55 dark:opacity-45"
        />
        <img
          src={book.coverUrl}
          alt={book.title}
          referrerPolicy="no-referrer"
          onError={() => setImgErr(true)}
          className="relative z-10 h-full w-full object-cover md:object-contain md:py-16 md:drop-shadow-[0_32px_64px_rgba(0,0,0,0.52)]"
        />
      </>
    );
  }

  return (
    <div
      className="relative flex h-full w-full items-center justify-center overflow-hidden"
      style={{
        background: `radial-gradient(circle at 32% 24%, rgba(255,255,255,0.14), transparent 52%), linear-gradient(155deg, ${book.accentColor} 0%, #0E1116 100%)`,
      }}
    >
      {/* Subtle geometric folio ornament */}
      <svg
        viewBox="0 0 320 420"
        aria-hidden="true"
        className="h-[58%] max-h-[420px] w-auto opacity-30 text-[#F7F4EE]"
        fill="none"
        stroke="currentColor"
      >
        <rect x="24" y="24" width="272" height="372" rx="4" strokeWidth="1.2" />
        <rect x="38" y="38" width="244" height="344" rx="2" strokeWidth="0.6" strokeDasharray="3 4" />
        <circle cx="160" cy="186" r="56" strokeWidth="1" />
        <circle cx="160" cy="186" r="34" strokeWidth="0.7" />
        <path d="M160 108 V264 M82 186 H238" strokeWidth="0.7" />
        <path d="M118 144 L202 228 M202 144 L118 228" strokeWidth="0.5" />
      </svg>
    </div>
  );
};

export const LibraryView: React.FC<LibraryViewProps> = ({
  books,
  theme,
  onToggleTheme,
  onOpenBook,
  onDeleteBook,
  onGoScanner,
  voicePreparationStage,
}) => {
  const [viewMode, setViewMode] = useState<'carousel' | 'grid'>('carousel');
  const [activeSlide, setActiveSlide] = useState(0);
  const [showIOSGuide, setShowIOSGuide] = useState(false);
  const scrollerRef = useRef<HTMLDivElement>(null);
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();

  const sorted = useMemo(
    () => [...books].sort((a, b) => (b.lastReadAt ?? b.addedAt) - (a.lastReadAt ?? a.addedAt)),
    [books]
  );

  // Total slides includes a serene final "Scan memory card" card at the end
  const totalSlides = sorted.length + 1;

  // Sync active slide indicator on native horizontal swipe/scroll
  useEffect(() => {
    const el = scrollerRef.current;
    if (!el || viewMode !== 'carousel') return;
    let raf = 0;
    const onScroll = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const w = el.clientWidth || 1;
        const idx = Math.round(el.scrollLeft / w);
        setActiveSlide(Math.max(0, Math.min(totalSlides - 1, idx)));
      });
    };
    el.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      cancelAnimationFrame(raf);
      el.removeEventListener('scroll', onScroll);
    };
  }, [totalSlides, viewMode]);

  const scrollToSlide = (idx: number) => {
    const el = scrollerRef.current;
    if (!el) return;
    const clamped = Math.max(0, Math.min(totalSlides - 1, idx));
    el.scrollTo({ left: clamped * el.clientWidth, behavior: 'smooth' });
    setActiveSlide(clamped);
  };

  // Arrow key navigation across full-screen covers on desktop
  useEffect(() => {
    if (viewMode !== 'carousel') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') scrollToSlide(activeSlide + 1);
      else if (e.key === 'ArrowLeft') scrollToSlide(activeSlide - 1);
      else if (e.key === 'Enter' && sorted[activeSlide]) {
        onOpenBook(sorted[activeSlide].id);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [activeSlide, onOpenBook, sorted, viewMode]);

  return (
    <div className="relative h-[100dvh] w-full overflow-hidden bg-[#0E1014] text-white">
      {/* Whisper-quiet floating top bar */}
      <header className="pointer-events-none fixed inset-x-0 top-0 z-30 flex items-center justify-between px-4 sm:px-7 pt-[max(1rem,env(safe-area-inset-top))] pb-6 bg-gradient-to-b from-black/60 via-black/22 to-transparent">
        <span className="pointer-events-auto font-ui text-base font-semibold tracking-tight text-white/95 drop-shadow-xs">
          Folio
        </span>

        <div className="pointer-events-auto flex items-center gap-1.5 sm:gap-2">
          {!isInstalled && isInstallable && (
            <button
              type="button"
              onClick={install}
              aria-label="Install app on phone"
              title="Install on phone"
              className="flex h-10 w-10 items-center justify-center rounded-full bg-black/35 text-white/90 backdrop-blur-md transition-colors hover:bg-black/55"
            >
              <Download className="h-4 w-4" />
            </button>
          )}
          {!isInstalled && !isInstallable && isIOS && (
            <button
              type="button"
              onClick={() => setShowIOSGuide(true)}
              aria-label="Add to home screen"
              title="Add to home screen"
              className="flex h-10 w-10 items-center justify-center rounded-full bg-black/35 text-white/90 backdrop-blur-md transition-colors hover:bg-black/55"
            >
              <Download className="h-4 w-4" />
            </button>
          )}
          <button
            type="button"
            onClick={() => setViewMode((m) => (m === 'carousel' ? 'grid' : 'carousel'))}
            aria-label={viewMode === 'carousel' ? 'View all books grid' : 'View full-screen covers'}
            title={viewMode === 'carousel' ? 'Grid view' : 'Full-screen covers'}
            className="flex h-10 w-10 items-center justify-center rounded-full bg-black/35 text-white/90 backdrop-blur-md transition-colors hover:bg-black/55"
          >
            {viewMode === 'carousel' ? <Grid2X2 className="h-4 w-4" /> : <Layers className="h-4 w-4" />}
          </button>
          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={theme === 'dark' ? 'Switch to normal reading mode' : 'Switch to dark reading mode'}
            title={theme === 'dark' ? 'Normal mode' : 'Dark mode'}
            className="flex h-10 w-10 items-center justify-center rounded-full bg-black/35 text-white/90 backdrop-blur-md transition-colors hover:bg-black/55"
          >
            {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>
          <button
            type="button"
            onClick={onGoScanner}
            aria-label="Scan memory card"
            title="Scan memory card"
            className="flex h-10 items-center gap-1.5 rounded-full bg-white/92 px-3.5 text-xs font-medium text-[#111419] backdrop-blur-md transition-transform active:scale-95 hover:bg-white whitespace-nowrap"
          >
            <HardDrive className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">SD Card</span>
          </button>
        </div>
      </header>

      {voicePreparationStage && (
        <div
          title={voicePreparationStage}
          role="status"
          aria-live="polite"
          className="fixed left-4 top-[calc(env(safe-area-inset-top)+3.7rem)] z-40 max-w-[75vw] rounded-full border border-white/15 bg-black/55 px-3 py-1.5 font-ui text-[11px] text-white/90 shadow-lg backdrop-blur-md"
        >
          {voicePreparationStage.toLowerCase().includes('ready')
            ? 'DaveFX voice ready'
            : voicePreparationStage.toLowerCase().includes('wait')
              ? 'Waiting for PDF folder access'
              : voicePreparationStage.toLowerCase().includes('fail') ||
                  voicePreparationStage.toLowerCase().includes('could not')
                ? 'DaveFX voice preparation failed'
                : 'Preparing DaveFX voice'}
        </div>
      )}

      {viewMode === 'carousel' ? (
        <>
          {/* Full-screen Horizontal Swipeable Cover Gallery */}
          <div
            ref={scrollerRef}
            className="scrollbar-none flex h-[100dvh] w-full snap-x snap-mandatory overflow-x-auto overflow-y-hidden scroll-smooth"
          >
            {sorted.map((book) => {
              const pct = getBookProgressPercent(book);
              const plates = book.chapters.reduce((acc, ch) => acc + ch.illustrations.length, 0);
              return (
                <article
                  key={book.id}
                  className="relative h-[100dvh] w-full shrink-0 snap-center snap-always overflow-hidden bg-[#0E1014]"
                >
                  <button
                    type="button"
                    onClick={() => onOpenBook(book.id)}
                    aria-label={`Read ${book.title} by ${book.author}`}
                    className="group relative block h-full w-full text-left focus:outline-none"
                  >
                    <FullCoverArt book={book} />

                    {/* Measured bottom scrim for crisp non-serif title legibility */}
                    <div className="pointer-events-none absolute inset-x-0 bottom-0 h-[44%] bg-gradient-to-t from-black/92 via-black/52 to-transparent" />

                    {/* Neat non-serif title & quiet metadata anchored at bottom */}
                    <div className="absolute inset-x-0 bottom-0 z-20 px-6 sm:px-12 pb-[max(2.6rem,calc(env(safe-area-inset-bottom)+2.1rem))]">
                      <div className="mx-auto flex max-w-2xl flex-col items-center text-center">
                        <h2 className="font-ui text-2xl sm:text-4xl font-semibold tracking-tight leading-[1.15] text-white text-balance drop-shadow-sm">
                          {book.title}
                        </h2>
                        <p className="mt-2 font-ui text-xs sm:text-sm font-normal text-white/75 tracking-wide">
                          {book.author}
                          <span aria-hidden="true"> · </span>
                          {book.format}
                          <span aria-hidden="true"> · </span>
                          <span className="tabular-nums">{pct}%</span>
                          {plates > 0 && (
                            <>
                              <span aria-hidden="true"> · </span>
                              <span>{plates} plate{plates > 1 ? 's' : ''}</span>
                            </>
                          )}
                        </p>

                        {/* Hair-thin progress track */}
                        <div className="mt-4 h-[2px] w-28 sm:w-36 overflow-hidden rounded-full bg-white/22">
                          <div
                            className="h-full bg-white/90 transition-all"
                            style={{ width: `${Math.max(pct > 0 ? 6 : 0, pct)}%` }}
                          />
                        </div>
                      </div>
                    </div>
                  </button>

                  {book.sourceType === 'imported' && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onDeleteBook(book.id);
                      }}
                      aria-label={`Remove ${book.title}`}
                      className="absolute bottom-[max(2.6rem,calc(env(safe-area-inset-bottom)+2.1rem))] right-5 z-30 flex h-10 w-10 items-center justify-center rounded-full bg-black/45 text-white/80 backdrop-blur-md hover:bg-red-700/85 hover:text-white transition-colors"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </article>
              );
            })}

            {/* Final full-screen slide: Import from Android Memory Card */}
            <article className="relative flex h-[100dvh] w-full shrink-0 snap-center snap-always flex-col items-center justify-center bg-gradient-to-br from-[#182231] via-[#12161E] to-[#0B0D11] px-8 text-center">
              <button
                type="button"
                onClick={onGoScanner}
                className="group flex flex-col items-center justify-center"
              >
                <div className="flex h-20 w-20 items-center justify-center rounded-2xl border border-white/15 bg-white/[0.06] text-white/90 transition-transform duration-300 group-hover:scale-105">
                  <FolderSearch className="h-9 w-9" />
                </div>
                <h2 className="mt-7 font-ui text-2xl sm:text-3xl font-semibold tracking-tight text-white text-balance">
                  Add books from your phone
                </h2>
                <p className="mt-2.5 max-w-sm font-ui text-sm text-white/65 leading-relaxed">
                  Scan your SD card, Download, or Books folder for EPUB, PDF, FB2, TXT, Markdown, and HTML files.
                </p>
                <span className="mt-7 inline-flex h-12 items-center gap-2 rounded-full bg-white px-6 font-ui text-sm font-medium text-[#111419] transition-transform active:scale-95">
                  <HardDrive className="h-4 w-4" />
                  Scan memory card
                </span>
              </button>
            </article>
          </div>

          {/* Desktop left/right cover step arrows */}
          {activeSlide > 0 && (
            <button
              type="button"
              onClick={() => scrollToSlide(activeSlide - 1)}
              aria-label="Previous book cover"
              className="hidden md:flex fixed left-6 top-1/2 z-30 h-12 w-12 -translate-y-1/2 items-center justify-center rounded-full bg-black/35 text-white/90 backdrop-blur-md transition-all hover:bg-black/60 active:scale-95"
            >
              <ChevronLeft className="h-6 w-6" />
            </button>
          )}
          {activeSlide < totalSlides - 1 && (
            <button
              type="button"
              onClick={() => scrollToSlide(activeSlide + 1)}
              aria-label="Next book cover"
              className="hidden md:flex fixed right-6 top-1/2 z-30 h-12 w-12 -translate-y-1/2 items-center justify-center rounded-full bg-black/35 text-white/90 backdrop-blur-md transition-all hover:bg-black/60 active:scale-95"
            >
              <ChevronRight className="h-6 w-6" />
            </button>
          )}

          {/* Subtle bottom slide indicators */}
          <div
            aria-label="Cover position"
            className="pointer-events-none fixed inset-x-0 bottom-[max(1rem,env(safe-area-inset-bottom))] z-30 flex items-center justify-center gap-1.5"
          >
            {Array.from({ length: totalSlides }).map((_, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => scrollToSlide(idx)}
                aria-label={idx < sorted.length ? `Jump to ${sorted[idx].title}` : 'Jump to memory card scanner'}
                className={`pointer-events-auto h-[3px] rounded-full transition-all duration-300 ${
                  idx === activeSlide ? 'w-7 bg-white' : 'w-2 bg-white/35 hover:bg-white/60'
                }`}
              />
            ))}
          </div>
        </>
      ) : (
        /* Optional All-Books Grid for large libraries */
        <main className="h-[100dvh] overflow-y-auto bg-[#F2EFE8] dark:bg-[#0E1014] px-4 sm:px-8 pt-20 pb-12 text-[#1C1917] dark:text-[#E6E2D8]">
          <div className="mx-auto max-w-6xl">
            <h1 className="font-ui text-2xl font-semibold tracking-tight mb-6">All Books ({sorted.length})</h1>
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-5 sm:gap-6">
              {sorted.map((book) => {
                const pct = getBookProgressPercent(book);
                return (
                  <article key={book.id} className="group flex flex-col">
                    <button
                      type="button"
                      onClick={() => onOpenBook(book.id)}
                      className="relative aspect-[3/4] w-full overflow-hidden rounded-lg bg-[#1A1E26] shadow-md transition-transform duration-200 group-hover:-translate-y-1"
                    >
                      {book.coverUrl ? (
                        <img
                          src={book.coverUrl}
                          alt={book.title}
                          referrerPolicy="no-referrer"
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <div
                          className="h-full w-full flex flex-col justify-end p-4 text-left text-white"
                          style={{
                            background: `linear-gradient(155deg, ${book.accentColor} 0%, #0E1116 100%)`,
                          }}
                        >
                          <p className="font-ui text-sm font-semibold leading-snug line-clamp-3">
                            {book.title}
                          </p>
                        </div>
                      )}
                      <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/82 via-black/35 to-transparent p-3 pt-8 text-left">
                        <p className="font-ui text-xs font-medium text-white line-clamp-2 leading-tight">
                          {book.title}
                        </p>
                        <p className="mt-0.5 font-ui text-[10px] text-white/75 truncate tabular-nums">
                          {book.author} · {pct}%
                        </p>
                      </div>
                    </button>
                  </article>
                );
              })}
            </div>
          </div>
        </main>
      )}

      {showIOSGuide && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-sm"
          onClick={() => setShowIOSGuide(false)}
        >
          <div
            className="w-full max-w-sm rounded-2xl border border-white/15 bg-[#181B21] p-6 text-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-3">
              <h3 className="font-ui text-base font-semibold">Add to home screen</h3>
              <button type="button" onClick={() => setShowIOSGuide(false)} aria-label="Close">
                <X className="h-4 w-4 text-white/70" />
              </button>
            </div>
            <p className="font-ui text-sm leading-relaxed text-white/75">
              Tap the Share icon in your browser toolbar, then choose <strong>Add to Home Screen</strong> to use Folio as a full-screen offline reader.
            </p>
          </div>
        </div>
      )}
    </div>
  );
};
