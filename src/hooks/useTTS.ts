import { useCallback, useEffect, useRef, useState } from 'react';
import type { TTSEngine } from '../types';

export interface NarrationUnit {
  chapterIndex: number;
  paragraphIndex: number;
  text: string;
}

export const STUDIO_VOICES = [
  { id: 'Kore', label: 'Kore · Warm Alto' },
  { id: 'Charon', label: 'Charon · Deep Baritone' },
  { id: 'Puck', label: 'Puck · Clear Tenor' },
  { id: 'Zephyr', label: 'Zephyr · Gentle Mezzo' },
  { id: 'Fenrir', label: 'Fenrir · Rich Storyteller' },
] as const;

interface UseTTSOptions {
  engine: TTSEngine;
  voice: string;
  rate: number;
  autoTurnPage: boolean;
  units: NarrationUnit[];
  onUnitChange?: (unit: NarrationUnit) => void;
  onChapterEnd?: (chapterIndex: number) => void;
}

export function useTTS({
  engine,
  voice,
  rate,
  autoTurnPage,
  units,
  onUnitChange,
  onChapterEnd,
}: UseTTSOptions) {
  const [status, setStatus] = useState<'idle' | 'loading' | 'playing' | 'paused'>('idle');
  const [currentIndex, setCurrentIndex] = useState<number>(-1);
  const [deviceVoices, setDeviceVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [error, setError] = useState<string | null>(null);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const cacheRef = useRef<Map<string, string>>(new Map());
  const sessionRef = useRef(0);
  const unitsRef = useRef(units);
  unitsRef.current = units;
  const optionsRef = useRef({ engine, voice, rate, autoTurnPage, onUnitChange, onChapterEnd });
  optionsRef.current = { engine, voice, rate, autoTurnPage, onUnitChange, onChapterEnd };

  // Load device/Android speechSynthesis voices
  useEffect(() => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    const loadVoices = () => {
      const list = window.speechSynthesis.getVoices();
      const english = list.filter((v) => v.lang.toLowerCase().startsWith('en'));
      setDeviceVoices(english.length > 0 ? english : list);
    };
    loadVoices();
    window.speechSynthesis.onvoiceschanged = loadVoices;
    return () => {
      window.speechSynthesis.onvoiceschanged = null;
    };
  }, []);

  const stopAll = useCallback(() => {
    sessionRef.current += 1;
    if (abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
    }
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.onended = null;
      audioRef.current.onerror = null;
      audioRef.current = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setStatus('idle');
    setCurrentIndex(-1);
  }, []);

  // Revoke object URLs on unmount
  useEffect(() => {
    const cache = cacheRef.current;
    return () => {
      stopAll();
      cache.forEach((url) => URL.revokeObjectURL(url));
      cache.clear();
    };
  }, [stopAll]);

  // Update playback rate dynamically for Studio audio
  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.playbackRate = rate;
    }
  }, [rate]);

  const speakAtIndex = useCallback(
    async (index: number, expectedSession: number) => {
      const list = unitsRef.current;
      if (expectedSession !== sessionRef.current) return;
      if (index < 0 || index >= list.length) {
        const last = list[list.length - 1];
        setStatus('idle');
        setCurrentIndex(-1);
        if (last && optionsRef.current.autoTurnPage) {
          optionsRef.current.onChapterEnd?.(last.chapterIndex);
        }
        return;
      }

      const unit = list[index];
      setCurrentIndex(index);
      setError(null);
      optionsRef.current.onUnitChange?.(unit);

      const { engine: activeEngine, voice: activeVoice, rate: activeRate } = optionsRef.current;

      if (activeEngine === 'device') {
        if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
          setError('Device speech synthesis is not supported in this browser.');
          setStatus('idle');
          return;
        }
        window.speechSynthesis.cancel();
        const utter = new SpeechSynthesisUtterance(unit.text);
        utter.rate = activeRate;
        const available = window.speechSynthesis.getVoices();
        const chosen = available.find((v) => v.voiceURI === activeVoice || v.name === activeVoice);
        if (chosen) {
          utter.voice = chosen;
        } else {
          const enDefault = available.find((v) => v.lang.toLowerCase().startsWith('en'));
          if (enDefault) utter.voice = enDefault;
        }

        setStatus('playing');
        utter.onend = () => {
          if (expectedSession !== sessionRef.current) return;
          void speakAtIndex(index + 1, expectedSession);
        };
        utter.onerror = (ev) => {
          if (expectedSession !== sessionRef.current) return;
          if (ev.error === 'canceled' || ev.error === 'interrupted') return;
          setError('Unable to speak with the selected device voice.');
          setStatus('idle');
        };
        window.speechSynthesis.speak(utter);
        return;
      }

      // Studio engine (Gemini 3.8 TTS WAV)
      const studioVoice = STUDIO_VOICES.some((v) => v.id === activeVoice) ? activeVoice : 'Kore';
      const cacheKey = `${studioVoice}::${unit.text.slice(0, 120)}::${unit.text.length}`;
      let blobUrl = cacheRef.current.get(cacheKey);

      if (!blobUrl) {
        setStatus('loading');
        const ctrl = new AbortController();
        abortRef.current = ctrl;
        try {
          const res = await fetch('/api/tts/narrate', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              text: unit.text,
              voice: studioVoice,
              style: 'Warm, calm, expressive literary audiobook narrator',
            }),
            signal: ctrl.signal,
          });
          if (!res.ok) {
            const payload = (await res.json().catch(() => ({}))) as { error?: string };
            throw new Error(payload.error || `Narration failed (HTTP ${res.status})`);
          }
          const blob = await res.blob();
          if (expectedSession !== sessionRef.current) return;
          blobUrl = URL.createObjectURL(blob);
          // Bound cache to ~24 clips
          if (cacheRef.current.size >= 24) {
            const oldestKey = cacheRef.current.keys().next().value;
            if (oldestKey) {
              const oldUrl = cacheRef.current.get(oldestKey);
              if (oldUrl) URL.revokeObjectURL(oldUrl);
              cacheRef.current.delete(oldestKey);
            }
          }
          cacheRef.current.set(cacheKey, blobUrl);
        } catch (err) {
          if ((err as Error).name === 'AbortError' || expectedSession !== sessionRef.current) return;
          setError(err instanceof Error ? err.message : 'Unable to generate Studio narration.');
          setStatus('idle');
          return;
        } finally {
          if (abortRef.current === ctrl) abortRef.current = null;
        }
      }

      if (expectedSession !== sessionRef.current) return;
      const audio = new Audio(blobUrl);
      audio.playbackRate = activeRate;
      audioRef.current = audio;

      audio.onended = () => {
        if (expectedSession !== sessionRef.current) return;
        void speakAtIndex(index + 1, expectedSession);
      };
      audio.onerror = () => {
        if (expectedSession !== sessionRef.current) return;
        setError('Could not play generated narration audio.');
        setStatus('idle');
      };

      setStatus('playing');
      try {
        await audio.play();
      } catch {
        setError('Tap play again to allow audio playback on this device.');
        setStatus('paused');
      }
    },
    []
  );

  const playFromIndex = useCallback(
    (startIndex: number) => {
      stopAll();
      const session = sessionRef.current;
      void speakAtIndex(Math.max(0, startIndex), session);
    },
    [speakAtIndex, stopAll]
  );

  const togglePlayPause = useCallback(
    (defaultStartIndex = 0) => {
      if (status === 'idle') {
        playFromIndex(defaultStartIndex);
        return;
      }
      if (status === 'loading') {
        stopAll();
        return;
      }
      if (status === 'playing') {
        if (optionsRef.current.engine === 'device' && 'speechSynthesis' in window) {
          window.speechSynthesis.pause();
        } else if (audioRef.current) {
          audioRef.current.pause();
        }
        setStatus('paused');
        return;
      }
      if (status === 'paused') {
        if (optionsRef.current.engine === 'device' && 'speechSynthesis' in window) {
          window.speechSynthesis.resume();
          setStatus('playing');
        } else if (audioRef.current) {
          void audioRef.current.play().then(() => setStatus('playing'));
        } else {
          playFromIndex(currentIndex >= 0 ? currentIndex : defaultStartIndex);
        }
      }
    },
    [currentIndex, playFromIndex, status, stopAll]
  );

  const skipParagraph = useCallback(
    (delta: number) => {
      if (unitsRef.current.length === 0) return;
      const base = currentIndex >= 0 ? currentIndex : 0;
      const next = Math.max(0, Math.min(unitsRef.current.length - 1, base + delta));
      playFromIndex(next);
    },
    [currentIndex, playFromIndex]
  );

  const activeUnit = currentIndex >= 0 && currentIndex < units.length ? units[currentIndex] : null;

  return {
    status,
    currentIndex,
    activeUnit,
    deviceVoices,
    error,
    clearError: () => setError(null),
    playFromIndex,
    togglePlayPause,
    skipParagraph,
    stop: stopAll,
  };
}
