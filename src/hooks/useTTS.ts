import { useCallback, useEffect, useRef, useState } from 'react';
import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';

export interface NarrationUnit {
  chapterIndex: number;
  paragraphIndex: number;
  text: string;
}

export interface SpeechProgress {
  stage: string;
  playing: boolean;
  elapsedMs: number;
}

export interface VoiceTestProgress {
  step: number;
  totalSteps: number;
  title: string;
  detail: string;
  elapsedMs: number;
  entryNumber: number;
  entryBytes: number;
  expectedBytes: number;
  totalBytes: number;
  appMemoryMb: number;
  heapLimitMb: number;
  availableMemoryMb: number;
}

interface NativePiperTtsPlugin {
  addListener(
    eventName: 'voiceTestProgress',
    listenerFunc: (progress: VoiceTestProgress) => void
  ): Promise<PluginListenerHandle>;
  addListener(
    eventName: 'speechProgress',
    listenerFunc: (progress: SpeechProgress) => void
  ): Promise<PluginListenerHandle>;
  speak(options: { text: string; speed: number }): Promise<{ finished?: boolean; stopped?: boolean }>;
  prepare(): Promise<{ ready?: boolean }>;
  stop(): Promise<void>;
  testVoice(): Promise<{ success?: boolean; message?: string; audioFile?: string }>;
}

const PiperTts = registerPlugin<NativePiperTtsPlugin>('PiperTts');

interface UseTTSOptions {
  units: NarrationUnit[];
  speed: number;
  onUnitChange?: (unit: NarrationUnit) => void;
}

export function useTTS({ units, speed, onUnitChange }: UseTTSOptions) {
  const [status, setStatus] = useState<'idle' | 'loading' | 'playing'>('idle');
  const [currentIndex, setCurrentIndex] = useState(-1);
  const [error, setError] = useState<string | null>(null);
  const [speechProgress, setSpeechProgress] = useState<SpeechProgress | null>(null);
  const unitsRef = useRef(units);
  const speedRef = useRef(speed);
  const onUnitChangeRef = useRef(onUnitChange);
  const sessionRef = useRef(0);
  const progressListenerRef = useRef<PluginListenerHandle | null>(null);
  const progressListenerReadyRef = useRef<Promise<void>>(Promise.resolve());
  unitsRef.current = units;
  speedRef.current = speed;
  onUnitChangeRef.current = onUnitChange;

  const stop = useCallback(() => {
    sessionRef.current += 1;
    if (Capacitor.isNativePlatform()) {
      void PiperTts.stop().catch((err) => console.warn('Could not stop Piper playback:', err));
    }
    setStatus('idle');
    setCurrentIndex(-1);
    // Keep automatic voice-preparation status visible when changing books.
    // If playback was active, return the bubble to the prepared/ready state.
    setSpeechProgress((current) => current?.playing
      ? { ...current, stage: 'DaveFX voice ready', playing: false }
      : current);
  }, []);

  useEffect(() => () => {
    sessionRef.current += 1;
    if (Capacitor.isNativePlatform()) void PiperTts.stop().catch(() => undefined);
  }, []);

  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    let alive = true;
    const registration = PiperTts.addListener('speechProgress', (progress) => {
      setSpeechProgress(progress);
      if (progress.playing) setStatus('playing');
    }).then((listener) => {
      if (alive) progressListenerRef.current = listener;
      else void listener.remove();
    });
    progressListenerReadyRef.current = registration.then(() => undefined);

    const onVoicePreparation = (event: Event) => {
      const detail = (event as CustomEvent<{ stage?: string }>).detail;
      if (!detail?.stage) return;
      setSpeechProgress({ stage: detail.stage, playing: false, elapsedMs: 0 });
    };
    window.addEventListener('folioVoicePreparation', onVoicePreparation);
    return () => {
      alive = false;
      window.removeEventListener('folioVoicePreparation', onVoicePreparation);
      if (progressListenerRef.current) {
        void progressListenerRef.current.remove();
        progressListenerRef.current = null;
      }
    };
  }, []);

  const speakAtIndex = useCallback(async (index: number, session: number) => {
    const list = unitsRef.current;
    if (session !== sessionRef.current) return;
    if (index < 0 || index >= list.length) {
      setStatus('idle');
      setCurrentIndex(-1);
      setSpeechProgress((current) => ({
        stage: 'DaveFX voice ready',
        playing: false,
        elapsedMs: current?.elapsedMs ?? 0,
      }));
      return;
    }
    if (!Capacitor.isNativePlatform()) {
      setError('Offline Piper narration is available in the Android app.');
      setStatus('idle');
      setCurrentIndex(-1);
      return;
    }

    const unit = list[index];
    setCurrentIndex(index);
    setError(null);
    onUnitChangeRef.current?.(unit);
    setStatus('loading');

    try {
      await progressListenerReadyRef.current;
      const playback = PiperTts.speak({ text: unit.text, speed: speedRef.current });
      await playback;
      if (session !== sessionRef.current) return;
      await speakAtIndex(index + 1, session);
    } catch (err) {
      if (session !== sessionRef.current) return;
      const message = err instanceof Error ? err.message : 'Offline Piper narration failed.';
      setError(message);
      setStatus('idle');
      setCurrentIndex(-1);
      setSpeechProgress({ stage: message, playing: false, elapsedMs: 0 });
    }
  }, []);

  const playFromIndex = useCallback((startIndex: number) => {
    const session = ++sessionRef.current;
    setError(null);
    setSpeechProgress({ stage: 'Starting speech request', playing: false, elapsedMs: 0 });
    setStatus('loading');
    setCurrentIndex(-1);
    void (async () => {
      if (Capacitor.isNativePlatform()) {
        await PiperTts.stop().catch(() => undefined);
      }
      if (session !== sessionRef.current) return;
      await speakAtIndex(Math.max(0, startIndex), session);
    })();
  }, [speakAtIndex]);

  const prepare = useCallback(async () => {
    if (!Capacitor.isNativePlatform()) return;
    const startedAt = Date.now();
    setSpeechProgress({ stage: 'Starting automatic DaveFX voice preparation', playing: false, elapsedMs: 0 });
    try {
      await progressListenerReadyRef.current;
      await PiperTts.prepare();
      setSpeechProgress({
        stage: 'DaveFX voice ready',
        playing: false,
        elapsedMs: Date.now() - startedAt,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Voice preparation could not start.';
      setSpeechProgress({
        stage: message.toLowerCase().includes('select your pdf folder')
          ? 'Waiting for the PDF folder permission before preparing DaveFX'
          : 'Voice preparation failed: ' + message,
        playing: false,
        elapsedMs: Date.now() - startedAt,
      });
      console.warn('Automatic DaveFX preparation did not complete:', err);
    }
  }, []);

  const testVoice = useCallback(async (onProgress: (progress: VoiceTestProgress) => void) => {
    if (!Capacitor.isNativePlatform()) {
      throw new Error('The DaveFX voice tester is available in the Android app.');
    }
    if (status !== 'idle') stop();
    const listener = await PiperTts.addListener('voiceTestProgress', onProgress);
    try {
      return await PiperTts.testVoice();
    } finally {
      await listener.remove();
    }
  }, [status, stop]);

  const togglePlayPause = useCallback((defaultStartIndex = 0) => {
    if (status === 'idle') {
      playFromIndex(defaultStartIndex);
    } else {
      stop();
    }
  }, [playFromIndex, status, stop]);

  const activeUnit =
    currentIndex >= 0 && currentIndex < units.length ? units[currentIndex] : null;

  return {
    status,
    currentIndex,
    activeUnit,
    error,
    clearError: () => setError(null),
    playFromIndex,
    togglePlayPause,
    testVoice,
    prepare,
    speechProgress,
    stop,
  };
}
