import React, { useState } from 'react';
import {
  ChevronUp,
  Loader2,
  Pause,
  Play,
  SkipBack,
  SkipForward,
  Square,
  Volume2,
  X,
} from 'lucide-react';
import type { ReadingSettings, TTSEngine } from '../types';
import { STUDIO_VOICES } from '../hooks/useTTS';

interface AudioBarProps {
  status: 'idle' | 'loading' | 'playing' | 'paused';
  chapterTitle: string;
  currentParagraphLabel: string;
  settings: ReadingSettings;
  deviceVoices: SpeechSynthesisVoice[];
  error: string | null;
  onClearError: () => void;
  onTogglePlay: () => void;
  onStop: () => void;
  onSkipPrev: () => void;
  onSkipNext: () => void;
  onUpdateSettings: (patch: Partial<ReadingSettings>) => void;
}

const RATES = [0.85, 1.0, 1.15, 1.35, 1.6];

export const AudioBar: React.FC<AudioBarProps> = ({
  status,
  chapterTitle,
  currentParagraphLabel,
  settings,
  deviceVoices,
  error,
  onClearError,
  onTogglePlay,
  onStop,
  onSkipPrev,
  onSkipNext,
  onUpdateSettings,
}) => {
  const [drawerOpen, setDrawerOpen] = useState(false);

  const cycleRate = () => {
    const idx = RATES.findIndex((r) => Math.abs(r - settings.ttsRate) < 0.05);
    const next = RATES[(idx + 1) % RATES.length];
    onUpdateSettings({ ttsRate: next });
  };

  const setEngine = (engine: TTSEngine) => {
    if (engine === settings.ttsEngine) return;
    onStop();
    const defaultVoice =
      engine === 'studio'
        ? 'Kore'
        : deviceVoices[0]?.voiceURI || deviceVoices[0]?.name || '';
    onUpdateSettings({ ttsEngine: engine, ttsVoice: defaultVoice });
  };

  const isActive = status !== 'idle';

  return (
    <div className="relative z-30 w-full border-t border-[#E2DDD2] dark:border-[#262B34] bg-[#FBF9F4]/95 dark:bg-[#14171D]/95 backdrop-blur-md pb-safe">
      {/* Error banner */}
      {error && (
        <div className="flex items-center justify-between gap-3 border-b border-[#E2DDD2] dark:border-[#262B34] bg-[#FEF3C7]/70 dark:bg-[#78350F]/30 px-4 py-2 text-xs text-[#78350F] dark:text-[#FDE68A]">
          <span className="truncate">{error}</span>
          <button
            type="button"
            onClick={onClearError}
            className="shrink-0 p-1 hover:opacity-75"
            aria-label="Dismiss narration notice"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Voice settings popover */}
      {drawerOpen && (
        <div className="border-b border-[#E2DDD2] dark:border-[#262B34] bg-[#F6F3EC] dark:bg-[#181B21] px-4 py-3.5">
          <div className="mx-auto flex max-w-4xl flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-wrap items-center gap-3">
              <div className="flex items-center gap-1 rounded-md bg-[#EAE4D9] dark:bg-[#22262F] p-1">
                <button
                  type="button"
                  onClick={() => setEngine('device')}
                  className={`px-3 py-1.5 text-xs font-medium rounded-sm transition-colors whitespace-nowrap ${
                    settings.ttsEngine === 'device'
                      ? 'bg-white dark:bg-[#313744] text-[#1C1917] dark:text-[#F0EDE4] shadow-xs'
                      : 'text-[#666057] dark:text-[#9BA0A8] hover:text-[#1C1917] dark:hover:text-[#E6E2D8]'
                  }`}
                >
                  Device Voice (Offline)
                </button>
                <button
                  type="button"
                  onClick={() => setEngine('studio')}
                  className={`px-3 py-1.5 text-xs font-medium rounded-sm transition-colors whitespace-nowrap ${
                    settings.ttsEngine === 'studio'
                      ? 'bg-white dark:bg-[#313744] text-[#1C1917] dark:text-[#F0EDE4] shadow-xs'
                      : 'text-[#666057] dark:text-[#9BA0A8] hover:text-[#1C1917] dark:hover:text-[#E6E2D8]'
                  }`}
                >
                  Studio Voice (Neural)
                </button>
              </div>

              <select
                value={settings.ttsVoice}
                onChange={(e) => {
                  onStop();
                  onUpdateSettings({ ttsVoice: e.target.value });
                }}
                aria-label="Narration voice"
                className="h-9 max-w-[240px] rounded-md border border-[#DCD6C9] dark:border-[#2E3440] bg-white dark:bg-[#14171D] px-2.5 text-xs text-[#1C1917] dark:text-[#E6E2D8] outline-none focus:border-[#1E3A5F] dark:focus:border-[#8FB4D9]"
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
            </div>

            <div className="flex items-center justify-between gap-4 sm:justify-end">
              <label className="inline-flex items-center gap-2 text-xs text-[#666057] dark:text-[#9BA0A8] cursor-pointer whitespace-nowrap">
                <input
                  type="checkbox"
                  checked={settings.autoTurnPage}
                  onChange={(e) => onUpdateSettings({ autoTurnPage: e.target.checked })}
                  className="h-4 w-4 rounded accent-[#1E3A5F] dark:accent-[#8FB4D9]"
                />
                Auto-turn pages
              </label>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                className="text-xs font-medium text-[#1E3A5F] dark:text-[#8FB4D9] hover:underline whitespace-nowrap"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main compact control row */}
      <div className="mx-auto flex h-14 max-w-[1160px] items-center justify-between gap-2 px-3 sm:px-6">
        {/* Left: Status / track info */}
        <div className="flex min-w-0 items-center gap-2.5">
          <Volume2 className="h-4 w-4 shrink-0 text-[#1E3A5F] dark:text-[#8FB4D9]" />
          <div className="min-w-0">
            <p className="truncate text-xs font-medium text-[#1C1917] dark:text-[#E6E2D8]">
              {isActive ? chapterTitle : 'Listen aloud'}
            </p>
            <p className="truncate text-[11px] text-[#666057] dark:text-[#9BA0A8]">
              {status === 'loading'
                ? 'Preparing Studio voice…'
                : isActive
                ? `${currentParagraphLabel} · ${settings.ttsEngine === 'studio' ? 'Studio' : 'Device'}`
                : `${settings.ttsEngine === 'studio' ? 'Studio Voice' : 'Device Voice'} · ${settings.ttsRate.toFixed(2).replace(/\.00$/, '')}×`}
            </p>
          </div>
        </div>

        {/* Center: Playback controls */}
        <div className="flex items-center gap-1 sm:gap-2 shrink-0">
          <button
            type="button"
            onClick={onSkipPrev}
            aria-label="Previous paragraph"
            className="flex h-10 w-10 items-center justify-center rounded-full text-[#666057] dark:text-[#9BA0A8] hover:bg-black/5 dark:hover:bg-white/5 hover:text-[#1C1917] dark:hover:text-[#E6E2D8]"
          >
            <SkipBack className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={onTogglePlay}
            aria-label={status === 'playing' ? 'Pause narration' : 'Play narration'}
            className="flex h-10 w-10 items-center justify-center rounded-full bg-[#1E3A5F] dark:bg-[#8FB4D9] text-white dark:text-[#0E1014] shadow-xs transition-transform active:scale-95 hover:opacity-92"
          >
            {status === 'loading' ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : status === 'playing' ? (
              <Pause className="h-4 w-4 fill-current" />
            ) : (
              <Play className="h-4 w-4 fill-current ml-0.5" />
            )}
          </button>

          <button
            type="button"
            onClick={onSkipNext}
            aria-label="Next paragraph"
            className="flex h-10 w-10 items-center justify-center rounded-full text-[#666057] dark:text-[#9BA0A8] hover:bg-black/5 dark:hover:bg-white/5 hover:text-[#1C1917] dark:hover:text-[#E6E2D8]"
          >
            <SkipForward className="h-4 w-4" />
          </button>

          {isActive && (
            <button
              type="button"
              onClick={onStop}
              aria-label="Stop narration"
              className="hidden sm:flex h-9 w-9 items-center justify-center rounded-full text-[#666057] dark:text-[#9BA0A8] hover:bg-black/5 dark:hover:bg-white/5"
            >
              <Square className="h-3.5 w-3.5 fill-current" />
            </button>
          )}
        </div>

        {/* Right: Speed & Voice sheet toggle */}
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={cycleRate}
            className="h-9 min-w-[46px] rounded-md px-2 text-xs font-numeric font-medium text-[#1C1917] dark:text-[#E6E2D8] hover:bg-black/5 dark:hover:bg-white/5"
            aria-label="Change playback speed"
          >
            {settings.ttsRate.toFixed(2).replace(/\.00$/, '').replace(/(\.\d)0$/, '$1')}×
          </button>

          <button
            type="button"
            onClick={() => setDrawerOpen((v) => !v)}
            className="inline-flex h-9 items-center gap-1 rounded-md border border-[#DCD6C9] dark:border-[#2E3440] px-2.5 text-xs font-medium text-[#1C1917] dark:text-[#E6E2D8] hover:bg-black/5 dark:hover:bg-white/5 whitespace-nowrap"
          >
            <span className="hidden sm:inline">Voice</span>
            <ChevronUp className={`h-3.5 w-3.5 transition-transform ${drawerOpen ? 'rotate-180' : ''}`} />
          </button>
        </div>
      </div>
    </div>
  );
};
