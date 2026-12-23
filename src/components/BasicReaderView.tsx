import React, { useEffect, useRef } from 'react';
import { ArrowLeft, Volume2, VolumeX } from 'lucide-react';
import type { Book } from '../types';

interface BasicReaderViewProps {
  book: Book;
  chapterIndex: number;
  activeParagraphIndex: number | null;
  ttsActive: boolean;
  ttsLoading: boolean;
  error: string | null;
  onBack: () => void;
  onChapterChange: (index: number) => void;
  onToggleTts: () => void;
}

export const BasicReaderView: React.FC<BasicReaderViewProps> = ({
  book,
  chapterIndex,
  activeParagraphIndex,
  ttsActive,
  ttsLoading,
  error,
  onBack,
  onChapterChange,
  onToggleTts,
}) => {
  const scrollerRef = useRef<HTMLElement | null>(null);
  const chapter = book.chapters[chapterIndex] ?? book.chapters[0];

  useEffect(() => {
    if (scrollerRef.current) scrollerRef.current.scrollTop = 0;
  }, [book.id, chapterIndex]);

  if (!chapter) return null;

  return (
    <div className="min-h-[100dvh] bg-[#080B10] text-[#E6E2D8]">
      <header className="sticky top-0 z-10 border-b border-white/10 bg-[#080B10] px-4 pb-3 pt-[max(0.75rem,env(safe-area-inset-top))]">
        <div className="flex items-center justify-between gap-3">
          <button type="button" onClick={onBack} aria-label="Back to library" className="flex h-10 w-10 shrink-0 items-center justify-center text-white">
            <ArrowLeft className="h-5 w-5" />
          </button>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold">{book.title}</p>
            <p className="truncate text-xs text-white/55">{book.author}</p>
          </div>
          <button
            type="button"
            onClick={onToggleTts}
            aria-label={ttsActive ? 'Stop speech' : 'Start speech'}
            className="flex h-11 w-11 shrink-0 items-center justify-center text-white"
          >
            {ttsLoading ? <span className="text-[10px]">...</span> : ttsActive ? <VolumeX className="h-6 w-6" /> : <Volume2 className="h-6 w-6" />}
          </button>
        </div>
        {book.chapters.length > 1 && (
          <select
            aria-label="Chapter"
            value={chapterIndex}
            onChange={(event) => onChapterChange(Number(event.target.value))}
            className="mt-2 h-9 w-full bg-[#11151C] px-2 text-sm text-[#E6E2D8]"
          >
            {book.chapters.map((item, index) => (
              <option key={item.id} value={index}>{`Chapter ${index + 1} — ${item.title}`}</option>
            ))}
          </select>
        )}
        {error && <p role="status" className="mt-2 text-xs text-red-300">{error}</p>}
      </header>

      <main ref={scrollerRef} className="mx-auto max-w-3xl px-5 pb-[max(2rem,env(safe-area-inset-bottom))] pt-6">
        <h1 className="mb-6 text-xl font-semibold leading-snug">{chapter.title}</h1>
        {chapter.paragraphs.map((paragraph, index) => (
          <p
            key={index}
            className={`mb-5 whitespace-pre-wrap text-[18px] leading-[1.65] ${activeParagraphIndex === index ? 'text-white' : 'text-[#D2D0CA]'}`}
          >
            {paragraph}
          </p>
        ))}
      </main>
    </div>
  );
};
