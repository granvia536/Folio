import type { Book, BookPage, ChapterIllustration, PageBlock } from '../types';

/**
 * Estimates vertical weight units for balanced pagination inside the folding book leaves.
 * Dynamically adapts to user font size, line height, and single vs spread viewport dimensions.
 */
export function paginateBook(
  book: Book,
  options: {
    fontSize: number;
    lineHeight: number;
    pageWidthPx: number;
    pageHeightPx: number;
  }
): BookPage[] {
  const { fontSize, lineHeight, pageWidthPx, pageHeightPx } = options;

  // Inner text area excluding generous book margins and running header/footer
  const innerWidth = Math.max(220, pageWidthPx - 56);
  const innerHeight = Math.max(300, pageHeightPx - 108);

  const avgCharWidth = fontSize * 0.49;
  const charsPerLine = Math.max(28, Math.floor(innerWidth / avgCharWidth));
  const linePx = fontSize * lineHeight;
  const paraGapPx = fontSize * 0.92;
  const plateHeightPx = Math.min(265, Math.max(175, Math.round(innerHeight * 0.44)));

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
      const needed = plateHeightPx + 18;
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

    // Chapter heading
    const headingHeight = 96;
    currentBlocks.push({
      kind: 'heading',
      chapterIndex: chIdx,
      chapterNumber: `Chapter ${chIdx + 1}`,
      title: ch.title,
    });
    usedHeight += headingHeight;

    // Plates placed at anchor 0 appear right under the chapter title
    const openerPlates = platesByAnchor.get(0);
    if (openerPlates) {
      for (const pl of openerPlates) {
        pushPlate(pl);
      }
    }

    for (let pIdx = 0; pIdx < ch.paragraphs.length; pIdx++) {
      const text = ch.paragraphs[pIdx];
      const estLines = Math.max(1, Math.ceil(text.length / charsPerLine));
      const estHeight = estLines * linePx + paraGapPx;

      // If adding this paragraph overflows page and we already have content, push to next page
      if (usedHeight > 0 && usedHeight + estHeight > innerHeight && currentBlocks.length > 0) {
        // Only split if the current block isn't solely a lone heading
        const onlyHeading = currentBlocks.length === 1 && currentBlocks[0].kind === 'heading';
        if (!onlyHeading || estHeight < innerHeight * 0.65) {
          if (!onlyHeading) {
            flushPage();
          }
        }
      }

      currentBlocks.push({
        kind: 'paragraph',
        text,
        paragraphIndex: pIdx,
        isDropCap: pIdx === 0 && text.length > 40,
      });
      usedHeight += estHeight;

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
