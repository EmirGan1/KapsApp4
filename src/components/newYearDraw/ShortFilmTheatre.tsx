import React, { useEffect, useRef, useState } from "react";
import {
  FILM_FINAL_SUBTITLE_TR,
  FILM_FINAL_TITLE_TR,
  FILM_TITLE_TR,
  FILM_TOTAL_DURATION_MS,
  getActiveSubtitleAt,
  getFilmSceneAt,
  type FilmSceneId,
  type FilmSubtitleCue,
} from "../../shared/newYearDraw";
import TheatrePuppetUgur from "./TheatrePuppetUgur";
import { E, clamp, lerp } from "./drawMath";

import controlRoomImg from "../../assets/images/theatre_control_room_1796237574538.jpg";
import ibArchiveImg from "../../assets/images/theatre_ib_archive_1796237575574.jpg";
import pendulumLabImg from "../../assets/images/theatre_pendulum_lab_1796237576976.jpg";
import derbyStadiumImg from "../../assets/images/theatre_derby_stadium_1796237577904.jpg";
import finaleStudioImg from "../../assets/images/theatre_finale_studio_1796237579506.jpg";

export interface ShortFilmTheatreProps {
  /** Authoritative elapsed ms from panel (used when paused/scrubbed or waiting/completed) */
  elapsedMs: number;
  /** Optional wall-clock start timestamp for smooth 60fps progression during live playback */
  timelineStartedAtMs?: number | null;
  /** Server-to-client clock offset in ms */
  timelineOffsetMs?: number;
  /** True when demo timeline scrubber is paused (locks frame to elapsedMs) */
  isPaused?: boolean;
  /** Playback speed multiplier (always 1 in official live mode; 1|2|4 in demo) */
  playbackSpeed?: number;
  revealedBoxCount: number;
  totalParticipants: number;
  countdownSecondsLeft: number;
  reducedMotion: boolean;
  /** Real KapsApp participant draw board (rendered cleanly during boxes & finale) */
  children: React.ReactNode;
}

const CONFETTI_PIECES = Array.from({ length: 28 }, (_, i) => ({
  id: i,
  leftPct: ((i * 37) % 94) + 3,
  delaySec: (i * 0.41) % 3.6,
  durSec: 4.2 + (i % 5) * 0.7,
  w: 6 + (i % 3) * 2.5,
  h: 10 + (i % 4) * 3,
  rot: (i * 47) % 360,
  isGold: i % 3 !== 0,
}));

const PAPER_ORBIT_SHEETS = Array.from({ length: 10 }, (_, i) => ({
  id: i,
  angleOffset: (i / 10) * Math.PI * 2,
  radiusX: 16 + (i % 3) * 7,
  radiusY: 9 + (i % 2) * 5,
  tilt: -18 + (i % 5) * 9,
}));

function normRange(ms: number, a: number, b: number): number {
  if (b <= a) return ms >= b ? 1 : 0;
  return clamp((ms - a) / (b - a), 0, 1);
}

function SubtitleBar({ cue }: { cue: FilmSubtitleCue | null }) {
  if (!cue) return null;

  const isCommentary = cue.tone === "commentary";
  const isEarpiece = cue.tone === "earpiece";
  const isChant = cue.tone === "chant";
  const isSystem = cue.tone === "system";

  return (
    <div
      aria-live="polite"
      data-testid="film-subtitle-bar"
      className="pointer-events-none absolute inset-x-0 bottom-2.5 z-40 flex justify-center px-3 sm:bottom-4 sm:px-6"
    >
      <div
        className={`max-w-[92%] sm:max-w-[78%] rounded-xl border px-3.5 py-2 text-center shadow-[0_12px_36px_rgba(0,0,0,0.82)] backdrop-blur-md transition-opacity duration-200 ${
          isCommentary
            ? "border-amber-300/65 bg-[#080d1a]/92"
            : isSystem
            ? "border-slate-300/30 bg-[#0b1222]/88"
            : "border-amber-200/30 bg-[#060a14]/88"
        }`}
      >
        <div
          className={`text-[10px] sm:text-[11px] font-bold uppercase tracking-[0.2em] ${
            isCommentary
              ? "text-amber-300"
              : isEarpiece
              ? "text-sky-300"
              : isChant
              ? "text-amber-200"
              : isSystem
              ? "text-slate-300"
              : "text-amber-200/90"
          }`}
        >
          {isEarpiece ? `${cue.speaker} · Kulaklık` : cue.speaker}
        </div>
        <p
          className={`mt-0.5 leading-snug text-white ${
            isCommentary
              ? "text-sm sm:text-lg font-extrabold tracking-wide text-amber-100"
              : isChant
              ? "text-sm sm:text-base font-bold italic text-amber-50"
              : "text-xs sm:text-base font-semibold"
          }`}
        >
          {cue.textTr}
        </p>
      </div>
    </div>
  );
}

/**
 * Illustrated 2.5D miniature-theatre short film:
 * "UĞUR HOCA VE KAYIP YILBAŞI GECESİ" (exact 220 seconds / 10 scenes).
 */
export default function ShortFilmTheatre({
  elapsedMs,
  timelineStartedAtMs = null,
  timelineOffsetMs = 0,
  isPaused = false,
  playbackSpeed = 1,
  revealedBoxCount,
  totalParticipants,
  countdownSecondsLeft,
  reducedMotion,
  children,
}: ShortFilmTheatreProps) {
  const [filmMs, setFilmMs] = useState<number>(() =>
    clamp(elapsedMs, 0, FILM_TOTAL_DURATION_MS)
  );
  const propRef = useRef({
    elapsedMs,
    timelineStartedAtMs,
    timelineOffsetMs,
    isPaused,
    playbackSpeed,
  });
  propRef.current = {
    elapsedMs,
    timelineStartedAtMs,
    timelineOffsetMs,
    isPaused,
    playbackSpeed,
  };

  // Smooth RAF timeline driver: exact wall-clock sync in live mode, exact locked ms when paused/scrubbed
  useEffect(() => {
    if (isPaused || timelineStartedAtMs === null || playbackSpeed !== 1) {
      setFilmMs(clamp(elapsedMs, 0, FILM_TOTAL_DURATION_MS));
      return;
    }

    let rafId = 0;
    let lastPaint = 0;
    const step = (ts: number) => {
      rafId = window.requestAnimationFrame(step);
      if (ts - lastPaint < 30) return; // ~33fps crisp theatre cadence with low CPU cost
      lastPaint = ts;
      const p = propRef.current;
      if (p.timelineStartedAtMs !== null && !p.isPaused && p.playbackSpeed === 1) {
        const next = clamp(
          Date.now() + p.timelineOffsetMs - p.timelineStartedAtMs,
          0,
          FILM_TOTAL_DURATION_MS
        );
        setFilmMs(next);
      }
    };
    rafId = window.requestAnimationFrame(step);
    return () => window.cancelAnimationFrame(rafId);
  }, [elapsedMs, timelineStartedAtMs, timelineOffsetMs, isPaused, playbackSpeed]);

  const scene = getFilmSceneAt(filmMs);
  const subtitle = getActiveSubtitleAt(filmMs);
  const tSec = filmMs / 1000;
  const sceneId: FilmSceneId = scene.id;

  // Symbol progress across the film (strictly story props — zero draw coupling)
  const hasSymbol1 = filmMs >= 65_200; // TESLİM
  const hasSymbol2 = filmMs >= 99_600; // DENGE
  const hasSymbol3 = filmMs >= 143_200; // İNANÇ
  const symbolsPlaced = filmMs >= 168_500;

  // ---------------------------------------------------------------------------
  // SCENES 09 (BOXES: 03:11–03:29) & 10 (FINALE: 03:29–03:40)
  // Clean warm studio framing around KapsApp's real participant board
  // ---------------------------------------------------------------------------
  if (sceneId === "boxes" || sceneId === "finale") {
    const isFinale = sceneId === "finale";
    const finaleU = isFinale ? normRange(filmMs, 209_000, 220_000) : 0;
    const titleCardOpacity = isFinale ? E.o(normRange(filmMs, 214_800, 216_400)) : 0;
    const boardDimOpacity = isFinale ? lerp(1, 0.32, E.io(normRange(filmMs, 214_600, 216_500))) : 1;

    return (
      <div
        data-testid="short-film-stage"
        data-film-scene={sceneId}
        className="relative w-full overflow-hidden rounded-2xl bg-[#09080d]"
      >
        {/* Warm fairy-lit studio backdrop */}
        <img
          src={finaleStudioImg}
          alt=""
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 h-full w-full scale-[1.14] object-cover opacity-55"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          style={{
            background: isFinale
              ? "radial-gradient(75% 65% at 50% 35%, rgba(251,191,36,0.22), rgba(7,9,18,0.82) 72%)"
              : "linear-gradient(180deg, rgba(8,10,20,0.72) 0%, rgba(7,9,18,0.86) 100%)",
          }}
        />

        {/* Restrained gold & white paper confetti in Finale */}
        {isFinale && !reducedMotion && (
          <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-20 overflow-hidden">
            {CONFETTI_PIECES.map((c) => {
              const progress = ((finaleU * 11 + c.delaySec) % c.durSec) / c.durSec;
              const yPct = -8 + progress * 114;
              const xWobble = Math.sin(progress * Math.PI * 3 + c.id) * 14;
              return (
                <span
                  key={c.id}
                  style={{
                    position: "absolute",
                    left: `${c.leftPct}%`,
                    top: `${yPct.toFixed(1)}%`,
                    width: `${c.w}px`,
                    height: `${c.h}px`,
                    borderRadius: "2px",
                    backgroundColor: c.isGold ? "#f6ca65" : "#fffbeb",
                    opacity: progress > 0.85 ? (1 - progress) * 5 : 0.78,
                    transform: `translateX(${xWobble.toFixed(1)}px) rotate(${(
                      c.rot +
                      progress * 260
                    ).toFixed(0)}deg)`,
                  }}
                />
              );
            })}
          </div>
        )}

        {/* Warm Studio Header Strip above the real participant board */}
        <div className="relative z-10 flex flex-wrap items-center justify-between gap-2 border-b border-amber-200/20 bg-[#0b0d18]/70 px-4 py-3 backdrop-blur-md sm:px-5">
          <div className="flex items-center gap-3">
            <span className="h-2.5 w-2.5 rounded-full bg-amber-300 shadow-[0_0_12px_rgba(252,211,77,0.9)]" />
            <div>
              <div className="text-[11px] font-bold uppercase tracking-[0.2em] text-amber-200/85">
                {isFinale ? "BİRLİKTE · YILBAŞI 2026" : "KAPSAPP KURA MASASI"}
              </div>
              <div className="text-sm font-extrabold text-white">
                {isFinale
                  ? "Tüm hediye kutuları mühürlendi"
                  : "Kutular sırayla mühürleniyor"}
              </div>
            </div>
          </div>

          <div className="font-mono text-xs font-bold text-amber-200 tabular-nums">
            {revealedBoxCount} / {totalParticipants} KUTU MÜHÜRLENDİ
          </div>
        </div>

        {/* Real Existing KapsApp Participant Draw Table (clean & unobstructed) */}
        <div
          className="relative z-10 p-3.5 pb-20 sm:p-5 sm:pb-24 transition-opacity duration-500"
          style={{ opacity: boardDimOpacity }}
        >
          {children}
        </div>

        {/* Stable Finale Title Composition (03:35–03:40) */}
        {isFinale && titleCardOpacity > 0.01 && (
          <div
            data-testid="finale-title-card"
            className="pointer-events-none absolute inset-0 z-30 flex flex-col items-center justify-center px-5 text-center"
            style={{ opacity: titleCardOpacity }}
          >
            <div className="max-w-xl rounded-3xl border border-amber-300/45 bg-[#090c17]/90 px-6 py-7 shadow-[0_24px_80px_rgba(0,0,0,0.88)] backdrop-blur-md sm:px-10 sm:py-9">
              <div className="text-[11px] font-bold uppercase tracking-[0.28em] text-amber-300/90">
                BİRLİKTE
              </div>
              <h2
                className="mt-2.5 text-2xl font-black tracking-tight text-amber-100 sm:text-4xl"
                style={{ fontFamily: "'Barlow Condensed', var(--font-display), sans-serif" }}
              >
                {FILM_FINAL_TITLE_TR}
              </h2>
              <p className="mt-3 text-sm font-medium text-amber-50/90 sm:text-base">
                {FILM_FINAL_SUBTITLE_TR}
              </p>
            </div>
          </div>
        )}

        {/* Synchronized Subtitle Bar */}
        <SubtitleBar cue={subtitle} />
      </div>
    );
  }

  // ---------------------------------------------------------------------------
  // SCENES 01–08: 16:9 ILLUSTRATED 2.5D MINIATURE-THEATRE STAGE
  // ---------------------------------------------------------------------------
  // Pick scene backdrop & camera framing
  const backdropSrc =
    sceneId === "opening" || sceneId === "mission"
      ? controlRoomImg
      : sceneId === "archive"
      ? ibArchiveImg
      : sceneId === "pendulum"
      ? pendulumLabImg
      : sceneId === "derby"
      ? derbyStadiumImg
      : sceneId === "return"
      ? filmMs >= 170_500
        ? finaleStudioImg
        : controlRoomImg
      : finaleStudioImg;

  // Motivated camera scale/pan per scene (quiet, intentional, zero jitter)
  let camScale = 1.14;
  let camX = 0;
  let camY = 0;

  if (!reducedMotion) {
    if (sceneId === "opening") {
      camScale = lerp(1.14, 1.18, normRange(filmMs, 0, 18_000));
    } else if (sceneId === "mission") {
      camScale = lerp(1.18, 1.14, E.o(normRange(filmMs, 18_000, 21_500)));
    } else if (sceneId === "archive") {
      const deadpanPush = E.io(normRange(filmMs, 55_400, 56_800)) - E.io(normRange(filmMs, 59_000, 60_200));
      camScale = 1.14 + deadpanPush * 0.08;
    } else if (sceneId === "pendulum") {
      // Three distinct shots for the 3 swings (89.5..93.3 wide, 93.3..97.0 low floor, 97.0..101.0 tight push-in)
      if (filmMs >= 93_300 && filmMs < 97_000) {
        camScale = 1.22;
        camY = -4;
      } else if (filmMs >= 97_000 && filmMs < 102_200) {
        camScale = 1.28;
        camY = 2;
      } else {
        camScale = 1.14;
      }
    } else if (sceneId === "derby") {
      if (filmMs >= 131_800 && filmMs < 140_100) {
        // 4-beat intercut zoom framing
        camScale = 1.24;
      } else if (filmMs >= 140_100 && filmMs < 142_200) {
        camScale = 1.18;
      } else {
        camScale = 1.14;
      }
    } else if (sceneId === "anticipation") {
      camScale = lerp(1.14, 1.24, E.io(normRange(filmMs, 180_000, 188_000)));
    } else if (sceneId === "countdown") {
      camScale = 1.24;
    }
  }

  return (
    <div
      data-testid="short-film-stage"
      data-film-scene={sceneId}
      className="relative aspect-[16/9] min-h-[290px] w-full max-h-[76vh] overflow-hidden rounded-2xl bg-[#070912] select-none sm:min-h-[400px] lg:min-h-[500px]"
    >
      {/* LAYER 1: Cohesive Illustrated 2.5D Diorama Backdrop */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 transition-transform duration-500 ease-out"
        style={{
          transform: `translate3d(${camX}%, ${camY}%, 0) scale(${camScale.toFixed(3)})`,
        }}
      >
        <img
          src={backdropSrc}
          alt=""
          className="h-full w-full object-cover"
        />
        {/* Smooth crossfade from Control Room -> Finale Studio in Return scene */}
        {sceneId === "return" && filmMs >= 169_500 && filmMs < 172_500 && (
          <img
            src={finaleStudioImg}
            alt=""
            className="absolute inset-0 h-full w-full object-cover"
            style={{ opacity: E.io(normRange(filmMs, 169_500, 172_500)) }}
          />
        )}
      </div>

      {/* LAYER 2: Theatrical Lighting & Vignette */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            sceneId === "anticipation" || sceneId === "countdown"
              ? "radial-gradient(55% 55% at 50% 48%, rgba(251,191,36,0.12), rgba(4,6,14,0.82) 78%)"
              : "radial-gradient(75% 75% at 50% 46%, rgba(0,0,0,0.06) 40%, rgba(4,6,14,0.68) 100%)",
        }}
      />

      {/* Quiet Symbol Medallion Progress (Visible only during quest scenes 02–06) */}
      {(sceneId === "mission" ||
        sceneId === "archive" ||
        sceneId === "pendulum" ||
        sceneId === "derby" ||
        (sceneId === "return" && !symbolsPlaced)) && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute right-3 top-3 z-30 flex items-center gap-2 rounded-xl border border-amber-200/25 bg-[#070a14]/75 px-2.5 py-1.5 backdrop-blur-md"
        >
          {[
            { label: "TESLİM", lit: hasSymbol1 },
            { label: "DENGE", lit: hasSymbol2 },
            { label: "İNANÇ", lit: hasSymbol3 },
          ].map((sym) => (
            <div key={sym.label} className="flex items-center gap-1 text-[10px] font-bold tracking-[0.14em]">
              <span
                className={`h-2 w-2 rounded-full transition-all duration-500 ${
                  sym.lit
                    ? "bg-amber-300 shadow-[0_0_10px_rgba(252,211,77,0.95)]"
                    : "bg-slate-600/70"
                }`}
              />
              <span className={sym.lit ? "text-amber-200" : "text-slate-400/80"}>
                {sym.label}
              </span>
            </div>
          ))}
        </div>
      )}

      {/* ===================================================================== */}
      {/* SCENE 01 (00:00–00:18): THE INTERRUPTED OPENING                       */}
      {/* ===================================================================== */}
      {sceneId === "opening" && (() => {
        const freezeActive = filmMs >= 3_600;
        const knockLeftPulse =
          filmMs >= 6_200 && filmMs < 7_100
            ? Math.sin(normRange(filmMs, 6_200, 7_100) * Math.PI)
            : 0;
        const knockRightPulse =
          filmMs >= 7_700 && filmMs < 8_600
            ? Math.sin(normRange(filmMs, 7_700, 8_600) * Math.PI)
            : 0;
        const fingersIn = E.o(normRange(filmMs, 8_500, 9_500));
        const tugX =
          !reducedMotion && filmMs >= 11_000 && filmMs < 15_200
            ? Math.sin(tSec * 8) * (filmMs >= 13_500 ? 3.5 : 1.5)
            : 0;
        const curtainU = E.io(normRange(filmMs, 15_200, 17_900));
        const fakeSec = filmMs < 1_200 ? "03" : filmMs < 2_400 ? "02" : "01";

        const renderCountdownCard = () => (
          <div className="relative flex flex-col items-center justify-center px-6 text-center">
            <div className="text-[11px] font-bold uppercase tracking-[0.26em] text-amber-300/85">
              KAPSAPP · {FILM_TITLE_TR}
            </div>
            <div className="relative mt-3 rounded-2xl border border-amber-300/35 bg-[#040a18]/90 px-8 py-5 shadow-[0_24px_60px_rgba(0,0,0,0.75)] sm:px-12 sm:py-6">
              <div className="text-[11px] font-semibold uppercase tracking-[0.2em] text-slate-400">
                YILBAŞI ÇEKİLİŞİ BAŞLIYOR
              </div>
              <div className="mt-1 font-mono text-4xl font-black tracking-[0.12em] text-amber-200 tabular-nums sm:text-6xl">
                00:00:{fakeSec}
              </div>
              <div className="mt-2.5 h-5 text-xs font-semibold text-amber-200/90 sm:text-sm">
                {freezeActive ? "Yılbaşı modülü yanıt vermiyor." : "Müzik hazırlanıyor…"}
              </div>

              {/* Uğur's Illustrated Fingers curling cleanly around OUTER LEFT edge of countdown card */}
              {fingersIn > 0.01 && (
                <svg
                  viewBox="0 0 64 110"
                  className="pointer-events-none absolute -left-5 top-1/2 h-20 w-12 -translate-y-1/2 drop-shadow-[0_6px_12px_rgba(0,0,0,0.65)] sm:-left-6 sm:h-24 sm:w-14"
                  style={{
                    opacity: fingersIn,
                    transform: `translate(${((-1 + fingersIn) * 16).toFixed(1)}px, -50%)`,
                  }}
                >
                  <defs>
                    <linearGradient id="fingerWarmL" x1="0%" y1="0%" x2="100%" y2="0%">
                      <stop offset="0%" stopColor="#c78a60" />
                      <stop offset="55%" stopColor="#ecc09a" />
                      <stop offset="100%" stopColor="#d9a177" />
                    </linearGradient>
                  </defs>
                  <g fill="url(#fingerWarmL)" stroke="#7c4727" strokeWidth="1.8">
                    <path d="M6 16 C6 11 40 10 47 16 C51 20 49 27 42 28 L6 28 Z" />
                    <path d="M4 35 C4 30 46 29 53 35 C57 39 55 46 48 47 L4 47 Z" />
                    <path d="M4 54 C4 49 45 48 52 54 C56 58 54 65 47 66 L4 66 Z" />
                    <path d="M8 73 C8 68 38 68 44 73 C48 77 46 83 40 84 L8 84 Z" />
                  </g>
                  <g fill="#fae0c8" opacity="0.65">
                    <ellipse cx="40" cy="19" rx="4.5" ry="2.5" />
                    <ellipse cx="46" cy="38" rx="4.5" ry="2.5" />
                    <ellipse cx="45" cy="57" rx="4.5" ry="2.5" />
                    <ellipse cx="37" cy="76" rx="4" ry="2.2" />
                  </g>
                </svg>
              )}

              {/* Uğur's Illustrated Fingers curling cleanly around OUTER RIGHT edge of countdown card */}
              {fingersIn > 0.01 && (
                <svg
                  viewBox="0 0 64 110"
                  className="pointer-events-none absolute -right-5 top-1/2 h-20 w-12 -translate-y-1/2 drop-shadow-[0_6px_12px_rgba(0,0,0,0.65)] sm:-right-6 sm:h-24 sm:w-14"
                  style={{
                    opacity: fingersIn,
                    transform: `translate(${((1 - fingersIn) * 16).toFixed(1)}px, -50%) scaleX(-1)`,
                  }}
                >
                  <g fill="url(#fingerWarmL)" stroke="#7c4727" strokeWidth="1.8">
                    <path d="M6 16 C6 11 40 10 47 16 C51 20 49 27 42 28 L6 28 Z" />
                    <path d="M4 35 C4 30 46 29 53 35 C57 39 55 46 48 47 L4 47 Z" />
                    <path d="M4 54 C4 49 45 48 52 54 C56 58 54 65 47 66 L4 66 Z" />
                    <path d="M8 73 C8 68 38 68 44 73 C48 77 46 83 40 84 L8 84 Z" />
                  </g>
                  <g fill="#fae0c8" opacity="0.65">
                    <ellipse cx="40" cy="19" rx="4.5" ry="2.5" />
                    <ellipse cx="46" cy="38" rx="4.5" ry="2.5" />
                    <ellipse cx="45" cy="57" rx="4.5" ry="2.5" />
                    <ellipse cx="37" cy="76" rx="4" ry="2.2" />
                  </g>
                </svg>
              )}
            </div>
          </div>
        );

        return (
          <div className="absolute inset-0 z-20 overflow-hidden" style={{ perspective: "1200px" }}>
            {curtainU <= 0.005 ? (
              /* 100% Seamless KapsApp interface until Uğur pulls it open at 15.2s */
              <div
                className="relative flex h-full w-full items-center justify-center bg-gradient-to-br from-[#071127] via-[#0a1733] to-[#050b19]"
                style={{
                  transform: `translate3d(${tugX.toFixed(2)}px, 0, 0)`,
                }}
              >
                {renderCountdownCard()}

                {/* Left Knock Ripple */}
                {knockLeftPulse > 0.01 && (
                  <div
                    className="pointer-events-none absolute left-[22%] top-[46%] h-20 w-20 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-amber-200/80"
                    style={{
                      opacity: knockLeftPulse,
                      transform: `translate(-50%, -50%) scale(${(0.7 + knockLeftPulse * 0.9).toFixed(2)})`,
                    }}
                  />
                )}

                {/* Right Knock Ripple */}
                {knockRightPulse > 0.01 && (
                  <div
                    className="pointer-events-none absolute right-[22%] top-[52%] h-20 w-20 translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-amber-200/80"
                    style={{
                      opacity: knockRightPulse,
                      transform: `translate(50%, -50%) scale(${(0.7 + knockRightPulse * 0.9).toFixed(2)})`,
                    }}
                  />
                )}
              </div>
            ) : (
              /* Interface splits and folds smoothly outward like heavy velvet theatre wings */
              <div className="absolute inset-0 flex">
                <div
                  className="relative h-full w-1/2 overflow-hidden border-r border-amber-300/35 bg-gradient-to-br from-[#071127] via-[#0a1733] to-[#050b19]"
                  style={{
                    transform: `translate3d(${(-curtainU * 40).toFixed(2)}%, 0, 0) rotateY(${(
                      curtainU * 78
                    ).toFixed(1)}deg)`,
                    transformOrigin: "left center",
                    boxShadow: "18px 0 44px rgba(0,0,0,0.85)",
                  }}
                >
                  <div className="flex h-full w-[200%] items-center justify-center">
                    {renderCountdownCard()}
                  </div>
                </div>
                <div
                  className="relative h-full w-1/2 overflow-hidden border-l border-amber-300/35 bg-gradient-to-bl from-[#071127] via-[#0a1733] to-[#050b19]"
                  style={{
                    transform: `translate3d(${(curtainU * 40).toFixed(2)}%, 0, 0) rotateY(${(
                      -curtainU * 78
                    ).toFixed(1)}deg)`,
                    transformOrigin: "right center",
                    boxShadow: "-18px 0 44px rgba(0,0,0,0.85)",
                  }}
                >
                  <div className="flex h-full w-[200%] -translate-x-1/2 items-center justify-center">
                    {renderCountdownCard()}
                  </div>
                </div>
              </div>
            )}
          </div>
        );
      })()}

      {/* ===================================================================== */}
      {/* SCENE 02 (00:18–00:42): THE MISSION — KAPSAPP KONTROL ODASI           */}
      {/* ===================================================================== */}
      {sceneId === "mission" && (() => {
        const landU = E.o(normRange(filmMs, 18_000, 19_400));
        const printerU = E.o(normRange(filmMs, 19_600, 27_800));
        const showSonraYaparim = filmMs >= 28_300;
        const ringsLitU = E.o(normRange(filmMs, 32_400, 35_000));
        const walkwayU = E.io(normRange(filmMs, 39_400, 42_000));

        const ugurX = lerp(24, 34, E.io(normRange(filmMs, 19_500, 22_500))) + walkwayU * 38;
        const ugurY = lerp(62, 87, landU);

        return (
          <div className="absolute inset-0 z-20">
            {/* Set Title Sign */}
            <div className="absolute left-3 top-3 rounded-lg border border-amber-200/25 bg-[#0a0f1e]/80 px-3 py-1 text-[11px] font-bold uppercase tracking-[0.2em] text-amber-200/90 backdrop-blur-sm">
              KapsApp Kontrol Odası
            </div>

            {/* Luminous Draw Table behind 3 Locked Brass Rings */}
            <div className="absolute left-1/2 top-[43%] -translate-x-1/2 -translate-y-1/2">
              <div className="flex items-center gap-3 sm:gap-5">
                {["TESLİM", "DENGE", "İNANÇ"].map((label, idx) => {
                  const ringGlow = clamp(ringsLitU * 3 - idx * 0.7, 0, 1);
                  return (
                    <div
                      key={label}
                      className="flex h-16 w-16 flex-col items-center justify-center rounded-full border-2 text-center transition-all duration-500 sm:h-24 sm:w-24"
                      style={{
                        borderColor: ringGlow > 0.2 ? "rgba(252,211,77,0.92)" : "rgba(180,150,95,0.45)",
                        background:
                          ringGlow > 0.2
                            ? "radial-gradient(circle, rgba(251,191,36,0.28), rgba(10,14,26,0.82))"
                            : "rgba(9,13,24,0.78)",
                        boxShadow:
                          ringGlow > 0.2 ? "0 0 28px rgba(251,191,36,0.42)" : "none",
                      }}
                    >
                      <span className="text-[9px] font-black tracking-[0.16em] text-amber-200 sm:text-xs">
                        {label}
                      </span>
                      <span className="mt-0.5 text-[8px] font-semibold text-amber-100/60 sm:text-[10px]">
                        KİLİTLİ
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Absurdly Long Printer Paper Strip ("BEKLEYEN İŞLER" -> "SONRA YAPARIM.") */}
            <div
              className="absolute right-[6%] top-[18%] w-[34%] max-w-[230px] overflow-hidden rounded-b-xl border border-amber-900/35 bg-[#f7efd8] text-[#1f1a14] shadow-[0_18px_40px_rgba(0,0,0,0.65)] transition-all duration-300"
              style={{
                maxHeight: `${Math.round(lerp(24, 240, printerU))}px`,
                opacity: printerU > 0.02 ? 1 - walkwayU * 0.6 : 0,
                transform: walkwayU > 0 ? `translate(-18%, 22%) rotate(-6deg)` : "none",
              }}
            >
              <div className="border-b border-amber-900/20 bg-amber-900/10 px-3 py-1.5 text-[10px] font-black uppercase tracking-[0.18em] text-amber-950 sm:text-xs">
                BEKLEYEN İŞLER
              </div>
              <div className="space-y-1 px-3 py-2 text-[10px] font-semibold sm:text-xs">
                <div>• IA son düzenleme</div>
                <div>• EE kaynakça</div>
                <div>• Bir küçük düzeltme daha</div>
                {/* Unreadable rhythmic paper ink texture lines */}
                <div className="space-y-1 pt-1 opacity-40" aria-hidden="true">
                  <div className="h-1 w-4/5 rounded bg-stone-600" />
                  <div className="h-1 w-3/5 rounded bg-stone-600" />
                  <div className="h-1 w-11/12 rounded bg-stone-600" />
                  <div className="h-1 w-2/3 rounded bg-stone-600" />
                </div>
                {showSonraYaparim && (
                  <div className="mt-2 border-t-2 border-dashed border-amber-900/40 pt-1.5 text-center text-xs font-black tracking-[0.14em] text-rose-800 sm:text-sm">
                    SONRA YAPARIM.
                  </div>
                )}
              </div>
            </div>

            {/* Paper strip unfolding into moving walkway into Archive (39.4s -> 42.0s) */}
            {walkwayU > 0.02 && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute bottom-[6%] left-[25%] h-10 w-[75%] origin-left rounded-l-lg border-y-2 border-amber-900/35 bg-[#f7efd8]/95 shadow-2xl"
                style={{
                  transform: `scaleX(${walkwayU.toFixed(3)}) skewX(-18deg)`,
                }}
              />
            )}

            {/* Uğur Hoca in Control Room */}
            <TheatrePuppetUgur
              xPct={ugurX}
              yPct={ugurY}
              scale={0.96}
              outfit="host"
              facing="right"
              smile={showSonraYaparim && filmMs < 32_400 ? 0.15 : 0.6}
              leanDeg={walkwayU > 0.05 ? 6 : 0}
              walkPhase={walkwayU > 0.05 ? tSec * 7 : 0}
              leftArmDeg={14}
              rightArmDeg={ringsLitU > 0.4 ? -45 : -12}
              ambientSec={tSec}
              reducedMotion={reducedMotion}
            />
          </div>
        );
      })()}

      {/* ===================================================================== */}
      {/* SCENE 03 (00:42–01:12): THE IB ARCHIVE — "BİR KÜÇÜK DÜZELTME"        */}
      {/* ===================================================================== */}
      {sceneId === "archive" && (() => {
        const ext1 = E.o(normRange(filmMs, 44_300, 45_200));
        const ext2 = E.o(normRange(filmMs, 46_000, 47_000));
        const deskWidthPct = 34 + ext1 * 12 + ext2 * 13;

        const showSonHal1 = filmMs >= 48_000;
        const showSonHal2 = filmMs >= 49_200;
        const showGercektenSon = filmMs >= 51_100;
        const isDeadpanLook = filmMs >= 55_600 && filmMs < 59_500;

        const stormU = normRange(filmMs, 59_500, 62_600);
        const alignU = E.o(normRange(filmMs, 62_600, 64_000));
        const stamped = filmMs >= 64_600;
        const morphPendulumArcU = E.io(normRange(filmMs, 70_000, 72_000));

        const ugurX =
          filmMs < 48_000
            ? lerp(20, 32, E.io(normRange(filmMs, 42_000, 47_500)))
            : filmMs < 63_200
            ? 32
            : lerp(32, 60, E.io(normRange(filmMs, 63_200, 64_600)));

        return (
          <div className="absolute inset-0 z-20">
            <div className="absolute left-3 top-3 rounded-lg border border-amber-200/25 bg-[#0a0f1e]/80 px-3 py-1 text-[11px] font-bold uppercase tracking-[0.2em] text-amber-200/90 backdrop-blur-sm">
              IB Arşivi · Bir Küçük Düzeltme
            </div>

            {/* Extending Sculpted Wooden Archive Desk with Brass Submission Stamp at Far End */}
            <div
              className="absolute bottom-[13%] left-[37%] transition-all duration-300"
              style={{ width: `${deskWidthPct.toFixed(1)}%` }}
            >
              {/* Beveled wooden tabletop */}
              <div className="relative h-4 rounded-t-md border-t border-amber-200/50 bg-gradient-to-b from-[#6e4b2c] to-[#4a301a] shadow-lg" />
              {/* Carved wooden desk apron & brass drawer pulls */}
              <div className="relative flex h-9 items-center justify-around border-t border-amber-950/60 bg-gradient-to-b from-[#3d2614] to-[#24150a] px-4 shadow-[0_14px_26px_rgba(0,0,0,0.75)] sm:h-11">
                <div className="h-1.5 w-8 rounded-full bg-amber-400/55" />
                <div className="h-1.5 w-8 rounded-full bg-amber-400/55" />
                <div className="hidden h-1.5 w-8 rounded-full bg-amber-400/55 sm:block" />
              </div>
              {/* Desk legs grounding to archive floor */}
              <div className="flex justify-between px-3">
                <div className="h-4 w-3 bg-[#1d1108]" />
                <div className="h-4 w-3 bg-[#1d1108]" />
              </div>

              {/* Crooked Folder that Uğur calmly straightens */}
              <div
                className="absolute left-5 -top-5 h-6 w-12 rounded-sm border border-amber-900/50 bg-[#e6cf9b] shadow-md transition-transform duration-500"
                style={{
                  transform: `rotate(${lerp(-18, 0, alignU).toFixed(1)}deg)`,
                }}
              />

              {/* Ornate Brass Submission Stamp at far end */}
              <div
                className="absolute right-4 -top-11 flex flex-col items-center transition-all duration-500"
                style={{
                  transform: stamped ? "translateY(-14px) scale(1.1)" : "none",
                }}
              >
                <div
                  className={`flex h-9 w-9 items-center justify-center rounded-full border-2 transition-all duration-500 ${
                    hasSymbol1
                      ? "border-amber-200 bg-amber-300/45 shadow-[0_0_26px_rgba(251,191,36,0.95)]"
                      : "border-amber-300/70 bg-gradient-to-br from-amber-600 to-amber-950"
                  }`}
                >
                  <div className="h-3.5 w-3.5 rounded-full bg-amber-200" />
                </div>
                <div className="h-2.5 w-10 rounded-sm bg-gradient-to-r from-amber-500 via-amber-300 to-amber-600 shadow" />
              </div>
            </div>

            {/* Stacked Documents: SON_HÂL -> SON_HÂL_2 -> GERÇEKTEN_SON -> TESLİM EDİLDİ */}
            {showSonHal1 && (
              <div className="absolute left-[43%] top-[34%] z-20 -translate-x-1/2 sm:left-[47%]">
                <div className="relative h-24 w-36 sm:h-28 sm:w-44">
                  <div className="absolute inset-0 rotate-[-5deg] rounded-lg border border-stone-400/60 bg-[#f6eedc] p-2.5 text-[#1c1917] shadow-lg">
                    <div className="font-mono text-[10px] font-black text-stone-700 sm:text-xs">
                      SON_HÂL
                    </div>
                  </div>
                  {showSonHal2 && (
                    <div className="absolute inset-0 translate-x-1.5 -translate-y-1.5 rotate-[3deg] rounded-lg border border-stone-400/70 bg-[#faf4e4] p-2.5 text-[#1c1917] shadow-xl">
                      <div className="font-mono text-[10px] font-black text-stone-800 sm:text-xs">
                        SON_HÂL_2
                      </div>
                    </div>
                  )}
                  {showGercektenSon && (
                    <div className="absolute inset-0 translate-x-3 -translate-y-3 rotate-[-1deg] rounded-lg border border-amber-700/50 bg-[#fffdf7] p-2.5 text-[#1c1917] shadow-2xl">
                      <div className="font-mono text-[10px] font-black text-amber-950 sm:text-xs">
                        GERÇEKTEN_SON
                      </div>
                      <div className="mt-1.5 space-y-1 opacity-35" aria-hidden="true">
                        <div className="h-1 w-4/5 rounded bg-stone-500" />
                        <div className="h-1 w-3/5 rounded bg-stone-500" />
                      </div>
                      {stamped && (
                        <div className="mt-2 inline-block rotate-[-8deg] rounded border-2 border-emerald-700 bg-emerald-50/90 px-2 py-0.5 text-[10px] font-black tracking-[0.14em] text-emerald-800 sm:text-xs">
                          TESLİM EDİLDİ
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Orbiting Paper Storm -> Calm Aligned Corridor */}
            {stormU > 0 && (
              <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-10">
                {PAPER_ORBIT_SHEETS.map((p, idx) => {
                  const angle = p.angleOffset + tSec * (reducedMotion ? 0.3 : 2.8);
                  const orbitX = 48 + Math.cos(angle) * p.radiusX;
                  const orbitY = 48 + Math.sin(angle) * p.radiusY;
                  // Aligned corridor rows when Uğur straightens the folder
                  const alignedX = idx % 2 === 0 ? 18 + (idx / 2) * 3 : 82 - (idx / 2) * 3;
                  const alignedY = 26 + (idx % 5) * 11;
                  const x = lerp(orbitX, alignedX, alignU);
                  const y = lerp(orbitY, alignedY, alignU);
                  return (
                    <div
                      key={p.id}
                      className="absolute h-7 w-5 rounded-[2px] border border-amber-900/25 bg-[#f7eed6]/90 shadow-md"
                      style={{
                        left: `${x.toFixed(1)}%`,
                        top: `${y.toFixed(1)}%`,
                        transform: `translate(-50%, -50%) rotate(${lerp(
                          p.tilt + tSec * 60,
                          0,
                          alignU
                        ).toFixed(0)}deg)`,
                        opacity: 0.9 - morphPendulumArcU * 0.7,
                      }}
                    />
                  );
                })}
              </div>
            )}

            {/* Circular Paper Ring Morphing into Pendulum Arc (01:10–01:12) */}
            {morphPendulumArcU > 0.02 && (
              <svg
                viewBox="0 0 200 120"
                className="pointer-events-none absolute inset-0 z-30 h-full w-full"
                style={{ opacity: morphPendulumArcU }}
              >
                <path
                  d="M 35 28 A 74 74 0 0 0 165 28"
                  fill="none"
                  stroke="#fcd34d"
                  strokeWidth="2.5"
                  strokeDasharray="6 4"
                />
              </svg>
            )}

            {/* Uğur Hoca in IB Archive */}
            <TheatrePuppetUgur
              xPct={ugurX}
              yPct={88}
              scale={0.96}
              outfit="host"
              facing={isDeadpanLook ? "camera" : "right"}
              smile={isDeadpanLook ? 0.08 : stamped ? 0.85 : 0.38}
              lookX={isDeadpanLook ? 0 : 0.4}
              rightArmDeg={stamped ? -62 : stormU > 0 && alignU < 0.3 ? -95 : -24}
              holdingProp={stamped ? "stamp" : showSonHal1 && !isDeadpanLook ? "folder" : "none"}
              walkPhase={filmMs >= 63_200 && filmMs < 64_600 ? tSec * 7 : 0}
              ambientSec={tSec}
              reducedMotion={reducedMotion}
            />
          </div>
        );
      })()}

      {/* ===================================================================== */}
      {/* SCENE 04 (01:12–01:50): THE PENDULUM — FINDING THE RIGHT MOMENT       */}
      {/* ===================================================================== */}
      {sceneId === "pendulum" && (() => {
        // Real rhythmic sinusoidal pendulum swing (period ~3.6s so audience feels the rhythm!)
        const omega = (Math.PI * 2) / 3.6;
        const swingAngleDeg = reducedMotion ? 16 : Math.sin((tSec - 72) * omega) * 38;
        const crystalCaught = filmMs >= 99_600;
        const stopwatchBeep = filmMs >= 81_000 && filmMs < 83_200;
        const floodlightMorphU = E.io(normRange(filmMs, 106_800, 110_000));

        // Uğur's choreography: 2 hasty misses -> watches -> breathes -> exact clean step
        let ugurX = 28;
        let leanDeg = 0;
        let rightArmDeg = -18;
        if (filmMs >= 74_800 && filmMs < 77_200) {
          ugurX = lerp(28, 41, Math.sin(normRange(filmMs, 74_800, 77_200) * Math.PI));
          leanDeg = 9;
          rightArmDeg = -85;
        } else if (filmMs >= 79_800 && filmMs < 82_000) {
          ugurX = lerp(28, 40, Math.sin(normRange(filmMs, 79_800, 82_000) * Math.PI));
          leanDeg = 8;
          rightArmDeg = -80;
        } else if (filmMs >= 97_500) {
          const stepU = E.io(normRange(filmMs, 97_500, 99_400));
          ugurX = lerp(28, 49, stepU);
          rightArmDeg = crystalCaught ? -68 : -42;
        }

        return (
          <div className="absolute inset-0 z-20">
            {/* Subtle Physics-Lab Chalkboard Easter Eggs (never a lecture!) */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute left-4 top-4 rounded-xl border border-amber-200/15 bg-[#080d18]/65 px-3 py-2 text-[11px] font-mono text-amber-100/75 backdrop-blur-sm"
            >
              <div>L = 32,9 cm</div>
              <div className="text-amber-200/65">5 salınım</div>
              <svg viewBox="0 0 88 26" className="mt-1 h-5 w-20 opacity-75">
                <line x1="2" y1="13" x2="86" y2="13" stroke="#cbd5e1" strokeWidth="0.8" opacity="0.45" />
                <path
                  d="M2 13 Q12 2 22 13 T42 13 T62 13 T82 13"
                  fill="none"
                  stroke="#fcd34d"
                  strokeWidth="1.5"
                />
              </svg>
            </div>

            {/* Giant Brass Pendulum swinging over dark reflective floor */}
            <svg
              viewBox="0 0 400 225"
              className="pointer-events-none absolute inset-0 h-full w-full overflow-visible"
            >
              <defs>
                <radialGradient id="brassPendulumBob" cx="35%" cy="32%" r="68%">
                  <stop offset="0%" stopColor="#fff7d1" />
                  <stop offset="32%" stopColor="#e6b74c" />
                  <stop offset="72%" stopColor="#9c6a1c" />
                  <stop offset="100%" stopColor="#52340b" />
                </radialGradient>
              </defs>
              {/* Sweeping golden beam morphing into stadium floodlight at end of scene */}
              <g
                style={{
                  transform: `rotate(${swingAngleDeg.toFixed(2)}deg)`,
                  transformOrigin: "200px 0px",
                }}
              >
                <polygon
                  points="200,0 142,225 258,225"
                  fill="rgba(252,211,77,0.11)"
                  opacity={0.45 + floodlightMorphU * 0.55}
                />
                <line x1="200" y1="0" x2="200" y2="152" stroke="#d4a74a" strokeWidth="2.6" />
                <circle
                  cx="200"
                  cy="154"
                  r="19"
                  fill="url(#brassPendulumBob)"
                  stroke="#fef08a"
                  strokeWidth="1.5"
                />
                <circle
                  cx="200"
                  cy="154"
                  r="12.5"
                  fill="none"
                  stroke="#fde68a"
                  strokeWidth="0.9"
                  opacity="0.5"
                />
                {/* Soft mirrored reflection on the dark lab floor */}
                <ellipse cx="200" cy="204" rx="22" ry="5" fill="#f5c65c" opacity="0.22" />
              </g>
            </svg>

            {/* Suspended Timing Crystal at center of path */}
            {!crystalCaught && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute left-1/2 top-[62%] z-20 -translate-x-1/2 -translate-y-1/2"
              >
                <div className="flex h-11 w-11 items-center justify-center rounded-full bg-amber-300/20 shadow-[0_0_32px_rgba(251,191,36,0.75)]">
                  <svg viewBox="0 0 28 36" className="h-8 w-7">
                    <polygon
                      points="14,2 25,18 14,34 3,18"
                      fill="#fde68a"
                      stroke="#f59e0b"
                      strokeWidth="1.8"
                    />
                    <polygon points="14,8 20,18 14,28 8,18" fill="#ffffff" opacity="0.85" />
                  </svg>
                </div>
              </div>
            )}

            {/* Tiny unhelpful stopwatch beep */}
            {stopwatchBeep && (
              <div className="absolute left-[38%] top-[36%] z-30 rounded-lg border border-amber-300/60 bg-[#0d1424]/90 px-2.5 py-1 font-mono text-xs font-black text-amber-200 shadow-lg">
                ⏱ Bip!
              </div>
            )}

            {/* Stadium Floodlight Beam Transition (01:47–01:50) */}
            {floodlightMorphU > 0.02 && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 z-30"
                style={{
                  background: `radial-gradient(65% 65% at 50% 25%, rgba(255,250,224,${(
                    floodlightMorphU * 0.72
                  ).toFixed(2)}), rgba(6,10,20,0) 70%)`,
                }}
              />
            )}

            {/* Uğur Hoca in Pendulum Lab */}
            <TheatrePuppetUgur
              xPct={ugurX}
              yPct={90}
              scale={0.95}
              outfit="host"
              facing="right"
              smile={crystalCaught ? 0.9 : 0.35}
              leanDeg={leanDeg}
              rightArmDeg={rightArmDeg}
              holdingProp={crystalCaught ? "crystal" : "none"}
              ambientSec={tSec}
              reducedMotion={reducedMotion}
            />
          </div>
        );
      })()}

      {/* ===================================================================== */}
      {/* SCENE 05 (01:50–02:34): THE DERBY DREAM                               */}
      {/* ===================================================================== */}
      {sceneId === "derby" && (() => {
        const isEqualized = filmMs >= 126_100;
        const isWinner = filmMs >= 141_800;
        const scoreBjk = isWinner ? 2 : isEqualized ? 1 : 0;
        const matchMin = isWinner || filmMs >= 131_500 ? "90+4'" : isEqualized ? "89'" : "86'";

        const lightsWaveU = E.o(normRange(filmMs, 143_200, 146_000));
        const inIntercut = filmMs >= 131_800 && filmMs < 140_100;
        const intercutBeat = !inIntercut
          ? -1
          : filmMs < 133_900
          ? 0 // Focused face
          : filmMs < 136_000
          ? 1 // Ball on grass
          : filmMs < 138_100
          ? 2 // Rival goalkeeper
          : 3; // Unlit stadium lamp

        // Ball flight & position across the 2 coherent football plays
        let ballX = 36;
        let ballY = 84;
        let ballScale = 1;
        let ugurX = 28;
        let ugurLean = 0;

        if (filmMs < 120_200) {
          // Loose ball rolls toward Uğur
          const u = normRange(filmMs, 118_500, 120_200);
          ballX = lerp(62, 34, u);
          ballY = 85;
        } else if (filmMs < 122_000) {
          // Clumsy first touch & balance recovery
          const u = normRange(filmMs, 120_200, 122_000);
          ballX = 34 + Math.sin(u * Math.PI) * 8;
          ballY = 85 - Math.sin(u * Math.PI) * 14;
          ugurX = lerp(28, 36, u);
          ugurLean = Math.sin(u * Math.PI * 2) * 10;
        } else if (filmMs < 125_400) {
          // Clever pass & return one-two
          const u = normRange(filmMs, 122_000, 125_400);
          ballX = u < 0.5 ? lerp(38, 60, u * 2) : lerp(60, 48, (u - 0.5) * 2);
          ballY = u < 0.5 ? lerp(85, 76, u * 2) : lerp(76, 84, (u - 0.5) * 2);
          ugurX = lerp(36, 46, u);
        } else if (filmMs < 126_400) {
          // Equalizer strike into net
          const u = E.o(normRange(filmMs, 125_400, 126_200));
          ballX = lerp(48, 89, u);
          ballY = lerp(84, 73, u) - Math.sin(u * Math.PI) * 11;
          ugurX = 46;
          ugurLean = 10;
        } else if (filmMs < 140_100) {
          // Celebration -> setup for 90+4' winner
          ballX = filmMs < 131_500 ? 89 : 44;
          ballY = filmMs < 131_500 ? 81 : 85;
          ugurX = filmMs < 131_500 ? 50 : 38;
        } else if (filmMs < 141_900) {
          // 90+4' winning shot with near-silence suspended flight!
          const u = E.io(normRange(filmMs, 140_100, 141_800));
          ballX = lerp(44, 90, u);
          ballY = lerp(85, 70, u) - Math.sin(u * Math.PI) * 16;
          ugurX = 40;
          ugurLean = 14;
        } else {
          // Goal scored -> zoom gently onto spinning football for match-cut into ornament
          const matchCutZoom = E.io(normRange(filmMs, 151_200, 154_000));
          ballX = lerp(90, 50, matchCutZoom);
          ballY = lerp(76, 52, matchCutZoom);
          ballScale = lerp(1, 2.3, matchCutZoom);
          ugurX = 52;
        }

        return (
          <div className="absolute inset-0 z-20">
            {/* Clean Stylized Scoreboard — ZERO overlapping praise banners */}
            <div
              data-testid="derby-scoreboard"
              className="absolute left-1/2 top-3 z-30 -translate-x-1/2 rounded-xl border border-amber-300/40 bg-[#070c18]/88 px-4 py-1.5 text-center shadow-xl backdrop-blur-md"
            >
              <div className="text-[10px] font-bold uppercase tracking-[0.22em] text-amber-300">
                RÜYA DERBİSİ
              </div>
              <div className="mt-0.5 flex items-center justify-center gap-2.5 font-mono text-sm font-black text-white tabular-nums sm:text-base">
                <span>BJK {scoreBjk} — 1 GS</span>
                <span className="text-amber-300">{matchMin}</span>
              </div>
            </div>

            {/* Unlit Stadium Lamp holding 3rd Symbol (İNANÇ) -> ignites in wave after 2-1 goal */}
            <div className="absolute right-[14%] top-[18%] z-20 flex flex-col items-center">
              <div
                className="flex h-12 w-12 items-center justify-center rounded-full border-2 transition-all duration-700 sm:h-14 sm:w-14"
                style={{
                  borderColor: lightsWaveU > 0.2 ? "#fef08a" : "rgba(148,163,184,0.45)",
                  background:
                    lightsWaveU > 0.2
                      ? "radial-gradient(circle, #ffffff 10%, #fde047 55%, rgba(251,191,36,0.2) 100%)"
                      : "rgba(15,23,42,0.8)",
                  boxShadow:
                    lightsWaveU > 0.2
                      ? "0 0 46px rgba(253,224,71,0.95)"
                      : "0 0 12px rgba(251,191,36,0.25)",
                }}
              >
                <span className="text-[9px] font-black tracking-wider text-amber-950">
                  {lightsWaveU > 0.2 ? "İNANÇ" : ""}
                </span>
              </div>
            </div>

            {/* Floodlight Ignition Wave across Stadium Roof (02:23–02:26) */}
            {lightsWaveU > 0.02 && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 z-10"
                style={{
                  background: `radial-gradient(85% 45% at ${(20 + lightsWaveU * 65).toFixed(
                    0
                  )}% 16%, rgba(254,240,138,${(0.32 * lightsWaveU).toFixed(2)}), transparent 68%)`,
                }}
              />
            )}

            {/* Grounded Stylized Goalpost & Goalkeeper aligned to the right grass pitch */}
            <svg
              viewBox="0 0 130 96"
              className="pointer-events-none absolute right-[2.5%] top-[61%] h-[31%] w-[19%] overflow-visible"
            >
              {/* Soft pitch contact shadow */}
              <ellipse cx="64" cy="88" rx="54" ry="7" fill="rgba(4,10,12,0.55)" />
              {/* Perspective goalpost & net grounded on green grass */}
              <path
                d="M16 24 L94 16 L114 84 L22 88 Z"
                fill="rgba(255,255,255,0.08)"
                stroke="#f1f5f9"
                strokeWidth="3.2"
                strokeLinejoin="round"
              />
              <path
                d="M36 22 L42 87 M56 20 L64 86 M76 18 L86 85 M18 44 L101 38 M20 66 L108 61"
                stroke="#e2e8f0"
                strokeWidth="1"
                opacity="0.45"
              />
              {/* Stylized rival goalkeeper crouched on goal line */}
              <g
                style={{
                  transform: isWinner
                    ? "translate(18px, 12px) rotate(26deg)"
                    : "translate(0, 0)",
                  transition: "transform 320ms ease-out",
                }}
              >
                <ellipse cx="52" cy="84" rx="11" ry="3.5" fill="rgba(0,0,0,0.45)" />
                <rect x="46" y="66" width="5" height="17" rx="2" fill="#1e293b" />
                <rect x="53" y="66" width="5" height="17" rx="2" fill="#1e293b" />
                <rect x="44" y="47" width="16" height="21" rx="5" fill="#b91c1c" stroke="#facc15" strokeWidth="1.2" />
                <circle cx="52" cy="39" r="6.5" fill="#eab78d" stroke="#7c2d12" strokeWidth="1" />
              </g>
            </svg>

            {/* Football (smooth trajectory + spins into center match-cut) */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute z-30 h-5 w-5 -translate-x-1/2 -translate-y-1/2 rounded-full border border-slate-900 bg-white shadow-[0_4px_12px_rgba(0,0,0,0.65)] sm:h-6 sm:w-6"
              style={{
                left: `${ballX.toFixed(1)}%`,
                top: `${ballY.toFixed(1)}%`,
                transform: `translate(-50%, -50%) scale(${ballScale.toFixed(2)}) rotate(${(
                  tSec * 220
                ).toFixed(0)}deg)`,
              }}
            >
              <div className="m-auto mt-1 h-2 w-2 rounded-full bg-slate-900" />
            </div>

            {/* 90+4' 4-Beat Focused Intercut Frame (clean editorial framing) */}
            {inIntercut && (
              <div className="pointer-events-none absolute inset-x-0 top-[24%] z-30 flex justify-center">
                <div className="rounded-xl border border-amber-300/45 bg-[#060a14]/82 px-4 py-2 text-xs font-bold uppercase tracking-[0.2em] text-amber-200 backdrop-blur-md">
                  {intercutBeat === 0 && "90+4' · Derin bir nefes"}
                  {intercutBeat === 1 && "90+4' · Top ayağında"}
                  {intercutBeat === 2 && "90+4' · Kaleci bekliyor"}
                  {intercutBeat === 3 && "90+4' · Sönük stat lambası"}
                </div>
              </div>
            )}

            {/* Uğur Hoca in Black-and-White #10 Jersey */}
            <TheatrePuppetUgur
              xPct={ugurX}
              yPct={90}
              scale={0.94}
              outfit="derby"
              facing="right"
              smile={isWinner || isEqualized ? 0.96 : 0.35}
              leanDeg={ugurLean}
              leftArmDeg={isWinner ? -125 : isEqualized ? -110 : 18}
              rightArmDeg={isWinner ? -130 : isEqualized ? -115 : -24}
              walkPhase={filmMs >= 119_000 && filmMs < 126_000 ? tSec * 10 : 0}
              ambientSec={tSec}
              reducedMotion={reducedMotion}
              opacity={1 - E.io(normRange(filmMs, 151_500, 153_800))}
            />
          </div>
        );
      })()}

      {/* ===================================================================== */}
      {/* SCENE 06 (02:34–03:00): THE RETURN — DÖNÜŞ VE BİRLİKTE               */}
      {/* ===================================================================== */}
      {sceneId === "return" && (() => {
        const wakeU = E.o(normRange(filmMs, 154_000, 156_500));
        const collarFix = filmMs >= 164_300 && filmMs < 167_200;
        const lockInU = E.io(normRange(filmMs, 168_200, 171_000));
        const birlikteU = E.o(normRange(filmMs, 171_200, 173_800));

        return (
          <div className="absolute inset-0 z-20">
            {/* Match-cut round ornament on desk (morphing seamlessly from the football) */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute left-1/2 top-[52%] z-20 -translate-x-1/2 -translate-y-1/2 transition-all duration-700"
              style={{
                opacity: 1 - lockInU,
                transform: `translate(-50%, -50%) scale(${lerp(2.1, 1.0, wakeU).toFixed(2)})`,
              }}
            >
              <div className="h-9 w-9 rounded-full border-2 border-amber-200 bg-gradient-to-br from-amber-200 via-amber-400 to-amber-700 shadow-[0_0_24px_rgba(251,191,36,0.75)]" />
            </div>

            {/* 3 Locks Dissolving into Single Word "BİRLİKTE" */}
            <div className="absolute inset-x-0 top-[28%] z-30 flex flex-col items-center justify-center">
              {birlikteU < 0.9 ? (
                <div
                  className="flex items-center gap-3 sm:gap-5 transition-all duration-700"
                  style={{
                    opacity: 1 - birlikteU,
                    gap: `${Math.round(lerp(20, 0, lockInU))}px`,
                  }}
                >
                  {["TESLİM", "DENGE", "İNANÇ"].map((label) => (
                    <div
                      key={label}
                      className="flex h-14 w-14 items-center justify-center rounded-full border-2 border-amber-300 bg-amber-400/20 text-[9px] font-black tracking-[0.14em] text-amber-100 shadow-[0_0_24px_rgba(251,191,36,0.55)] sm:h-20 sm:w-20 sm:text-xs"
                    >
                      {label}
                    </div>
                  ))}
                </div>
              ) : null}

              {birlikteU > 0.05 && (
                <div
                  data-testid="birlikte-emblem"
                  className="rounded-2xl border border-amber-300/35 bg-[#070a14]/78 px-6 py-2 text-center shadow-[0_14px_40px_rgba(0,0,0,0.78)] backdrop-blur-sm"
                  style={{
                    opacity: birlikteU,
                    transform: `scale(${lerp(0.92, 1, birlikteU).toFixed(3)})`,
                  }}
                >
                  <div
                    className="text-3xl font-black tracking-[0.26em] text-amber-200 drop-shadow-[0_0_24px_rgba(251,191,36,0.65)] sm:text-5xl"
                    style={{ fontFamily: "'Barlow Condensed', var(--font-display), sans-serif" }}
                  >
                    BİRLİKTE
                  </div>
                </div>
              )}
            </div>

            {/* Subtle warm Turkish brass plaque over studio console sign when finale studio fades in */}
            {filmMs >= 170_500 && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute left-[31%] top-[57.3%] z-10 rounded border border-amber-900/55 bg-[#e6cf9b] px-2.5 py-1 text-[9px] font-black tracking-[0.16em] text-[#4a2e12] shadow-md sm:text-[11px]"
              >
                YAYINDA
              </div>
            )}

            {/* Uğur Hoca waking up, straightening collar, then speaking warmly */}
            <TheatrePuppetUgur
              xPct={lerp(36, 48, lockInU)}
              yPct={89}
              scale={0.96}
              outfit="host"
              facing="camera"
              eyesClosed={filmMs < 155_800}
              smile={filmMs < 164_000 ? 0.25 : 0.82}
              headTiltDeg={filmMs < 158_500 ? -6 : 0}
              leftArmDeg={collarFix ? -65 : 12}
              rightArmDeg={collarFix ? -68 : lockInU > 0.2 && lockInU < 0.9 ? -55 : -14}
              ambientSec={tSec}
              reducedMotion={reducedMotion}
            />
          </div>
        );
      })()}

      {/* ===================================================================== */}
      {/* SCENE 07 (03:00–03:08): ANTICIPATION — BEKLEYİŞ                       */}
      {/* SCENE 08 (03:08–03:11): REAL COUNTDOWN — 3 · 2 · 1                    */}
      {/* ===================================================================== */}
      {(sceneId === "anticipation" || sceneId === "countdown") && (() => {
        const isCountdown = sceneId === "countdown";
        const mechRotDeg = reducedMotion ? 0 : (tSec - 180) * (isCountdown ? 65 : 22);
        const displayNum =
          countdownSecondsLeft > 0
            ? countdownSecondsLeft
            : Math.max(1, Math.ceil((191_000 - filmMs) / 1000));

        return (
          <div className="absolute inset-0 z-20 flex items-center justify-center">
            {/* Turning Brass Draw Mechanism */}
            <svg
              viewBox="0 0 240 240"
              className="h-52 w-52 sm:h-72 sm:w-72"
              aria-hidden="true"
            >
              <g
                style={{
                  transform: `rotate(${mechRotDeg.toFixed(1)}deg)`,
                  transformOrigin: "120px 120px",
                }}
              >
                <circle
                  cx="120"
                  cy="120"
                  r="96"
                  fill="none"
                  stroke="rgba(252,211,77,0.45)"
                  strokeWidth="2.5"
                  strokeDasharray="10 8"
                />
                <circle
                  cx="120"
                  cy="120"
                  r="74"
                  fill="rgba(8,12,24,0.62)"
                  stroke="#fcd34d"
                  strokeWidth="3"
                />
              </g>
              <g
                style={{
                  transform: `rotate(${(-mechRotDeg * 0.7).toFixed(1)}deg)`,
                  transformOrigin: "120px 120px",
                }}
              >
                <circle
                  cx="120"
                  cy="120"
                  r="58"
                  fill="none"
                  stroke="rgba(253,224,71,0.65)"
                  strokeWidth="1.8"
                  strokeDasharray="4 6"
                />
              </g>
            </svg>

            {/* Clear, Readable 3 — 2 — 1 Centered in Mechanism */}
            {isCountdown && (
              <div
                key={displayNum}
                data-testid="real-countdown-digit"
                className="nyd-countdown-number absolute flex items-center justify-center font-mono text-7xl font-black text-amber-200 tabular-nums drop-shadow-[0_0_32px_rgba(251,191,36,0.85)] sm:text-8xl"
              >
                {displayNum}
              </div>
            )}
          </div>
        );
      })()}

      {/* LAYER 4: Clean Synchronized Turkish Subtitle Track */}
      <SubtitleBar cue={subtitle} />
    </div>
  );
}
