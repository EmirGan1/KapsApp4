import React, { useEffect, useState } from "react";
import type { DrawCinematicFx } from "../../utils/newYearDrawAudio";
import {
  FILM_FINAL_SUBTITLE_TR,
  FILM_FINAL_TITLE_TR,
  FILM_TITLE_TR,
  formatTimecodeMs,
  getFilmSceneAt,
  type NewYearDrawShowPlan,
} from "../../shared/newYearDraw";
import ShortFilmTheatre from "./ShortFilmTheatre";
import TheatrePuppetUgur from "./TheatrePuppetUgur";
import finaleStudioImg from "../../assets/images/theatre_finale_studio_1796237579506.jpg";

export interface CinematicDrawStageProps {
  /** Unique ceremony identifier (changes on new official or demo draw) */
  ceremonyKey: string | null;
  status: "waiting" | "drawing" | "completed";
  elapsedMs: number;
  /** Wall-clock start timestamp so the 2.5D theatre stage stays silky smooth */
  timelineStartedAtMs?: number | null;
  /** Clock offset (serverNow - clientNow) in ms */
  timelineOffsetMs?: number;
  /** True when demo timeline scrubber is paused */
  isPaused?: boolean;
  /** Demo playback speed multiplier (always 1 during official live ceremony) */
  playbackSpeed?: number;
  countdownMs: number;
  totalDurationMs: number;
  countdownSecondsLeft: number;
  revealedBoxCount: number;
  totalParticipants: number;
  isDemoMode: boolean;
  /** Server-authoritative 220-second short-film show plan */
  showPlan?: NewYearDrawShowPlan | null;
  /** Optional audio cue hook (kept for API compatibility; audio is synchronized via useNewYearDrawAudio) */
  onCinematicCue?: (cue: DrawCinematicFx) => void;
  /** KapsApp's existing participant draw table */
  children: React.ReactNode;
}

function prefersReducedMotionNow(): boolean {
  if (typeof window === "undefined") return false;
  if (document.documentElement.getAttribute("data-reduced-motion") === "true") return true;
  return window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches ?? false;
}

export default function CinematicDrawStage({
  status,
  elapsedMs,
  timelineStartedAtMs = null,
  timelineOffsetMs = 0,
  isPaused = false,
  playbackSpeed = 1,
  totalDurationMs,
  countdownSecondsLeft,
  revealedBoxCount,
  totalParticipants,
  isDemoMode,
  children,
}: CinematicDrawStageProps) {
  const [reducedMotion, setReducedMotion] = useState<boolean>(() => prefersReducedMotionNow());

  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return;
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => setReducedMotion(prefersReducedMotionNow());
    mq.addEventListener?.("change", sync);
    return () => mq.removeEventListener?.("change", sync);
  }, []);

  const currentScene = status === "drawing" ? getFilmSceneAt(elapsedMs) : null;
  const remainingMs = Math.max(0, totalDurationMs - elapsedMs);

  return (
    <section
      aria-label="Yılbaşı Çekilişi Canlı Sahnesi"
      className="relative w-full overflow-hidden rounded-3xl border border-amber-300/25 bg-[#060912] shadow-[0_24px_80px_-24px_rgba(0,0,0,0.88)]"
    >
      {/* Top Stage Header Strip — Clean, understated, zero pill clutter */}
      <div className="relative z-30 flex flex-wrap items-center justify-between gap-2 border-b border-amber-200/15 bg-[#080d1b]/90 px-4 py-3 backdrop-blur-md sm:px-5">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="inline-flex shrink-0 items-center gap-1.5 rounded-[3px] bg-gradient-to-b from-[#d93842] to-[#9f1722] px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.24em] text-white">
            <span className="nyd-live-dot block h-1.5 w-1.5 rounded-full bg-white" />
            <span>{isDemoMode ? "DEMO" : "CANLI"}</span>
          </span>
          <span
            className="truncate text-xs font-bold uppercase tracking-[0.18em] text-amber-100/95 sm:text-sm"
            style={{ fontFamily: "'Barlow Condensed', var(--font-display), sans-serif" }}
          >
            {status === "drawing" ? FILM_TITLE_TR : FILM_FINAL_TITLE_TR}
          </span>
        </div>

        <div aria-live="polite" className="text-right font-mono text-xs font-bold tabular-nums">
          {status === "drawing" && currentScene ? (
            <span className="text-amber-200/90">
              {currentScene.shortLabelTr} · KALAN {formatTimecodeMs(remainingMs)}
            </span>
          ) : status === "completed" ? (
            <span className="text-emerald-300">ÇEKİLİŞ TAMAMLANDI</span>
          ) : (
            <span className="text-amber-200/75">SAHNE HAZIR</span>
          )}
        </div>
      </div>

      {/* LIVE SHORT FILM (00:00–03:40): All 10 scenes including real box sealing & finale */}
      {status === "drawing" ? (
        <div className="p-2 sm:p-3">
          <ShortFilmTheatre
            elapsedMs={elapsedMs}
            timelineStartedAtMs={timelineStartedAtMs}
            timelineOffsetMs={timelineOffsetMs}
            isPaused={isPaused}
            playbackSpeed={playbackSpeed}
            revealedBoxCount={revealedBoxCount}
            totalParticipants={totalParticipants}
            countdownSecondsLeft={countdownSecondsLeft}
            reducedMotion={reducedMotion}
          >
            {children}
          </ShortFilmTheatre>
        </div>
      ) : (
        /* WAITING / COMPLETED STUDIO STAGE — Warm fairy-lit studio framing the real participant board */
        <div className="relative overflow-hidden p-4 sm:p-6">
          <img
            src={finaleStudioImg}
            alt=""
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 h-full w-full scale-[1.14] object-cover opacity-35"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0"
            style={{
              background:
                "linear-gradient(180deg, rgba(6,9,18,0.72) 0%, rgba(6,9,18,0.88) 45%, rgba(5,8,16,0.95) 100%)",
            }}
          />

          {/* Compact Host Welcome / Completion Header */}
          <div className="relative z-10 mb-4 flex flex-col gap-3 rounded-2xl border border-amber-200/20 bg-[#080d1a]/80 p-4 backdrop-blur-md sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-4">
              <div className="relative hidden h-20 w-16 shrink-0 overflow-hidden rounded-xl border border-amber-200/25 bg-[#0f1629] sm:block">
                <TheatrePuppetUgur
                  xPct={50}
                  yPct={148}
                  scale={0.54}
                  outfit="host"
                  facing="camera"
                  smile={status === "completed" ? 0.9 : 0.6}
                  ambientSec={1}
                  reducedMotion={true}
                />
              </div>
              <div>
                <div className="text-[11px] font-bold uppercase tracking-[0.2em] text-amber-300/90">
                  {status === "completed" ? "BİRLİKTE · SONUÇLAR AÇIK" : "UĞUR HOCA İLE YILBAŞI GECESİ"}
                </div>
                <h2 className="mt-0.5 text-base font-extrabold text-white sm:text-lg">
                  {status === "completed"
                    ? FILM_FINAL_SUBTITLE_TR
                    : "Kura başladığında özel yılbaşı kısa filmi tüm cihazlarda aynı anda oynar."}
                </h2>
              </div>
            </div>

            <div className="font-mono text-xs font-bold text-amber-200/90 tabular-nums">
              {status === "completed"
                ? `${totalParticipants}/${totalParticipants} KUTU HAZIR`
                : `${totalParticipants} KATILIMCI`}
            </div>
          </div>

          {/* Real KapsApp Participant Draw Table */}
          <div className="relative z-10">{children}</div>
        </div>
      )}
    </section>
  );
}
