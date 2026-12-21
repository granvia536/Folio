import React, { useState } from 'react';
import { BookOpen, Minus, Moon, Plus, Sun, X } from 'lucide-react';
import type { Book, ReadingSettings } from '../types';

interface ReaderSettingsSheetProps {
  open: boolean;
  book: Book;
  currentChapterIndex: number;
  settings: ReadingSettings;
  onClose: () => void;
  onUpdateSettings: (patch: Partial<ReadingSettings>) => void;
  onSelectChapter: (chapterIndex: number) => void;
}

export const ReaderSettingsSheet: React.FC<ReaderSettingsSheetProps> = ({
  open,
  book,
  currentChapterIndex,
  settings,
  onClose,
  onUpdateSettings,
  onSelectChapter,
}) => {
  const [tab, setTab] = useState<'appearance' | 'chapters'>('appearance');

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-stretch sm:justify-end bg-black/45 backdrop-blur-[1px]"
      onClick={onClose}
    >
      <aside
        className="w-full sm:w-[360px] max-h-[84vh] sm:max-h-full flex flex-col rounded-t-2xl sm:rounded-none border-t sm:border-t-0 sm:border-l border-[#E2DDD2] dark:border-[#2A2F38] bg-[#FBF9F4] dark:bg-[#181B21] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Mobile drag handle */}
        <div className="sm:hidden flex justify-center pt-2.5">
          <div className="h-1 w-10 rounded-full bg-[#CFC8BB] dark:bg-[#3A404D]" />
        </div>

        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-[#E2DDD2] dark:border-[#262B34]">
          <div className="flex items-center gap-1 rounded-md bg-[#ECE7DC] dark:bg-[#22262F] p-1">
            <button
              type="button"
              onClick={() => setTab('appearance')}
              className={`px-3 py-1.5 text-xs font-medium rounded-sm transition-colors whitespace-nowrap ${
                tab === 'appearance'
                  ? 'bg-white dark:bg-[#313744] text-[#1C1917] dark:text-[#F0EDE4] shadow-xs'
                  : 'text-[#666057] dark:text-[#9BA0A8]'
              }`}
            >
              Appearance
            </button>
            <button
              type="button"
              onClick={() => setTab('chapters')}
              className={`px-3 py-1.5 text-xs font-medium rounded-sm transition-colors whitespace-nowrap ${
                tab === 'chapters'
                  ? 'bg-white dark:bg-[#313744] text-[#1C1917] dark:text-[#F0EDE4] shadow-xs'
                  : 'text-[#666057] dark:text-[#9BA0A8]'
              }`}
            >
              Chapters ({book.chapters.length})
            </button>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close reader settings"
            className="flex h-10 w-10 items-center justify-center rounded-md text-[#666057] dark:text-[#9BA0A8] hover:bg-black/5 dark:hover:bg-white/5"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-5 py-5 pb-safe">
          {tab === 'appearance' ? (
            <div className="space-y-6">
              {/* Reading Mode (Normal vs Dark) */}
              <div>
                <p className="text-xs font-medium text-[#666057] dark:text-[#9BA0A8] mb-2.5">
                  Reading mode
                </p>
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => onUpdateSettings({ theme: 'normal' })}
                    className={`flex h-12 items-center justify-center gap-2 rounded-lg border text-sm font-medium transition-colors ${
                      settings.theme === 'normal'
                        ? 'border-[#1E3A5F] bg-[#F7F4EE] text-[#1C1917]'
                        : 'border-[#E2DDD2] dark:border-[#2A2F38] bg-transparent text-[#666057] dark:text-[#9BA0A8] hover:bg-black/[0.03]'
                    }`}
                  >
                    <Sun className="h-4 w-4" />
                    Normal
                  </button>
                  <button
                    type="button"
                    onClick={() => onUpdateSettings({ theme: 'dark' })}
                    className={`flex h-12 items-center justify-center gap-2 rounded-lg border text-sm font-medium transition-colors ${
                      settings.theme === 'dark'
                        ? 'border-[#8FB4D9] bg-[#14171D] text-[#E6E2D8]'
                        : 'border-[#E2DDD2] dark:border-[#2A2F38] bg-transparent text-[#666057] dark:text-[#9BA0A8] hover:bg-white/[0.03]'
                    }`}
                  >
                    <Moon className="h-4 w-4" />
                    Dark
                  </button>
                </div>
              </div>

              {/* Typeface */}
              <div>
                <p className="text-xs font-medium text-[#666057] dark:text-[#9BA0A8] mb-2.5">
                  Typeface
                </p>
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => onUpdateSettings({ fontFamily: 'serif' })}
                    className={`h-11 rounded-lg border font-editorial text-sm transition-colors ${
                      settings.fontFamily === 'serif'
                        ? 'border-[#1E3A5F] dark:border-[#8FB4D9] bg-[#1E3A5F]/[0.07] dark:bg-[#8FB4D9]/[0.12] text-[#1C1917] dark:text-[#F0EDE4]'
                        : 'border-[#E2DDD2] dark:border-[#2A2F38] text-[#666057] dark:text-[#9BA0A8]'
                    }`}
                  >
                    Book Serif
                  </button>
                  <button
                    type="button"
                    onClick={() => onUpdateSettings({ fontFamily: 'sans' })}
                    className={`h-11 rounded-lg border font-ui text-sm transition-colors ${
                      settings.fontFamily === 'sans'
                        ? 'border-[#1E3A5F] dark:border-[#8FB4D9] bg-[#1E3A5F]/[0.07] dark:bg-[#8FB4D9]/[0.12] text-[#1C1917] dark:text-[#F0EDE4]'
                        : 'border-[#E2DDD2] dark:border-[#2A2F38] text-[#666057] dark:text-[#9BA0A8]'
                    }`}
                  >
                    Clean Sans
                  </button>
                </div>
              </div>

              {/* Text Size */}
              <div>
                <div className="flex items-center justify-between mb-2.5">
                  <p className="text-xs font-medium text-[#666057] dark:text-[#9BA0A8]">Text size</p>
                  <span className="font-numeric text-xs text-[#1C1917] dark:text-[#E6E2D8]">
                    {settings.fontSize}px
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateSettings({ fontSize: Math.max(14, settings.fontSize - 1) })
                    }
                    aria-label="Decrease text size"
                    className="flex h-11 flex-1 items-center justify-center rounded-lg border border-[#E2DDD2] dark:border-[#2A2F38] text-[#1C1917] dark:text-[#E6E2D8] hover:bg-black/5 dark:hover:bg-white/5"
                  >
                    <Minus className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateSettings({ fontSize: Math.min(24, settings.fontSize + 1) })
                    }
                    aria-label="Increase text size"
                    className="flex h-11 flex-1 items-center justify-center rounded-lg border border-[#E2DDD2] dark:border-[#2A2F38] text-[#1C1917] dark:text-[#E6E2D8] hover:bg-black/5 dark:hover:bg-white/5"
                  >
                    <Plus className="h-4 w-4" />
                  </button>
                </div>
              </div>

              {/* Line spacing */}
              <div>
                <div className="flex items-center justify-between mb-2.5">
                  <p className="text-xs font-medium text-[#666057] dark:text-[#9BA0A8]">
                    Line spacing
                  </p>
                  <span className="font-numeric text-xs text-[#1C1917] dark:text-[#E6E2D8]">
                    {settings.lineHeight.toFixed(2)}
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {[
                    { label: 'Compact', val: 1.55 },
                    { label: 'Book', val: 1.72 },
                    { label: 'Airy', val: 1.9 },
                  ].map((opt) => (
                    <button
                      key={opt.label}
                      type="button"
                      onClick={() => onUpdateSettings({ lineHeight: opt.val })}
                      className={`h-10 rounded-lg border text-xs font-medium transition-colors ${
                        Math.abs(settings.lineHeight - opt.val) < 0.05
                          ? 'border-[#1E3A5F] dark:border-[#8FB4D9] bg-[#1E3A5F]/[0.07] dark:bg-[#8FB4D9]/[0.12] text-[#1C1917] dark:text-[#F0EDE4]'
                          : 'border-[#E2DDD2] dark:border-[#2A2F38] text-[#666057] dark:text-[#9BA0A8]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Folding Layout */}
              <div>
                <p className="text-xs font-medium text-[#666057] dark:text-[#9BA0A8] mb-2.5">
                  Folding layout
                </p>
                <div className="grid grid-cols-3 gap-2">
                  {[
                    { id: 'auto' as const, label: 'Auto' },
                    { id: 'single' as const, label: 'Single page' },
                    { id: 'spread' as const, label: 'Dual spread' },
                  ].map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => onUpdateSettings({ spreadMode: opt.id })}
                      className={`h-10 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap ${
                        settings.spreadMode === opt.id
                          ? 'border-[#1E3A5F] dark:border-[#8FB4D9] bg-[#1E3A5F]/[0.07] dark:bg-[#8FB4D9]/[0.12] text-[#1C1917] dark:text-[#F0EDE4]'
                          : 'border-[#E2DDD2] dark:border-[#2A2F38] text-[#666057] dark:text-[#9BA0A8]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Dark-mode ink engraving inversion */}
              <div className="pt-3 border-t border-[#E2DDD2] dark:border-[#262B34]">
                <label className="flex items-start justify-between gap-4 cursor-pointer">
                  <div>
                    <p className="text-sm font-medium text-[#1C1917] dark:text-[#E6E2D8]">
                      Invert ink drawings in dark mode
                    </p>
                    <p className="text-xs text-[#666057] dark:text-[#9BA0A8] mt-0.5">
                      Renders classic black-and-white engravings as glowing ivory lines on dark pages.
                    </p>
                  </div>
                  <input
                    type="checkbox"
                    checked={settings.invertPlatesInDark}
                    onChange={(e) => onUpdateSettings({ invertPlatesInDark: e.target.checked })}
                    className="mt-1 h-4 w-4 rounded accent-[#1E3A5F] dark:accent-[#8FB4D9] shrink-0"
                  />
                </label>
              </div>
            </div>
          ) : (
            <div className="divide-y divide-[#ECE7DC] dark:divide-[#252A33]">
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
                    className={`flex w-full items-center justify-between gap-3 py-3.5 text-left transition-colors ${
                      active
                        ? 'text-[#1E3A5F] dark:text-[#8FB4D9]'
                        : 'text-[#1C1917] dark:text-[#E6E2D8] hover:text-[#1E3A5F] dark:hover:text-[#8FB4D9]'
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="text-xs text-[#666057] dark:text-[#9BA0A8] font-ui">
                        Chapter {idx + 1}
                        {ch.illustrations.length > 0 ? ` · ${ch.illustrations.length} drawing${ch.illustrations.length > 1 ? 's' : ''}` : ''}
                      </p>
                      <p className={`truncate font-editorial text-base ${active ? 'font-semibold' : ''}`}>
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
