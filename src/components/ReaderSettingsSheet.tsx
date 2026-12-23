import React, { useEffect, useRef, useState } from 'react';
import type { VoiceTestProgress } from '../hooks/useTTS';
import type { Book, ReadingSettings } from '../types';
import {
  ArrowLeft,
  BookOpen,
  HardDrive,
  ImagePlus,
  Minus,
  Moon,
  Plus,
  Sun,
  X,
} from 'lucide-react';

interface ReaderSettingsSheetProps {
  open: boolean;
  book: Book;
  currentChapterIndex: number;
  currentPageIndex: number;
  totalPages: number;
  settings: ReadingSettings;
  onClose: () => void;
  onUpdateSettings: (patch: Partial<ReadingSettings>) => void;
  onSelectChapter: (chapterIndex: number) => void;
  onScrubPage: (globalPageIndex: number) => void;
  onOpenIllustrations: () => void;
  onGoLibrary: () => void;
  onGoScanner: () => void;
  onTestVoice: (onProgress: (progress: VoiceTestProgress) => void) => Promise<{ success?: boolean; message?: string; audioFile?: string }>;
}

export const ReaderSettingsSheet: React.FC<ReaderSettingsSheetProps> = ({
  open,
  book,
  currentChapterIndex,
  currentPageIndex,
  totalPages,
  settings,
  onClose,
  onUpdateSettings,
  onSelectChapter,
  onScrubPage,
  onOpenIllustrations,
  onGoLibrary,
  onGoScanner,
  onTestVoice,
}) => {
  const [tab, setTab] = useState<'controls' | 'chapters'>('controls');
  const [voiceTestRunning, setVoiceTestRunning] = useState(false);
  const [voiceTestResult, setVoiceTestResult] = useState<string | null>(null);
  const [voiceTestOverlayOpen, setVoiceTestOverlayOpen] = useState(false);
  const [voiceTestStartedAt, setVoiceTestStartedAt] = useState<number | null>(null);
  const [voiceTestElapsedMs, setVoiceTestElapsedMs] = useState(0);
  const [voiceTestProgress, setVoiceTestProgress] = useState<VoiceTestProgress | null>(null);
  const dragYRef = useRef<number | null>(null);

  useEffect(() => {
    if (!voiceTestRunning || voiceTestStartedAt === null) return;
    const timer = window.setInterval(() => {
      setVoiceTestElapsedMs(Date.now() - voiceTestStartedAt);
    }, 250);
    return () => window.clearInterval(timer);
  }, [voiceTestRunning, voiceTestStartedAt]);

  if (!open) return null;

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

              {/* DaveFX narration speed */}
              <div className="pt-3 border-t border-[#E8E3D8] dark:border-white/8">
                <div className="mb-2 flex items-center justify-between gap-3">
                  <div>
                    <p className="text-xs font-medium text-[#1C1917] dark:text-[#E6E2D8]">Voice speed</p>
                    <p className="mt-0.5 text-[11px] text-[#777066] dark:text-[#9BA0A8]">Slower ← DaveFX → Faster</p>
                  </div>
                  <span className="font-mono text-xs tabular-nums">{settings.ttsRate.toFixed(2)}×</span>
                </div>
                <input
                  type="range"
                  min={0.7}
                  max={1.3}
                  step={0.05}
                  value={Math.max(0.7, Math.min(1.3, settings.ttsRate))}
                  onChange={(e) => onUpdateSettings({ ttsRate: Number(e.target.value) })}
                  aria-label="DaveFX voice speed"
                  className="h-2 w-full cursor-pointer accent-[#1E3A5F] dark:accent-[#8FB4D9]"
                />
                <div className="mt-1 flex justify-between text-[10px] text-[#777066] dark:text-[#9BA0A8]">
                  <span>Slower</span>
                  <span>Normal</span>
                  <span>Faster</span>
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

              <div className="pt-3 border-t border-[#E8E3D8] dark:border-white/8">
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-[#1C1917] dark:text-[#E6E2D8]">DaveFX voice file tester</p>
                    <p className="mt-0.5 text-[11px] text-[#777066] dark:text-[#9BA0A8]">
                      Checks the voice files, loads Piper and generates a Spanish audio sample.
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={voiceTestRunning}
                    onClick={async () => {
                      setVoiceTestRunning(true);
                      setVoiceTestOverlayOpen(true);
                      setVoiceTestStartedAt(Date.now());
                      setVoiceTestElapsedMs(0);
                      setVoiceTestProgress(null);
                      setVoiceTestResult(null);
                      try {
                        const result = await onTestVoice((progress) => {
                          setVoiceTestProgress(progress);
                          setVoiceTestElapsedMs(progress.elapsedMs);
                        });
                        setVoiceTestResult((result.message || 'Voice test passed.') +
                          (result.audioFile ? ' Audio: ' + result.audioFile : ''));
                      } catch (error) {
                        setVoiceTestResult(error instanceof Error ? error.message : 'Voice test failed. See the Folio debug report in Downloads.');
                      } finally {
                        setVoiceTestRunning(false);
                      }
                    }}
                    className="shrink-0 rounded-lg bg-[#1E3A5F] dark:bg-[#8FB4D9] px-3 py-2 text-xs font-medium text-white dark:text-[#0E1014] disabled:opacity-50"
                  >
                    {voiceTestRunning ? 'Testing…' : 'Test voice file'}
                  </button>
                </div>
                {voiceTestResult && (
                  <p role="status" className="mt-2 break-words text-[11px] text-[#666057] dark:text-[#9BA0A8]">
                    {voiceTestResult}
                  </p>
                )}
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

      {voiceTestOverlayOpen && (
        <div onClick={(event) => event.stopPropagation()} className="fixed inset-0 z-[90] flex items-center justify-center bg-[#0B0E13]/95 px-5 py-8 text-[#E6E2D8] backdrop-blur-md" role="dialog" aria-modal="true" aria-label="DaveFX voice test progress">
          <div className="w-full max-w-md">
            <div className="mb-6 flex items-center justify-between">
              <div>
                <p className="text-[11px] uppercase tracking-[0.18em] text-[#8FB4D9]">Folio · Offline voice diagnostic</p>
                <h2 className="mt-2 font-editorial text-xl">DaveFX voice test</h2>
              </div>
              {voiceTestRunning && <span className="h-5 w-5 animate-spin rounded-full border-2 border-white/20 border-t-[#8FB4D9]" aria-label="Working" />}
            </div>

            <div className="mb-5 flex items-end justify-between border-b border-white/10 pb-4">
              <div>
                <p className="text-[10px] uppercase tracking-wider text-white/50">Elapsed time</p>
                <p className="mt-1 font-mono text-3xl tabular-nums">{Math.floor(voiceTestElapsedMs / 60000).toString().padStart(2, '0')}:{Math.floor((voiceTestElapsedMs % 60000) / 1000).toString().padStart(2, '0')}</p>
              </div>
              <p className="text-right text-xs text-white/55">{voiceTestProgress ? `Stage ${Math.min(voiceTestProgress.step, 7)} of 7` : 'Starting diagnostic'}</p>
            </div>

            <div className="mb-3 h-1.5 overflow-hidden rounded-full bg-white/10">
              <div className="h-full bg-[#8FB4D9] transition-all duration-500" style={{ width: `${voiceTestProgress ? Math.min(100, (Math.min(voiceTestProgress.step, 7) / 7) * 100) : 2}%` }} />
            </div>

            <div className="min-h-[142px] border-y border-white/10 py-5">
              <h3 className="text-base font-medium">{voiceTestProgress?.title ?? 'Connecting to the Android voice tester'}</h3>
              <p className="mt-2 text-sm leading-6 text-white/65">{voiceTestProgress?.detail ?? 'Folio is starting the diagnostic worker and locating the DaveFX voice archive.'}</p>
              {voiceTestProgress && voiceTestProgress.entryNumber > 0 && (
                <div className="mt-4 rounded-lg bg-white/[0.05] p-3">
                  <div className="flex justify-between gap-3 text-xs">
                    <span className="text-white/60">Archive entry {voiceTestProgress.entryNumber}</span>
                    <span className="font-mono tabular-nums">{(voiceTestProgress.entryBytes / 1048576).toFixed(1)} MB{voiceTestProgress.expectedBytes > 0 ? ` / ${(voiceTestProgress.expectedBytes / 1048576).toFixed(1)} MB` : ''}</span>
                  </div>
                  <p className="mt-1 text-[10px] text-white/40">Total extracted or checked: {(voiceTestProgress.totalBytes / 1048576).toFixed(1)} MB</p>
                </div>
              )}
            </div>

            <div className="grid grid-cols-3 gap-3 py-5">
              <div><p className="text-[10px] text-white/45">Folio memory</p><p className="mt-1 font-mono text-sm tabular-nums">{voiceTestProgress ? `${voiceTestProgress.appMemoryMb} MB` : '—'}</p></div>
              <div><p className="text-[10px] text-white/45">App heap limit</p><p className="mt-1 font-mono text-sm tabular-nums">{voiceTestProgress ? `${voiceTestProgress.heapLimitMb} MB` : '—'}</p></div>
              <div><p className="text-[10px] text-white/45">Phone memory free</p><p className="mt-1 font-mono text-sm tabular-nums">{voiceTestProgress ? `${voiceTestProgress.availableMemoryMb} MB` : '—'}</p></div>
            </div>

            {voiceTestResult && <p role="status" className="mb-4 rounded-lg border border-white/15 bg-white/[0.05] p-3 text-xs leading-5 text-white/80">{voiceTestResult}</p>}
            {!voiceTestRunning && (
              <button type="button" onClick={() => setVoiceTestOverlayOpen(false)} className="w-full rounded-lg bg-[#8FB4D9] px-4 py-3 text-sm font-semibold text-[#0E1014]">
                Close diagnostic
              </button>
            )}
            {voiceTestRunning && <p className="mt-2 text-center text-[10px] text-white/40">Keep Folio open while the phone processes the voice files.</p>}
          </div>
        </div>
      )}
    </div>
  );
};
