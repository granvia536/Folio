import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowLeft, Volume2, VolumeX } from 'lucide-react';
import type { Book, TranslationSourceLanguage } from '../types';

interface BasicReaderViewProps {
  book: Book;
  chapterIndex: number;
  activeParagraphIndex: number | null;
  ttsActive: boolean;
  ttsLoading: boolean;
  error: string | null;
  onBack: () => void;
  onChapterChange: (index: number) => void;
  onToggleTts: (paragraphIndex: number) => void;
}

type TranslationState = { source: string; result: string } | null;

const SETTINGS_KEY = 'folio_reader_settings_v1';

function getTranslationSourceLanguage(): TranslationSourceLanguage {
  try {
    const saved = localStorage.getItem(SETTINGS_KEY);
    if (saved) {
      const parsed = JSON.parse(saved) as { translationSourceLanguage?: string };
      if (parsed.translationSourceLanguage === 'ca') return 'ca';
    }
  } catch {
    // Use Spanish as the default when no valid reader preference is stored.
  }
  return 'es';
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
  const [selectedText, setSelectedText] = useState('');
  const [translation, setTranslation] = useState<TranslationState>(null);
  const [translationLoading, setTranslationLoading] = useState(false);
  const [translationError, setTranslationError] = useState<string | null>(null);

  useEffect(() => {
    if (scrollerRef.current) scrollerRef.current.scrollTop = 0;
    setSelectedText('');
    setTranslation(null);
    setTranslationError(null);
  }, [book.id, chapterIndex]);

  useEffect(() => {
    const updateSelection = () => {
      const selection = window.getSelection();
      const text = selection?.toString().trim() ?? '';
      if (!selection || !text || selection.rangeCount === 0) {
        setSelectedText('');
        return;
      }
      const anchor = selection.anchorNode;
      const element = anchor instanceof Element ? anchor : anchor?.parentElement;
      if (!element?.closest('[data-selectable-text]')) {
        setSelectedText('');
        return;
      }
      setSelectedText(text.slice(0, 1000));
      setTranslation(null);
      setTranslationError(null);
    };
    document.addEventListener('selectionchange', updateSelection);
    return () => document.removeEventListener('selectionchange', updateSelection);
  }, []);

  const translateSelection = useCallback(async () => {
    if (!selectedText || translationLoading) return;
    const source = selectedText;
    setTranslationLoading(true);
    setTranslationError(null);
    setTranslation(null);
    try {
      const params = new URLSearchParams({
        q: source,
        langpair: `${getTranslationSourceLanguage()}|en`,
      });
      const response = await fetch(`https://api.mymemory.translated.net/get?${params.toString()}`);
      if (!response.ok) throw new Error(`Translation service returned ${response.status}`);
      const data = await response.json();
      const translated = data?.responseData?.translatedText;
      if (typeof translated !== 'string' || !translated.trim()) {
        throw new Error('No translation was returned. Please try again.');
      }
      setTranslation({ source, result: translated });
      setSelectedText('');
      window.getSelection()?.removeAllRanges();
    } catch (error) {
      setTranslationError(error instanceof Error ? error.message : 'Translation failed. Please try again.');
    } finally {
      setTranslationLoading(false);
    }
  }, [selectedText, translationLoading]);

  if (!chapter) return null;

  return (
    <div className="relative min-h-[100dvh] bg-[#080B10] text-[#E6E2D8]">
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
            onClick={() => {
              const main = scrollerRef.current;
              const paragraphs = main ? Array.from(main.querySelectorAll<HTMLElement>('[data-reader-paragraph]')) : [];
              const visible = paragraphs.find((paragraph) => {
                const rect = paragraph.getBoundingClientRect();
                return rect.bottom > 0 && rect.top < window.innerHeight;
              });
              const paragraphIndex = visible ? Number(visible.dataset.readerParagraph) : 0;
              onToggleTts(Number.isFinite(paragraphIndex) ? paragraphIndex : 0);
            }}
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

      <main ref={scrollerRef} className="mx-auto max-w-3xl px-5 pb-[max(7rem,env(safe-area-inset-bottom))] pt-6">
        <h1 className="mb-6 text-xl font-semibold leading-snug">{chapter.title}</h1>
        <div data-selectable-text="true" className="select-text">
          {chapter.paragraphs.map((paragraph, index) => (
            <p
              key={index}
              data-reader-paragraph={index}
              className={`mb-5 whitespace-pre-wrap text-[18px] leading-[1.65] ${activeParagraphIndex === index ? 'text-white' : 'text-[#D2D0CA]'}`}
            >
              {paragraph}
            </p>
          ))}
        </div>
      </main>

      {selectedText && !translation && (
        <div className="fixed bottom-[max(1rem,env(safe-area-inset-bottom))] left-4 right-4 z-[100] flex justify-center">
          <button
            type="button"
            onPointerDown={(event) => event.preventDefault()}
            onClick={() => void translateSelection()}
            disabled={translationLoading}
            className="inline-flex h-11 items-center justify-center rounded-full border border-white/20 bg-[#202733] px-6 text-sm font-medium text-white shadow-2xl disabled:opacity-70"
          >
            {translationLoading ? 'Translating…' : 'Translate to English'}
          </button>
        </div>
      )}

      {(translation || translationLoading || translationError) && (
        <section
          aria-live="polite"
          className="fixed bottom-[max(1rem,env(safe-area-inset-bottom))] left-4 right-4 z-[110] mx-auto max-w-xl rounded-xl border border-[#343B48] bg-[#171C25] p-4 text-[#E6E2D8] shadow-2xl"
        >
          <div className="mb-2 flex items-center justify-between gap-3">
            <span className="text-xs font-semibold tracking-wide uppercase text-[#A9B2C1]">English translation</span>
            <button
              type="button"
              onClick={() => { setTranslation(null); setTranslationError(null); }}
              aria-label="Close translation"
              className="px-2 py-1 text-lg leading-none text-[#A9B2C1]"
            >
              ×
            </button>
          </div>
          {translationLoading && <p className="text-sm">Translating selected text…</p>}
          {translationError && <p className="text-sm text-red-300">{translationError}</p>}
          {translation && (
            <>
              <p className="mb-2 text-xs text-[#A9B2C1]">{translation.source}</p>
              <p className="text-base leading-relaxed">{translation.result}</p>
            </>
          )}
        </section>
      )}
    </div>
  );
};
