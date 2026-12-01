import React, { useEffect, useRef, useState } from "react";
import type { DrawCinematicFx } from "../../utils/newYearDrawAudio";
import BroadcastBackdropLayer, {
  type BroadcastStageCanvasHandle,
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
  countdownMs: number;
  totalDurationMs: number;
  countdownSecondsLeft: number;
  revealedBoxCount: number;
  totalParticipants: number;
  isDemoMode: boolean;
  /** Fires synchronized broadcast FX cues (intro, wink glint, camera pull-back, table activation, finale) */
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

export default function CinematicDrawStage({
  ceremonyKey,
  status,
  elapsedMs,
  countdownMs,
  totalDurationMs,
  countdownSecondsLeft,
  revealedBoxCount,
  totalParticipants,
  isDemoMode,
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

  const [metrics, setMetrics] = useState<StageLayoutMetrics>(() =>
    computeLayoutMetrics(
      typeof window !== "undefined" ? Math.min(window.innerWidth - 32, 1392) : 1200,
      620
    )
  );
  const [reducedMotion, setReducedMotion] = useState<boolean>(() => prefersReducedMotionNow());

  // Live prop mirror for the 60fps RAF loop (prevents RAF teardown on every tick)
  const liveRef = useRef({
    ceremonyKey,
    status,
    elapsedMs,
    countdownMs,
    totalDurationMs,
    revealedBoxCount,
    totalParticipants,
    isDemoMode,
    metrics,
    reducedMotion,
    onCinematicCue,
  });
  liveRef.current = {
    ceremonyKey,
    status,
    elapsedMs,
    countdownMs,
    totalDurationMs,
    revealedBoxCount,
    totalParticipants,
    isDemoMode,
    metrics,
    reducedMotion,
    onCinematicCue,
  };

  // Track responsive container dimensions via ResizeObserver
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

  // Track prefers-reduced-motion dynamically
  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return;
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => setReducedMotion(prefersReducedMotionNow());
    mq.addEventListener?.("change", sync);
    return () => mq.removeEventListener?.("change", sync);
  }, []);

  // One-shot trigger guards & celebratory state (strictly guarded against reload/late-join replays!)
  const animRef = useRef({
    ambientTime: 0,
    lastRafTs: 0,
    lastCeremonyKey: ceremonyKey as string | null,
    lastStatus: status,
    lastPlaced: revealedBoxCount,
    shake: 0,
    activationFlash: 0,
    celebrationStartAmbient: -1,
    fired: new Set<string>(),
    initialized: false,
  });

  // Main unified 60fps broadcast animation loop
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
      const cd = Math.max(1500, live.countdownMs) / 1000; // usually 3.0s
      const dur = Math.max(cd + 3, live.totalDurationMs / 1000);
      const tCer = live.elapsedMs / 1000;

      // Handle initial mount / ceremony transitions without replaying stale late-join cues
      if (!st.initialized) {
        st.initialized = true;
        st.lastCeremonyKey = live.ceremonyKey;
        st.lastStatus = live.status;
        st.lastPlaced = live.revealedBoxCount;
        // Pre-mark cues already passed if user opened page mid-ceremony or after completion
        if (live.status === "completed") {
          st.fired.add("intro_swell");
          st.fired.add("wink_glint");
          st.fired.add("camera_whoosh");
          st.fired.add("table_activate");
          st.fired.add("finale");
        } else if (live.status === "drawing") {
          if (tCer > 0.35) st.fired.add("intro_swell");
          if (tCer > cd * 0.36) st.fired.add("wink_glint");
          if (tCer > cd * 0.56) st.fired.add("camera_whoosh");
          if (tCer > cd + 0.15) st.fired.add("table_activate");
        }
      } else if (live.ceremonyKey !== st.lastCeremonyKey) {
        st.lastCeremonyKey = live.ceremonyKey;
        st.lastPlaced = live.revealedBoxCount;
        st.fired.clear();
        st.celebrationStartAmbient = -1;
        st.activationFlash = 0;
        st.shake = 0;
        backdropRef.current?.clearFx();
        ugurRef.current?.resetSpring();
        if (live.status === "completed") {
          st.fired.add("intro_swell");
          st.fired.add("wink_glint");
          st.fired.add("camera_whoosh");
          st.fired.add("table_activate");
          st.fired.add("finale");
        }
      }

      // Detect LIVE completion transition (drawing -> completed)
      if (st.lastStatus === "drawing" && live.status === "completed" && !st.fired.has("finale")) {
        st.fired.add("finale");
        st.celebrationStartAmbient = tAmb;
        st.shake = 0.85;
        live.onCinematicCue?.("finale_celebration");
        if (!rm) {
          backdropRef.current?.triggerFlash(0.24);
          backdropRef.current?.shockNorm(0.55, 0.48, 90, 740, 0.85);
          backdropRef.current?.burstNorm(0.24, 0.25, 48, {
            kind: "confetti",
            sp: 520,
            up: 180,
            life: 2.9,
            g: 560,
            drag: 0.55,
            hue: 43,
            lit: 64,
          });
          backdropRef.current?.burstNorm(0.76, 0.25, 48, {
            kind: "confetti",
            sp: 520,
            up: 180,
            life: 2.9,
            g: 560,
            drag: 0.55,
            hue: 40,
            lit: 62,
          });
          backdropRef.current?.burstNorm(0.5, 0.38, 36, {
            kind: "spark",
            sp: 620,
            life: 0.72,
            g: 220,
            hue: 48,
            lit: 84,
            drag: 2.4,
          });
        }
      }
      st.lastStatus = live.status;

      // Subtle golden sparkle burst on live box seals (only while actively drawing)
      if (
        live.status === "drawing" &&
        live.revealedBoxCount > st.lastPlaced &&
        live.revealedBoxCount - st.lastPlaced <= 2 &&
        !rm
      ) {
        const progress =
          live.totalParticipants > 0 ? live.revealedBoxCount / live.totalParticipants : 0.5;
        const xNorm = live.metrics.isCompact
          ? 0.2 + ((live.revealedBoxCount % 2) * 0.5 + 0.15)
          : 0.34 + ((live.revealedBoxCount - 1) % 4) * 0.16;
        const yNorm = live.metrics.isCompact ? 0.55 + progress * 0.3 : 0.22 + progress * 0.62;
        backdropRef.current?.burstNorm(xNorm, yNorm, 6, {
          kind: "dust",
          sp: 110,
          life: 0.7,
          g: 40,
          hue: 44,
          w: 9,
          drag: 2.2,
        });
      }
      st.lastPlaced = live.revealedBoxCount;

      // --- 1. Determine character & camera choreography values ---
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
      let dustRate = 6;
      let lowerThirdOpacity = 0.92;

      const scaleFactor = live.metrics.rigScale / 0.455;
      const reachTargetDesktop: [number, number] = [1085, 535];
      const reachTargetCompact: [number, number] = [965, 755];
      const reachTarget = live.metrics.isCompact ? reachTargetCompact : reachTargetDesktop;
      const preLiftTarget: [number, number] = live.metrics.isCompact ? [855, 760] : [868, 725];
      const conductTarget: [number, number] = live.metrics.isCompact ? [915, 745] : [1005, 615];

      if (live.status === "waiting") {
        // Warm live studio waiting state: Uğur breathes, blinks, smiles gently beside table
        lampOn = 0.72 + Math.sin(tAmb * 0.7) * 0.08;
        snowFade = 0.76;
        dustRate = 5;
        smile = 0.34 + Math.sin(tAmb * 0.5) * 0.06;
        lowerThirdOpacity = 0.88;
      } else if (live.status === "drawing") {
        // Synchronized broadcast choreography inside [0..cd] intro & [cd..dur] live table run
        const tCloseEnd = cd * 0.48; // ~1.44s
        const tWideEnd = cd * 0.80; // ~2.40s
        const tPreStart = cd * 0.62; // ~1.86s
        const tPreEnd = cd * 0.78; // ~2.34s
        const tActivate = cd * 0.975; // ~2.925s (hand hits right as box #1 triggers at 3.00s!)
        const tRelaxStart = Math.min(dur - 1.4, cd + 3.4);
        const tRelaxEnd = Math.min(dur - 0.3, cd + 6.0);

        lampOn = evalKeyframes(tCer, [
          [0, 0.78],
          [0.45, 1.0, E.o],
          [dur, 1.0],
        ]);
        snowFade = 0.92;
        dustRate = tCer >= cd ? 14 : 9;

        // Camera: smooth zoom-in on Uğur's face -> hold for wink -> smooth pull-back to wide stage
        zoomAmount = rm
          ? 0
          : evalKeyframes(tCer, [
              [0, 0],
              [0.52, 1, E.o],
              [tCloseEnd, 1],
              [tWideEnd, 0, E.io],
              [dur, 0],
            ]);

        // Smile builds warmly on close-up and stays confident throughout the draw
        smile = evalKeyframes(tCer, [
          [0, 0.38],
          [0.2, 0.48],
          [0.68, 1.0, E.oBack],
          [tWideEnd, 0.84],
          [tActivate, 0.96],
          [dur, 0.92],
        ]);

        // Iconic wink right at the peak of the face close-up
        const winkStart = cd * 0.24; // ~0.72s
        const winkPeak1 = cd * 0.295; // ~0.885s
        const winkPeak2 = cd * 0.35; // ~1.05s
        const winkEnd = cd * 0.43; // ~1.29s
        wink = evalKeyframes(tCer, [
          [winkStart, 0],
          [winkPeak1, 1, E.o],
          [winkPeak2, 1],
          [winkEnd, 0, E.io],
        ]);

        // Lower-third emphasis during close-up & activation, subtle during full draw
        lowerThirdOpacity = evalKeyframes(tCer, [
          [0, 0.6],
          [0.4, 1.0, E.o],
          [cd + 1.8, 1.0],
          [cd + 2.8, 0.72],
        ]);

        // Torso lean & head turn toward the draw table as arm extends
        const leanNorm = evalKeyframes(tCer, [
          [tPreStart, 0],
          [tActivate, 1, E.io],
          [cd + 1.6, 0.85],
          [tRelaxStart, 0.45],
          [tRelaxEnd, 0.12],
        ]);
        leanPx = leanNorm * 16 * scaleFactor;
        leanRotDeg = leanNorm * (live.metrics.isCompact ? 4.2 : 6.8);
        headTurnExtraDeg =
          leanNorm * (live.metrics.isCompact ? 1.8 : 2.8) +
          (tCer >= cd ? Math.sin((tCer - cd) * 2.1) * 0.9 : 0);
        headNodExtraPx =
          tCer >= cd ? Math.sin((tCer - cd) * 2.75) * 2.4 : 0;

        // 2-bone IK arm path: rest -> graceful lift -> extend toward draw table -> expressive follow-through -> relaxed presenter stance
        idleArmSwingWeight = evalKeyframes(tCer, [
          [tPreStart - 0.25, 1],
          [tPreStart, 0],
          [tRelaxEnd - 0.4, 0],
          [tRelaxEnd + 0.3, 0.55],
        ]);

        if (tCer > tPreStart) {
          const gx = evalKeyframes(tCer, [
            [tPreStart, UGUR_REST_TIP[0]],
            [tPreEnd, preLiftTarget[0], E.io],
            [tActivate, reachTarget[0], E.o],
            [cd + 0.55, reachTarget[0] - 18],
            [cd + 1.4, conductTarget[0], E.io],
            [tRelaxStart, conductTarget[0] - 35],
            [tRelaxEnd, UGUR_REST_TIP[0] + 55, E.io],
          ]);
          const gy = evalKeyframes(tCer, [
            [tPreStart, UGUR_REST_TIP[1]],
            [tPreEnd, preLiftTarget[1], E.io],
            [tActivate, reachTarget[1], E.o],
            [cd + 0.55, reachTarget[1] + 16],
            [cd + 1.4, conductTarget[1], E.io],
            [tRelaxStart, conductTarget[1] + 45],
            [tRelaxEnd, UGUR_REST_TIP[1] - 60, E.io],
          ]);

          // Natural expressive presenter wave while the draw table seals boxes
          const waveWeight = evalKeyframes(tCer, [
            [cd + 0.35, 0],
            [cd + 1.0, 1],
            [tRelaxStart, 0.8],
            [tRelaxEnd, 0],
          ]);
          const waveX = Math.cos(tCer * 2.2) * 22 * waveWeight;
          const waveY = Math.sin(tCer * 2.7) * 18 * waveWeight;
          handGoalFig = [gx + waveX, gy + waveY];
        }

        // Fire one-shot synchronized audiovisual cues
        if (tCer >= 0.04 && !st.fired.has("intro_swell")) {
          st.fired.add("intro_swell");
          live.onCinematicCue?.("intro_swell");
        }

        if (tCer >= cd * 0.285 && !st.fired.has("wink_glint")) {
          st.fired.add("wink_glint");
          live.onCinematicCue?.("wink_glint");
          if (!rm) {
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
          }
        }

        if (tCer >= cd * 0.49 && !st.fired.has("camera_whoosh")) {
          st.fired.add("camera_whoosh");
          live.onCinematicCue?.("camera_whoosh");
        }

        if (tCer >= tActivate && !st.fired.has("table_activate")) {
          st.fired.add("table_activate");
          st.shake = 0.58;
          st.activationFlash = 1.0;
          live.onCinematicCue?.("table_activate");
          if (!rm) {
            const handClient = ugurRef.current?.getHandClientPos();
            const norm = handClient
              ? toStageNorm(handClient.x, handClient.y)
              : live.metrics.isCompact
              ? [0.55, 0.34]
              : [0.28, 0.48];
            if (norm) {
              backdropRef.current?.shockNorm(norm[0], norm[1], 56, 460, 0.88);
              backdropRef.current?.burstNorm(norm[0], norm[1], 28, {
                kind: "spark",
                sp: 520,
                life: 0.56,
                g: 120,
                hue: 46,
                lit: 86,
                drag: 2.6,
              });
              backdropRef.current?.burstNorm(norm[0], norm[1], 20, {
                kind: "dust",
                sp: 220,
                life: 0.95,
                g: 60,
                hue: 42,
                w: 14,
                drag: 2.0,
              });
            }
            backdropRef.current?.triggerFlash(0.16);
          }
        }
      } else {
        // Completed state: celebratory follow-through if live-finished, serene proud host on reload
        lampOn = 0.92;
        snowFade = 0.85;
        dustRate = st.celebrationStartAmbient >= 0 && tAmb - st.celebrationStartAmbient < 4 ? 18 : 7;
        smile = 0.92;
        lowerThirdOpacity = 0.82;

        if (st.celebrationStartAmbient >= 0) {
          const ct = tAmb - st.celebrationStartAmbient;
          smile = evalKeyframes(ct, [
            [0, 1.0],
            [2.4, 1.0],
            [4.5, 0.88],
          ]);
          wink = evalKeyframes(ct, [
            [0.45, 0],
            [0.62, 1, E.o],
            [0.78, 1],
            [1.02, 0, E.io],
          ]);
          const celWeight = evalKeyframes(ct, [
            [0, 1],
            [1.6, 1],
            [3.2, 0, E.io],
          ]);
          if (celWeight > 0.01) {
            idleArmSwingWeight = 1 - celWeight;
            handGoalFig = [
              lerp(UGUR_REST_TIP[0], live.metrics.isCompact ? 905 : 945, celWeight),
              lerp(UGUR_REST_TIP[1], live.metrics.isCompact ? 740 : 665, celWeight),
            ];
            leanRotDeg = celWeight * 2.2;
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

      // --- 3. Apply clip-safe responsive camera transform to world layer ---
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
        // Subtle handheld broadcast drift when zoomed in, ultra-calm at wide framing so edges never clip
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

      // Softly dim the draw table during close-up so Uğur's face & wink command full focus
      if (tableFrameRef.current) {
        const tableOpacity = lerp(1, 0.14, clamp(zoomAmount * 1.25, 0, 1));
        tableFrameRef.current.style.opacity = tableOpacity.toFixed(3);
      }

      st.shake *= Math.exp(-7 * dt);
      if (st.shake < 0.002) st.shake = 0;

      // Activation golden rim pulse around the draw table
      if (st.activationFlash > 0.001) {
        st.activationFlash *= Math.exp(-2.8 * dt);
        if (st.activationFlash < 0.004) st.activationFlash = 0;
        if (activationGlowRef.current) {
          activationGlowRef.current.style.opacity = st.activationFlash.toFixed(3);
        }
      }

      // Lower-third broadcast graphic opacity
      if (l3Ref.current) {
        l3Ref.current.style.opacity = lowerThirdOpacity.toFixed(2);
      }

      // --- 4. Step studio backdrop & FX canvas ---
      backdropRef.current?.step(tAmb, dt, {
        lampOn,
        snowFade,
        dustRate,
        reducedMotion: rm,
      });
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, []);

  const phase = getCeremonyPhase(status, elapsedMs, countdownMs);
  const showBroadcastCountdown = status === "drawing" && countdownSecondsLeft > 0;

  return (
    <section
      ref={stageRef}
      aria-label="Yılbaşı Çekilişi Canlı Yayın Sahnesi"
      className="relative w-full overflow-hidden rounded-3xl border border-amber-300/25 bg-[#04060c] shadow-[0_24px_80px_-24px_rgba(0,0,0,0.88)]"
    >
      {/* Multi-canvas broadcast studio lighting, LED wall, crowd, falling snow & FX */}
      <BroadcastBackdropLayer ref={backdropRef} reducedMotion={reducedMotion} />

      {/* Top Broadcast HUD Bar (non-obstructive LIVE badge + synchronized countdown readout) */}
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

        {/* Non-blocking cinematic countdown / live seal readout in broadcast corner */}
        <div
          aria-live="polite"
          className="flex items-center gap-2.5 rounded-xl border border-amber-300/30 bg-[#050914]/75 px-3 py-1.5 backdrop-blur-md"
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
          ) : status === "drawing" ? (
            <span className="font-mono text-xs font-bold tracking-wider text-amber-200 tabular-nums">
              MÜHÜRLENEN: {revealedBoxCount}/{totalParticipants}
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

      {/* Camera-choreographed Studio World: Uğur Uğurlu beside KapsApp's existing animated draw table */}
      <div
        ref={worldRef}
        className="relative z-20 origin-top-left will-change-transform"
        style={{ transform: "translate3d(0px, 0px, 0) scale(1)" }}
      >
        <div className="flex flex-col items-center gap-4 px-3 pb-5 pt-2 sm:px-5 sm:pb-6 md:flex-row md:items-start md:gap-5 lg:gap-6">
          {/* Uğur Uğurlu Presenter Stage Slot (top-anchored & sticky on tablet/desktop so he never drops below the fold) */}
          <div
            ref={ugurSlotRef}
            className="relative z-30 shrink-0 overflow-visible md:sticky md:top-4 md:mt-2"
            style={{
              width: `${metrics.slotW}px`,
              height: `${metrics.slotH}px`,
            }}
          >
            {/* Subtle golden halo rim behind Uğur */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-2 top-[8%] bottom-[12%] rounded-full opacity-55 blur-2xl"
              style={{
                background:
                  "radial-gradient(50% 45% at 50% 32%, rgba(243,187,76,0.28), rgba(243,187,76,0) 74%)",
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
            className="relative z-20 w-full min-w-0 flex-1 rounded-2xl border border-amber-300/20 bg-[#060c1b]/70 p-2.5 sm:p-3.5 backdrop-blur-md shadow-[0_18px_50px_-20px_rgba(0,0,0,0.85)]"
          >
            {/* Golden energy activation pulse triggered at the exact moment Uğur's hand initiates the table */}
            <div
              ref={activationGlowRef}
              aria-hidden="true"
              className="pointer-events-none absolute -inset-[2px] rounded-2xl border-2 border-amber-300 opacity-0 shadow-[0_0_48px_rgba(243,187,76,0.65),inset_0_0_32px_rgba(243,187,76,0.3)]"
            />

            {children}
          </div>
        </div>
      </div>
    </section>
  );
}
