import { useCallback, useEffect, useRef, useState } from 'react';
import {
  DrawAudioTimeline,
  NewYearDrawAudio,
  getScoreMoodAt,
  type DrawAudioFrame,
  type DrawCinematicFx,
  type DrawSound,
} from './newYearDrawAudio';
import { FilmCueScheduler } from '../shared/newYearDrawShow';
import { getStoredPreferences } from './preferences';

export function useNewYearDrawAudio(frame: DrawAudioFrame) {
  const audio = useRef<NewYearDrawAudio | null>(null);
  const timeline = useRef(new DrawAudioTimeline());
  const filmCueScheduler = useRef(new FilmCueScheduler());

  const [enabled, setEnabled] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [volume, setVolume] = useState(() => {
    try {
      const saved = localStorage.getItem('kaps_draw_volume');
      return saved === null ? 0.55 : Math.max(0, Math.min(1, Number(saved) || 0));
    } catch {
      return 0.55;
    }
  });

  const enabledRef = useRef(enabled);
  const volumeRef = useRef(volume);
  const userMutedRef = useRef(false);
  const unlockingRef = useRef(false);
  const generation = useRef(0);
  enabledRef.current = enabled;
  volumeRef.current = volume;

  const getEffectiveVolume = useCallback(() => {
    const preferences = getStoredPreferences();
    if (!preferences.soundEnabled) return 0;
    return (volumeRef.current * preferences.soundVolume) / 100;
  }, []);

  const play = useCallback(
    (cue: DrawSound) => {
      if (!enabledRef.current || document.visibilityState !== 'visible') return;
      const vol = getEffectiveVolume();
      if (vol <= 0) return;
      audio.current?.play(cue, vol);
    },
    [getEffectiveVolume]
  );

  const playFx = useCallback(
    (fx: DrawCinematicFx) => {
      if (!enabledRef.current || document.visibilityState !== 'visible') return;
      const vol = getEffectiveVolume();
      if (vol <= 0) return;
      audio.current?.playFx(fx, vol);
    },
    [getEffectiveVolume]
  );

  const unlockSilent = useCallback(async () => {
    if (enabledRef.current || unlockingRef.current || userMutedRef.current) return;
    if (!getStoredPreferences().soundEnabled) return;
    unlockingRef.current = true;
    const current = generation.current;
    try {
      audio.current ??= new NewYearDrawAudio();
      const ready = await audio.current.enable();
      if (current !== generation.current) return;
      if (ready) {
        setEnabled(true);
        enabledRef.current = true;
      }
    } catch {
      // Browser autoplay policy may wait for explicit user interaction
    } finally {
      unlockingRef.current = false;
    }
  }, []);

  // Synchronize bundled box/countdown cues + short-film SFX cues + musical score mood
  useEffect(() => {
    const audible = enabled && document.visibilityState === 'visible';
    const cues = timeline.current.advance(frame, audible);
    for (const cue of cues) play(cue);

    const filmCues = filmCueScheduler.current.advance(
      frame.ceremony,
      frame.status,
      frame.elapsedMs,
      audible
    );
    for (const cue of filmCues) {
      playFx(cue.sfx);
    }

    if (audible) {
      const mood = getScoreMoodAt(frame.status, frame.elapsedMs);
      audio.current?.setMusicMood(mood, getEffectiveVolume());
    } else {
      audio.current?.setMusicMood('silence', 0);
    }
  }, [
    frame.ceremony,
    frame.status,
    frame.countdown,
    frame.placed,
    frame.elapsedMs,
    enabled,
    volume,
    play,
    playFx,
    getEffectiveVolume,
  ]);

  // Auto-enable when drawing starts (or on first gesture if autoplay blocked)
  useEffect(() => {
    if (frame.status !== 'drawing' || enabled || userMutedRef.current) return;
    void unlockSilent();
    const onGesture = () => {
      void unlockSilent();
    };
    window.addEventListener('pointerdown', onGesture, { passive: true });
    window.addEventListener('keydown', onGesture, { passive: true });
    return () => {
      window.removeEventListener('pointerdown', onGesture);
      window.removeEventListener('keydown', onGesture);
    };
  }, [frame.status, enabled, unlockSilent]);

  useEffect(() => {
    const hide = () => {
      if (document.visibilityState !== 'visible') audio.current?.stop();
    };
    document.addEventListener('visibilitychange', hide);
    return () => {
      generation.current++;
      audio.current?.dispose();
      audio.current = null;
      document.removeEventListener('visibilitychange', hide);
    };
  }, []);

  const toggle = useCallback(async () => {
    if (enabledRef.current) {
      userMutedRef.current = true;
      setEnabled(false);
      enabledRef.current = false;
      audio.current?.stop();
      return;
    }
    userMutedRef.current = false;
    if (!getStoredPreferences().soundEnabled) {
      setError('Sesleri açmak için uygulama ayarlarındaki ses seçeneğini etkinleştir.');
      return;
    }
    const current = generation.current;
    setLoading(true);
    setError('');
    audio.current ??= new NewYearDrawAudio();
    const ready = await audio.current.enable();
    if (current !== generation.current) return;
    setLoading(false);
    setEnabled(ready);
    enabledRef.current = ready;
    if (ready) play('seal');
    else setError('Ses yüklenemedi. Yeniden deneyebilirsin.');
  }, [play]);

  const changeVolume = useCallback((value: number) => {
    const clamped = Math.max(0, Math.min(1, value));
    setVolume(clamped);
    volumeRef.current = clamped;
    try {
      localStorage.setItem('kaps_draw_volume', String(clamped));
    } catch {
      /* Optional preference. */
    }
    if (clamped === 0) audio.current?.stop();
  }, []);

  return { enabled, loading, error, volume, changeVolume, toggle, unlockSilent, play, playFx };
}
