import React, { useEffect, useRef, useState } from "react";
import type { DrawCinematicFx } from "../../utils/newYearDrawAudio";
import {
  getActiveShowMoment,
  type NewYearDrawShowPlan,
} from "../../shared/newYearDraw";
import BroadcastBackdropLayer, {
  type BroadcastStageCanvasHandle,
  type StudioLightingMode,
} from "./BroadcastStageCanvas";
import UgurCharacterRig, { type UgurRigHandle } from "./UgurCharacterRig";
import {
  E,
  UGUR_REST_TIP,
  clamp,
  evalKeyframes,
  fbm,
  getCeremonyPhase,
  lerp,
} from "./drawMath";

export interface CinematicDrawStageProps {
  /** Unique ceremony identifier (changes on new official or demo draw) */
  ceremonyKey: string | null;
  status: "waiting" | "drawing" | "completed";
  elapsedMs: number;
  /** Wall-clock start timestamp so the 60fps imperative loop runs smoothly without React re-renders */
  timelineStartedAtMs?: number | null;
  /** Clock offset (serverNow - clientNow) in ms */
  timelineOffsetMs?: number;
  countdownMs: number;
  totalDurationMs: number;
  countdownSecondsLeft: number;
  revealedBoxCount: number;
  totalParticipants: number;
  isDemoMode: boolean;
  /** Server-authoritative randomized comedy show plan */
  showPlan?: NewYearDrawShowPlan | null;
  /** Fires synchronized broadcast FX cues */
  onCinematicCue?: (cue: DrawCinematicFx) => void;
  /** KapsApp's existing 24-participant animated draw table */
  children: React.ReactNode;
}

interface StageLayoutMetrics {
  stageW: number;
  stageH: number;
  isCompact: boolean;
  slotW: number;
  slotH: number;
  rigScale: number;
  rigOffsetX: number;
  rigOffsetY: number;
}

function computeLayoutMetrics(stageW: number, stageH: number): StageLayoutMetrics {
  const w = Math.max(320, stageW);
  const h = Math.max(320, stageH);
  const isCompact = w < 768;

  if (isCompact) {
    const slotW = Math.min(220, Math.max(172, Math.round(w * 0.56)));
    const slotH = 264;
    const rigScale = Math.min((slotH - 8) / 1495, (slotW - 12) / 620);
    const rigOffsetX = slotW / 2 - 512 * rigScale;
    const rigOffsetY = slotH - 1510 * rigScale;
    return { stageW: w, stageH: h, isCompact, slotW, slotH, rigScale, rigOffsetX, rigOffsetY };
  }

  const isTablet = w < 1024;
  const slotW = isTablet ? 205 : w >= 1280 ? 270 : 235;
  const slotH = isTablet ? 430 : w >= 1280 ? 505 : 465;
  const rigScale = Math.min((slotH - 10) / 1495, (slotW - 10) / 620);
  const rigOffsetX = slotW / 2 - 512 * rigScale;
  const rigOffsetY = slotH - 1510 * rigScale;
  return { stageW: w, stageH: h, isCompact, slotW, slotH, rigScale, rigOffsetX, rigOffsetY };
}

function prefersReducedMotionNow(): boolean {
  if (typeof window === "undefined") return false;
  if (document.documentElement.getAttribute("data-reduced-motion") === "true") return true;
  return window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches ?? false;
}

function formatRemainingTime(remainingMs: number): string {
  const sec = Math.max(0, Math.ceil(remainingMs / 1000));
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

export default function CinematicDrawStage({
  ceremonyKey,
  status,
  elapsedMs,
  timelineStartedAtMs = null,
  timelineOffsetMs = 0,
  countdownMs,
  totalDurationMs,
  countdownSecondsLeft,
  revealedBoxCount,
  totalParticipants,
  isDemoMode,
  showPlan,
  onCinematicCue,
  children,
}: CinematicDrawStageProps) {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const worldRef = useRef<HTMLDivElement | null>(null);
  const ugurSlotRef = useRef<HTMLDivElement | null>(null);
  const tableFrameRef = useRef<HTMLDivElement | null>(null);
  const backdropRef = useRef<BroadcastStageCanvasHandle | null>(null);
  const ugurRef = useRef<UgurRigHandle | null>(null);
  const l3Ref = useRef<HTMLDivElement | null>(null);
  const activationGlowRef = useRef<HTMLDivElement | null>(null);
  const scanBeamRef = useRef<HTMLDivElement | null>(null);
  const flashlightRef = useRef<HTMLDivElement | null>(null);
  const letterboxTopRef = useRef<HTMLDivElement | null>(null);
  const letterboxBotRef = useRef<HTMLDivElement | null>(null);

  const [metrics, setMetrics] = useState<StageLayoutMetrics>(() =>
    computeLayoutMetrics(
      typeof window !== "undefined" ? Math.min(window.innerWidth - 32, 1392) : 1200,
      620
    )
  );
  const [reducedMotion, setReducedMotion] = useState<boolean>(() => prefersReducedMotionNow());

  // Live prop mirror for the zero-React-re-render 60fps RAF loop
  const liveRef = useRef({
    ceremonyKey,
    status,
    elapsedMs,
    timelineStartedAtMs,
    timelineOffsetMs,
    countdownMs,
    totalDurationMs,
    revealedBoxCount,
    totalParticipants,
    isDemoMode,
    showPlan,
    metrics,
    reducedMotion,
    onCinematicCue,
  });
  liveRef.current = {
    ceremonyKey,
    status,
    elapsedMs,
    timelineStartedAtMs,
    timelineOffsetMs,
    countdownMs,
    totalDurationMs,
    revealedBoxCount,
    totalParticipants,
    isDemoMode,
    showPlan,
    metrics,
    reducedMotion,
    onCinematicCue,
  };

  useEffect(() => {
    const el = stageRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const update = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 100 && rect.height > 100) {
        setMetrics(computeLayoutMetrics(rect.width, rect.height));
      }
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return;
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => setReducedMotion(prefersReducedMotionNow());
    mq.addEventListener?.("change", sync);
    return () => mq.removeEventListener?.("change", sync);
  }, []);

  // One-shot trigger guards & physics recoil state (guarded against late-join replays)
  const animRef = useRef({
    ambientTime: 0,
    lastRafTs: 0,
    lastCeremonyKey: ceremonyKey as string | null,
    lastStatus: status,
    lastPlaced: revealedBoxCount,
    shake: 0,
    activationFlash: 0,
    tableJoltX: 0,
    tableJoltVel: 0,
    celebrationStartAmbient: -1,
    fired: new Set<string>(),
    initialized: false,
  });

  // Main unified zero-jank 60fps broadcast animation loop
  useEffect(() => {
    let rafId = 0;

    const toStageNorm = (clientX: number, clientY: number): [number, number] | null => {
      const stageEl = stageRef.current;
      if (!stageEl) return null;
      const r = stageEl.getBoundingClientRect();
      if (r.width <= 1 || r.height <= 1) return null;
      return [
        clamp((clientX - r.left) / r.width, 0.04, 0.96),
        clamp((clientY - r.top) / r.height, 0.04, 0.96),
      ];
    };

    const fireOnce = (key: string, fn: () => void) => {
      const st = animRef.current;
      if (st.fired.has(key)) return;
      st.fired.add(key);
      fn();
    };

    const preMarkPassedEvents = (
      st: typeof animRef.current,
      statusNow: "waiting" | "drawing" | "completed",
      elapsedNowMs: number,
      plan?: NewYearDrawShowPlan | null
    ) => {
      if (statusNow === "completed") {
        st.fired.add("intro_swell");
        st.fired.add("real_wink_glint");
        st.fired.add("real_camera_whoosh");
        st.fired.add("table_activate");
        st.fired.add("finale");
        if (plan) {
          for (const s of plan.introSkits) {
            for (const tag of [
              "start",
              "mid",
              "impact",
              "tick1",
              "tick2",
              "tick3",
              "tick4",
              "tick5",
              "scratch",
              "z1",
              "z2",
              "z3",
              "wink",
              "vortex1",
              "vortex2",
            ]) {
              st.fired.add(`${s.id}:${tag}`);
            }
          }
          for (const ev of plan.midEvents) {
            for (const tag of ["start", "wink", "hb0", "hb1", "hb2"]) {
              st.fired.add(`${ev.id}:${tag}`);
            }
            ev.impactTimesMs?.forEach((_, idx) => st.fired.add(`${ev.id}:impact:${idx}`));
          }
        }
        return;
      }

      if (statusNow === "drawing") {
        if (elapsedNowMs > 450) st.fired.add("intro_swell");
        const cdStart = plan ? plan.countdownStartMs : 0;
        const cdDur = plan ? plan.countdownMs : 3000;
        if (elapsedNowMs > cdStart + cdDur * 0.36) st.fired.add("real_wink_glint");
        if (elapsedNowMs > cdStart + cdDur * 0.56) st.fired.add("real_camera_whoosh");
        if (elapsedNowMs > cdStart + cdDur + 150) st.fired.add("table_activate");

        if (plan) {
          for (const s of plan.introSkits) {
            const dur = Math.max(1, s.endMs - s.startMs);
            if (elapsedNowMs > s.startMs + 300) st.fired.add(`${s.id}:start`);
            if (elapsedNowMs > s.startMs + dur * 0.16) st.fired.add(`${s.id}:tick1`);
            if (elapsedNowMs > s.startMs + dur * 0.34) st.fired.add(`${s.id}:tick2`);
            if (elapsedNowMs > s.startMs + dur * 0.52) st.fired.add(`${s.id}:tick3`);
            if (elapsedNowMs > s.startMs + dur * 0.66) st.fired.add(`${s.id}:tick4`);
            if (elapsedNowMs > s.startMs + dur * 0.78) st.fired.add(`${s.id}:tick5`);
            if (elapsedNowMs > s.startMs + dur * 0.68) st.fired.add(`${s.id}:scratch`);
            if (elapsedNowMs > s.startMs + dur * 0.18) st.fired.add(`${s.id}:z1`);
            if (elapsedNowMs > s.startMs + dur * 0.4) st.fired.add(`${s.id}:z2`);
            if (elapsedNowMs > s.startMs + dur * 0.62) st.fired.add(`${s.id}:z3`);
            if (elapsedNowMs > s.startMs + dur * 0.35) st.fired.add(`${s.id}:vortex1`);
            if (elapsedNowMs > s.startMs + dur * 0.68) st.fired.add(`${s.id}:vortex2`);
            if (elapsedNowMs > s.startMs + dur * 0.74) st.fired.add(`${s.id}:wink`);
            if (s.impactMs && elapsedNowMs > s.impactMs + 200) st.fired.add(`${s.id}:impact`);
          }
          for (const ev of plan.midEvents) {
            if (elapsedNowMs > ev.startMs + 300) st.fired.add(`${ev.id}:start`);
            if (elapsedNowMs > ev.startMs + 900) st.fired.add(`${ev.id}:hb0`);
            if (elapsedNowMs > ev.startMs + 1800) st.fired.add(`${ev.id}:hb1`);
            if (elapsedNowMs > ev.startMs + 2700) st.fired.add(`${ev.id}:hb2`);
            if (elapsedNowMs > ev.endMs - 800) st.fired.add(`${ev.id}:wink`);
            ev.impactTimesMs?.forEach((tImp, idx) => {
              if (elapsedNowMs > tImp + 200) st.fired.add(`${ev.id}:impact:${idx}`);
            });
          }
        }
      }
    };

    const spawnEyeGlint = (rm: boolean) => {
      if (rm) return;
      const eyeClient = ugurRef.current?.getEyeGlintClientPos();
      const norm = eyeClient ? toStageNorm(eyeClient.x, eyeClient.y) : [0.5, 0.42];
      if (norm) {
        backdropRef.current?.burstNorm(norm[0], norm[1], 22, {
          kind: "spark",
          sp: 480,
          life: 0.48,
          g: 60,
          hue: 48,
          lit: 88,
          drag: 3.1,
        });
        backdropRef.current?.burstNorm(norm[0], norm[1], 10, {
          kind: "dust",
          sp: 150,
          life: 0.78,
          g: 0,
          hue: 48,
          w: 15,
          drag: 2.3,
        });
      }
      backdropRef.current?.triggerFlash(0.11);
    };

    const spawnHandImpact = (rm: boolean, isCompact: boolean, icy = false, intensity = 1) => {
      if (rm) return;
      const handClient = ugurRef.current?.getHandClientPos();
      const norm = handClient
        ? toStageNorm(handClient.x, handClient.y)
        : isCompact
        ? [0.55, 0.34]
        : [0.28, 0.48];
      if (norm) {
        backdropRef.current?.shockNorm(norm[0], norm[1], 56, 480 * intensity, 0.92);
        backdropRef.current?.burstNorm(norm[0], norm[1], Math.round(30 * intensity), {
          kind: "spark",
          sp: 560 * intensity,
          life: 0.58,
          g: 140,
          hue: icy ? 196 : 46,
          lit: 86,
          drag: 2.4,
        });
        backdropRef.current?.burstNorm(norm[0], norm[1], Math.round(22 * intensity), {
          kind: "dust",
          sp: 250 * intensity,
          life: 0.95,
          g: 70,
          hue: 42,
          w: 14,
          drag: 1.9,
        });
      }
      backdropRef.current?.triggerFlash(0.17 * intensity);
    };

    const tick = (ts: number) => {
      rafId = window.requestAnimationFrame(tick);
      const st = animRef.current;
      const live = liveRef.current;

      if (!st.lastRafTs) st.lastRafTs = ts;
      const dt = clamp((ts - st.lastRafTs) / 1000, 0.001, 0.05);
      st.lastRafTs = ts;
      st.ambientTime += dt;

      const tAmb = st.ambientTime;
      const rm = live.reducedMotion;
      const plan = live.showPlan ?? null;
      const cdStartMs = plan ? plan.countdownStartMs : 0;
      const cdDurMs = Math.max(1500, plan ? plan.countdownMs : live.countdownMs);
      const cdStartSec = cdStartMs / 1000;
      const cdDurSec = cdDurMs / 1000;

      // Compute exact continuous 60fps wall-clock elapsedMs without React re-renders!
      const elapsedNowMs =
        live.status === "drawing" && live.timelineStartedAtMs !== null
          ? Math.max(0, Date.now() + (live.timelineOffsetMs ?? 0) - live.timelineStartedAtMs)
          : live.elapsedMs;
      const tCer = elapsedNowMs / 1000;

      // Initialize or reset on ceremony change without replaying past cues
      if (!st.initialized) {
        st.initialized = true;
        st.lastCeremonyKey = live.ceremonyKey;
        st.lastStatus = live.status;
        st.lastPlaced = live.revealedBoxCount;
        preMarkPassedEvents(st, live.status, elapsedNowMs, plan);
      } else if (live.ceremonyKey !== st.lastCeremonyKey) {
        st.lastCeremonyKey = live.ceremonyKey;
        st.lastPlaced = live.revealedBoxCount;
        st.fired.clear();
        st.celebrationStartAmbient = -1;
        st.activationFlash = 0;
        st.shake = 0;
        st.tableJoltX = 0;
        st.tableJoltVel = 0;
        backdropRef.current?.clearFx();
        ugurRef.current?.resetSpring();
        preMarkPassedEvents(st, live.status, elapsedNowMs, plan);
      }

      // Detect LIVE completion transition (drawing -> completed)
      if (st.lastStatus === "drawing" && live.status === "completed" && !st.fired.has("finale")) {
        st.fired.add("finale");
        st.celebrationStartAmbient = tAmb;
        st.shake = 0.9;
        live.onCinematicCue?.("finale_celebration");
        if (!rm) {
          backdropRef.current?.triggerFlash(0.28);
          backdropRef.current?.shockNorm(0.55, 0.48, 90, 780, 0.9);
          backdropRef.current?.burstNorm(0.22, 0.24, 56, {
            kind: "confetti",
            sp: 540,
            up: 190,
            life: 3.1,
            g: 540,
            drag: 0.52,
            hue: 43,
            lit: 64,
          });
          backdropRef.current?.burstNorm(0.78, 0.24, 56, {
            kind: "confetti",
            sp: 540,
            up: 190,
            life: 3.1,
            g: 540,
            drag: 0.52,
            hue: 38,
            lit: 62,
          });
          backdropRef.current?.burstNorm(0.5, 0.36, 44, {
            kind: "spark",
            sp: 650,
            life: 0.78,
            g: 220,
            hue: 48,
            lit: 86,
            drag: 2.3,
          });
        }
      }
      st.lastStatus = live.status;

      // Golden sparkle burst on each live box seal
      if (
        live.status === "drawing" &&
        live.revealedBoxCount > st.lastPlaced &&
        live.revealedBoxCount - st.lastPlaced <= 3 &&
        !rm
      ) {
        const progress =
          live.totalParticipants > 0 ? live.revealedBoxCount / live.totalParticipants : 0.5;
        const xNorm = live.metrics.isCompact
          ? 0.2 + ((live.revealedBoxCount % 2) * 0.5 + 0.15)
          : 0.34 + ((live.revealedBoxCount - 1) % 4) * 0.16;
        const yNorm = live.metrics.isCompact ? 0.55 + progress * 0.3 : 0.22 + progress * 0.62;
        const isFinal3 = live.totalParticipants - live.revealedBoxCount < 3;
        backdropRef.current?.burstNorm(xNorm, yNorm, isFinal3 ? 16 : 7, {
          kind: isFinal3 ? "spark" : "dust",
          sp: isFinal3 ? 340 : 140,
          life: isFinal3 ? 0.6 : 0.68,
          g: 50,
          hue: 45,
          w: 10,
          drag: 2.2,
        });
        if (isFinal3) {
          backdropRef.current?.shockNorm(xNorm, yNorm, 24, 240, 0.65);
          st.shake = Math.max(st.shake, 0.35);
        }
      }
      st.lastPlaced = live.revealedBoxCount;

      // --- 1. Determine character, camera & lighting choreography ---
      let zoomAmount = 0;
      let smile = 0.36;
      let wink = 0;
      let leanPx = 0;
      let leanRotDeg = 0;
      let headTurnExtraDeg = 0;
      let headNodExtraPx = 0;
      let idleArmSwingWeight = 1;
      let handGoalFig: [number, number] = [UGUR_REST_TIP[0], UGUR_REST_TIP[1]];
      let lampOn = 0.76;
      let snowFade = 0.78;
      let snowSpeedScale = 1.0;
      let lightingMode: StudioLightingMode = "normal";
      let dustRate = 6;
      let lowerThirdOpacity = 0.92;
      let scanBeamOpacity = 0;
      let scanBeamPos = 0;
      let flashlightOpacity = 0;
      let flashlightX = 50;
      let flashlightY = 50;
      let letterboxPx = 0;
      let tableGlitchX = 0;

      const scaleFactor = live.metrics.rigScale / 0.455;
      const reachTarget: [number, number] = live.metrics.isCompact ? [965, 755] : [1090, 535];
      const smackTarget: [number, number] = live.metrics.isCompact ? [985, 735] : [1125, 515];
      const windupTarget: [number, number] = [665, 440];
      const preLiftTarget: [number, number] = live.metrics.isCompact ? [855, 760] : [868, 725];
      const conductTarget: [number, number] = live.metrics.isCompact ? [915, 745] : [1005, 615];

      const moment = getActiveShowMoment(live.status, elapsedNowMs, plan);

      if (live.status === "waiting") {
        lampOn = 0.72 + Math.sin(tAmb * 0.7) * 0.08;
        snowFade = 0.76;
        dustRate = 5;
        smile = 0.34 + Math.sin(tAmb * 0.5) * 0.06;
        lowerThirdOpacity = 0.88;
      } else if (live.status === "drawing") {
        fireOnce("intro_swell", () => live.onCinematicCue?.("intro_swell"));
        lampOn = 0.96;
        snowFade = 0.92;
        dustRate = 10;

        if (moment.stage === "intro_skit" && plan) {
          // --- 10 COMPLETELY DISTINCT, SNAPPY OPENING ANIMATIONS (ZERO REPEATS!) ---
          const skit = moment.introSkit;
          if (!skit) {
            smile = 0.72;
            headTurnExtraDeg = Math.sin(tAmb * 3) * 1.5;
          } else {
            const sDur = Math.max(1, skit.endMs - skit.startMs);
            const u = clamp((elapsedNowMs - skit.startMs) / sDur, 0, 1);

            if (skit.type === "mic_check") {
              // UNIQUE #1: Energetic crowd wave + live bouncing Audio Equalizer (NO zoom!)
              smile = 0.85 + Math.sin(u * Math.PI * 4) * 0.15;
              headTurnExtraDeg = Math.sin(u * Math.PI * 4) * 5.2;
              headNodExtraPx = Math.sin(u * Math.PI * 8) * 3.2;
              idleArmSwingWeight = 0;
              handGoalFig = [
                920 + Math.sin(u * Math.PI * 8) * 95,
                500 + Math.cos(u * Math.PI * 8) * 55,
              ];
              leanPx = Math.sin(u * Math.PI * 4) * 8 * scaleFactor;
              leanRotDeg = Math.sin(u * Math.PI * 4) * 3.2;
              fireOnce(`${skit.id}:start`, () => live.onCinematicCue?.("party_horn"));
            } else if (skit.type === "fake_countdown") {
              // UNIQUE #2: Giant 3-2-1-ŞAKA! punch + record scratch pullback
              if (u >= 0.12) fireOnce(`${skit.id}:tick1`, () => live.onCinematicCue?.("fake_tick"));
              if (u >= 0.3) fireOnce(`${skit.id}:tick2`, () => live.onCinematicCue?.("fake_tick"));
              if (u >= 0.48) fireOnce(`${skit.id}:tick3`, () => live.onCinematicCue?.("fake_tick"));

              if (u < 0.66) {
                lightingMode = "suspense";
                smile = 0.5;
                idleArmSwingWeight = 0;
                const reachU = clamp((u - 0.12) / 0.5, 0, 1);
                handGoalFig = [
                  lerp(UGUR_REST_TIP[0], reachTarget[0] - 20, E.io(reachU)),
                  lerp(UGUR_REST_TIP[1], reachTarget[1] + 10, E.io(reachU)),
                ];
                leanPx = reachU * 16 * scaleFactor;
                leanRotDeg = reachU * 6.0;
              } else {
                fireOnce(`${skit.id}:scratch`, () => {
                  live.onCinematicCue?.("record_scratch");
                  st.shake = 0.72;
                });
                lightingMode = "normal";
                smile = 1.0;
                idleArmSwingWeight = 0;
                handGoalFig = [770, 620];
                leanPx = -10 * scaleFactor;
                leanRotDeg = -4.2;
                headTurnExtraDeg = Math.sin(u * Math.PI * 10) * 5.0;
              }
            } else if (skit.type === "power_flicker") {
              // UNIQUE #3: Studio blackout + sweeping emergency flashlight cone + overhead switch flick! (NO table smack!)
              const impactMs = skit.impactMs ?? skit.startMs + sDur * 0.62;
              const beforeImpact = elapsedNowMs < impactMs;

              if (u >= 0.06) {
                fireOnce(`${skit.id}:start`, () => {
                  live.onCinematicCue?.("power_down");
                  st.shake = 0.45;
                });
              }

              if (beforeImpact && u >= 0.06) {
                lightingMode = "blackout";
                lampOn = 0.16;
                snowSpeedScale = 0.4;
                smile = 0.05;
                headTurnExtraDeg = Math.sin(tAmb * 11) * 6.0;
                flashlightOpacity = 0.92;
                flashlightX = 50 + Math.sin(u * Math.PI * 5.5) * 34;
                flashlightY = 46 + Math.cos(u * Math.PI * 4.0) * 22;
                // Reach UP toward studio ceiling lights
                idleArmSwingWeight = 0;
                handGoalFig = [860, 390];
                leanPx = -4 * scaleFactor;
              } else if (!beforeImpact) {
                fireOnce(`${skit.id}:impact`, () => {
                  live.onCinematicCue?.("power_up");
                  st.shake = 0.85;
                  st.activationFlash = 1.0;
                  backdropRef.current?.triggerFlash(0.32);
                  backdropRef.current?.shockNorm(0.5, 0.25, 60, 650, 0.9);
                });
                lightingMode = "normal";
                lampOn = 1.0;
                smile = 1.0;
                idleArmSwingWeight = 0;
                handGoalFig = [930, 460];
                leanRotDeg = 3.5;
              }
            } else if (skit.type === "soap_opera_zoom") {
              // UNIQUE #4: Ultra-snappy Yeşilçam 3-step snap-zoom + cinematic letterbox bars!
              lightingMode = "suspense";
              snowSpeedScale = 0.55;
              letterboxPx = u < 0.88 ? 44 : Math.round(lerp(44, 0, (u - 0.88) / 0.12));

              if (u >= 0.18) {
                fireOnce(`${skit.id}:z1`, () => {
                  live.onCinematicCue?.("dramatic_hit");
                  st.shake = 0.38;
                });
              }
              if (u >= 0.4) {
                fireOnce(`${skit.id}:z2`, () => {
                  live.onCinematicCue?.("dramatic_hit");
                  st.shake = 0.48;
                });
              }
              if (u >= 0.62) {
                fireOnce(`${skit.id}:z3`, () => {
                  live.onCinematicCue?.("dramatic_hit");
                  st.shake = 0.62;
                });
              }
              zoomAmount = rm
                ? 0
                : u < 0.18
                ? 0.15
                : u < 0.4
                ? 0.48
                : u < 0.62
                ? 0.78
                : u < 0.88
                ? 1.0
                : lerp(1.0, 0.0, (u - 0.88) / 0.12);
              smile = u < 0.62 ? 0.12 : 1.0;
              headTurnExtraDeg = u < 0.62 ? -2.5 : 3.0;
            } else if (skit.type === "fake_99_freeze") {
              // UNIQUE #5: %99 stuck loader glitch -> Uğur snaps hand up -> pops to %100 green confetti! (NO table smack!)
              const impactMs = skit.impactMs ?? skit.startMs + sDur * 0.64;
              const beforeImpact = elapsedNowMs < impactMs;

              if (u >= 0.22) {
                fireOnce(`${skit.id}:start`, () => live.onCinematicCue?.("freeze_glitch"));
              }

              if (beforeImpact) {
                lightingMode = u > 0.22 ? "suspense" : "normal";
                smile = u > 0.22 ? 0.08 : 0.55;
                headTurnExtraDeg = Math.sin(tAmb * 10) * 4.5;
                if (u > 0.22 && !rm) {
                  tableGlitchX = Math.sin(tAmb * 65) * 2.5;
                }
                idleArmSwingWeight = 0;
                handGoalFig = [840, 660];
              } else {
                fireOnce(`${skit.id}:impact`, () => {
                  live.onCinematicCue?.("wink_glint");
                  st.activationFlash = 0.85;
                  if (!rm) {
                    backdropRef.current?.burstNorm(0.6, 0.48, 30, {
                      kind: "spark",
                      sp: 520,
                      life: 0.65,
                      g: 120,
                      hue: 145,
                      lit: 72,
                      drag: 2.2,
                    });
                  }
                });
                lightingMode = "normal";
                smile = 1.0;
                idleArmSwingWeight = 0;
                handGoalFig = [920, 450];
                leanRotDeg = 4.0;
              }
            } else if (skit.type === "fairness_scan") {
              // UNIQUE #6: Fast golden laser scanner sweeping grid + orchestra conducting!
              lightingMode = "turbo";
              dustRate = 20;
              scanBeamOpacity = 0.95;
              scanBeamPos = (Math.sin(u * Math.PI * 5 - Math.PI / 2) + 1) * 50;
              smile = 0.9;
              idleArmSwingWeight = 0;
              handGoalFig = [
                conductTarget[0] + Math.cos(u * Math.PI * 6) * 65,
                conductTarget[1] + Math.sin(u * Math.PI * 6) * 80,
              ];
              leanPx = 12 * scaleFactor;
              leanRotDeg = 4.6;
              if (u >= 0.08) {
                fireOnce(`${skit.id}:start`, () => live.onCinematicCue?.("turbo_whoosh"));
              }
            } else if (skit.type === "confetti_premature") {
              // UNIQUE #7: Accidental premature confetti cannons BEFORE the draw starts!
              lightingMode = "disco";
              dustRate = 24;
              smile = 1.0;
              headTurnExtraDeg = Math.sin(u * Math.PI * 12) * 7.5; // Laughing head shake!
              idleArmSwingWeight = 0;
              handGoalFig = [
                900 + Math.sin(u * Math.PI * 10) * 85,
                520 + Math.cos(u * Math.PI * 10) * 45,
              ];
              if (u >= 0.2) {
                fireOnce(`${skit.id}:impact`, () => {
                  live.onCinematicCue?.("party_horn");
                  st.shake = 0.7;
                  if (!rm) {
                    backdropRef.current?.triggerFlash(0.2);
                    backdropRef.current?.burstNorm(0.16, 0.25, 42, {
                      kind: "confetti",
                      sp: 520,
                      up: 170,
                      life: 2.6,
                      g: 490,
                      hue: 44,
                      lit: 64,
                    });
                    backdropRef.current?.burstNorm(0.84, 0.25, 42, {
                      kind: "confetti",
                      sp: 520,
                      up: 170,
                      life: 2.6,
                      g: 490,
                      hue: 345,
                      lit: 62,
                    });
                  }
                });
              }
            } else if (skit.type === "vip_spotlight") {
              // UNIQUE #8: Champions League disco spotlights + rallying crowd pump!
              lightingMode = "disco";
              dustRate = 24;
              snowSpeedScale = 1.4;
              smile = 0.98;
              idleArmSwingWeight = 0;
              const pump = Math.abs(Math.sin(u * Math.PI * 6));
              handGoalFig = [895 + pump * 65, 590 - pump * 165];
              leanPx = (pump - 0.4) * 14 * scaleFactor;
              leanRotDeg = (pump - 0.3) * 5.2;
              fireOnce(`${skit.id}:start`, () => {
                live.onCinematicCue?.("camera_whoosh");
                if (!rm) backdropRef.current?.shockNorm(0.26, 0.42, 40, 420, 0.85);
              });
            } else if (skit.type === "shuffle_vortex") {
              // UNIQUE #9: Blizzard snowstorm + expanding golden vortex rings!
              lightingMode = "turbo";
              snowSpeedScale = 2.9;
              dustRate = 30;
              smile = 0.92;
              idleArmSwingWeight = 0;
              handGoalFig = [
                conductTarget[0] + Math.cos(tAmb * 9) * 80,
                conductTarget[1] + Math.sin(tAmb * 9) * 80,
              ];
              leanPx = 11 * scaleFactor;
              leanRotDeg = 4.4;
              fireOnce(`${skit.id}:start`, () => {
                live.onCinematicCue?.("turbo_whoosh");
                if (!rm) backdropRef.current?.shockNorm(0.62, 0.5, 40, 520, 0.9);
              });
              if (u >= 0.35) {
                fireOnce(`${skit.id}:vortex1`, () => {
                  if (!rm) backdropRef.current?.shockNorm(0.62, 0.5, 40, 560, 0.9);
                });
              }
              if (u >= 0.68) {
                fireOnce(`${skit.id}:vortex2`, () => {
                  if (!rm) backdropRef.current?.shockNorm(0.62, 0.5, 40, 620, 0.95);
                });
              }
            } else if (skit.type === "drumroll_tease") {
              // UNIQUE #10: Rapid accelerating drumroll ticks + trembling reach + cheeky pullback!
              lightingMode = "normal";
              dustRate = 16;
              if (u >= 0.14) fireOnce(`${skit.id}:tick1`, () => live.onCinematicCue?.("fake_tick"));
              if (u >= 0.32) fireOnce(`${skit.id}:tick2`, () => live.onCinematicCue?.("fake_tick"));
              if (u >= 0.48) fireOnce(`${skit.id}:tick3`, () => live.onCinematicCue?.("fake_tick"));
              if (u >= 0.6) fireOnce(`${skit.id}:tick4`, () => live.onCinematicCue?.("fake_tick"));
              if (u >= 0.7) fireOnce(`${skit.id}:tick5`, () => live.onCinematicCue?.("fake_tick"));

              const reach = u < 0.76 ? E.o(clamp(u / 0.74, 0, 1)) : lerp(1, 0, (u - 0.76) / 0.24);
              const tremble = u < 0.76 ? Math.sin(tAmb * 42) * 14 * reach : 0;
              idleArmSwingWeight = 0;
              handGoalFig = [
                lerp(UGUR_REST_TIP[0], reachTarget[0] - 18, reach) + tremble,
                lerp(UGUR_REST_TIP[1], reachTarget[1], reach) + tremble * 0.6,
              ];
              leanPx = reach * 20 * scaleFactor;
              leanRotDeg = reach * 7.2;
              smile = u < 0.76 ? 0.65 : 1.0;
              if (u >= 0.77) {
                fireOnce(`${skit.id}:scratch`, () => live.onCinematicCue?.("record_scratch"));
              }
            }
          }
        } else if (moment.stage === "real_countdown" || (!plan && tCer < cdDurSec)) {
          // --- REAL FINAL 3-2-1 COUNTDOWN + GOLDEN TABLE ACTIVATION STRIKE ---
          const localT = Math.max(0, tCer - cdStartSec);
          const tCloseEnd = cdDurSec * 0.44;
          const tWideEnd = cdDurSec * 0.76;
          const tPreStart = cdDurSec * 0.6;
          const tPreEnd = cdDurSec * 0.78;
          const tActivate = cdDurSec * 0.975;

          zoomAmount = rm
            ? 0
            : evalKeyframes(localT, [
                [0, 0],
                [0.36, 0.9, E.o],
                [tCloseEnd, 0.9],
                [tWideEnd, 0, E.io],
                [cdDurSec, 0],
              ]);

          smile = evalKeyframes(localT, [
            [0, 0.65],
            [0.45, 1.0, E.oBack],
            [cdDurSec, 0.96],
          ]);

          wink = evalKeyframes(localT, [
            [cdDurSec * 0.2, 0],
            [cdDurSec * 0.26, 1, E.o],
            [cdDurSec * 0.34, 1],
            [cdDurSec * 0.42, 0, E.io],
          ]);

          const leanNorm = evalKeyframes(localT, [
            [tPreStart, 0],
            [tActivate, 1, E.io],
          ]);
          leanPx = leanNorm * 18 * scaleFactor;
          leanRotDeg = leanNorm * (live.metrics.isCompact ? 4.5 : 7.2);
          headTurnExtraDeg = leanNorm * (live.metrics.isCompact ? 2.0 : 3.2);

          idleArmSwingWeight = evalKeyframes(localT, [
            [tPreStart - 0.15, 1],
            [tPreStart, 0],
          ]);
          if (localT > tPreStart) {
            const gx = evalKeyframes(localT, [
              [tPreStart, UGUR_REST_TIP[0]],
              [tPreEnd, preLiftTarget[0], E.io],
              [tActivate, reachTarget[0], E.o],
            ]);
            const gy = evalKeyframes(localT, [
              [tPreStart, UGUR_REST_TIP[1]],
              [tPreEnd, preLiftTarget[1], E.io],
              [tActivate, reachTarget[1], E.o],
            ]);
            handGoalFig = [gx, gy];
          }

          if (localT >= cdDurSec * 0.26) {
            fireOnce("real_wink_glint", () => {
              live.onCinematicCue?.("wink_glint");
              spawnEyeGlint(rm);
            });
          }
          if (localT >= cdDurSec * 0.46) {
            fireOnce("real_camera_whoosh", () => live.onCinematicCue?.("camera_whoosh"));
          }
          if (localT >= tActivate) {
            fireOnce("table_activate", () => {
              st.shake = 0.7;
              st.activationFlash = 1.0;
              st.tableJoltVel = 180;
              live.onCinematicCue?.("table_activate");
              spawnHandImpact(rm, live.metrics.isCompact, false, 1.0);
            });
          }
        } else {
          // --- LIVE BRISK BOX SEALING + STRICTLY UNIQUE MID-DRAW EVENTS ---
          fireOnce("table_activate", () => {
            st.shake = 0.65;
            st.activationFlash = 1.0;
            live.onCinematicCue?.("table_activate");
            spawnHandImpact(rm, live.metrics.isCompact, false, 1.0);
          });

          const sinceBoxesSec = Math.max(0, tCer - (cdStartSec + cdDurSec));
          dustRate = 14;
          smile = 0.9 + Math.sin(tAmb * 2.2) * 0.08;
          headTurnExtraDeg = 1.8 + Math.sin(sinceBoxesSec * 2.4) * 1.4;
          headNodExtraPx = Math.sin(sinceBoxesSec * 3.2) * 2.4;

          // Lively rhythmic presenter gestures as boxes seal briskly
          const gestureCycle = (Math.sin(tAmb * 1.4) + 1) * 0.5;
          idleArmSwingWeight = 0.2;
          handGoalFig = [
            lerp(UGUR_REST_TIP[0] + 45, conductTarget[0] - 20, gestureCycle),
            lerp(UGUR_REST_TIP[1] - 45, conductTarget[1] + 40, gestureCycle),
          ];
          leanPx = gestureCycle * 8 * scaleFactor;
          leanRotDeg = gestureCycle * 3.2;

          // --- MID-DRAW SPECIAL COMEDY EVENTS ---
          const midEv = moment.midEvent;
          if (midEv) {
            const evDur = Math.max(1, midEv.endMs - midEv.startMs);
            const eu = clamp((elapsedNowMs - midEv.startMs) / evDur, 0, 1);

            if (midEv.type === "freeze_whack") {
              // EXCLUSIVE ICONIC MID-DRAW FREEZE + UĞUR REACHES OVER & WHACKS THE BOX!
              fireOnce(`${midEv.id}:start`, () => {
                live.onCinematicCue?.("freeze_glitch");
                st.shake = 0.4;
              });

              const impacts = midEv.impactTimesMs ?? [midEv.startMs + evDur * 0.72];
              const finalImpactMs = impacts[impacts.length - 1];
              const isStillFrozen = elapsedNowMs < finalImpactMs;

              if (isStillFrozen) {
                lightingMode = "frozen";
                snowSpeedScale = 0; // Snow literally freezes mid-air!
                dustRate = 1;
                smile = 0.04;
                if (!rm) {
                  tableGlitchX =
                    Math.sin(tAmb * 52) * (Math.sin(tAmb * 8) > 0.25 ? 3.0 : 0.6);
                }

                let inAction = false;
                for (let k = 0; k < impacts.length; k++) {
                  const tImp = impacts[k];
                  const dtToImp = tImp - elapsedNowMs;
                  if (dtToImp <= 850 && dtToImp > 200) {
                    // SNAPPY COMICAL WIND-UP!
                    inAction = true;
                    const wu = clamp(1 - (dtToImp - 200) / 650, 0, 1);
                    idleArmSwingWeight = 0;
                    handGoalFig = [
                      lerp(UGUR_REST_TIP[0], windupTarget[0], E.io(wu)),
                      lerp(UGUR_REST_TIP[1], windupTarget[1], E.io(wu)),
                    ];
                    leanPx = lerp(4, -16, E.io(wu)) * scaleFactor;
                    leanRotDeg = lerp(2, -6.8, E.io(wu));
                    headTurnExtraDeg = 4.6;
                    break;
                  } else if (dtToImp <= 200 && dtToImp >= -220) {
                    // FAST HEROIC WHACK INTO THE DRAW TABLE!
                    inAction = true;
                    const su = clamp((200 - dtToImp) / 200, 0, 1);
                    idleArmSwingWeight = 0;
                    handGoalFig = [
                      lerp(windupTarget[0], smackTarget[0], E.o(su)),
                      lerp(windupTarget[1], smackTarget[1], E.o(su)),
                    ];
                    leanPx = lerp(-16, 30, E.o(su)) * scaleFactor;
                    leanRotDeg = lerp(-6.8, 11.8, E.o(su));
                    headTurnExtraDeg = 6.2;
                    if (dtToImp <= 25) {
                      fireOnce(`${midEv.id}:impact:${k}`, () => {
                        live.onCinematicCue?.("table_smack");
                        st.shake = k === impacts.length - 1 ? 1.5 : 1.1;
                        st.tableJoltVel = k === impacts.length - 1 ? 360 : 230;
                        spawnHandImpact(rm, live.metrics.isCompact, true, 1.15);
                      });
                    }
                    break;
                  }
                }

                if (!inAction) {
                  headTurnExtraDeg = 5.0 + Math.sin(tAmb * 8) * 2.5;
                  idleArmSwingWeight = 0;
                  handGoalFig = [830, 675];
                  leanPx = 6 * scaleFactor;
                  leanRotDeg = 2.6;
                }
              } else {
                const lastIdx = impacts.length - 1;
                fireOnce(`${midEv.id}:impact:${lastIdx}`, () => {
                  live.onCinematicCue?.("table_smack");
                  live.onCinematicCue?.("ice_shatter");
                  st.shake = 1.5;
                  st.activationFlash = 1.0;
                  st.tableJoltVel = 380;
                  spawnHandImpact(rm, live.metrics.isCompact, true, 1.25);
                });
                lightingMode = "normal";
                snowSpeedScale = 1.4;
                dustRate = 24;
                smile = 1.0;
                const postU = clamp(
                  (elapsedNowMs - finalImpactMs) / Math.max(1, midEv.endMs - finalImpactMs),
                  0,
                  1
                );
                idleArmSwingWeight = postU > 0.6 ? 0.4 : 0;
                handGoalFig = [
                  lerp(smackTarget[0], conductTarget[0], E.o(postU)),
                  lerp(smackTarget[1], conductTarget[1], E.o(postU)),
                ];
                leanPx = lerp(30, 6, E.o(postU)) * scaleFactor;
                leanRotDeg = lerp(11.8, 2.0, E.o(postU));
                wink = evalKeyframes(postU, [
                  [0.18, 0],
                  [0.32, 1, E.o],
                  [0.52, 1],
                  [0.72, 0, E.io],
                ]);
                if (postU >= 0.32) {
                  fireOnce(`${midEv.id}:wink`, () => {
                    live.onCinematicCue?.("wink_glint");
                    spawnEyeGlint(rm);
                  });
                }
              }
            } else if (midEv.type === "turbo_rush") {
              lightingMode = "turbo";
              snowSpeedScale = 2.2;
              dustRate = 28;
              smile = 1.0;
              idleArmSwingWeight = 0;
              handGoalFig = [
                conductTarget[0] + Math.cos(tAmb * 11) * 80,
                conductTarget[1] + Math.sin(tAmb * 11) * 70,
              ];
              leanPx = 16 * scaleFactor;
              leanRotDeg = 6.0;
              fireOnce(`${midEv.id}:start`, () => {
                live.onCinematicCue?.("turbo_whoosh");
                backdropRef.current?.triggerFlash(0.16);
              });
            } else if (midEv.type === "suspense_heartbeat") {
              lightingMode = "suspense";
              snowSpeedScale = 0.3;
              dustRate = 4;
              zoomAmount = rm
                ? 0
                : evalKeyframes(eu, [
                    [0, 0],
                    [0.25, 0.2, E.o],
                    [0.82, 0.24],
                    [1.0, 0, E.io],
                  ]);
              smile = 0.42;
              const hbStep = Math.floor((elapsedNowMs - midEv.startMs) / 920);
              if (hbStep >= 0 && hbStep <= 2) {
                fireOnce(`${midEv.id}:hb${hbStep}`, () => {
                  live.onCinematicCue?.("heartbeat_pulse");
                  st.shake = 0.2;
                });
              }
            } else if (midEv.type === "snowstorm_party") {
              lightingMode = "disco";
              snowSpeedScale = 2.8;
              dustRate = 30;
              smile = 1.0;
              idleArmSwingWeight = 0;
              handGoalFig = [
                920 + Math.sin(tAmb * 8) * 85,
                520 + Math.cos(tAmb * 8) * 58,
              ];
              fireOnce(`${midEv.id}:start`, () => {
                live.onCinematicCue?.("party_horn");
                if (!rm) {
                  backdropRef.current?.burstNorm(0.18, 0.28, 30, {
                    kind: "confetti",
                    sp: 460,
                    up: 140,
                    life: 2.4,
                    g: 460,
                    hue: 44,
                    lit: 64,
                  });
                  backdropRef.current?.burstNorm(0.84, 0.28, 30, {
                    kind: "confetti",
                    sp: 460,
                    up: 140,
                    life: 2.4,
                    g: 460,
                    hue: 350,
                    lit: 62,
                  });
                }
              });
            } else if (midEv.type === "ugur_photobomb") {
              zoomAmount = rm
                ? 0
                : evalKeyframes(eu, [
                    [0, 0],
                    [0.2, 0.9, E.o],
                    [0.74, 0.9],
                    [1.0, 0, E.io],
                  ]);
              smile = 1.0;
              wink = evalKeyframes(eu, [
                [0.32, 0],
                [0.42, 1, E.o],
                [0.54, 1],
                [0.66, 0, E.io],
              ]);
              fireOnce(`${midEv.id}:start`, () => live.onCinematicCue?.("camera_whoosh"));
              if (eu >= 0.42) {
                fireOnce(`${midEv.id}:wink`, () => {
                  live.onCinematicCue?.("wink_glint");
                  spawnEyeGlint(rm);
                });
              }
            } else if (midEv.type === "final_three_drama") {
              lightingMode = "turbo";
              snowSpeedScale = 1.5;
              dustRate = 24;
              smile = 0.98;
              fireOnce(`${midEv.id}:start`, () => {
                live.onCinematicCue?.("intro_swell");
              });
            }
          }
        }

        lowerThirdOpacity = zoomAmount > 0.5 ? 0.96 : 0.82;
      } else {
        // Completed state
        lampOn = 0.92;
        snowFade = 0.85;
        dustRate = st.celebrationStartAmbient >= 0 && tAmb - st.celebrationStartAmbient < 4.5 ? 20 : 7;
        smile = 0.92;
        lowerThirdOpacity = 0.82;

        if (st.celebrationStartAmbient >= 0) {
          const ct = tAmb - st.celebrationStartAmbient;
          smile = evalKeyframes(ct, [
            [0, 1.0],
            [2.8, 1.0],
            [4.8, 0.88],
          ]);
          wink = evalKeyframes(ct, [
            [0.45, 0],
            [0.62, 1, E.o],
            [0.78, 1],
            [1.02, 0, E.io],
          ]);
          const celWeight = evalKeyframes(ct, [
            [0, 1],
            [1.8, 1],
            [3.5, 0, E.io],
          ]);
          if (celWeight > 0.01) {
            idleArmSwingWeight = 1 - celWeight;
            handGoalFig = [
              lerp(UGUR_REST_TIP[0], live.metrics.isCompact ? 905 : 955, celWeight),
              lerp(UGUR_REST_TIP[1], live.metrics.isCompact ? 740 : 655, celWeight),
            ];
            leanRotDeg = celWeight * 2.4;
          }
        }
      }

      // --- 2. Update Uğur WebP rig ---
      ugurRef.current?.updateFrame({
        ambientTime: tAmb,
        dt,
        smile,
        wink,
        leanPx,
        leanRotDeg,
        headTurnExtraDeg,
        headNodExtraPx,
        handGoalFig,
        idleArmSwingWeight,
        reducedMotion: rm,
      });

      // --- 3. Update physical table recoil spring (when Uğur smacks it!) ---
      if (Math.abs(st.tableJoltX) > 0.05 || Math.abs(st.tableJoltVel) > 0.5) {
        const kSpring = 260;
        const cDamp = 15;
        const acc = -st.tableJoltX * kSpring - st.tableJoltVel * cDamp;
        st.tableJoltVel += acc * dt;
        st.tableJoltX += st.tableJoltVel * dt;
      } else {
        st.tableJoltX = 0;
        st.tableJoltVel = 0;
      }

      // --- 4. Apply clip-safe responsive camera transform ---
      if (worldRef.current && stageRef.current && ugurSlotRef.current) {
        const m = live.metrics;
        const closeupScale = m.isCompact ? 1.62 : m.stageW < 1024 ? 2.05 : 2.35;
        const slotEl = ugurSlotRef.current;
        const faceX = slotEl.offsetLeft + m.rigOffsetX + 512 * m.rigScale;
        const faceY = slotEl.offsetTop + m.rigOffsetY + 205 * m.rigScale;

        const targetX = m.stageW * 0.5;
        const targetY = m.isCompact
          ? Math.min(190, m.stageH * 0.22)
          : Math.min(m.stageH * 0.44, 285);

        const fullTx = targetX - closeupScale * faceX;
        const fullTy = targetY - closeupScale * faceY;

        const camS = lerp(1, closeupScale, zoomAmount);
        const driftAmp = rm ? 0 : zoomAmount > 0.05 ? 3.5 * zoomAmount : 0;
        const driftX = driftAmp > 0 ? fbm(tAmb * 0.35) * driftAmp : 0;
        const driftY = driftAmp > 0 ? fbm(tAmb * 0.29 + 40) * driftAmp * 0.7 : 0;
        const shakeX = rm ? 0 : (Math.random() - 0.5) * st.shake * 14;
        const shakeY = rm ? 0 : (Math.random() - 0.5) * st.shake * 11;

        const tx = lerp(0, fullTx, zoomAmount) + driftX + shakeX;
        const ty = lerp(0, fullTy, zoomAmount) + driftY + shakeY;

        if (zoomAmount <= 0.001 && st.shake <= 0.005) {
          worldRef.current.style.transform = "translate3d(0px, 0px, 0) scale(1)";
        } else {
          worldRef.current.style.transform = `translate3d(${tx.toFixed(2)}px, ${ty.toFixed(
            2
          )}px, 0) scale(${camS.toFixed(4)})`;
        }
      }

      // Dim draw table smoothly during tight close-ups + apply physical smack jolt/glitch!
      if (tableFrameRef.current) {
        const tableOpacity =
          lightingMode === "blackout"
            ? 0.24
            : lerp(1, 0.14, clamp(zoomAmount * 1.25, 0, 1));
        tableFrameRef.current.style.opacity = tableOpacity.toFixed(3);
        const shiftX = rm ? 0 : st.tableJoltX + tableGlitchX;
        tableFrameRef.current.style.transform =
          Math.abs(shiftX) > 0.05 ? `translate3d(${shiftX.toFixed(2)}px, 0, 0)` : "";
      }

      if (scanBeamRef.current) {
        scanBeamRef.current.style.opacity = scanBeamOpacity.toFixed(2);
        if (scanBeamOpacity > 0.01) {
          scanBeamRef.current.style.top = `${scanBeamPos.toFixed(1)}%`;
        }
      }

      if (flashlightRef.current) {
        flashlightRef.current.style.opacity = flashlightOpacity.toFixed(2);
        if (flashlightOpacity > 0.01) {
          flashlightRef.current.style.background = `radial-gradient(circle 160px at ${flashlightX.toFixed(
            1
          )}% ${flashlightY.toFixed(1)}%, rgba(255,244,200,0.28) 0%, rgba(4,6,12,0.82) 72%, rgba(2,4,10,0.95) 100%)`;
        }
      }

      if (letterboxTopRef.current && letterboxBotRef.current) {
        const hStr = `${letterboxPx}px`;
        if (letterboxTopRef.current.style.height !== hStr) {
          letterboxTopRef.current.style.height = hStr;
          letterboxBotRef.current.style.height = hStr;
        }
      }

      st.shake *= Math.exp(-8 * dt);
      if (st.shake < 0.002) st.shake = 0;

      if (st.activationFlash > 0.001) {
        st.activationFlash *= Math.exp(-3.2 * dt);
        if (st.activationFlash < 0.004) st.activationFlash = 0;
        if (activationGlowRef.current) {
          activationGlowRef.current.style.opacity = st.activationFlash.toFixed(3);
        }
      }

      if (l3Ref.current) {
        l3Ref.current.style.opacity = lowerThirdOpacity.toFixed(2);
      }

      // --- 5. Step studio backdrop & FX canvas ---
      backdropRef.current?.step(tAmb, dt, {
        lampOn,
        snowFade,
        dustRate,
        snowSpeedScale,
        lightingMode,
        reducedMotion: rm,
      });
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, []);

  const moment = getActiveShowMoment(status, elapsedMs, showPlan);
  const phase = getCeremonyPhase(status, elapsedMs, countdownMs);
  const showBroadcastCountdown = status === "drawing" && countdownSecondsLeft > 0;
  const remainingMs = Math.max(0, totalDurationMs - elapsedMs);

  // Compute discrete skit visual prop overlays (each skit has its OWN distinct overlay!)
  let fakeCountdownBadge: string | null = null;
  let fake99Percent: number | null = null;
  let showEqualizer = false;
  let showPowerOutageBadge = false;
  let showFairnessBadge = false;
  let showPrematureConfettiBadge = false;
  let showShuffleVortexBadge = false;
  let showTurboSpeedLines = false;

  if (status === "drawing" && moment.introSkit) {
    const s = moment.introSkit;
    const u = clamp((elapsedMs - s.startMs) / Math.max(1, s.endMs - s.startMs), 0, 1);
    if (s.type === "fake_countdown") {
      if (u >= 0.12 && u < 0.3) fakeCountdownBadge = "3";
      else if (u >= 0.3 && u < 0.48) fakeCountdownBadge = "2";
      else if (u >= 0.48 && u < 0.66) fakeCountdownBadge = "1";
      else if (u >= 0.66) fakeCountdownBadge = "ŞAKA!";
    } else if (s.type === "fake_99_freeze") {
      const imp = s.impactMs ?? s.startMs + (s.endMs - s.startMs) * 0.64;
      if (elapsedMs >= imp) fake99Percent = 100;
      else if (u < 0.22) fake99Percent = Math.min(99, Math.round((u / 0.22) * 99));
      else fake99Percent = 99;
    } else if (s.type === "mic_check") {
      showEqualizer = true;
    } else if (s.type === "power_flicker") {
      const imp = s.impactMs ?? s.startMs + (s.endMs - s.startMs) * 0.62;
      showPowerOutageBadge = u >= 0.06 && elapsedMs < imp;
    } else if (s.type === "fairness_scan") {
      showFairnessBadge = true;
    } else if (s.type === "confetti_premature") {
      showPrematureConfettiBadge = u >= 0.18;
    } else if (s.type === "shuffle_vortex") {
      showShuffleVortexBadge = true;
    }
  } else if (status === "drawing" && moment.midEvent?.type === "turbo_rush") {
    showTurboSpeedLines = true;
  }

  const isTableFrozen = status === "drawing" && moment.isFrozen;
  const showChyron =
    status === "drawing" && Boolean(moment.headline) && !showBroadcastCountdown;
  const isResumedBanner =
    status === "drawing" &&
    moment.midEvent?.type === "freeze_whack" &&
    !moment.isFrozen;

  return (
    <section
      ref={stageRef}
      aria-label="Yılbaşı Çekilişi Canlı Yayın Sahnesi"
      className={`relative w-full overflow-hidden rounded-3xl border bg-[#04060c] shadow-[0_24px_80px_-24px_rgba(0,0,0,0.88)] transition-colors duration-300 ${
        isTableFrozen ? "border-cyan-300/60" : "border-amber-300/25"
      }`}
    >
      {/* Multi-canvas broadcast studio lighting, LED wall, crowd, falling snow & FX */}
      <BroadcastBackdropLayer ref={backdropRef} reducedMotion={reducedMotion} />

      {/* Yeşilçam cinematic letterbox bars (only active during soap_opera_zoom) */}
      <div
        ref={letterboxTopRef}
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 z-[55] bg-black transition-[height] duration-200"
        style={{ height: "0px" }}
      />
      <div
        ref={letterboxBotRef}
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 bottom-0 z-[55] bg-black transition-[height] duration-200"
        style={{ height: "0px" }}
      />

      {/* Sweeping emergency flashlight cone (only active during power_flicker) */}
      <div
        ref={flashlightRef}
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-[48] opacity-0 transition-opacity duration-150"
      />

      {/* Top Broadcast HUD Bar */}
      <div className="pointer-events-none relative z-50 flex flex-wrap items-center justify-between gap-2 px-4 pt-3.5 sm:px-5 sm:pt-4">
        <div className="flex items-center gap-2.5">
          <span className="inline-flex items-center gap-2 rounded-[3px] bg-gradient-to-b from-[#e8323c] to-[#b0101c] px-2.5 py-1 text-[11px] font-bold uppercase tracking-[0.28em] text-white shadow-[0_6px_20px_rgba(200,20,32,0.45)]">
            <span className="nyd-live-dot block h-2 w-2 rounded-full bg-white" />
            <span>{isDemoMode ? "DEMO" : "CANLI"}</span>
          </span>
          <span
            className="text-xs sm:text-sm font-bold uppercase tracking-[0.22em] text-amber-100/90 drop-shadow-[0_2px_10px_rgba(0,0,0,0.9)]"
            style={{ fontFamily: "'Barlow Condensed', var(--font-display), sans-serif" }}
          >
            Yılbaşı Hediye Çekilişi 2026
          </span>
        </div>

        {/* Non-blocking cinematic countdown / live status readout in broadcast corner */}
        <div
          aria-live="polite"
          className={`flex items-center gap-2.5 rounded-xl border px-3 py-1.5 backdrop-blur-md transition-colors ${
            isTableFrozen
              ? "border-cyan-300/60 bg-cyan-950/80"
              : "border-amber-300/30 bg-[#050914]/75"
          }`}
        >
          {showBroadcastCountdown ? (
            <>
              <span className="text-[11px] font-bold uppercase tracking-[0.2em] text-amber-200/85">
                {phase === "intro_closeup" ? "YAYIN BAŞLIYOR" : "TABLO BAŞLATILIYOR"}
              </span>
              <span
                key={countdownSecondsLeft}
                className="nyd-countdown-number inline-flex h-7 min-w-[28px] items-center justify-center rounded-lg bg-gradient-to-b from-amber-300 to-amber-400 px-1.5 font-mono text-base font-black text-[#090d16] tabular-nums shadow-[0_0_18px_rgba(243,187,76,0.65)]"
              >
                {countdownSecondsLeft}
              </span>
            </>
          ) : isTableFrozen ? (
            <span className="font-mono text-xs font-extrabold tracking-wider text-cyan-200">
              ❄️ SİSTEM DONDU · UĞUR MÜDAHALE EDİYOR
            </span>
          ) : status === "drawing" && moment.stage === "intro_skit" ? (
            <span className="font-mono text-xs font-bold tracking-wider text-amber-200 tabular-nums">
              CANLI GÖSTERİ · KALAN ~{formatRemainingTime(remainingMs)}
            </span>
          ) : status === "drawing" ? (
            <span className="font-mono text-xs font-bold tracking-wider text-amber-200 tabular-nums">
              MÜHÜRLENEN: {revealedBoxCount}/{totalParticipants} · {formatRemainingTime(remainingMs)}
            </span>
          ) : status === "completed" ? (
            <span className="text-xs font-bold uppercase tracking-[0.16em] text-emerald-300">
              ÇEKİLİŞ TAMAMLANDI
            </span>
          ) : (
            <span className="text-xs font-semibold uppercase tracking-[0.16em] text-amber-200/80">
              STÜDYO HAZIR
            </span>
          )}
        </div>
      </div>

      {/* Live Broadcast Comedy Chyron Banner */}
      {showChyron && (
        <div className="pointer-events-none relative z-50 mx-4 mt-2.5 sm:mx-5">
          <div
            className={`flex flex-wrap items-center justify-between gap-2 rounded-2xl border px-4 py-2 backdrop-blur-md shadow-lg transition-colors duration-200 ${
              isTableFrozen
                ? "border-cyan-300/65 bg-cyan-950/85 text-cyan-50"
                : isResumedBanner
                ? "border-emerald-300/65 bg-emerald-950/85 text-emerald-50"
                : "border-amber-300/45 bg-[#091229]/85 text-amber-50"
            }`}
          >
            <div className="min-w-0">
              <div
                className={`text-xs sm:text-sm font-black uppercase tracking-[0.16em] ${
                  isTableFrozen
                    ? "text-cyan-200"
                    : isResumedBanner
                    ? "text-emerald-300"
                    : "text-amber-300"
                }`}
                style={{ fontFamily: "'Barlow Condensed', var(--font-display), sans-serif" }}
              >
                {isResumedBanner ? "TAMAMDIR! ÇEKİLİŞ DEVAM EDİYOR!" : moment.headline}
              </div>
              <div className="text-xs sm:text-sm font-medium text-white/90">
                {isResumedBanner
                  ? "Uğur'un efsane vuruşu işe yaradı — gizli kutular hızla mühürleniyor!"
                  : moment.subline}
              </div>
            </div>

            {fakeCountdownBadge && (
              <span className="inline-flex min-w-[54px] items-center justify-center rounded-xl bg-amber-300 px-3 py-1 font-mono text-lg font-black text-[#090d16] shadow-[0_0_24px_rgba(243,187,76,0.7)]">
                {fakeCountdownBadge}
              </span>
            )}
          </div>
        </div>
      )}

      {/* Camera-choreographed Studio World: Uğur Uğurlu beside KapsApp's existing animated draw table */}
      <div
        ref={worldRef}
        className="relative z-20 origin-top-left will-change-transform"
        style={{ transform: "translate3d(0px, 0px, 0) scale(1)" }}
      >
        <div className="flex flex-col items-center gap-4 px-3 pb-5 pt-2 sm:px-5 sm:pb-6 md:flex-row md:items-start md:gap-5 lg:gap-6">
          {/* Uğur Uğurlu Presenter Stage Slot */}
          <div
            ref={ugurSlotRef}
            className="relative z-30 shrink-0 overflow-visible md:sticky md:top-4 md:mt-2"
            style={{
              width: `${metrics.slotW}px`,
              height: `${metrics.slotH}px`,
            }}
          >
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-2 top-[8%] bottom-[12%] rounded-full opacity-55 blur-2xl"
              style={{
                background: isTableFrozen
                  ? "radial-gradient(50% 45% at 50% 32%, rgba(56,189,248,0.32), rgba(56,189,248,0) 74%)"
                  : "radial-gradient(50% 45% at 50% 32%, rgba(243,187,76,0.28), rgba(243,187,76,0) 74%)",
              }}
            />

            <UgurCharacterRig
              ref={ugurRef}
              rigScale={metrics.rigScale}
              offsetX={metrics.rigOffsetX}
              offsetY={metrics.rigOffsetY}
              className="h-full w-full"
            />

            {/* Broadcast Lower-Third Nameplate ("Uğur Uğurlu") */}
            <div
              ref={l3Ref}
              className="pointer-events-none absolute bottom-1.5 left-1/2 z-40 w-max max-w-[96%] -translate-x-1/2 transition-opacity duration-300 md:left-2 md:translate-x-0"
            >
              <div
                className="border-l-4 border-[#fff0c4] px-3 py-1"
                style={{
                  background:
                    "linear-gradient(90deg, rgba(243,187,76,0.95) 0%, rgba(243,187,76,0.68) 72%, rgba(243,187,76,0.08) 100%)",
                }}
              >
                <div
                  className="text-sm sm:text-base font-bold uppercase tracking-[0.2em] text-[#1a1206] leading-tight"
                  style={{ fontFamily: "'Barlow Condensed', var(--font-display), sans-serif" }}
                >
                  Uğur Uğurlu
                </div>
              </div>
              <div
                className="mt-0.5 bg-[#04060c]/70 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.18em] text-amber-100/85 backdrop-blur-sm"
                style={{ fontFamily: "'Barlow Condensed', var(--font-display), sans-serif" }}
              >
                Çekiliş Sunucusu · KapsApp
              </div>
            </div>
          </div>

          {/* KapsApp's Existing Animated Draw Table Frame */}
          <div
            ref={tableFrameRef}
            className={`relative z-20 w-full min-w-0 flex-1 overflow-hidden rounded-2xl border p-2.5 sm:p-3.5 backdrop-blur-md shadow-[0_18px_50px_-20px_rgba(0,0,0,0.85)] transition-colors duration-300 ${
              isTableFrozen
                ? "border-cyan-300/75 bg-[#071a2d]/85 shadow-[0_0_45px_rgba(56,189,248,0.35)]"
                : showTurboSpeedLines
                ? "border-amber-300/70 bg-[#071630]/85 shadow-[0_0_40px_rgba(251,191,36,0.3)]"
                : "border-amber-300/20 bg-[#060c1b]/70"
            }`}
          >
            {/* Golden energy activation pulse triggered when Uğur strikes the table */}
            <div
              ref={activationGlowRef}
              aria-hidden="true"
              className="pointer-events-none absolute -inset-[2px] z-30 rounded-2xl border-2 border-amber-300 opacity-0 shadow-[0_0_48px_rgba(243,187,76,0.65),inset_0_0_32px_rgba(243,187,76,0.3)]"
            />

            {/* Golden fairness scanner beam (ONLY during fairness_scan) */}
            <div
              ref={scanBeamRef}
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 z-30 h-14 -translate-y-1/2 opacity-0"
              style={{
                background:
                  "linear-gradient(180deg, transparent, rgba(243,187,76,0.42), rgba(255,244,206,0.72), rgba(243,187,76,0.42), transparent)",
              }}
            />

            {/* SKIT #1: Live Studio Audio Equalizer Overlay (mic_check) */}
            {showEqualizer && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-4 bottom-4 z-30 flex items-end justify-center gap-1.5 rounded-2xl border border-amber-300/40 bg-[#040a18]/85 px-5 py-3 backdrop-blur-sm"
              >
                {[0.5, 0.9, 0.65, 1.0, 0.45, 0.85, 0.95, 0.55, 0.8, 0.6, 0.9, 0.4].map((h, idx) => {
                  const wave = 0.25 + 0.75 * Math.abs(Math.sin(elapsedMs / 160 + idx * 0.75)) * h;
                  return (
                    <span
                      key={idx}
                      className="w-2.5 rounded-t-sm bg-gradient-to-t from-amber-500 via-amber-300 to-yellow-100 transition-all duration-75"
                      style={{ height: `${Math.round(wave * 44)}px` }}
                    />
                  );
                })}
                <span className="ml-3 font-mono text-xs font-extrabold tracking-widest text-amber-200">
                  MİKROFON AKTİF · 100 dB
                </span>
              </div>
            )}

            {/* SKIT #2: Giant Fake 3-2-1-ŞAKA! Center Overlay */}
            {fakeCountdownBadge && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center bg-[#040814]/50 backdrop-blur-[1px]"
              >
                <div className="rounded-3xl border-2 border-amber-300/80 bg-[#071128]/92 px-10 py-5 text-center shadow-[0_0_60px_rgba(243,187,76,0.55)]">
                  <div className="font-mono text-5xl sm:text-6xl font-black tracking-wider text-amber-300">
                    {fakeCountdownBadge}
                  </div>
                </div>
              </div>
            )}

            {/* SKIT #3: Power Outage Emergency Badge */}
            {showPowerOutageBadge && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center"
              >
                <div className="rounded-2xl border border-rose-400/70 bg-rose-950/90 px-6 py-3 text-center shadow-[0_0_40px_rgba(244,63,94,0.45)]">
                  <div className="font-mono text-sm font-black uppercase tracking-[0.22em] text-rose-200 animate-pulse">
                    ⚡ YEDEK JENERATÖR DEVREYE ALINIYOR
                  </div>
                </div>
              </div>
            )}

            {/* SKIT #5: Comical %99 Stuck Loader overlay */}
            {fake99Percent !== null && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center rounded-2xl bg-[#040918]/75 backdrop-blur-[2px]"
              >
                <div className="w-full max-w-sm rounded-2xl border border-amber-300/50 bg-[#07132c]/95 p-4 text-center shadow-2xl">
                  <div className="font-mono text-xs font-extrabold uppercase tracking-[0.18em] text-amber-300">
                    {fake99Percent >= 100
                      ? "KURA MOTORU HAZIR! (%100)"
                      : "KURA MOTORU YÜKLENİYOR..."}
                  </div>
                  <div className="mt-2.5 h-3 w-full overflow-hidden rounded-full bg-white/10">
                    <div
                      className={`h-full rounded-full transition-all duration-150 ${
                        fake99Percent >= 100
                          ? "bg-gradient-to-r from-emerald-400 to-amber-300"
                          : "bg-gradient-to-r from-cyan-400 to-amber-300"
                      }`}
                      style={{ width: `${fake99Percent}%` }}
                    />
                  </div>
                  <div className="mt-2 font-mono text-xl font-black text-white tabular-nums">
                    %{fake99Percent}
                  </div>
                </div>
              </div>
            )}

            {/* SKIT #6: Fairness Laser Readout Badge */}
            {showFairnessBadge && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-4 top-4 z-30 flex justify-center"
              >
                <div className="rounded-xl border border-emerald-300/60 bg-emerald-950/90 px-4 py-1.5 font-mono text-xs font-black tracking-[0.16em] text-emerald-200 shadow-lg">
                  TORPİL: %0,00 · EŞİT OLASILIK ONAYLANDI ✓
                </div>
              </div>
            )}

            {/* SKIT #7: Premature Confetti Alert */}
            {showPrematureConfettiBadge && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center"
              >
                <div className="rounded-2xl border-2 border-amber-300/75 bg-[#08132d]/92 px-6 py-3.5 text-center shadow-[0_0_45px_rgba(251,191,36,0.45)]">
                  <div className="font-mono text-base sm:text-lg font-black tracking-[0.16em] text-amber-300">
                    🎉 DURUN! DAHA BAŞLAMADIK!
                  </div>
                </div>
              </div>
            )}

            {/* SKIT #9: Shuffle Vortex Readout */}
            {showShuffleVortexBadge && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center"
              >
                <div className="rounded-2xl border border-sky-300/65 bg-[#06142e]/90 px-6 py-3 text-center shadow-[0_0_40px_rgba(56,189,248,0.4)]">
                  <div className="font-mono text-sm sm:text-base font-black tracking-[0.18em] text-sky-200">
                    🌀 {totalParticipants} İSİM SON SÜRAT KARIŞTIRILIYOR!
                  </div>
                </div>
              </div>
            )}

            {/* MID-DRAW: Turbo Rush Speed Banner */}
            {showTurboSpeedLines && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-4 top-3 z-30 flex justify-center"
              >
                <div className="rounded-xl border border-amber-300/70 bg-amber-400/20 px-4 py-1 font-mono text-xs font-black tracking-[0.22em] text-amber-200 backdrop-blur-sm">
                  ⚡ TURBO MODU AKTİF · SERİ MÜHÜRLEME ⚡
                </div>
              </div>
            )}

            {/* MID-DRAW EXCLUSIVE: Icy Freeze Overlay (freeze_whack) */}
            {isTableFrozen && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center rounded-2xl border-2 border-cyan-300/70 bg-cyan-400/12 backdrop-blur-[1.5px]"
              >
                <div className="rounded-2xl border border-cyan-200/70 bg-[#041426]/90 px-5 py-3 text-center shadow-[0_12px_40px_rgba(14,165,233,0.45)]">
                  <div className="font-mono text-sm sm:text-base font-black tracking-[0.18em] text-cyan-200">
                    ❄️ TABLO DONDU!
                  </div>
                  <div className="mt-0.5 text-xs font-semibold text-cyan-100/90">
                    Uğur uzanıp kutuya vuruyor...
                  </div>
                </div>
              </div>
            )}

            {children}
          </div>
        </div>
      </div>
    </section>
  );
}
