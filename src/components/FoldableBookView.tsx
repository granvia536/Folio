import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, ImagePlus } from 'lucide-react';
import type { Book, BookPage, ReadingSettings } from '../types';
import { ChapterPlate } from './ChapterPlate';

interface FoldableBookViewProps {
  book: Book;
  pages: BookPage[];
  currentPageIndex: number;
  isSpread: boolean;
  settings: ReadingSettings;
  activeNarrationParagraph: { chapterIndex: number; paragraphIndex: number } | null;
  onPageIndexChange: (nextIndex: number) => void;
  onParagraphTap?: (chapterIndex: number, paragraphIndex: number) => void;
  onOpenIllustrations: () => void;
}

interface PageSurfaceProps {
  page: BookPage | null;
  bookTitle: string;
  side: 'left' | 'right' | 'single';
  settings: ReadingSettings;
  activeNarrationParagraph: { chapterIndex: number; paragraphIndex: number } | null;
  onParagraphTap?: (chapterIndex: number, paragraphIndex: number) => void;
  isEmptyEnd?: boolean;
}

const PageSurface: React.FC<PageSurfaceProps> = ({
  page,
  bookTitle,
  side,
  settings,
  activeNarrationParagraph,
  onParagraphTap,
  isEmptyEnd = false,
}) => {
  const fontClass = settings.fontFamily === 'serif' ? 'font-editorial' : 'font-ui';

  return (
    <div
      className={`relative flex h-full w-full flex-col justify-between overflow-hidden paper-grain ${
        side === 'left'
          ? 'bg-[#FBF9F4] dark:bg-[#181B21]'
          : side === 'right'
          ? 'bg-[#FAF8F2] dark:bg-[#171A20]'
          : 'bg-[#FBF9F4] dark:bg-[#181B21]'
      } px-6 py-5 sm:px-9 sm:py-6`}
    >
      {/* Subtle inner hinge crease shadow */}
      {side === 'left' && (
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 spine-shadow-left z-10" />
      )}
      {side === 'right' && (
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 spine-shadow-right z-10" />
      )}
      {side === 'single' && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 left-0 w-6 z-10 bg-gradient-to-r from-black/10 dark:from-black/40 to-transparent"
        />
      )}

      {/* Running header */}
      <div className="relative z-20 flex items-center justify-between text-[11px] tracking-[0.06em] text-[#7D766B] dark:text-[#7E848F] border-b border-[#E8E3D8]/70 dark:border-[#262A33] pb-2 min-h-[24px]">
        <span className="truncate max-w-[80%] font-ui">
          {side === 'left' ? bookTitle : page?.chapterTitle || ''}
        </span>
        {page && (
          <span className="font-numeric text-[10px] shrink-0">
            {page.pageInChapter + 1}/{page.totalPagesInChapter}
          </span>
        )}
      </div>

      {/* Page Body */}
      <div className="relative z-20 flex-1 overflow-hidden py-3">
        {page ? (
          <div
            className={`${fontClass} text-[#1C1917] dark:text-[#E6E2D8]`}
            style={{
              fontSize: `${settings.fontSize}px`,
              lineHeight: settings.lineHeight,
            }}
          >
            {page.blocks.map((block, bIdx) => {
              if (block.kind === 'heading') {
                return (
                  <header key={`h-${bIdx}`} className="mb-4 pt-1">
                    <p className="font-ui text-[11px] tracking-[0.14em] uppercase text-[#1E3A5F] dark:text-[#8FB4D9] mb-1">
                      {block.chapterNumber}
                    </p>
                    <h2 className="font-editorial text-[1.45em] font-semibold leading-tight text-[#1C1917] dark:text-[#F0EDE4] text-balance">
                      {block.title}
                    </h2>
                    <div className="mt-3 h-px w-12 bg-[#D6CEBE] dark:bg-[#323845]" />
                  </header>
                );
              }

              if (block.kind === 'illustration') {
                return (
                  <ChapterPlate
                    key={`img-${block.illustration.id}`}
                    illustration={block.illustration}
                    figureNumber={block.figureNumber}
                    invertInDark={settings.invertPlatesInDark}
                    compact={side !== 'single'}
                  />
                );
              }

              const isNarrating =
                activeNarrationParagraph?.chapterIndex === page.chapterIndex &&
                activeNarrationParagraph?.paragraphIndex === block.paragraphIndex;

              return (
                <p
                  key={`p-${block.paragraphIndex}`}
                  onClick={(e) => {
                    if (!onParagraphTap) return;
                    e.stopPropagation();
                    onParagraphTap(page.chapterIndex, block.paragraphIndex);
                  }}
                  className={`mb-3.5 rounded-sm transition-colors duration-200 ${
                    block.isDropCap ? 'drop-cap' : ''
                  } ${
                    isNarrating
                      ? 'bg-[#1E3A5F]/[0.09] dark:bg-[#8FB4D9]/[0.14] -mx-1.5 px-1.5 py-0.5'
                      : 'hover:bg-black/[0.02] dark:hover:bg-white/[0.02]'
                  }`}
                >
                  {block.text}
                </p>
              );
            })}
          </div>
        ) : isEmptyEnd ? (
          <div className="flex h-full flex-col items-center justify-center text-center text-[#7D766B] dark:text-[#7E848F]">
            <p className="font-editorial italic text-base">End of volume</p>
            <div className="mt-3 h-px w-10 bg-[#D6CEBE] dark:bg-[#323845]" />
          </div>
        ) : null}
      </div>

      {/* Running footer */}
      <div className="relative z-20 flex items-center justify-between pt-2 text-[11px] text-[#7D766B] dark:text-[#7E848F] border-t border-[#E8E3D8]/60 dark:border-[#262A33]">
        <span className="font-numeric text-[10px]">{page ? page.globalIndex + 1 : ''}</span>
        <span className="text-[10px] font-ui opacity-70">
          {side === 'left' ? 'Swipe right to go back' : side === 'right' ? 'Swipe left to turn' : 'Swipe or tap edge'}
        </span>
      </div>
    </div>
  );
};

interface FoldTransition {
  direction: 'next' | 'prev';
  fromIndex: number;
  toIndex: number;
  progress: number; // 0 to 1
  isAnimating: boolean;
}

export const FoldableBookView: React.FC<FoldableBookViewProps> = ({
  book,
  pages,
  currentPageIndex,
  isSpread,
  settings,
  activeNarrationParagraph,
  onPageIndexChange,
  onParagraphTap,
  onOpenIllustrations,
}) => {
  const step = isSpread ? 2 : 1;
  // Align spread index to even page boundary
  const baseIndex = useMemo(() => {
    if (!isSpread) return Math.max(0, Math.min(pages.length - 1, currentPageIndex));
    const aligned = Math.floor(Math.max(0, currentPageIndex) / 2) * 2;
    return Math.min(aligned, Math.max(0, Math.floor((pages.length - 1) / 2) * 2));
  }, [currentPageIndex, isSpread, pages.length]);

  const [fold, setFold] = useState<FoldTransition | null>(null);
  const foldRef = useRef<FoldTransition | null>(null);
  foldRef.current = fold;

  const dragStartRef = useRef<{ x: number; y: number; time: number; width: number } | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const rafRef = useRef<number | null>(null);

  const canGoPrev = baseIndex > 0;
  const canGoNext = baseIndex + step < pages.length;

  // Cleanup animation frames
  useEffect(() => {
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, []);

  const animateFoldTo = useCallback(
    (transition: FoldTransition, targetProgress: 0 | 1, durationMs = 460) => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      const prefersReduced =
        typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      const effectiveDuration = prefersReduced ? 100 : durationMs;

      const startProgress = transition.progress;
      const startTime = performance.now();

      const tick = (now: number) => {
        const rawT = Math.min(1, (now - startTime) / effectiveDuration);
        // Smooth Apple-like deceleration curve
        const eased = 1 - Math.pow(1 - rawT, 3);
        const current = startProgress + (targetProgress - startProgress) * eased;

        if (rawT < 1) {
          setFold({ ...transition, progress: current, isAnimating: true });
          rafRef.current = requestAnimationFrame(tick);
        } else {
          setFold(null);
          if (targetProgress === 1) {
            onPageIndexChange(transition.toIndex);
          }
        }
      };

      rafRef.current = requestAnimationFrame(tick);
    },
    [onPageIndexChange]
  );

  const triggerTurn = useCallback(
    (direction: 'next' | 'prev') => {
      if (foldRef.current?.isAnimating) return;
      if (direction === 'next' && !canGoNext) return;
      if (direction === 'prev' && !canGoPrev) return;

      const toIndex = direction === 'next' ? baseIndex + step : Math.max(0, baseIndex - step);
      const transition: FoldTransition = {
        direction,
        fromIndex: baseIndex,
        toIndex,
        progress: 0,
        isAnimating: true,
      };
      setFold(transition);
      animateFoldTo(transition, 1, 520);
    },
    [animateFoldTo, baseIndex, canGoNext, canGoPrev, step]
  );

  // Keyboard arrow navigation
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLSelectElement
      ) {
        return;
      }
      if (e.key === 'ArrowRight' || e.key === 'PageDown') {
        e.preventDefault();
        triggerTurn('next');
      } else if (e.key === 'ArrowLeft' || e.key === 'PageUp') {
        e.preventDefault();
        triggerTurn('prev');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [triggerTurn]);

  // Pointer/Touch Drag-to-Fold (interactive Apple Duo hinge physics)
  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (foldRef.current?.isAnimating) return;
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    const target = e.target as HTMLElement;
    if (target.closest('button, a, figure')) return;
    const width = containerRef.current?.clientWidth || 600;
    dragStartRef.current = { x: e.clientX, y: e.clientY, time: performance.now(), width };
  };

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const start = dragStartRef.current;
    if (!start) return;
    const dx = e.clientX - start.x;
    const dy = e.clientY - start.y;

    // Ignore vertical scrolls unless clearly swiping horizontally
    if (!foldRef.current && Math.abs(dy) > Math.abs(dx) && Math.abs(dy) > 10) {
      dragStartRef.current = null;
      return;
    }

    if (Math.abs(dx) < 8 && !foldRef.current) return;

    const travel = isSpread ? start.width * 0.52 : start.width * 0.85;
    if (dx < 0 && canGoNext) {
      const progress = Math.max(0, Math.min(1, -dx / travel));
      setFold({
        direction: 'next',
        fromIndex: baseIndex,
        toIndex: baseIndex + step,
        progress,
        isAnimating: false,
      });
    } else if (dx > 0 && canGoPrev) {
      const progress = Math.max(0, Math.min(1, dx / travel));
      setFold({
        direction: 'prev',
        fromIndex: baseIndex,
        toIndex: Math.max(0, baseIndex - step),
        progress,
        isAnimating: false,
      });
    }
  };

  const finishDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    const start = dragStartRef.current;
    dragStartRef.current = null;
    const active = foldRef.current;
    if (!start || !active) {
      // Short click/tap on left or right edge zone turns the page
      if (start) {
        const dx = Math.abs(e.clientX - start.x);
        const dy = Math.abs(e.clientY - start.y);
        if (dx < 8 && dy < 8 && containerRef.current) {
          const rect = containerRef.current.getBoundingClientRect();
          const relX = (e.clientX - rect.left) / rect.width;
          if (relX > 0.72) triggerTurn('next');
          else if (relX < 0.28) triggerTurn('prev');
        }
      }
      return;
    }

    const elapsed = Math.max(16, performance.now() - start.time);
    const velocity = Math.abs(e.clientX - start.x) / elapsed;
    const shouldComplete = active.progress > 0.24 || velocity > 0.45;
    const remainingMs = Math.max(160, Math.round((shouldComplete ? 1 - active.progress : active.progress) * 440));
    animateFoldTo(active, shouldComplete ? 1 : 0, remainingMs);
  };

  const activeChapterIndex = pages[baseIndex]?.chapterIndex ?? 0;
  const activeChapterHasIllustrations =
    (book.chapters[activeChapterIndex]?.illustrations.length ?? 0) > 0;

  // Determine left/right underlying static pages & turning leaf faces during fold
  const getPage = (idx: number): BookPage | null => (idx >= 0 && idx < pages.length ? pages[idx] : null);

  const staticLeftPage = fold
    ? fold.direction === 'next'
      ? getPage(fold.fromIndex)
      : getPage(fold.toIndex)
    : getPage(baseIndex);

  const staticRightPage = fold
    ? fold.direction === 'next'
      ? getPage(fold.toIndex + 1)
      : getPage(fold.fromIndex + 1)
    : getPage(baseIndex + 1);

  const singleUnderPage = fold ? getPage(fold.toIndex) : getPage(baseIndex);
  const singleTopPage = fold ? getPage(fold.fromIndex) : getPage(baseIndex);

  const foldProgress = fold?.progress ?? 0;
  // Bell-curve shadow intensity peaks cleanly at 90 degrees (half-fold)
  const midCurve = Math.sin(foldProgress * Math.PI);

  // Visual paper stack thickness proportional to reading progress
  const overallProgress = pages.length > 1 ? baseIndex / (pages.length - 1) : 0;
  const leftStackLayers = Math.round(overallProgress * 5);
  const rightStackLayers = Math.round((1 - overallProgress) * 5);

  return (
    <div className="relative flex w-full flex-col items-center justify-center px-2 sm:px-6 select-none">
      <div className="relative flex w-full max-w-[1160px] items-center justify-center gap-2 sm:gap-5">
        {/* Desktop previous arrow */}
        <button
          type="button"
          onClick={() => triggerTurn('prev')}
          disabled={!canGoPrev}
          aria-label="Previous page"
          className="hidden lg:flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-[#DDD7CB] dark:border-[#2A2F38] bg-[#FBF9F4]/80 dark:bg-[#181B21]/80 text-[#1C1917] dark:text-[#E6E2D8] transition-all hover:bg-white dark:hover:bg-[#22262F] disabled:opacity-25 disabled:cursor-not-allowed active:scale-95"
        >
          <ChevronLeft className="h-5 w-5" />
        </button>

        {/* Folding Book Shell */}
        <div
          ref={containerRef}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={finishDrag}
          onPointerCancel={finishDrag}
          className={`book-stage relative w-full touch-pan-y cursor-pointer rounded-md ${
            isSpread ? 'h-[min(74vh,640px)] max-w-[980px]' : 'h-[min(72vh,620px)] max-w-[460px]'
          }`}
        >
          {/* Outer stacked paper edges (left & right depth) */}
          {isSpread && leftStackLayers > 0 && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -left-1.5 top-1.5 bottom-1.5 w-2 rounded-l-sm border-y border-l border-[#D8D2C5] dark:border-[#262B34] bg-[#ECE7DC] dark:bg-[#12151A]"
              style={{ opacity: 0.45 + leftStackLayers * 0.1 }}
            />
          )}
          {rightStackLayers > 0 && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -right-1.5 top-1.5 bottom-1.5 w-2 rounded-r-sm border-y border-r border-[#D8D2C5] dark:border-[#262B34] bg-[#ECE7DC] dark:bg-[#12151A]"
              style={{ opacity: 0.45 + rightStackLayers * 0.1 }}
            />
          )}

          {isSpread ? (
            /* ======= DUAL-SCREEN APPLE DUO FOLDING SPREAD ======= */
            <div className="book-preserve-3d relative flex h-full w-full overflow-hidden rounded-md border border-[#D8D2C5] dark:border-[#2B303A] book-shell-shadow bg-[#FBF9F4] dark:bg-[#181B21]">
              {/* Left Static Page */}
              <div className="relative h-full w-1/2 overflow-hidden">
                <PageSurface
                  page={staticLeftPage}
                  bookTitle={book.title}
                  side="left"
                  settings={settings}
                  activeNarrationParagraph={activeNarrationParagraph}
                  onParagraphTap={onParagraphTap}
                />
                {/* Cast shadow from leaf folding left */}
                {fold?.direction === 'next' && (
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 z-30"
                    style={{
                      background: `linear-gradient(to left, rgba(16,14,12,${0.26 * midCurve}) 0%, rgba(16,14,12,${0.08 * midCurve}) 45%, transparent 100%)`,
                    }}
                  />
                )}
              </div>

              {/* Right Static Page */}
              <div className="relative h-full w-1/2 overflow-hidden">
                <PageSurface
                  page={staticRightPage}
                  bookTitle={book.title}
                  side="right"
                  settings={settings}
                  activeNarrationParagraph={activeNarrationParagraph}
                  onParagraphTap={onParagraphTap}
                  isEmptyEnd={!staticRightPage}
                />
                {/* Cast shadow from leaf folding right */}
                {fold?.direction === 'prev' && (
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 z-30"
                    style={{
                      background: `linear-gradient(to right, rgba(16,14,12,${0.26 * midCurve}) 0%, rgba(16,14,12,${0.08 * midCurve}) 45%, transparent 100%)`,
                    }}
                  />
                )}
                {/* Shadow underneath departing right leaf */}
                {fold?.direction === 'next' && (
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 z-30"
                    style={{
                      background: `linear-gradient(to right, rgba(16,14,12,${0.3 * (1 - foldProgress)}) 0%, transparent 60%)`,
                    }}
                  />
                )}
              </div>

              {/* Central Dual-Screen Hinge Seam */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-y-0 left-1/2 z-40 w-[3px] -translate-x-1/2 bg-gradient-to-r from-black/15 via-white/35 to-black/15 dark:from-black/75 dark:via-[#3A404D]/70 dark:to-black/75"
              />

              {/* Animated Folding Leaf — Forward (Right -> Left over center hinge) */}
              {fold?.direction === 'next' && (
                <div
                  className="book-preserve-3d pointer-events-none absolute inset-y-0 left-1/2 z-50 w-1/2 origin-left will-change-transform"
                  style={{
                    transform: `rotateY(${-foldProgress * 180}deg) translateZ(1px)`,
                  }}
                >
                  {/* Front face: departing Right page */}
                  <div className="book-face absolute inset-0 overflow-hidden shadow-xl">
                    <PageSurface
                      page={getPage(fold.fromIndex + 1)}
                      bookTitle={book.title}
                      side="right"
                      settings={settings}
                      activeNarrationParagraph={activeNarrationParagraph}
                      isEmptyEnd={!getPage(fold.fromIndex + 1)}
                    />
                    <div
                      aria-hidden="true"
                      className="absolute inset-0 z-30"
                      style={{
                        background: `linear-gradient(to left, rgba(255,255,255,${0.22 * midCurve}) 0%, rgba(18,16,14,${0.28 * foldProgress}) 100%)`,
                      }}
                    />
                  </div>
                  {/* Back face: arriving Left page */}
                  <div className="book-face book-face-back absolute inset-0 overflow-hidden shadow-xl">
                    <PageSurface
                      page={getPage(fold.toIndex)}
                      bookTitle={book.title}
                      side="left"
                      settings={settings}
                      activeNarrationParagraph={activeNarrationParagraph}
                    />
                    <div
                      aria-hidden="true"
                      className="absolute inset-0 z-30"
                      style={{
                        background: `linear-gradient(to right, rgba(255,255,255,${0.2 * midCurve}) 0%, rgba(18,16,14,${0.24 * (1 - foldProgress)}) 100%)`,
                      }}
                    />
                  </div>
                </div>
              )}

              {/* Animated Folding Leaf — Backward (Left -> Right over center hinge) */}
              {fold?.direction === 'prev' && (
                <div
                  className="book-preserve-3d pointer-events-none absolute inset-y-0 left-0 z-50 w-1/2 origin-right will-change-transform"
                  style={{
                    transform: `rotateY(${foldProgress * 180}deg) translateZ(1px)`,
                  }}
                >
                  {/* Front face: departing Left page */}
                  <div className="book-face absolute inset-0 overflow-hidden shadow-xl">
                    <PageSurface
                      page={getPage(fold.fromIndex)}
                      bookTitle={book.title}
                      side="left"
                      settings={settings}
                      activeNarrationParagraph={activeNarrationParagraph}
                    />
                    <div
                      aria-hidden="true"
                      className="absolute inset-0 z-30"
                      style={{
                        background: `linear-gradient(to right, rgba(255,255,255,${0.2 * midCurve}) 0%, rgba(18,16,14,${0.28 * foldProgress}) 100%)`,
                      }}
                    />
                  </div>
                  {/* Back face: arriving Right page */}
                  <div className="book-face book-face-back absolute inset-0 overflow-hidden shadow-xl">
                    <PageSurface
                      page={getPage(fold.toIndex + 1)}
                      bookTitle={book.title}
                      side="right"
                      settings={settings}
                      activeNarrationParagraph={activeNarrationParagraph}
                      isEmptyEnd={!getPage(fold.toIndex + 1)}
                    />
                    <div
                      aria-hidden="true"
                      className="absolute inset-0 z-30"
                      style={{
                        background: `linear-gradient(to left, rgba(255,255,255,${0.22 * midCurve}) 0%, rgba(18,16,14,${0.22 * (1 - foldProgress)}) 100%)`,
                      }}
                    />
                  </div>
                </div>
              )}
            </div>
          ) : (
            /* ======= MOBILE SINGLE-LEAF FOLDING NOTEBOOK ======= */
            <div className="book-preserve-3d relative h-full w-full overflow-hidden rounded-md border border-[#D8D2C5] dark:border-[#2B303A] book-shell-shadow bg-[#FBF9F4] dark:bg-[#181B21]">
              {/* Base underlying page */}
              <div className="relative h-full w-full overflow-hidden">
                <PageSurface
                  page={fold?.direction === 'next' ? singleUnderPage : singleTopPage}
                  bookTitle={book.title}
                  side="single"
                  settings={settings}
                  activeNarrationParagraph={activeNarrationParagraph}
                  onParagraphTap={onParagraphTap}
                />
                {fold && (
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 z-30"
                    style={{
                      background: `linear-gradient(to right, rgba(0,0,0,${0.28 * (1 - foldProgress)}) 0%, transparent 55%)`,
                    }}
                  />
                )}
              </div>

              {/* Single-leaf fold over left spine */}
              {fold?.direction === 'next' && (
                <div
                  className="pointer-events-none absolute inset-0 z-40 origin-left will-change-transform shadow-2xl"
                  style={{
                    transform: `rotateY(${-foldProgress * 105}deg) translateZ(1px)`,
                    opacity: Math.max(0.08, 1 - foldProgress * 0.92),
                  }}
                >
                  <PageSurface
                    page={singleTopPage}
                    bookTitle={book.title}
                    side="single"
                    settings={settings}
                    activeNarrationParagraph={activeNarrationParagraph}
                  />
                  <div
                    aria-hidden="true"
                    className="absolute inset-0 z-30"
                    style={{
                      background: `linear-gradient(to left, rgba(255,255,255,${0.22 * midCurve}) 0%, rgba(0,0,0,${0.32 * foldProgress}) 100%)`,
                    }}
                  />
                </div>
              )}

              {fold?.direction === 'prev' && (
                <div
                  className="pointer-events-none absolute inset-0 z-40 origin-left will-change-transform shadow-2xl"
                  style={{
                    transform: `rotateY(${-(1 - foldProgress) * 105}deg) translateZ(1px)`,
                    opacity: Math.min(1, 0.15 + foldProgress * 0.9),
                  }}
                >
                  <PageSurface
                    page={singleUnderPage}
                    bookTitle={book.title}
                    side="single"
                    settings={settings}
                    activeNarrationParagraph={activeNarrationParagraph}
                  />
                  <div
                    aria-hidden="true"
                    className="absolute inset-0 z-30"
                    style={{
                      background: `linear-gradient(to right, rgba(0,0,0,${0.25 * (1 - foldProgress)}) 0%, transparent 70%)`,
                    }}
                  />
                </div>
              )}
            </div>
          )}
        </div>

        {/* Desktop next arrow */}
        <button
          type="button"
          onClick={() => triggerTurn('next')}
          disabled={!canGoNext}
          aria-label="Next page"
          className="hidden lg:flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-[#DDD7CB] dark:border-[#2A2F38] bg-[#FBF9F4]/80 dark:bg-[#181B21]/80 text-[#1C1917] dark:text-[#E6E2D8] transition-all hover:bg-white dark:hover:bg-[#22262F] disabled:opacity-25 disabled:cursor-not-allowed active:scale-95"
        >
          <ChevronRight className="h-5 w-5" />
        </button>
      </div>

      {/* Quiet bottom progress & quick chapter plate prompt */}
      <div className="mt-3 flex w-full max-w-[980px] items-center justify-between gap-4 px-1 text-xs text-[#666057] dark:text-[#9BA0A8]">
        <div className="flex items-center gap-3 min-w-0">
          <span className="font-numeric tabular-nums whitespace-nowrap">
            {isSpread
              ? `Pages ${baseIndex + 1}–${Math.min(pages.length, baseIndex + 2)} of ${pages.length}`
              : `Page ${baseIndex + 1} of ${pages.length}`}
          </span>
          <span aria-hidden="true">·</span>
          <span className="tabular-nums whitespace-nowrap">
            {pages.length > 0 ? Math.round(((baseIndex + step) / pages.length) * 100) : 0}%
          </span>
        </div>

        {!activeChapterHasIllustrations && (
          <button
            type="button"
            onClick={onOpenIllustrations}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[#1E3A5F] dark:text-[#8FB4D9] hover:underline whitespace-nowrap shrink-0"
          >
            <ImagePlus className="h-3.5 w-3.5" />
            Find drawings for this chapter
          </button>
        )}
      </div>
    </div>
  );
};
