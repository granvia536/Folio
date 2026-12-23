import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Loader2, Volume2, VolumeX } from 'lucide-react';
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
  onRevealControls: () => void;
  ttsActive: boolean;
  ttsLoading: boolean;
  ttsProgress: string;
  onToggleTts: () => void;
}

interface PageSurfaceProps {
  page: BookPage | null;
  side: 'left' | 'right' | 'single';
  settings: ReadingSettings;
  activeNarrationParagraph: { chapterIndex: number; paragraphIndex: number } | null;
  onParagraphTap?: (chapterIndex: number, paragraphIndex: number) => void;
  isEmptyEnd?: boolean;
}

const PageSurface: React.FC<PageSurfaceProps> = ({
  page,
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
          ? 'bg-[#FBF9F4] dark:bg-transparent'
          : side === 'right'
          ? 'bg-[#FAF7F1] dark:bg-transparent'
          : 'bg-[#FBF9F4] dark:bg-transparent'
      } ${
        side === 'single'
          ? 'px-6 pt-[max(1.75rem,env(safe-area-inset-top))] pb-[max(1.5rem,env(safe-area-inset-bottom))]'
          : 'px-[42px] pt-9 pb-7'
      }`}
    >
      {/* Subtle Apple Duo inner spine crease shadow */}
      {side === 'left' && (
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 spine-shadow-left z-10" />
      )}
      {side === 'right' && (
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 spine-shadow-right z-10" />
      )}

      {/* Fixed page text area: pagination moves overflow onto the next page, never a scroll area. */}
      <div className="relative z-20 flex-1 min-h-0 overflow-hidden">
        {page ? (
          <div
            data-selectable-text="true"
            className={`${fontClass} select-text text-[#1C1917] dark:text-[#E6E2D8]`}
            style={{
              fontSize: `${settings.fontSize}px`,
              lineHeight: settings.lineHeight,
            }}
          >
            {page.blocks.map((block, bIdx) => {
              if (block.kind === 'heading') {
                return (
                  <header key={`h-${bIdx}`} className="mb-5 pt-1">
                    <p className="font-ui text-[11px] font-medium tracking-[0.14em] uppercase text-[#1E3A5F] dark:text-[#8FB4D9] mb-1.5">
                      {block.chapterNumber}
                    </p>
                    <h2 className="font-editorial text-[1.48em] font-semibold leading-[1.18] text-[#1C1917] dark:text-[#F0EDE4] text-balance">
                      {block.title}
                    </h2>
                    <div className="mt-3.5 h-px w-11 bg-[#D6CEBE] dark:bg-[#323845]" />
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
                  key={`p-${block.paragraphIndex}-${bIdx}`}
                  onClick={(e) => {
                    if (window.getSelection()?.toString()) return;
                    if (!onParagraphTap) return;
                    e.stopPropagation();
                    onParagraphTap(page.chapterIndex, block.paragraphIndex);
                  }}
                  className={`mb-[0.72em] rounded-sm transition-colors duration-200 ${
                    block.isDropCap ? 'drop-cap' : ''
                  } ${
                    isNarrating
                      ? 'bg-[#1E3A5F]/[0.09] dark:bg-[#8FB4D9]/[0.14] -mx-1.5 px-1.5 py-0.5'
                      : ''
                  }`}
                >
                  {block.text}
                </p>
              );
            })}
          </div>
        ) : isEmptyEnd ? (
          <div className="flex h-full flex-col items-center justify-center text-center text-[#7D766B] dark:text-[#7E848F]">
            <p className="font-editorial italic text-base">End of book</p>
            <div className="mt-3 h-px w-10 bg-[#D6CEBE] dark:bg-[#323845]" />
          </div>
        ) : null}
      </div>

      {/* Whisper-quiet corner folio page numeral only */}
      <div
        className={`relative z-20 flex items-center pt-2 text-[10px] font-numeric text-[#8B8376]/70 dark:text-[#7E848F]/60 ${
          side === 'left' ? 'justify-start' : side === 'right' ? 'justify-end' : 'justify-center'
        }`}
      >
        <span>{page ? page.globalIndex + 1 : ''}</span>
      </div>
    </div>
  );
};

interface FoldTransition {
  direction: 'next' | 'prev';
  fromIndex: number;
  toIndex: number;
  progress: number;
  isAnimating: boolean;
}

export const FoldableBookView: React.FC<FoldableBookViewProps> = ({
  pages,
  currentPageIndex,
  isSpread,
  settings,
  activeNarrationParagraph,
  onPageIndexChange,
  onParagraphTap,
  onRevealControls,
  ttsActive,
  ttsLoading,
  ttsProgress,
  onToggleTts,
}) => {
  const step = isSpread ? 2 : 1;

  const baseIndex = useMemo(() => {
    if (!isSpread) return Math.max(0, Math.min(pages.length - 1, currentPageIndex));
    const aligned = Math.floor(Math.max(0, currentPageIndex) / 2) * 2;
    return Math.min(aligned, Math.max(0, Math.floor((pages.length - 1) / 2) * 2));
  }, [currentPageIndex, isSpread, pages.length]);

  const [fold, setFold] = useState<FoldTransition | null>(null);
  const foldRef = useRef<FoldTransition | null>(null);
  foldRef.current = fold;

  const gestureRef = useRef<{
    x: number;
    y: number;
    time: number;
    width: number;
    height: number;
    mode: 'undecided' | 'horizontal' | 'vertical';
  } | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const rafRef = useRef<number | null>(null);
  const [selectionAction, setSelectionAction] = useState<{ text: string } | null>(null);
  const [translation, setTranslation] = useState<{ source: string; result: string } | null>(null);
  const [translationLoading, setTranslationLoading] = useState(false);
  const [translationError, setTranslationError] = useState<string | null>(null);
  const [speechWaitSeconds, setSpeechWaitSeconds] = useState(0);

  const preparationRunning = Boolean(
    ttsProgress &&
    !/ready|failed|waiting for|permission/i.test(ttsProgress)
  );

  // Keep the bubble for preparation and initial speech loading only.
  // Once DaveFX is ready, or narration is already playing, the reader stays clear.
  const showSpeechStatus = ttsLoading || (!ttsActive && !/ready/i.test(ttsProgress));

  useEffect(() => {
    if (!ttsLoading && !preparationRunning) {
      setSpeechWaitSeconds(0);
      return;
    }
    const startedAt = Date.now();
    const update = () => setSpeechWaitSeconds(Math.floor((Date.now() - startedAt) / 1000));
    update();
    const timer = window.setInterval(update, 250);
    return () => window.clearInterval(timer);
  }, [preparationRunning, ttsLoading]);

  const translateSelection = useCallback(async () => {
    if (!selectionAction?.text || translationLoading) return;
    const source = selectionAction.text;
    setTranslationLoading(true);
    setTranslationError(null);
    setTranslation(null);
    try {
      const params = new URLSearchParams({
        q: source,
        langpair: `${settings.translationSourceLanguage}|en`,
      });
      const response = await fetch(`https://api.mymemory.translated.net/get?${params.toString()}`);
      if (!response.ok) throw new Error(`Translation service returned ${response.status}`);
      const data = await response.json();
      const translated = data?.responseData?.translatedText;
      if (typeof translated !== 'string' || !translated.trim()) {
        throw new Error('No translation was returned. Please try again.');
      }
      setTranslation({ source, result: translated });
      setSelectionAction(null);
    } catch (error) {
      setTranslationError(error instanceof Error ? error.message : 'Translation failed. Please try again.');
    } finally {
      setTranslationLoading(false);
    }
  }, [selectionAction, settings.translationSourceLanguage, translationLoading]);

  // Show an in-reader translation action when the user selects book text.
  useEffect(() => {
    const updateSelectionAction = () => {
      const selection = window.getSelection();
      const selectedText = selection?.toString().trim() ?? '';
      if (!selection || !selectedText || selection.rangeCount === 0) {
        setSelectionAction(null);
        return;
      }

      const anchor = selection.anchorNode;
      const anchorElement = anchor instanceof Element ? anchor : anchor?.parentElement;
      if (!anchorElement?.closest('[data-selectable-text]')) {
        setSelectionAction(null);
        return;
      }

      const rect = selection.getRangeAt(0).getBoundingClientRect();
      if (!rect.width && !rect.height) {
        setSelectionAction(null);
        return;
      }
      // Keep Folio's action well clear of Android's native Copy/Select toolbar.
      // The toolbar is positioned by Android near the selection; this action
      // stays in a consistent, separate position at the top of the reader.
      setSelectionAction({ text: selectedText });
    };

    document.addEventListener('selectionchange', updateSelectionAction);
    window.addEventListener('resize', updateSelectionAction);
    return () => {
      document.removeEventListener('selectionchange', updateSelectionAction);
      window.removeEventListener('resize', updateSelectionAction);
    };
  }, []);

  const canGoPrev = baseIndex > 0;
  const canGoNext = baseIndex + step < pages.length;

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
      animateFoldTo(transition, 1, 480);
    },
    [animateFoldTo, baseIndex, canGoNext, canGoPrev, step]
  );

  // Keyboard shortcuts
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
      } else if (e.key === 'ArrowUp' || e.key === 'Escape') {
        e.preventDefault();
        onRevealControls();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onRevealControls, triggerTurn]);

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (foldRef.current?.isAnimating) return;
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    const target = e.target as HTMLElement;
    // Leave text interaction to the browser so Android can show native
    // selection handles and the Copy menu on a long-press.
    if (target.closest('[data-selectable-text], button, a, figure')) return;
    const rect = containerRef.current?.getBoundingClientRect();
    gestureRef.current = {
      x: e.clientX,
      y: e.clientY,
      time: performance.now(),
      width: rect?.width || window.innerWidth,
      height: rect?.height || window.innerHeight,
      mode: 'undecided',
    };
  };

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const g = gestureRef.current;
    if (!g) return;
    const dx = e.clientX - g.x;
    const dy = e.clientY - g.y;

    if (g.mode === 'undecided') {
      if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
      g.mode = Math.abs(dy) > Math.abs(dx) ? 'vertical' : 'horizontal';
    }

    if (g.mode === 'vertical') {
      // Swipe up from bottom reveals settings & options cleanly
      if (dy < -48) {
        gestureRef.current = null;
        onRevealControls();
      }
      return;
    }

    const travel = isSpread ? g.width * 0.52 : g.width * 0.85;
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
    const g = gestureRef.current;
    gestureRef.current = null;
    const active = foldRef.current;

    if (!g) return;

    if (g.mode === 'vertical') {
      const dy = e.clientY - g.y;
      if (dy < -36) onRevealControls();
      return;
    }

    if (!active) {
      const dx = Math.abs(e.clientX - g.x);
      const dy = Math.abs(e.clientY - g.y);
      if (dx < 10 && dy < 10 && containerRef.current) {
        const rect = containerRef.current.getBoundingClientRect();
        const relX = (e.clientX - rect.left) / rect.width;
        if (relX > 0.72) triggerTurn('next');
        else if (relX < 0.28) triggerTurn('prev');
        else onRevealControls();
      }
      return;
    }

    const elapsed = Math.max(16, performance.now() - g.time);
    const velocity = Math.abs(e.clientX - g.x) / elapsed;
    const shouldComplete = active.progress > 0.22 || velocity > 0.42;
    const remainingMs = Math.max(160, Math.round((shouldComplete ? 1 - active.progress : active.progress) * 420));
    animateFoldTo(active, shouldComplete ? 1 : 0, remainingMs);
  };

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
  const midCurve = Math.sin(foldProgress * Math.PI);

  return (
    <div
      ref={containerRef}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={finishDrag}
      onPointerCancel={finishDrag}
      className="book-stage relative h-[100dvh] w-full overflow-hidden cursor-pointer bg-[#FBF9F4] dark:bg-[#080B10]"
    >
      <button
        type="button"
        onClick={(event) => {
          event.stopPropagation();
          onToggleTts();
        }}
        aria-label={ttsActive ? 'Turn text to speech off' : 'Turn text to speech on'}
        title={ttsActive ? 'Stop reading aloud' : 'Read aloud'}
        className={`fixed left-3 top-[max(12px,env(safe-area-inset-top))] z-[120] flex h-10 w-10 items-center justify-center rounded-full border shadow-lg backdrop-blur-md transition-colors ${
          ttsActive
            ? 'border-[#1E3A5F] bg-[#1E3A5F] text-white dark:border-[#8FB4D9] dark:bg-[#8FB4D9] dark:text-[#0E1014]'
            : 'border-black/10 bg-[#FBF9F4]/90 text-[#1C1917] dark:border-white/15 dark:bg-[#171C25]/90 dark:text-[#E6E2D8]'
        }`}
      >
        {ttsLoading ? <Loader2 className="h-5 w-5 animate-spin" /> : ttsActive ? <VolumeX className="h-5 w-5" /> : <Volume2 className="h-5 w-5" />}
      </button>
      {showSpeechStatus && (
        <section
          aria-live="polite"
          className="fixed left-3 top-[calc(max(12px,env(safe-area-inset-top))+3.25rem)] z-[120] max-w-[min(19rem,calc(100vw-1.5rem))] rounded-xl border border-[#D6CEBE] bg-[#FBF9F4]/95 px-3 py-2 text-[#1C1917] shadow-xl backdrop-blur-md dark:border-[#343B48] dark:bg-[#171C25]/95 dark:text-[#E6E2D8]"
        >
        <div className="flex items-center gap-2">
          {ttsLoading || preparationRunning
            ? <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" />
            : <Volume2 className="h-3.5 w-3.5 shrink-0" />}
          <span className="text-xs font-semibold">
            {ttsActive
              ? ttsLoading
                ? `Starting speech · ${String(Math.floor(speechWaitSeconds / 60)).padStart(2, '0')}:${String(speechWaitSeconds % 60).padStart(2, '0')}`
                : 'Reading aloud'
              : preparationRunning
                ? `Preparing DaveFX · ${String(Math.floor(speechWaitSeconds / 60)).padStart(2, '0')}:${String(speechWaitSeconds % 60).padStart(2, '0')}`
                : /ready/i.test(ttsProgress)
                  ? 'DaveFX voice ready'
                  : 'Waiting for automatic voice preparation'}
          </span>
        </div>
        <p className="mt-1 max-w-full truncate text-[11px] text-[#6F685E] dark:text-[#A9B2C1]">
          {ttsProgress || 'Folio will prepare the voice automatically when the reader opens.'}
        </p>
        </section>
      )}
      {selectionAction && (
        <button
          type="button"
          onPointerDown={(event) => event.preventDefault()}
          onClick={() => void translateSelection()}
          disabled={translationLoading}
          className="fixed left-1/2 z-[100] inline-flex h-10 -translate-x-1/2 items-center justify-center rounded-full border border-white/20 bg-[#111318] px-5 text-xs font-medium text-white shadow-2xl ring-2 ring-white/90 disabled:opacity-70"
          style={{ top: 'max(16px, env(safe-area-inset-top))' }}
        >
          {translationLoading ? 'Translating…' : 'Translate to English'}
        </button>
      )}
      {(translation || translationLoading || translationError) && (
        <section
          aria-live="polite"
          className="fixed bottom-[max(1.25rem,env(safe-area-inset-bottom))] left-4 right-4 z-[110] mx-auto max-w-xl rounded-xl border border-[#D6CEBE] bg-[#FBF9F4] p-4 text-[#1C1917] shadow-2xl dark:border-[#343B48] dark:bg-[#171C25] dark:text-[#E6E2D8]"
        >
          <div className="mb-2 flex items-center justify-between gap-3">
            <span className="font-ui text-xs font-semibold tracking-wide uppercase text-[#6F685E] dark:text-[#A9B2C1]">English translation</span>
            <button
              type="button"
              onClick={() => { setTranslation(null); setTranslationError(null); }}
              aria-label="Close translation"
              className="rounded px-2 py-1 text-lg leading-none text-[#6F685E] dark:text-[#A9B2C1]"
            >
              ×
            </button>
          </div>
          {translationLoading && <p className="text-sm">Translating selected text…</p>}
          {translationError && <p className="text-sm text-red-700 dark:text-red-300">{translationError}</p>}
          {translation && (
            <>
              <p className="mb-2 text-xs text-[#777064] dark:text-[#A9B2C1]">{translation.source}</p>
              <p className="font-editorial text-base leading-relaxed">{translation.result}</p>
            </>
          )}
        </section>
      )}
      {isSpread ? (
        /* ======= FULL-SCREEN DUAL-SCREEN APPLE DUO SPREAD ======= */
        <div className="book-preserve-3d relative flex h-full w-full overflow-hidden">
          <div className="relative h-full w-1/2 overflow-hidden">
            <PageSurface
              page={staticLeftPage}
              side="left"
              settings={settings}
              activeNarrationParagraph={activeNarrationParagraph}
              onParagraphTap={onParagraphTap}
            />
            {fold?.direction === 'next' && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 z-30"
                style={{
                  background: `linear-gradient(to left, rgba(16,14,12,${0.2 * midCurve}) 0%, rgba(16,14,12,${0.06 * midCurve}) 45%, transparent 100%)`,
                }}
              />
            )}
          </div>

          <div className="relative h-full w-1/2 overflow-hidden">
            <PageSurface
              page={staticRightPage}
              side="right"
              settings={settings}
              activeNarrationParagraph={activeNarrationParagraph}
              onParagraphTap={onParagraphTap}
              isEmptyEnd={!staticRightPage}
            />
            {fold?.direction === 'prev' && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 z-30"
                style={{
                  background: `linear-gradient(to right, rgba(16,14,12,${0.2 * midCurve}) 0%, rgba(16,14,12,${0.06 * midCurve}) 45%, transparent 100%)`,
                }}
              />
            )}
            {fold?.direction === 'next' && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 z-30"
                style={{
                  background: `linear-gradient(to right, rgba(16,14,12,${0.22 * (1 - foldProgress)}) 0%, transparent 55%)`,
                }}
              />
            )}
          </div>

          {/* Center dual-screen hinge line */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 left-1/2 z-40 w-[3px] -translate-x-1/2 bg-gradient-to-r from-black/14 via-white/35 to-black/14 dark:from-black/75 dark:via-[#3A404D]/65 dark:to-black/75"
          />

          {/* Forward folding leaf */}
          {fold?.direction === 'next' && (
            <div
              className="book-preserve-3d pointer-events-none absolute inset-y-0 left-1/2 z-50 w-1/2 origin-left will-change-transform"
              style={{
                transform: `rotateY(${-foldProgress * 180}deg) translateZ(1px)`,
                opacity: 1 - midCurve * 0.15,
              }}
            >
              <div className="book-face absolute inset-0 overflow-hidden shadow-2xl">
                <PageSurface
                  page={getPage(fold.fromIndex + 1)}
                  side="right"
                  settings={settings}
                  activeNarrationParagraph={activeNarrationParagraph}
                  isEmptyEnd={!getPage(fold.fromIndex + 1)}
                />
                <div
                  aria-hidden="true"
                  className="absolute inset-0 z-30"
                  style={{
                    background: `linear-gradient(to left, rgba(255,255,255,${0.08 * midCurve}) 0%, rgba(18,16,14,${0.18 * foldProgress}) 100%)`,
                  }}
                />
              </div>
              <div className="book-face book-face-back absolute inset-0 overflow-hidden shadow-2xl">
                <PageSurface
                  page={getPage(fold.toIndex)}
                  side="left"
                  settings={settings}
                  activeNarrationParagraph={activeNarrationParagraph}
                />
                <div
                  aria-hidden="true"
                  className="absolute inset-0 z-30"
                  style={{
                    background: `linear-gradient(to right, rgba(255,255,255,${0.08 * midCurve}) 0%, rgba(18,16,14,${0.14 * (1 - foldProgress)}) 100%)`,
                  }}
                />
              </div>
            </div>
          )}

          {/* Backward folding leaf */}
          {fold?.direction === 'prev' && (
            <div
              className="book-preserve-3d pointer-events-none absolute inset-y-0 left-0 z-50 w-1/2 origin-right will-change-transform"
              style={{
                transform: `rotateY(${foldProgress * 180}deg) translateZ(1px)`,
                opacity: 1 - midCurve * 0.15,
              }}
            >
              <div className="book-face absolute inset-0 overflow-hidden shadow-2xl">
                <PageSurface
                  page={getPage(fold.fromIndex)}
                  side="left"
                  settings={settings}
                  activeNarrationParagraph={activeNarrationParagraph}
                />
                <div
                  aria-hidden="true"
                  className="absolute inset-0 z-30"
                  style={{
                    background: `linear-gradient(to right, rgba(255,255,255,${0.08 * midCurve}) 0%, rgba(18,16,14,${0.18 * foldProgress}) 100%)`,
                  }}
                />
              </div>
              <div className="book-face book-face-back absolute inset-0 overflow-hidden shadow-2xl">
                <PageSurface
                  page={getPage(fold.toIndex + 1)}
                  side="right"
                  settings={settings}
                  activeNarrationParagraph={activeNarrationParagraph}
                  isEmptyEnd={!getPage(fold.toIndex + 1)}
                />
                <div
                  aria-hidden="true"
                  className="absolute inset-0 z-30"
                  style={{
                    background: `linear-gradient(to left, rgba(255,255,255,${0.08 * midCurve}) 0%, rgba(18,16,14,${0.14 * (1 - foldProgress)}) 100%)`,
                  }}
                />
              </div>
            </div>
          )}
        </div>
      ) : (
        /* ======= FULL-SCREEN MOBILE SINGLE-LEAF FOLD ======= */
        <div className="book-preserve-3d relative h-full w-full overflow-hidden">
          <div className="relative h-full w-full overflow-hidden">
            <PageSurface
              page={fold?.direction === 'next' ? singleUnderPage : singleTopPage}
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
                  background: `linear-gradient(to right, rgba(0,0,0,${0.2 * (1 - foldProgress)}) 0%, transparent 50%)`,
                }}
              />
            )}
          </div>

          {fold?.direction === 'next' && (
            <div
              className="book-face pointer-events-none absolute inset-0 z-40 origin-left will-change-transform shadow-2xl"
              style={{
                transform: `rotateY(${-foldProgress * 92}deg) translateZ(1px)`,
                opacity: 1 - midCurve * 0.15,
              }}
            >
              <PageSurface
                page={singleTopPage}
                side="single"
                settings={settings}
                activeNarrationParagraph={activeNarrationParagraph}
              />
              <div
                aria-hidden="true"
                className="absolute inset-0 z-30"
                style={{
                  background: `linear-gradient(to left, rgba(255,255,255,${0.08 * midCurve}) 0%, rgba(0,0,0,${0.18 * foldProgress}) 100%)`,
                }}
              />
            </div>
          )}

          {fold?.direction === 'prev' && (
            <div
              className="book-face pointer-events-none absolute inset-0 z-40 origin-left will-change-transform shadow-2xl"
              style={{
                transform: `rotateY(${-(1 - foldProgress) * 92}deg) translateZ(1px)`,
                opacity: 1 - midCurve * 0.15,
              }}
            >
              <PageSurface
                page={singleUnderPage}
                side="single"
                settings={settings}
                activeNarrationParagraph={activeNarrationParagraph}
              />
              <div
                aria-hidden="true"
                className="absolute inset-0 z-30"
                style={{
                  background: `linear-gradient(to right, rgba(0,0,0,${0.16 * (1 - foldProgress)}) 0%, transparent 65%)`,
                }}
              />
            </div>
          )}
        </div>
      )}

      {/* Faint swipe-up gesture indicator at bottom edge only */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed bottom-[max(0.45rem,env(safe-area-inset-bottom))] left-1/2 z-40 h-[3px] w-10 -translate-x-1/2 rounded-full bg-[#1C1917]/18 dark:bg-white/20"
      />
    </div>
  );
};
