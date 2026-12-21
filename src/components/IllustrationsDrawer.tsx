import React, { useState } from 'react';
import {
  Check,
  ExternalLink,
  ImagePlus,
  Loader2,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import type { Book, Chapter, ChapterIllustration, IllustrationSearchResult } from '../types';

interface IllustrationsDrawerProps {
  open: boolean;
  book: Book;
  chapterIndex: number;
  invertInDark: boolean;
  onClose: () => void;
  onUpdateChapterIllustrations: (
    bookId: string,
    chapterIndex: number,
    illustrations: ChapterIllustration[]
  ) => void;
}

export const IllustrationsDrawer: React.FC<IllustrationsDrawerProps> = ({
  open,
  book,
  chapterIndex,
  invertInDark,
  onClose,
  onUpdateChapterIllustrations,
}) => {
  const chapter: Chapter | undefined = book.chapters[chapterIndex];
  const [customQuery, setCustomQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [batchStatus, setBatchStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [results, setResults] = useState<IllustrationSearchResult | null>(null);

  if (!open || !chapter) return null;

  const existingIds = new Set(chapter.illustrations.map((i) => i.id));

  const runSearch = async (queryOverride?: string) => {
    setSearching(true);
    setError(null);
    try {
      const res = await fetch('/api/illustrations/search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          bookTitle: book.title,
          author: book.author,
          chapterTitle: chapter.title,
          chapterExcerpt: chapter.paragraphs.slice(0, 3).join(' ').slice(0, 900),
          customQuery: queryOverride ?? (customQuery.trim() || undefined),
          limit: 6,
        }),
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(body.error || 'Could not search archives right now.');
      }
      const data = (await res.json()) as IllustrationSearchResult;
      setResults(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reach drawing search service.');
    } finally {
      setSearching(false);
    }
  };

  const addCandidate = (cand: IllustrationSearchResult['candidates'][number]) => {
    if (existingIds.has(cand.id)) return;
    // Encourage 1–2 drawings per chapter; anchor 0 = opener, anchor 2 = mid-chapter
    const slotAnchor =
      chapter.illustrations.length === 0
        ? 0
        : Math.min(2, Math.max(1, Math.floor(chapter.paragraphs.length / 2)));

    const newPlate: ChapterIllustration = {
      id: cand.id,
      title: cand.title,
      artist: cand.artist,
      sourceName: cand.sourceName,
      url: cand.proxiedUrl,
      sourceUrl: cand.sourceUrl,
      license: cand.license,
      caption: cand.caption,
      afterParagraphIndex: slotAnchor,
    };
    const next = [...chapter.illustrations.slice(0, 1), newPlate];
    if (chapter.illustrations.length < 2) {
      onUpdateChapterIllustrations(book.id, chapterIndex, [...chapter.illustrations, newPlate]);
    } else {
      onUpdateChapterIllustrations(book.id, chapterIndex, next);
    }
  };

  const removePlate = (id: string) => {
    onUpdateChapterIllustrations(
      book.id,
      chapterIndex,
      chapter.illustrations.filter((i) => i.id !== id)
    );
  };

  const togglePlacement = (id: string) => {
    const mid = Math.min(2, Math.max(1, Math.floor(chapter.paragraphs.length / 2)));
    const next = chapter.illustrations.map((i) =>
      i.id === id ? { ...i, afterParagraphIndex: i.afterParagraphIndex === 0 ? mid : 0 } : i
    );
    onUpdateChapterIllustrations(book.id, chapterIndex, next);
  };

  const illustrateAllChapters = async () => {
    setBatchStatus('Starting chapter illustration search…');
    setError(null);
    let updatedCount = 0;

    for (let idx = 0; idx < book.chapters.length; idx++) {
      const ch = book.chapters[idx];
      if (ch.illustrations.length > 0) continue;
      setBatchStatus(`Searching drawings for Chapter ${idx + 1} of ${book.chapters.length}…`);
      try {
        const res = await fetch('/api/illustrations/search', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            bookTitle: book.title,
            author: book.author,
            chapterTitle: ch.title,
            chapterExcerpt: ch.paragraphs.slice(0, 3).join(' ').slice(0, 900),
            limit: 4,
          }),
        });
        if (!res.ok) continue;
        const data = (await res.json()) as IllustrationSearchResult;
        const picks = data.candidates.slice(0, 2);
        if (picks.length > 0) {
          const mid = Math.min(2, Math.max(1, Math.floor(ch.paragraphs.length / 2)));
          const plates: ChapterIllustration[] = picks.map((cand, pIdx) => ({
            id: cand.id,
            title: cand.title,
            artist: cand.artist,
            sourceName: cand.sourceName,
            url: cand.proxiedUrl,
            sourceUrl: cand.sourceUrl,
            license: cand.license,
            caption: cand.caption,
            afterParagraphIndex: pIdx === 0 ? 0 : mid,
          }));
          onUpdateChapterIllustrations(book.id, idx, plates);
          updatedCount += 1;
        }
      } catch {
        // continue to remaining chapters
      }
    }

    setBatchStatus(
      updatedCount > 0
        ? `Added archival drawings to ${updatedCount} chapter${updatedCount > 1 ? 's' : ''}.`
        : 'All chapters already have drawings or no new matches were found.'
    );
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-stretch sm:justify-end bg-black/45 backdrop-blur-[1px]"
      onClick={onClose}
    >
      <aside
        className="w-full sm:w-[440px] max-h-[88vh] sm:max-h-full flex flex-col rounded-t-2xl sm:rounded-none border-t sm:border-t-0 sm:border-l border-[#E2DDD2] dark:border-[#2A2F38] bg-[#FBF9F4] dark:bg-[#181B21] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sm:hidden flex justify-center pt-2.5">
          <div className="h-1 w-10 rounded-full bg-[#CFC8BB] dark:bg-[#3A404D]" />
        </div>

        {/* Header */}
        <div className="flex items-start justify-between gap-4 px-5 py-4 border-b border-[#E2DDD2] dark:border-[#262B34]">
          <div className="min-w-0">
            <h3 className="font-editorial text-lg font-semibold text-[#1C1917] dark:text-[#F0EDE4]">
              Chapter Drawings
            </h3>
            <p className="truncate text-xs text-[#666057] dark:text-[#9BA0A8] mt-0.5">
              Chapter {chapterIndex + 1} · {chapter.title}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close illustrations panel"
            className="flex h-10 w-10 items-center justify-center rounded-md text-[#666057] dark:text-[#9BA0A8] hover:bg-black/5 dark:hover:bg-white/5 shrink-0"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Scrollable body */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-5 pb-safe">
          {/* Current chapter plates */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <p className="text-xs font-medium text-[#666057] dark:text-[#9BA0A8]">
                Placed in this chapter ({chapter.illustrations.length} of 2)
              </p>
              <button
                type="button"
                onClick={illustrateAllChapters}
                disabled={Boolean(batchStatus?.startsWith('Searching')) || searching}
                className="text-xs font-medium text-[#1E3A5F] dark:text-[#8FB4D9] hover:underline disabled:opacity-50 whitespace-nowrap"
              >
                Illustrate all chapters
              </button>
            </div>

            {batchStatus && (
              <p className="mb-3 rounded-md bg-[#1E3A5F]/[0.07] dark:bg-[#8FB4D9]/[0.12] px-3 py-2 text-xs text-[#1E3A5F] dark:text-[#8FB4D9]">
                {batchStatus}
              </p>
            )}

            {chapter.illustrations.length === 0 ? (
              <p className="rounded-lg border border-dashed border-[#D6CEBE] dark:border-[#2E3440] px-4 py-4 text-xs text-[#666057] dark:text-[#9BA0A8]">
                No drawings added yet. Search public museum & archival prints below to insert one or two plates right into this chapter.
              </p>
            ) : (
              <div className="space-y-2.5">
                {chapter.illustrations.map((plate, i) => (
                  <div
                    key={plate.id}
                    className="flex items-center gap-3 rounded-lg border border-[#E2DDD2] dark:border-[#2A2F38] bg-[#F5F1E8] dark:bg-[#14171D] p-2.5"
                  >
                    <img
                      src={plate.url}
                      alt={plate.title}
                      referrerPolicy="no-referrer"
                      className={`h-14 w-16 rounded-sm object-cover shrink-0 bg-white/50 ${
                        invertInDark && plate.sourceName !== 'Art Institute of Chicago'
                          ? 'plate-invert-dark'
                          : 'plate-dim-dark'
                      }`}
                    />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-medium text-[#1C1917] dark:text-[#E6E2D8]">
                        Fig. {i + 1} · {plate.title}
                      </p>
                      <button
                        type="button"
                        onClick={() => togglePlacement(plate.id)}
                        className="mt-1 text-[11px] text-[#1E3A5F] dark:text-[#8FB4D9] hover:underline"
                      >
                        {plate.afterParagraphIndex === 0 ? 'Opening plate' : 'Mid-chapter plate'} · Move
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={() => removePlate(plate.id)}
                      aria-label={`Remove ${plate.title}`}
                      className="flex h-9 w-9 items-center justify-center rounded-md text-[#666057] dark:text-[#9BA0A8] hover:text-red-600 dark:hover:text-red-400 hover:bg-black/5 dark:hover:bg-white/5 shrink-0"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Search bar */}
          <div className="border-t border-[#E2DDD2] dark:border-[#262B34] pt-4">
            <p className="text-xs font-medium text-[#666057] dark:text-[#9BA0A8] mb-2">
              Search public-domain drawings on the web
            </p>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void runSearch();
              }}
              className="flex gap-2"
            >
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#666057] dark:text-[#9BA0A8]" />
                <input
                  type="text"
                  value={customQuery}
                  onChange={(e) => setCustomQuery(e.target.value)}
                  placeholder="Optional topic (e.g. steamship, compass)"
                  className="h-11 w-full rounded-lg border border-[#DCD6C9] dark:border-[#2E3440] bg-white dark:bg-[#14171D] pl-9 pr-3 text-sm text-[#1C1917] dark:text-[#E6E2D8] placeholder:text-[#8E877C] outline-none focus:border-[#1E3A5F] dark:focus:border-[#8FB4D9]"
                />
              </div>
              <button
                type="submit"
                disabled={searching}
                className="inline-flex h-11 items-center gap-2 rounded-lg bg-[#1E3A5F] dark:bg-[#8FB4D9] px-4 text-sm font-medium text-white dark:text-[#0E1014] hover:opacity-92 disabled:opacity-60 whitespace-nowrap shrink-0"
              >
                {searching ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Search'}
              </button>
            </form>
            <p className="mt-2 text-[11px] text-[#666057] dark:text-[#9BA0A8]">
              Leave blank to match drawings automatically to this chapter’s opening scenes using Wikimedia Commons and the Art Institute of Chicago.
            </p>
          </div>

          {error && (
            <div className="rounded-lg border border-red-200 dark:border-red-900/50 bg-red-50 dark:bg-red-950/30 px-3.5 py-2.5 text-xs text-red-800 dark:text-red-300">
              {error}
            </div>
          )}

          {/* Candidate grid */}
          {results && (
            <div className="space-y-4">
              {results.queries.length > 0 && (
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-[#666057] dark:text-[#9BA0A8]">
                  <span>Searched:</span>
                  {results.queries.map((q) => (
                    <button
                      key={q}
                      type="button"
                      onClick={() => {
                        setCustomQuery(q);
                        void runSearch(q);
                      }}
                      className="text-[#1E3A5F] dark:text-[#8FB4D9] hover:underline"
                    >
                      {q}
                    </button>
                  ))}
                </div>
              )}

              {results.note && (
                <p className="text-[11px] text-[#666057] dark:text-[#9BA0A8] italic">{results.note}</p>
              )}

              {results.candidates.length === 0 ? (
                <p className="py-6 text-center text-xs text-[#666057] dark:text-[#9BA0A8]">
                  No suitable drawings found for that query. Try a simpler noun like “ocean ship”, “forest wolf”, or “pocket watch”.
                </p>
              ) : (
                <div className="grid grid-cols-2 gap-3">
                  {results.candidates.map((cand) => {
                    const added = existingIds.has(cand.id);
                    return (
                      <div
                        key={cand.id}
                        className="flex flex-col overflow-hidden rounded-lg border border-[#E2DDD2] dark:border-[#2A2F38] bg-[#F6F3EC] dark:bg-[#14171D]"
                      >
                        <div className="aspect-[4/3] w-full overflow-hidden bg-[#ECE7DC] dark:bg-[#0E1014]">
                          <img
                            src={cand.proxiedUrl}
                            alt={cand.title}
                            referrerPolicy="no-referrer"
                            loading="lazy"
                            className={`h-full w-full object-cover ${
                              invertInDark && cand.sourceName === 'Wikimedia Commons'
                                ? 'plate-invert-dark'
                                : 'plate-dim-dark'
                            }`}
                          />
                        </div>
                        <div className="flex flex-1 flex-col justify-between p-2.5 gap-2">
                          <div>
                            <p className="line-clamp-2 text-xs font-medium leading-snug text-[#1C1917] dark:text-[#E6E2D8]">
                              {cand.title}
                            </p>
                            <p className="mt-0.5 truncate text-[10px] text-[#666057] dark:text-[#9BA0A8]">
                              {cand.sourceName}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => (added ? removePlate(cand.id) : addCandidate(cand))}
                            className={`inline-flex h-8 w-full items-center justify-center gap-1.5 rounded-md text-xs font-medium transition-colors ${
                              added
                                ? 'bg-[#1E3A5F]/10 dark:bg-[#8FB4D9]/15 text-[#1E3A5F] dark:text-[#8FB4D9]'
                                : 'bg-[#1C1917] dark:bg-[#E6E2D8] text-[#FBF9F4] dark:text-[#111419] hover:opacity-90'
                            }`}
                          >
                            {added ? (
                              <>
                                <Check className="h-3.5 w-3.5" /> Added
                              </>
                            ) : (
                              <>
                                <ImagePlus className="h-3.5 w-3.5" /> Add plate
                              </>
                            )}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Grounded web citations */}
              {results.citations.length > 0 && (
                <div className="border-t border-[#E2DDD2] dark:border-[#262B34] pt-3">
                  <p className="text-[11px] font-medium text-[#666057] dark:text-[#9BA0A8] mb-1.5">
                    Web references
                  </p>
                  <ul className="space-y-1">
                    {results.citations.map((c) => (
                      <li key={c.url}>
                        <a
                          href={c.url}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex max-w-full items-center gap-1 text-[11px] text-[#1E3A5F] dark:text-[#8FB4D9] hover:underline"
                        >
                          <span className="truncate">{c.title || c.url}</span>
                          <ExternalLink className="h-2.5 w-2.5 shrink-0" />
                        </a>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
        </div>
      </aside>
    </div>
  );
};
