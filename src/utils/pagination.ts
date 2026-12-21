import type { Book, BookPage, ChapterIllustration, FontFamilyMode, PageBlock } from '../types';

let measureCanvas: HTMLCanvasElement | null = null;

function getTextMeasurer(fontSize: number, fontFamily: FontFamilyMode) {
  if (typeof document !== 'undefined') {
    if (!measureCanvas) {
      measureCanvas = document.createElement('canvas');
    }
    const ctx = measureCanvas.getContext('2d');
    if (ctx) {
      ctx.font =
        fontFamily === 'serif'
          ? `400 ${fontSize}px "Source Serif 4", Georgia, "Times New Roman", serif`
          : `400 ${fontSize}px "Plus Jakarta Sans", system-ui, sans-serif`;
      return (text: string) => ctx.measureText(text).width;
    }
  }
  const avg = fontFamily === 'serif' ? fontSize * 0.44 : fontSize * 0.47;
  return (text: string) => text.length * avg;
}

/**
 * Counts how many rendered lines a string takes inside `maxWidth` using real font metrics.
 */
function countWrappedLines(
  text: string,
  maxWidth: number,
  measureWidth: (s: string) => number,
  isDropCap = false,
  fontSize = 17
): number {
  if (!text) return 0;
  const words = text.split(/\s+/);
  const dropCapIndent = isDropCap ? fontSize * 2.1 : 0;
  let line = 1;
  let curWidth = 0;

  for (let i = 0; i < words.length; i++) {
    const word = words[i];
    const wWidth = measureWidth(i === 0 ? word : ` ${word}`);
    const avail = line <= 2 ? Math.max(120, maxWidth - dropCapIndent) : maxWidth;
    if (curWidth > 0 && curWidth + wWidth > avail) {
      line += 1;
      curWidth = measureWidth(word);
    } else {
      curWidth += wWidth;
    }
  }
  return line;
}

/**
 * Finds the best prefix of `text` that fits within `maxLines` cleanly at a sentence or word boundary.
 */
function splitTextToFit(
  text: string,
  maxWidth: number,
  maxLines: number,
  measureWidth: (s: string) => number,
  isDropCap = false,
  fontSize = 17
): { head: string; tail: string } {
  const words = text.split(/\s+/);
  if (words.length <= 4 || maxLines < 1) {
    return { head: '', tail: text };
  }

  const dropCapIndent = isDropCap ? fontSize * 2.1 : 0;
  let line = 1;
  let curWidth = 0;
  let fitWordCount = 0;

  for (let i = 0; i < words.length; i++) {
    const word = words[i];
    const wWidth = measureWidth(curWidth === 0 ? word : ` ${word}`);
    const avail = line <= 2 ? Math.max(120, maxWidth - dropCapIndent) : maxWidth;
    if (curWidth > 0 && curWidth + wWidth > avail) {
      line += 1;
      if (line > maxLines) break;
      curWidth = measureWidth(word);
    } else {
      curWidth += wWidth;
    }
    fitWordCount = i + 1;
  }

  if (fitWordCount <= 0) return { head: '', tail: text };
  if (fitWordCount >= words.length) return { head: text, tail: '' };

  // Prefer snapping slightly back to a clean sentence ending (. ! ?) if close (within last 35%)
  const minSentenceSnap = Math.max(6, Math.floor(fitWordCount * 0.6));
  let bestCut = fitWordCount;
  for (let i = fitWordCount - 1; i >= minSentenceSnap; i--) {
    if (/[.!?]["'”’)]*$/.test(words[i])) {
      bestCut = i + 1;
      break;
    }
  }

  // Avoid leaving a tiny orphan tail (1-3 words)
  if (words.length - bestCut <= 3 && fitWordCount === words.length - 1) {
    bestCut = Math.max(1, words.length - 4);
  }

  return {
    head: words.slice(0, bestCut).join(' ').trim(),
    tail: words.slice(bestCut).join(' ').trim(),
  };
}

/**
 * Full-page canvas-calibrated pagination engine.
 * Fills every page cleanly to the bottom margin and splits long paragraphs smoothly across pages
 * so no blank half-pages occur and no text is ever clipped.
 */
export function paginateBook(
  book: Book,
  options: {
    fontSize: number;
    lineHeight: number;
    fontFamily?: FontFamilyMode;
    pageWidthPx: number;
    pageHeightPx: number;
    isSpread?: boolean;
  }
): BookPage[] {
  const {
    fontSize,
    lineHeight,
    fontFamily = 'serif',
    pageWidthPx,
    pageHeightPx,
    isSpread = false,
  } = options;

  // Paginate slightly inside the visible text area rather than right to its
  // physical edge. This leaves room for font-rendering differences on Android,
  // safe-area insets and the page numeral, preventing a page from needing scroll.
  const horizontalPad = (isSpread ? 84 : 48) + 10;
  const verticalPad = (isSpread ? 72 : 68) + 36;
  const innerWidth = Math.max(220, pageWidthPx - horizontalPad);
  const innerHeight = Math.max(300, pageHeightPx - verticalPad);

  const measureBody = getTextMeasurer(fontSize, fontFamily);
  const measureHeading = getTextMeasurer(Math.round(fontSize * 1.48), 'serif');

  const linePx = fontSize * lineHeight;
  const paraGapPx = fontSize * 0.72;
  const plateHeightPx = Math.min(270, Math.max(180, Math.round(innerHeight * 0.42)));

  const allPages: BookPage[] = [];

  for (let chIdx = 0; chIdx < book.chapters.length; chIdx++) {
    const ch = book.chapters[chIdx];
    const chapterPages: BookPage[] = [];
    let currentBlocks: PageBlock[] = [];
    let usedHeight = 0;

    // Group illustrations by insertion point
    const platesByAnchor = new Map<number, Array<{ illustration: ChapterIllustration; fig: number }>>();
    ch.illustrations.forEach((ill, idx) => {
      const anchor = Math.max(0, Math.min(ill.afterParagraphIndex, ch.paragraphs.length));
      const existing = platesByAnchor.get(anchor) ?? [];
      existing.push({ illustration: ill, fig: idx + 1 });
      platesByAnchor.set(anchor, existing);
    });

    const flushPage = () => {
      if (currentBlocks.length === 0) return;
      chapterPages.push({
        globalIndex: allPages.length + chapterPages.length,
        chapterIndex: chIdx,
        chapterTitle: ch.title,
        pageInChapter: chapterPages.length,
        totalPagesInChapter: 0,
        blocks: currentBlocks,
      });
      currentBlocks = [];
      usedHeight = 0;
    };

    const pushPlate = (plate: { illustration: ChapterIllustration; fig: number }) => {
      const needed = plateHeightPx + 36;
      if (usedHeight > 0 && usedHeight + needed > innerHeight) {
        flushPage();
      }
      currentBlocks.push({
        kind: 'illustration',
        illustration: plate.illustration,
        figureNumber: plate.fig,
      });
      usedHeight += needed;
    };

    // Measure actual chapter heading height
    const headingLines = Math.max(1, countWrappedLines(ch.title, innerWidth, measureHeading, false, fontSize * 1.48));
    const headingHeight = 26 + headingLines * (fontSize * 1.48 * 1.18) + 28;
    currentBlocks.push({
      kind: 'heading',
      chapterIndex: chIdx,
      chapterNumber: `Chapter ${chIdx + 1}`,
      title: ch.title,
    });
    usedHeight += headingHeight;

    // Opener plates directly beneath chapter title
    const openerPlates = platesByAnchor.get(0);
    if (openerPlates) {
      for (const pl of openerPlates) {
        pushPlate(pl);
      }
    }

    for (let pIdx = 0; pIdx < ch.paragraphs.length; pIdx++) {
      let remaining = ch.paragraphs[pIdx].trim();
      let isFirstChunkOfPara = true;

      while (remaining.length > 0) {
        const isDropCap = pIdx === 0 && isFirstChunkOfPara && remaining.length > 40;
        const linesNeeded = countWrappedLines(remaining, innerWidth, measureBody, isDropCap, fontSize);
        const estHeight = linesNeeded * linePx + paraGapPx;
        const remainingPx = innerHeight - usedHeight;

        if (estHeight <= remainingPx + 6) {
          // Entire remaining paragraph fits cleanly on this page
          currentBlocks.push({
            kind: 'paragraph',
            text: remaining,
            paragraphIndex: pIdx,
            isDropCap,
          });
          usedHeight += estHeight;
          remaining = '';
          break;
        }

        // How many full lines can still fit cleanly on this page?
        const maxLinesHere = Math.floor((remainingPx - paraGapPx * 0.4) / linePx);

        if (maxLinesHere >= 2) {
          const { head, tail } = splitTextToFit(
            remaining,
            innerWidth,
            maxLinesHere,
            measureBody,
            isDropCap,
            fontSize
          );

          if (head.length > 0) {
            const headLines = countWrappedLines(head, innerWidth, measureBody, isDropCap, fontSize);
            currentBlocks.push({
              kind: 'paragraph',
              text: head,
              paragraphIndex: pIdx,
              isDropCap,
            });
            usedHeight += headLines * linePx + (tail ? 2 : paraGapPx);
            remaining = tail;
            isFirstChunkOfPara = false;
            if (remaining.length > 0) {
              flushPage();
            }
            continue;
          }
        }

        // Not enough room for even 2 lines -> start fresh page
        if (currentBlocks.length > 0) {
          flushPage();
        } else {
          // Edge case: very tall viewport constraint — force fit at least 1 chunk to prevent infinite loop
          const forcedLines = Math.max(3, Math.floor((innerHeight - paraGapPx) / linePx));
          const { head, tail } = splitTextToFit(
            remaining,
            innerWidth,
            forcedLines,
            measureBody,
            isDropCap,
            fontSize
          );
          const safeHead = head || remaining;
          currentBlocks.push({
            kind: 'paragraph',
            text: safeHead,
            paragraphIndex: pIdx,
            isDropCap,
          });
          remaining = head ? tail : '';
          isFirstChunkOfPara = false;
          flushPage();
        }
      }

      const afterPlates = platesByAnchor.get(pIdx + 1);
      if (afterPlates) {
        for (const pl of afterPlates) {
          pushPlate(pl);
        }
      }
    }

    flushPage();

    if (chapterPages.length === 0) {
      chapterPages.push({
        globalIndex: allPages.length,
        chapterIndex: chIdx,
        chapterTitle: ch.title,
        pageInChapter: 0,
        totalPagesInChapter: 1,
        blocks: [
          {
            kind: 'heading',
            chapterIndex: chIdx,
            chapterNumber: `Chapter ${chIdx + 1}`,
            title: ch.title,
          },
        ],
      });
    }

    const total = chapterPages.length;
    for (const p of chapterPages) {
      p.totalPagesInChapter = total;
      allPages.push(p);
    }
  }

  return allPages;
}

export function getBookProgressPercent(book: Book): number {
  if (book.chapters.length === 0) return 0;
  const chWeight = 1 / book.chapters.length;
  const chBase = book.currentChapterIndex * chWeight;
  const intra = book.currentPageInChapter > 0 ? Math.min(0.85, book.currentPageInChapter * 0.18) * chWeight : 0;
  return Math.min(100, Math.round((chBase + intra) * 100));
}

export function estimateReadingMinutes(wordCount: number): number {
  return Math.max(1, Math.round(wordCount / 225));
}
