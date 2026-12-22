import React, { useRef, useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  HardDrive,
  ImagePlus,
  Loader2,
  Minus,
  Moon,
  Pause,
  Play,
  Plus,
  SkipBack,
  SkipForward,
  Square,
  Sun,
  Volume2,
  X,
} from 'lucide-react';
import type { Book, ReadingSettings, TTSEngine } from '../types';
import { STUDIO_VOICES } from '../hooks/useTTS';

interface ReaderSettingsSheetProps {
  open: boolean;
  book: Book;
  currentChapterIndex: number;
  currentPageIndex: number;
  totalPages: number;
  settings: ReadingSettings;
  ttsStatus: 'idle' | 'loading' | 'playing' | 'paused';
  ttsLabel: string;
  deviceVoices: SpeechSynthesisVoice[];
  ttsError: string | null;
  onClearTtsError: () => void;
  onTogglePlay: () => void;
  onStopTts: () => void;
  onSkipPrev: () => void;
  onSkipNext: () => void;
  onClose: () => void;
  onUpdateSettings: (patch: Partial<ReadingSettings>) => void;
  onSelectChapter: (chapterIndex: number) => void;
  onScrubPage: (globalPageIndex: number) => void;
  onOpenIllustrations: () => void;
  onGoLibrary: () => void;
  onGoScanner: () => void;
}

const RATES = [0.85, 1.0, 1.15, 1.35, 1.6];

export const ReaderSettingsSheet: React.FC<ReaderSettingsSheetProps> = ({
  open,
  book,
  currentChapterIndex,
  currentPageIndex,
  totalPages,
  settings,
  ttsStatus,
  ttsLabel,
  deviceVoices,
  ttsError,
  onClearTtsError,
  onTogglePlay,
  onStopTts,
  onSkipPrev,
  onSkipNext,
  onClose,
  onUpdateSettings,
  onSelectChapter,
  onScrubPage,
  onOpenIllustrations,
  onGoLibrary,
  onGoScanner,
}) => {
  const [tab, setTab] = useState<'controls' | 'chapters'>('controls');
  const dragYRef = useRef<number | null>(null);

  if (!open) return null;

  const cycleRate = () => {
    const idx = RATES.findIndex((r) => Math.abs(r - settings.ttsRate) < 0.05);
    const next = RATES[(idx + 1) % RATES.length];
    onUpdateSettings({ ttsRate: next });
  };

  const setEngine = (engine: TTSEngine) => {
    if (engine === settings.ttsEngine) return;
    onStopTts();
    const defaultVoice =
      engine === 'studio'
        ? 'Kore'
        : deviceVoices[0]?.voiceURI || deviceVoices[0]?.name || '';
    onUpdateSettings({ ttsEngine: engine, ttsVoice: defaultVoice });
  };

  const pct = totalPages > 1 ? Math.round(((currentPageIndex + 1) / totalPages) * 100) : 100;
  const activeChapter = book.chapters[currentChapterIndex];

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <aside
        className="w-full max-w-2xl max-h-[86dvh] flex flex-col rounded-t-3xl border-t border-[#E2DDD2] dark:border-white/10 bg-[#FBF9F4]/98 dark:bg-[#161920]/98 text-[#1C1917] dark:text-[#E6E2D8] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Drag-down handle */}
        <div
          onPointerDown={(e) => {
            dragYRef.current = e.clientY;
          }}
          onPointerMove={(e) => {
            if (dragYRef.current !== null && e.clientY - dragYRef.current > 64) {
              dragYRef.current = null;
              onClose();
            }
          }}
          onPointerUp={() => {
            dragYRef.current = null;
          }}
          className="flex flex-col items-center pt-3 pb-2 cursor-grab touch-none"
        >
          <div className="h-1 w-11 rounded-full bg-[#CFC8BB] dark:bg-white/25" />
        </div>

        {/* Sheet Header: Book title & close */}
        <div className="flex items-center justify-between gap-3 px-5 pb-3 border-b border-[#E8E3D8] dark:border-white/8">
          <div className="min-w-0">
            <h3 className="font-ui text-sm font-semibold truncate">{book.title}</h3>
            <p className="font-ui text-xs text-[#666057] dark:text-[#9BA0A8] truncate tabular-nums">
              {activeChapter ? `Ch. ${currentChapterIndex + 1} · ${activeChapter.title}` : book.author}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close reader controls"
            className="flex h-10 w-10 items-center justify-center rounded-full text-[#666057] dark:text-[#9BA0A8] hover:bg-black/5 dark:hover:bg-white/8 shrink-0"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Quick Actions Bar */}
        <div className="grid grid-cols-4 gap-2 px-5 pt-4 pb-2">
          <button
            type="button"
            onClick={() => {
              onClose();
              onGoLibrary();
            }}
            className="flex flex-col items-center justify-center gap-1.5 rounded-xl bg-[#F0ECE2] dark:bg-white/[0.06] py-2.5 text-[11px] font-medium hover:bg-[#E7E2D6] dark:hover:bg-white/[0.1]"
          >
            <ArrowLeft className="h-4 w-4" />
            Covers
          </button>
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenIllustrations();
            }}
            className="flex flex-col items-center justify-center gap-1.5 rounded-xl bg-[#F0ECE2] dark:bg-white/[0.06] py-2.5 text-[11px] font-medium hover:bg-[#E7E2D6] dark:hover:bg-white/[0.1]"
          >
            <ImagePlus className="h-4 w-4" />
            Drawings
          </button>
          <button
            type="button"
            onClick={() =>
              onUpdateSettings({ theme: settings.theme === 'dark' ? 'normal' : 'dark' })
            }
            className="flex flex-col items-center justify-center gap-1.5 rounded-xl bg-[#F0ECE2] dark:bg-white/[0.06] py-2.5 text-[11px] font-medium hover:bg-[#E7E2D6] dark:hover:bg-white/[0.1]"
          >
            {settings.theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            {settings.theme === 'dark' ? 'Normal' : 'Dark'}
          </button>
          <button
            type="button"
            onClick={() => {
              onClose();
              onGoScanner();
            }}
            className="flex flex-col items-center justify-center gap-1.5 rounded-xl bg-[#F0ECE2] dark:bg-white/[0.06] py-2.5 text-[11px] font-medium hover:bg-[#E7E2D6] dark:hover:bg-white/[0.1]"
          >
            <HardDrive className="h-4 w-4" />
            SD Card
          </button>
        </div>

        {/* Page scrubber */}
        {totalPages > 1 && (
          <div className="px-5 py-3">
            <div className="flex items-center justify-between text-[11px] text-[#666057] dark:text-[#9BA0A8] mb-1.5 font-numeric tabular-nums">
              <span>
                Page {currentPageIndex + 1} of {totalPages}
              </span>
              <span>{pct}%</span>
            </div>
            <input
              type="range"
              min={0}
              max={totalPages - 1}
              value={Math.min(currentPageIndex, totalPages - 1)}
              onChange={(e) => onScrubPage(Number(e.target.value))}
              aria-label="Jump to page"
              className="w-full accent-[#1E3A5F] dark:accent-[#8FB4D9] h-2 cursor-pointer"
            />
          </div>
        )}

        {/* Audio Narration Module */}
        <div className="mx-5 my-2 rounded-2xl border border-[#E2DDD2] dark:border-white/10 bg-[#F4F0E6] dark:bg-white/[0.04] p-3.5">
          {ttsError && (
            <div className="mb-2.5 flex items-center justify-between gap-2 rounded-lg bg-[#FEF3C7]/80 dark:bg-[#78350F]/40 px-3 py-1.5 text-[11px] text-[#78350F] dark:text-[#FDE68A]">
              <span className="truncate">{ttsError}</span>
              <button type="button" onClick={onClearTtsError} aria-label="Dismiss error">
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <Volume2 className="h-4 w-4 text-[#1E3A5F] dark:text-[#8FB4D9] shrink-0" />
              <div className="min-w-0">
                <p className="text-xs font-medium truncate">Read aloud</p>
                <p className="text-[11px] text-[#666057] dark:text-[#9BA0A8] truncate">
                  {ttsStatus === 'loading' ? 'Generating Studio voice…' : ttsLabel}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={onSkipPrev}
                aria-label="Previous paragraph"
                className="flex h-9 w-9 items-center justify-center rounded-full hover:bg-black/5 dark:hover:bg-white/10"
              >
                <SkipBack className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={onTogglePlay}
                aria-label={ttsStatus === 'playing' ? 'Pause narration' : 'Play narration'}
                className="flex h-10 w-10 items-center justify-center rounded-full bg-[#1E3A5F] dark:bg-[#8FB4D9] text-white dark:text-[#0E1014]"
              >
                {ttsStatus === 'loading' ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : ttsStatus === 'playing' ? (
                  <Pause className="h-4 w-4 fill-current" />
                ) : (
                  <Play className="h-4 w-4 fill-current ml-0.5" />
                )}
              </button>
              <button
                type="button"
                onClick={onSkipNext}
                aria-label="Next paragraph"
                className="flex h-9 w-9 items-center justify-center rounded-full hover:bg-black/5 dark:hover:bg-white/10"
              >
                <SkipForward className="h-4 w-4" />
              </button>
              {ttsStatus !== 'idle' && (
                <button
                  type="button"
                  onClick={onStopTts}
                  aria-label="Stop narration"
                  className="flex h-9 w-9 items-center justify-center rounded-full hover:bg-black/5 dark:hover:bg-white/10"
                >
                  <Square className="h-3.5 w-3.5 fill-current" />
                </button>
              )}
              <button
                type="button"
                onClick={cycleRate}
                className="h-9 min-w-[44px] rounded-md px-1.5 font-numeric text-xs font-medium hover:bg-black/5 dark:hover:bg-white/10"
              >
                {settings.ttsRate.toFixed(2).replace(/\.00$/, '').replace(/(\.\d)0$/, '$1')}×
              </button>
            </div>
          </div>

          <div className="mt-3 flex flex-wrap items-center gap-2 pt-2.5 border-t border-[#E4DFD4] dark:border-white/8">
            <div className="flex items-center gap-1 rounded-md bg-[#E7E2D6] dark:bg-white/[0.08] p-0.5">
              <button
                type="button"
                onClick={() => setEngine('device')}
                className={`px-2.5 py-1 text-[11px] font-medium rounded-sm ${
                  settings.ttsEngine === 'device'
                    ? 'bg-white dark:bg-[#2C313E] text-[#1C1917] dark:text-white shadow-xs'
                    : 'text-[#666057] dark:text-[#9BA0A8]'
                }`}
              >
                Device
              </button>
              <button
                type="button"
                onClick={() => setEngine('studio')}
                className={`px-2.5 py-1 text-[11px] font-medium rounded-sm ${
                  settings.ttsEngine === 'studio'
                    ? 'bg-white dark:bg-[#2C313E] text-[#1C1917] dark:text-white shadow-xs'
                    : 'text-[#666057] dark:text-[#9BA0A8]'
                }`}
              >
                Studio
              </button>
            </div>

            <select
              value={settings.ttsVoice}
              onChange={(e) => {
                onStopTts();
                onUpdateSettings({ ttsVoice: e.target.value });
              }}
              aria-label="Narration voice"
              className="h-8 flex-1 min-w-[140px] rounded-md border border-[#DCD6C9] dark:border-white/12 bg-white dark:bg-[#12151B] px-2 text-[11px] outline-none"
            >
              {settings.ttsEngine === 'studio'
                ? STUDIO_VOICES.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.label}
                    </option>
                  ))
                : deviceVoices.length > 0
                ? deviceVoices.map((v) => (
                    <option key={v.voiceURI} value={v.voiceURI}>
                      {v.name} ({v.lang})
                    </option>
                  ))
                : (
                    <option value="">System default voice</option>
                  )}
            </select>

            <label className="inline-flex items-center gap-1.5 text-[11px] text-[#666057] dark:text-[#9BA0A8] cursor-pointer whitespace-nowrap">
              <input
                type="checkbox"
                checked={settings.autoTurnPage}
                onChange={(e) => onUpdateSettings({ autoTurnPage: e.target.checked })}
                className="h-3.5 w-3.5 rounded accent-[#1E3A5F] dark:accent-[#8FB4D9]"
              />
              Auto-turn
            </label>
          </div>
        </div>

        {/* Display / Chapters Tabs */}
        <div className="px-5 pt-2">
          <div className="flex items-center gap-1 rounded-lg bg-[#ECE7DC] dark:bg-white/[0.07] p-1">
            <button
              type="button"
              onClick={() => setTab('controls')}
              className={`flex-1 py-1.5 text-xs font-medium rounded-md transition-colors ${
                tab === 'controls'
                  ? 'bg-white dark:bg-[#2C313E] text-[#1C1917] dark:text-white shadow-xs'
                  : 'text-[#666057] dark:text-[#9BA0A8]'
              }`}
            >
              Display & Layout
            </button>
            <button
              type="button"
              onClick={() => setTab('chapters')}
              className={`flex-1 py-1.5 text-xs font-medium rounded-md transition-colors ${
                tab === 'chapters'
                  ? 'bg-white dark:bg-[#2C313E] text-[#1C1917] dark:text-white shadow-xs'
                  : 'text-[#666057] dark:text-[#9BA0A8]'
              }`}
            >
              Chapters ({book.chapters.length})
            </button>
          </div>
        </div>

        {/* Scrollable tab content */}
        <div className="flex-1 overflow-y-auto px-5 py-4 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
          {tab === 'controls' ? (
            <div className="space-y-4">
              {/* Typeface + Text Size row */}
              <div className="grid grid-cols-2 gap-3">
                <div className="flex items-center gap-1 rounded-lg border border-[#E2DDD2] dark:border-white/10 p-1">
                  <button
                    type="button"
                    onClick={() => onUpdateSettings({ fontFamily: 'serif' })}
                    className={`flex-1 h-9 rounded-md font-editorial text-xs ${
                      settings.fontFamily === 'serif'
                        ? 'bg-[#1E3A5F] dark:bg-[#8FB4D9] text-white dark:text-[#0E1014]'
                        : 'text-[#666057] dark:text-[#9BA0A8]'
                    }`}
                  >
                    Serif
                  </button>
                  <button
                    type="button"
                    onClick={() => onUpdateSettings({ fontFamily: 'sans' })}
                    className={`flex-1 h-9 rounded-md font-ui text-xs ${
                      settings.fontFamily === 'sans'
                        ? 'bg-[#1E3A5F] dark:bg-[#8FB4D9] text-white dark:text-[#0E1014]'
                        : 'text-[#666057] dark:text-[#9BA0A8]'
                    }`}
                  >
                    Sans
                  </button>
                </div>

                <div className="flex items-center justify-between rounded-lg border border-[#E2DDD2] dark:border-white/10 px-1.5">
                  <button
                    type="button"
                    onClick={() => onUpdateSettings({ fontSize: Math.max(14, settings.fontSize - 1) })}
                    aria-label="Decrease text size"
                    className="flex h-9 w-9 items-center justify-center rounded-md hover:bg-black/5 dark:hover:bg-white/10"
                  >
                    <Minus className="h-4 w-4" />
                  </button>
                  <span className="font-numeric text-xs">{settings.fontSize}px</span>
                  <button
                    type="button"
                    onClick={() => onUpdateSettings({ fontSize: Math.min(24, settings.fontSize + 1) })}
                    aria-label="Increase text size"
                    className="flex h-9 w-9 items-center justify-center rounded-md hover:bg-black/5 dark:hover:bg-white/10"
                  >
                    <Plus className="h-4 w-4" />
                  </button>
                </div>
              </div>

              {/* Line spacing & Folding mode */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="grid grid-cols-3 gap-1.5">
                  {[
                    { label: 'Tight', val: 1.52 },
                    { label: 'Book', val: 1.7 },
                    { label: 'Airy', val: 1.88 },
                  ].map((opt) => (
                    <button
                      key={opt.label}
                      type="button"
                      onClick={() => onUpdateSettings({ lineHeight: opt.val })}
                      className={`h-9 rounded-lg border text-xs font-medium ${
                        Math.abs(settings.lineHeight - opt.val) < 0.05
                          ? 'border-[#1E3A5F] dark:border-[#8FB4D9] bg-[#1E3A5F]/[0.08] dark:bg-[#8FB4D9]/[0.14]'
                          : 'border-[#E2DDD2] dark:border-white/10 text-[#666057] dark:text-[#9BA0A8]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>

                <div className="grid grid-cols-3 gap-1.5">
                  {[
                    { id: 'auto' as const, label: 'Auto' },
                    { id: 'single' as const, label: 'Single' },
                    { id: 'spread' as const, label: 'Duo' },
                  ].map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => onUpdateSettings({ spreadMode: opt.id })}
                      className={`h-9 rounded-lg border text-xs font-medium ${
                        settings.spreadMode === opt.id
                          ? 'border-[#1E3A5F] dark:border-[#8FB4D9] bg-[#1E3A5F]/[0.08] dark:bg-[#8FB4D9]/[0.14]'
                          : 'border-[#E2DDD2] dark:border-white/10 text-[#666057] dark:text-[#9BA0A8]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Selected-text translation language */}
              <div className="flex items-center justify-between gap-4 pt-3 border-t border-[#E8E3D8] dark:border-white/8">
                <div className="min-w-0">
                  <p className="text-xs font-medium text-[#1C1917] dark:text-[#E6E2D8]">
                    Translate selected text from
                  </p>
                  <p className="mt-0.5 text-[11px] text-[#777066] dark:text-[#9BA0A8]">
                    English is the translation language
                  </p>
                </div>
                <select
                  aria-label="Source language for translation"
                  value={settings.translationSourceLanguage}
                  onChange={(e) => onUpdateSettings({ translationSourceLanguage: e.target.value as 'es' | 'ca' })}
                  className="h-9 max-w-[145px] rounded-lg border border-[#E2DDD2] dark:border-white/10 bg-transparent px-2 text-xs text-[#1C1917] dark:text-[#E6E2D8]"
                >
                  <option value="es">Spanish</option>
                  <option value="ca">Catalan</option>
                </select>
              </div>

              {/* Invert ink drawings toggle */}
              <label className="flex items-center justify-between gap-4 pt-2 border-t border-[#E8E3D8] dark:border-white/8 cursor-pointer">
                <span className="text-xs text-[#666057] dark:text-[#9BA0A8]">
                  Invert black-and-white ink drawings in dark mode
                </span>
                <input
                  type="checkbox"
                  checked={settings.invertPlatesInDark}
                  onChange={(e) => onUpdateSettings({ invertPlatesInDark: e.target.checked })}
                  className="h-4 w-4 rounded accent-[#1E3A5F] dark:accent-[#8FB4D9] shrink-0"
                />
              </label>
            </div>
          ) : (
            <div className="divide-y divide-[#ECE7DC] dark:divide-white/8">
              {book.chapters.map((ch, idx) => {
                const active = idx === currentChapterIndex;
                return (
                  <button
                    key={ch.id}
                    type="button"
                    onClick={() => {
                      onSelectChapter(idx);
                      onClose();
                    }}
                    className={`flex w-full items-center justify-between gap-3 py-3 text-left transition-colors ${
                      active
                        ? 'text-[#1E3A5F] dark:text-[#8FB4D9]'
                        : 'text-[#1C1917] dark:text-[#E6E2D8] hover:text-[#1E3A5F] dark:hover:text-[#8FB4D9]'
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="text-[11px] text-[#666057] dark:text-[#9BA0A8]">
                        Chapter {idx + 1}
                        {ch.illustrations.length > 0
                          ? ` · ${ch.illustrations.length} drawing${ch.illustrations.length > 1 ? 's' : ''}`
                          : ''}
                      </p>
                      <p className={`truncate font-editorial text-sm ${active ? 'font-semibold' : ''}`}>
                        {ch.title}
                      </p>
                    </div>
                    {active && <BookOpen className="h-4 w-4 shrink-0" />}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </aside>
    </div>
  );
};
