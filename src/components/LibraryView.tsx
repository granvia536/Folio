import React, { useMemo, useState } from 'react';
import {
  BookOpen,
  Download,
  HardDrive,
  Moon,
  Sun,
  Trash2,
  X,
} from 'lucide-react';
import type { Book, ThemeMode } from '../types';
import { estimateReadingMinutes, getBookProgressPercent } from '../utils/pagination';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface LibraryViewProps {
  books: Book[];
  theme: ThemeMode;
  onToggleTheme: () => void;
  onOpenBook: (bookId: string) => void;
  onDeleteBook: (bookId: string) => void;
  onGoScanner: () => void;
}

const BookCoverThumb: React.FC<{ book: Book; className?: string }> = ({ book, className = '' }) => {
  const [imgErr, setImgErr] = useState(false);

  if (book.coverUrl && !imgErr) {
    return (
      <img
        src={book.coverUrl}
        alt={book.title}
        referrerPolicy="no-referrer"
        onError={() => setImgErr(true)}
        className={`h-full w-full object-cover ${className}`}
      />
    );
  }

  return (
    <div
      className={`flex h-full w-full flex-col justify-between p-5 text-[#F7F4EE] ${className}`}
      style={{ backgroundColor: book.accentColor }}
    >
      <span className="text-[10px] tracking-[0.14em] uppercase opacity-75 font-ui">
        {book.format}
      </span>
      <div>
        <p className="font-editorial text-lg leading-tight font-semibold line-clamp-3">
          {book.title}
        </p>
        <div className="my-2.5 h-px w-8 bg-white/35" />
        <p className="text-xs opacity-80 truncate">{book.author}</p>
      </div>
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
}) => {
  const [filter, setFilter] = useState<'all' | 'imported' | 'classic'>('all');
  const [showIOSGuide, setShowIOSGuide] = useState(false);
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();

  const sorted = useMemo(
    () => [...books].sort((a, b) => (b.lastReadAt ?? b.addedAt) - (a.lastReadAt ?? a.addedAt)),
    [books]
  );

  const featured = sorted[0];

  const shelfBooks = useMemo(() => {
    if (filter === 'all') return sorted;
    return sorted.filter((b) => b.sourceType === filter);
  }, [filter, sorted]);

  return (
    <main className="mx-auto max-w-6xl px-4 sm:px-8 py-6 sm:py-10 pb-24 sm:pb-14">
      {/* Utility row below Top Bar (theme toggle + Android install prompt) */}
      <div className="mb-8 flex flex-wrap items-center justify-between gap-4">
        <p className="text-xs sm:text-sm text-[#666057] dark:text-[#9BA0A8]">
          {books.length} volume{books.length === 1 ? '' : 's'} · Ready offline
        </p>
        <div className="flex items-center gap-2.5">
          {!isInstalled && isInstallable && (
            <button
              type="button"
              onClick={install}
              className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-[#DCD6C9] dark:border-[#2E3440] px-3.5 text-xs font-medium text-[#1C1917] dark:text-[#E6E2D8] hover:bg-black/[0.03] dark:hover:bg-white/[0.04] whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" />
              Install on phone
            </button>
          )}
          {!isInstalled && !isInstallable && isIOS && (
            <button
              type="button"
              onClick={() => setShowIOSGuide(true)}
              className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-[#DCD6C9] dark:border-[#2E3440] px-3.5 text-xs font-medium text-[#1C1917] dark:text-[#E6E2D8] hover:bg-black/[0.03] dark:hover:bg-white/[0.04] whitespace-nowrap"
            >
              Add to home screen
            </button>
          )}
          <button
            type="button"
            onClick={onToggleTheme}
            className="inline-flex h-10 items-center gap-2 rounded-lg border border-[#DCD6C9] dark:border-[#2E3440] bg-[#FBF9F4] dark:bg-[#181B21] px-3.5 text-xs font-medium text-[#1C1917] dark:text-[#E6E2D8] hover:bg-white dark:hover:bg-[#22262F] whitespace-nowrap"
          >
            {theme === 'dark' ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
            {theme === 'dark' ? 'Normal mode' : 'Dark mode'}
          </button>
        </div>
      </div>

      {/* Hero Featured Continue Reading */}
      {featured && (
        <section className="mb-12 grid grid-cols-1 md:grid-cols-12 gap-8 md:gap-10 items-stretch rounded-2xl border border-[#E2DDD2] dark:border-[#262B34] bg-[#FBF9F4] dark:bg-[#181B21] p-6 sm:p-9">
          <div className="md:col-span-4 flex justify-center md:justify-start">
            <button
              type="button"
              onClick={() => onOpenBook(featured.id)}
              className="group relative aspect-[3/4] w-48 sm:w-56 md:w-full max-w-[260px] overflow-hidden rounded-md shadow-xl transition-transform duration-300 hover:-translate-y-1"
            >
              <BookCoverThumb book={featured} />
            </button>
          </div>

          <div className="md:col-span-8 flex flex-col justify-between">
            <div>
              <p className="text-xs text-[#666057] dark:text-[#9BA0A8] mb-2">
                {featured.lastReadAt ? 'Continue reading' : 'Recently added'}
                <span aria-hidden="true"> · </span>
                {featured.author}
                <span aria-hidden="true"> · </span>
                {featured.format}
              </p>
              <h1 className="font-editorial text-3xl sm:text-4xl lg:text-[42px] font-semibold leading-[1.12] tracking-tight text-[#1C1917] dark:text-[#F0EDE4] text-balance">
                {featured.title}
              </h1>
              {featured.description && (
                <p className="mt-4 max-w-xl text-sm sm:text-base leading-relaxed text-[#666057] dark:text-[#9BA0A8]">
                  {featured.description}
                </p>
              )}

              <div className="mt-6 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-[#666057] dark:text-[#9BA0A8]">
                <span className="tabular-nums">{featured.chapters.length} chapters</span>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">{estimateReadingMinutes(featured.totalWords)} min read</span>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">{getBookProgressPercent(featured)}% complete</span>
              </div>

              <div className="mt-3 h-1 w-full max-w-md overflow-hidden rounded-full bg-[#EAE4D9] dark:bg-[#262B34]">
                <div
                  className="h-full bg-[#1E3A5F] dark:bg-[#8FB4D9] transition-all"
                  style={{ width: `${Math.max(4, getBookProgressPercent(featured))}%` }}
                />
              </div>
            </div>

            <div className="mt-8 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => onOpenBook(featured.id)}
                className="inline-flex h-12 items-center gap-2 rounded-lg bg-[#1E3A5F] dark:bg-[#8FB4D9] px-6 text-sm font-medium text-white dark:text-[#0E1014] transition-opacity hover:opacity-92 active:scale-[0.99] whitespace-nowrap"
              >
                <BookOpen className="h-4 w-4" />
                Open book
              </button>
              <button
                type="button"
                onClick={onGoScanner}
                className="inline-flex h-12 items-center gap-2 rounded-lg border border-[#DCD6C9] dark:border-[#2E3440] px-5 text-sm font-medium text-[#1C1917] dark:text-[#E6E2D8] hover:bg-black/[0.03] dark:hover:bg-white/[0.04] whitespace-nowrap"
              >
                <HardDrive className="h-4 w-4" />
                Scan memory card
              </button>
            </div>
          </div>
        </section>
      )}

      {/* Shelf Filter Row */}
      <div className="mb-6 flex items-center justify-between gap-4 border-b border-[#E2DDD2] dark:border-[#262B34] pb-3.5">
        <h2 className="font-editorial text-2xl font-medium text-[#1C1917] dark:text-[#F0EDE4]">
          Your shelf
        </h2>
        <div className="flex items-center gap-1 rounded-lg bg-[#EAE4D9] dark:bg-[#1E222A] p-1">
          {[
            { id: 'all' as const, label: 'All' },
            { id: 'imported' as const, label: 'Imported' },
            { id: 'classic' as const, label: 'Classics' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                filter === tab.id
                  ? 'bg-white dark:bg-[#313744] text-[#1C1917] dark:text-[#F0EDE4] shadow-xs'
                  : 'text-[#666057] dark:text-[#9BA0A8] hover:text-[#1C1917] dark:hover:text-[#E6E2D8]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Book Grid */}
      {shelfBooks.length === 0 ? (
        <div className="rounded-xl border border-dashed border-[#D6CEBE] dark:border-[#2E3440] py-16 px-6 text-center">
          <HardDrive className="mx-auto h-8 w-8 text-[#8E877C]" />
          <h3 className="mt-3 font-editorial text-xl text-[#1C1917] dark:text-[#F0EDE4]">
            No imported books yet
          </h3>
          <p className="mt-1.5 text-sm text-[#666057] dark:text-[#9BA0A8]">
            Scan your Android memory card or pick EPUB, PDF, FB2, or TXT files to add them here.
          </p>
          <button
            type="button"
            onClick={onGoScanner}
            className="mt-5 inline-flex h-11 items-center gap-2 rounded-lg bg-[#1E3A5F] dark:bg-[#8FB4D9] px-5 text-sm font-medium text-white dark:text-[#0E1014]"
          >
            Scan memory card
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-x-5 gap-y-8 sm:gap-x-7 sm:gap-y-10">
          {shelfBooks.map((book) => {
            const pct = getBookProgressPercent(book);
            const platesCount = book.chapters.reduce((acc, c) => acc + c.illustrations.length, 0);
            return (
              <article key={book.id} className="group flex flex-col">
                <div className="relative aspect-[3/4] w-full overflow-hidden rounded-md border border-[#E2DDD2]/80 dark:border-[#2A2F38] bg-[#ECE7DC] dark:bg-[#14171D] shadow-sm transition-all duration-300 group-hover:-translate-y-1 group-hover:shadow-md">
                  <button
                    type="button"
                    onClick={() => onOpenBook(book.id)}
                    className="h-full w-full block text-left"
                    aria-label={`Open ${book.title}`}
                  >
                    <BookCoverThumb book={book} />
                  </button>
                  {book.sourceType === 'imported' && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onDeleteBook(book.id);
                      }}
                      aria-label={`Remove ${book.title}`}
                      className="absolute top-2 right-2 flex h-9 w-9 items-center justify-center rounded-md bg-black/55 text-white opacity-0 group-hover:opacity-100 focus:opacity-100 transition-opacity hover:bg-red-700"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => onOpenBook(book.id)}
                  className="mt-3 text-left"
                >
                  <h3 className="font-editorial text-base font-semibold leading-snug text-[#1C1917] dark:text-[#F0EDE4] line-clamp-2 group-hover:text-[#1E3A5F] dark:group-hover:text-[#8FB4D9] transition-colors">
                    {book.title}
                  </h3>
                  <p className="mt-1 truncate text-xs text-[#666057] dark:text-[#9BA0A8]">
                    {book.author}
                  </p>
                  <p className="mt-1 text-[11px] text-[#7D766B] dark:text-[#828894] tabular-nums">
                    {book.format} · {pct}%{platesCount > 0 ? ` · ${platesCount} plate${platesCount > 1 ? 's' : ''}` : ''}
                  </p>
                </button>
              </article>
            );
          })}
        </div>
      )}

      {showIOSGuide && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          onClick={() => setShowIOSGuide(false)}
        >
          <div
            className="w-full max-w-sm rounded-xl border border-[#E2DDD2] dark:border-[#2A2F38] bg-[#FBF9F4] dark:bg-[#181B21] p-6 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-3">
              <h3 className="font-editorial text-lg font-semibold text-[#1C1917] dark:text-[#F0EDE4]">
                Add to home screen
              </h3>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="p-1 text-[#666057]"
                aria-label="Close"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="text-sm leading-relaxed text-[#666057] dark:text-[#9BA0A8]">
              Tap the Share icon in your browser toolbar, then choose <strong>Add to Home Screen</strong> to use Folio as a full-screen offline reader.
            </p>
          </div>
        </div>
      )}
    </main>
  );
};
