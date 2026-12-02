import React, { forwardRef, useEffect, useImperativeHandle, useRef } from "react";
import rawAssets from "../../assets/ugurDrawAssets.json";
import { E, clamp, lerp } from "./drawMath";

interface AssetLayer {
  src: string;
  box: number[];
}
interface AssetSequence {
  frames: string[];
  box: number[];
}
interface UgurAssetsSubset {
  body: AssetLayer;
  head: AssetLayer;
  mouth: AssetSequence;
  eye: AssetSequence;
}

const A = rawAssets as unknown as UgurAssetsSubset;

export interface DerbyDreamFrameInput {
  mode: "hidden" | "shatter_sleep" | "dream" | "wakeup";
  /** 0..1 progress inside Act 1 (KapsApp Shatter -> Big-Head Sleep -> White Fade) */
  shatterU: number;
  /** 0..1 progress inside Act 2 (Extended Beşiktaş 2-1 Comeback Derby Dream) */
  dreamU: number;
  /** 0..1 progress inside Act 3 (Thought-Bubble Pop Wake-Up) */
  wakeupU: number;
  ambientTime: number;
  reducedMotion: boolean;
}

export interface DerbyDreamCanvasHandle {
  renderFrame: (input: DerbyDreamFrameInput) => void;
}

interface ShardSpec {
  id: number;
  x0: number;
  y0: number;
  vx: number;
  vy: number;
  w: number;
  h: number;
  rot0: number;
  vrot: number;
  fill: string;
  border: string;
  isGold: boolean;
}

const SHARD_SPECS: ShardSpec[] = Array.from({ length: 48 }, (_, i) => {
  const col = i % 8;
  const row = Math.floor(i / 8);
  const cx = (col + 0.5) / 8;
  const cy = (row + 0.5) / 6;
  const dx = cx - 0.5;
  const dy = cy - 0.52;
  const dist = Math.max(0.08, Math.hypot(dx, dy));
  const s = ((i + 1) * 2654435761) >>> 0;
  const r1 = (s % 1000) / 1000;
  const r2 = ((s >> 9) % 1000) / 1000;
  const isSidebar = col <= 1;
  const isPromo = row === 2 || row === 3;
  return {
    id: i,
    x0: cx,
    y0: cy,
    vx: (dx / dist) * (0.45 + r1 * 0.95) + (r2 - 0.5) * 0.25,
    vy: (dy / dist) * (0.4 + r2 * 0.8) - 0.28,
    w: 0.13 + r1 * 0.04,
    h: 0.17 + r2 * 0.04,
    rot0: (r1 - 0.5) * 0.2,
    vrot: (r2 - 0.5) * 11,
    fill: isSidebar
      ? "#110a24"
      : isPromo
      ? "#0b1938"
      : (col + row) % 2 === 0
      ? "#160d2e"
      : "#100a22",
    border: isPromo ? "rgba(250, 204, 21, 0.72)" : "rgba(167, 139, 250, 0.45)",
    isGold: isPromo && col >= 2 && col <= 6,
  };
});

interface ConfettiSpec {
  seed: number;
  x0: number;
  y0: number;
  vx: number;
  vy: number;
  size: number;
  spin: number;
  color: string;
}

const CONFETTI_SPECS: ConfettiSpec[] = Array.from({ length: 96 }, (_, i) => {
  const s = (i * 2654435761) >>> 0;
  const r1 = (s % 1000) / 1000;
  const r2 = ((s >> 8) % 1000) / 1000;
  const r3 = ((s >> 16) % 1000) / 1000;
  const palette = ["#ffffff", "#111827", "#f8fafc", "#facc15", "#0f172a", "#e2e8f0"];
  return {
    seed: r1 * Math.PI * 2,
    x0: i % 2 === 0 ? 0.05 + r1 * 0.3 : 0.65 + r1 * 0.3,
    y0: 0.12 + r2 * 0.28,
    vx: (i % 2 === 0 ? 1 : -1) * (0.14 + r3 * 0.48),
    vy: -(0.18 + r2 * 0.4),
    size: 5 + (i % 5) * 2.4,
    spin: (r3 - 0.5) * 15,
    color: palette[i % palette.length],
  };
});

/** Scalloped comic thought-bubble path centered at (cx, cy) with radii (rx, ry). */
function traceThoughtCloudPath(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  lobes = 14,
  t = 0
) {
  ctx.beginPath();
  const steps = lobes * 10;
  for (let i = 0; i <= steps; i++) {
    const a = (i / steps) * Math.PI * 2;
    const scallop = 0.88 + 0.12 * Math.abs(Math.sin((a * lobes) / 2 + t * 0.35));
    const px = cx + Math.cos(a) * rx * scallop;
    const py = cy + Math.sin(a) * ry * scallop;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
}

const DerbyDreamCanvas = forwardRef<DerbyDreamCanvasHandle>(function DerbyDreamCanvas(_, ref) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  // Preload Uğur's EXACT untouched WebP body + face sprites (body + head + mouths + open/happy/closed eyes!)
  const imgsRef = useRef<{
    body: HTMLImageElement | null;
    head: HTMLImageElement | null;
    mouthNeutral: HTMLImageElement | null;
    mouthSmile: HTMLImageElement | null;
    eyeOpen: HTMLImageElement | null;
    eyeHappy: HTMLImageElement | null;
    eyeHalfClosed: HTMLImageElement | null;
    eyeClosed: HTMLImageElement | null;
  }>({
    body: null,
    head: null,
    mouthNeutral: null,
    mouthSmile: null,
    eyeOpen: null,
    eyeHappy: null,
    eyeHalfClosed: null,
    eyeClosed: null,
  });

  useEffect(() => {
    const loadImg = (src: string | undefined, onLoad: (img: HTMLImageElement) => void) => {
      if (!src) return;
      const img = new Image();
      img.decoding = "async";
      img.onload = () => onLoad(img);
      img.src = src;
    };
    loadImg(A.body.src, (img) => {
      imgsRef.current.body = img;
    });
    loadImg(A.head.src, (img) => {
      imgsRef.current.head = img;
    });
    loadImg(A.mouth.frames[0], (img) => {
      imgsRef.current.mouthNeutral = img;
    });
    loadImg(A.mouth.frames[A.mouth.frames.length - 1] ?? A.mouth.frames[0], (img) => {
      imgsRef.current.mouthSmile = img;
    });
    loadImg(A.eye.frames[0], (img) => {
      imgsRef.current.eyeOpen = img;
    });
    loadImg(A.eye.frames[Math.min(4, A.eye.frames.length - 1)], (img) => {
      imgsRef.current.eyeHappy = img;
    });
    // Blink/closed frames in ugurDrawAssets are indices 13..17 (17 = fully closed eyes!)
    loadImg(A.eye.frames[Math.min(15, A.eye.frames.length - 1)], (img) => {
      imgsRef.current.eyeHalfClosed = img;
    });
    loadImg(A.eye.frames[A.eye.frames.length - 1], (img) => {
      imgsRef.current.eyeClosed = img;
    });
  }, []);

  /**
   * Draws Uğur's EXACT, UNMODIFIED WebP head + mouth + eyes at target anchor (cx, chinY)
   * with exact target height `targetHeadH`. Zero distortion or alteration to his face!
   */
  const drawExactUgurHead = (
    ctx: CanvasRenderingContext2D,
    cx: number,
    chinY: number,
    targetHeadH: number,
    expression: "neutral" | "smile" | "drowsy" | "asleep"
  ) => {
    const imgs = imgsRef.current;
    if (imgs.head && imgs.head.complete && imgs.head.naturalWidth > 0) {
      const hBox = A.head.box;
      const s = targetHeadH / hBox[3];
      const drawW = hBox[2] * s;
      const drawH = hBox[3] * s;
      const dx = cx - drawW * 0.5;
      const dy = chinY - drawH * 0.92;

      ctx.drawImage(imgs.head, dx, dy, drawW, drawH);

      const mouthImg = expression === "smile" ? imgs.mouthSmile : imgs.mouthNeutral;
      if (mouthImg && mouthImg.complete && mouthImg.naturalWidth > 0) {
        const mBox = A.mouth.box;
        ctx.drawImage(
          mouthImg,
          dx + (mBox[0] - hBox[0]) * s,
          dy + (mBox[1] - hBox[1]) * s,
          mBox[2] * s,
          mBox[3] * s
        );
      }

      const eyeImg =
        expression === "asleep"
          ? imgs.eyeClosed
          : expression === "drowsy"
          ? imgs.eyeHalfClosed
          : expression === "smile"
          ? imgs.eyeHappy
          : imgs.eyeOpen;
      if (eyeImg && eyeImg.complete && eyeImg.naturalWidth > 0) {
        const eBox = A.eye.box;
        ctx.drawImage(
          eyeImg,
          dx + (eBox[0] - hBox[0]) * s,
          dy + (eBox[1] - hBox[1]) * s,
          eBox[2] * s,
          eBox[3] * s
        );
      }
    } else {
      ctx.fillStyle = "#f1c29b";
      ctx.beginPath();
      ctx.arc(cx, chinY - targetHeadH * 0.45, targetHeadH * 0.35, 0, Math.PI * 2);
      ctx.fill();
    }
  };

  useImperativeHandle(ref, () => ({
    renderFrame(input: DerbyDreamFrameInput) {
      const wrap = containerRef.current;
      const canvas = canvasRef.current;
      if (!wrap || !canvas) return;

      const shouldShow =
        input.mode === "shatter_sleep" ||
        input.mode === "dream" ||
        (input.mode === "wakeup" && input.wakeupU < 0.48);

      if (!shouldShow) {
        if (wrap.style.display !== "none") {
          wrap.style.display = "none";
        }
        return;
      }

      if (wrap.style.display !== "block") {
        wrap.style.display = "block";
      }

      const rect = wrap.getBoundingClientRect();
      const cssW = Math.max(320, Math.round(rect.width));
      const cssH = Math.max(260, Math.round(rect.height));
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const targetW = Math.round(cssW * dpr);
      const targetH = Math.round(cssH * dpr);
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }

      const ctx = canvas.getContext("2d");
      if (!ctx) return;

      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, cssW, cssH);

      const t = input.ambientTime;
      const rm = input.reducedMotion;
      const isCompact = cssW < 640;

      /**
       * Draws Uğur's REAL photographic suit torso (A.body) seamlessly aligned with his
       * HUGE untouched WebP head + eyes + mouth in exact 1024x1536 figure space!
       */
      const drawRealUgurBust = (
        cx: number,
        chinY: number,
        targetHeadH: number,
        expression: "neutral" | "smile" | "drowsy" | "asleep",
        headTiltRad = 0
      ) => {
        const imgs = imgsRef.current;
        const hBox = A.head.box;
        const bBox = A.body.box;
        const s = targetHeadH / hBox[3];
        const headCenterFigX = hBox[0] + hBox[2] * 0.5; // ~510
        const chinFigY = hBox[1] + hBox[3] * 0.92; // ~278

        // 1) Real photographic suit torso & broad shoulders
        if (imgs.body && imgs.body.complete && imgs.body.naturalWidth > 0) {
          const bx = cx + (bBox[0] - headCenterFigX) * s;
          const by = chinY + (bBox[1] - chinFigY) * s;
          ctx.drawImage(imgs.body, bx, by, bBox[2] * s, bBox[3] * s);
        }

        // 2) Exact unmodified WebP head with optional gentle sleep tilt
        ctx.save();
        ctx.translate(cx, chinY);
        if (headTiltRad !== 0) ctx.rotate(headTiltRad);
        drawExactUgurHead(ctx, 0, 0, targetHeadH, expression);
        ctx.restore();
      };

      /**
       * Draws a realistic tailored suit arm + crisp white shirt cuff + anatomical 5-finger pushing hand!
       * side = -1 (left arm pushing left wall outward), side = +1 (right arm pushing right wall outward).
       */
      const drawRealisticPushingArmAndHand = (
        shoulderX: number,
        shoulderY: number,
        handX: number,
        handY: number,
        side: -1 | 1,
        handScale: number,
        strain: number
      ) => {
        // 1) Muscular bent suit jacket arm connecting Uğur's shoulder to the pushing wrist
        const elbowX = lerp(shoulderX, handX, 0.44) + side * 12 * handScale;
        const elbowY = lerp(shoulderY, handY, 0.52) + 42 * handScale;
        const wristX = handX - side * 26 * handScale;
        const wristY = handY + 12 * handScale;

        ctx.save();
        // Suit jacket upper arm & forearm
        ctx.lineCap = "round";
        ctx.lineJoin = "round";
        ctx.strokeStyle = "#0b1222";
        ctx.lineWidth = 44 * handScale;
        ctx.beginPath();
        ctx.moveTo(shoulderX, shoulderY);
        ctx.quadraticCurveTo(elbowX, elbowY, wristX, wristY);
        ctx.stroke();

        // Suit fabric rim highlight
        ctx.strokeStyle = "rgba(148, 163, 184, 0.24)";
        ctx.lineWidth = 10 * handScale;
        ctx.beginPath();
        ctx.moveTo(shoulderX, shoulderY - 12 * handScale);
        ctx.quadraticCurveTo(elbowX, elbowY - 12 * handScale, wristX, wristY - 10 * handScale);
        ctx.stroke();

        // Crisp white dress shirt cuff right at the wrist
        const cuffAngle = Math.atan2(handY - elbowY, handX - elbowX);
        ctx.save();
        ctx.translate(wristX, wristY);
        ctx.rotate(cuffAngle);
        ctx.fillStyle = "#f8fafc";
        ctx.strokeStyle = "#94a3b8";
        ctx.lineWidth = 1.6 * handScale;
        ctx.beginPath();
        ctx.roundRect(-8 * handScale, -18 * handScale, 20 * handScale, 36 * handScale, 4 * handScale);
        ctx.fill();
        ctx.stroke();
        ctx.restore();

        // 2) Anatomical 5-finger pushing hand pressing flat & hard against the glass wall!
        ctx.save();
        ctx.translate(handX, handY);
        // Mirror horizontally for right hand so fingers always point outward into the wall!
        ctx.scale(-side * handScale, handScale);
        ctx.rotate(-0.14 - strain * 0.08);

        // Warm realistic skin gradient matched to Uğur's real WebP skin tone
        const skinGrad = ctx.createLinearGradient(-44, -46, 32, 48);
        skinGrad.addColorStop(0, "#f7cfb0");
        skinGrad.addColorStop(0.5, "#e4ad82");
        skinGrad.addColorStop(1, "#be7b50");

        ctx.fillStyle = skinGrad;
        ctx.strokeStyle = "#7c3e1d";
        ctx.lineWidth = 2.1;
        ctx.lineJoin = "round";
        ctx.lineCap = "round";

        // Contact pressure aura right where palm & fingertips crush the glass wall!
        if (strain > 0.08) {
          const glow = ctx.createRadialGradient(-32, 0, 4, -32, 0, 56);
          glow.addColorStop(0, `rgba(255, 248, 210, ${(0.28 + strain * 0.45).toFixed(2)})`);
          glow.addColorStop(0.5, `rgba(250, 204, 21, ${(0.14 + strain * 0.22).toFixed(2)})`);
          glow.addColorStop(1, "rgba(250, 204, 21, 0)");
          ctx.fillStyle = glow;
          ctx.beginPath();
          ctx.arc(-32, 0, 56, 0, Math.PI * 2);
          ctx.fill();
        }

        ctx.fillStyle = skinGrad;

        // Helper for each realistic finger (tapered shaft + knuckle crease + soft natural fingernail)
        const drawFinger = (
          bx: number,
          by: number,
          len: number,
          thick: number,
          angle: number
        ) => {
          ctx.save();
          ctx.translate(bx, by);
          ctx.rotate(angle);
          ctx.beginPath();
          ctx.moveTo(0, -thick * 0.52);
          ctx.quadraticCurveTo(-len * 0.55, -thick * 0.54, -len, -thick * 0.36);
          ctx.arc(-len, 0, thick * 0.36, -Math.PI * 0.5, Math.PI * 0.5, true);
          ctx.quadraticCurveTo(-len * 0.55, thick * 0.54, 0, thick * 0.52);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();

          // Middle & distal knuckle creases
          ctx.strokeStyle = "rgba(124, 62, 29, 0.55)";
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.moveTo(-len * 0.38, -thick * 0.36);
          ctx.lineTo(-len * 0.38, thick * 0.36);
          ctx.moveTo(-len * 0.7, -thick * 0.3);
          ctx.lineTo(-len * 0.7, thick * 0.3);
          ctx.stroke();

          // Soft natural fingernail
          ctx.fillStyle = "#fde8d8";
          ctx.strokeStyle = "rgba(180, 118, 76, 0.65)";
          ctx.lineWidth = 1.0;
          ctx.beginPath();
          ctx.ellipse(-len + 2.5, 0, thick * 0.34, thick * 0.24, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();

          ctx.fillStyle = skinGrad;
          ctx.strokeStyle = "#7c3e1d";
          ctx.lineWidth = 2.1;
          ctx.restore();
        };

        // 4 Articulated fingers splayed & bracing hard against the wall
        drawFinger(-8, -24, 44, 14.5, 0.24); // Index
        drawFinger(-12, -7, 49, 15.2, 0.05); // Middle
        drawFinger(-10, 11, 45, 14.2, -0.1); // Ring
        drawFinger(-4, 27, 36, 12.2, -0.26); // Pinky

        // Main palm / back of hand
        ctx.beginPath();
        ctx.moveTo(26, -24);
        ctx.quadraticCurveTo(6, -34, -12, -29);
        ctx.quadraticCurveTo(-22, 0, -10, 32);
        ctx.quadraticCurveTo(10, 36, 26, 24);
        ctx.quadraticCurveTo(32, 0, 26, -24);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Opposable thumb bracing firmly upward along the fracture edge
        drawFinger(6, -24, 34, 16.5, 0.88);

        // Palm tendon & knuckle shading for photographic depth
        ctx.strokeStyle = "rgba(130, 68, 34, 0.38)";
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.moveTo(14, -18);
        ctx.quadraticCurveTo(-2, -16, -9, -20);
        ctx.moveTo(16, -4);
        ctx.quadraticCurveTo(0, -4, -11, -5);
        ctx.moveTo(15, 10);
        ctx.quadraticCurveTo(0, 10, -9, 11);
        ctx.stroke();

        // Knuckle specular highlights
        ctx.fillStyle = "rgba(255, 236, 214, 0.55)";
        for (const [kx, ky] of [
          [-9, -21],
          [-11, -6],
          [-9, 10],
          [-5, 24],
        ]) {
          ctx.beginPath();
          ctx.arc(kx, ky, 3.6, 0, Math.PI * 2);
          ctx.fill();
        }

        ctx.restore();
        ctx.restore();
      };

      /** Helper: draw branching spiderweb glass fracture lines radiating from an exact palm impact point! */
      const drawGlassFractureWeb = (
        ox: number,
        oy: number,
        radius: number,
        intensity: number,
        seedOffset: number
      ) => {
        if (intensity <= 0.02) return;
        ctx.save();
        ctx.lineCap = "round";
        const branches = 9;
        for (let b = 0; b < branches; b++) {
          const ang = (b / branches) * Math.PI * 2 + seedOffset;
          const rLen = radius * (0.65 + ((b * 37) % 10) * 0.055) * intensity;
          const midX = ox + Math.cos(ang + 0.1) * rLen * 0.52;
          const midY = oy + Math.sin(ang + 0.1) * rLen * 0.52;
          const endX = ox + Math.cos(ang - 0.05) * rLen;
          const endY = oy + Math.sin(ang - 0.05) * rLen;

          // Bright white-gold inner glass crack core
          ctx.strokeStyle = `rgba(255, 250, 224, ${(0.45 + intensity * 0.55).toFixed(2)})`;
          ctx.lineWidth = 1.6 + intensity * 2.4;
          ctx.beginPath();
          ctx.moveTo(ox, oy);
          ctx.lineTo(midX, midY);
          ctx.lineTo(endX, endY);
          ctx.stroke();

          // Secondary fork crack
          if (intensity > 0.35) {
            ctx.strokeStyle = `rgba(250, 204, 21, ${(intensity * 0.7).toFixed(2)})`;
            ctx.lineWidth = 1.2 + intensity * 1.1;
            ctx.beginPath();
            ctx.moveTo(midX, midY);
            ctx.lineTo(
              midX + Math.cos(ang + 0.55) * rLen * 0.38,
              midY + Math.sin(ang + 0.55) * rLen * 0.38
            );
            ctx.stroke();
          }
        }
        // Concentric glass stress ring around palm
        ctx.strokeStyle = `rgba(255, 255, 255, ${(intensity * 0.55).toFixed(2)})`;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(ox, oy, Math.max(16, radius * 0.24 * intensity), 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      };

      // =========================================================================
      // ACT 1: MASSIVE UĞUR WALL-PUSH & KAPSAPP SHATTER -> GIANT SLEEP -> WHITE FADE
      // =========================================================================
      if (input.mode === "shatter_sleep") {
        const u = clamp(input.shatterU, 0, 1);
        const smashU = 0.34;
        const isSmashed = u >= smashU;

        // Deep dramatic spotlight studio breach backdrop behind the cracking KapsApp walls
        const bgGrad = ctx.createRadialGradient(
          cssW * 0.5,
          cssH * 0.44,
          18,
          cssW * 0.5,
          cssH * 0.5,
          Math.max(cssW, cssH) * 0.8
        );
        bgGrad.addColorStop(0, isSmashed ? "#25144a" : "#2e1856");
        bgGrad.addColorStop(0.45, "#0d0920");
        bgGrad.addColorStop(1, "#03040a");
        ctx.fillStyle = bgGrad;
        ctx.fillRect(0, 0, cssW, cssH);

        // Volumetric golden god-rays streaming out through the breach Uğur is forcing open!
        const rayAlpha = isSmashed ? clamp(1 - (u - smashU) * 1.4, 0.2, 0.9) : 0.25 + (u / smashU) * 0.65;
        ctx.save();
        ctx.globalCompositeOperation = "screen";
        const rayGrad = ctx.createRadialGradient(
          cssW * 0.5,
          cssH * 0.52,
          10,
          cssW * 0.5,
          cssH * 0.52,
          Math.max(cssW, cssH) * 0.72
        );
        rayGrad.addColorStop(0, `rgba(253, 224, 71, ${(rayAlpha * 0.42).toFixed(2)})`);
        rayGrad.addColorStop(0.45, `rgba(167, 139, 250, ${(rayAlpha * 0.2).toFixed(2)})`);
        rayGrad.addColorStop(1, "rgba(0, 0, 0, 0)");
        ctx.fillStyle = rayGrad;
        ctx.fillRect(0, 0, cssW, cssH);
        ctx.restore();

        // Camera impact shake: sharp jolts on Crack #1 (0.05), Crack #2 (0.17), and HUGE Detonation (0.34)!
        const postSmashSec = isSmashed ? (u - smashU) * 12.8 : 0;
        let shakeAmp = 0;
        if (!rm) {
          if (isSmashed && postSmashSec < 0.95) {
            shakeAmp = (1 - postSmashSec / 0.95) * 28;
          } else if (!isSmashed) {
            const heave1Shock = u >= 0.04 && u < 0.11 ? (1 - (u - 0.04) / 0.07) * 12 : 0;
            const heave2Shock = u >= 0.16 && u < 0.24 ? (1 - (u - 0.16) / 0.08) * 18 : 0;
            const strainVib = Math.pow(u / smashU, 1.8) * 9;
            shakeAmp = heave1Shock + heave2Shock + strainVib;
          }
        }
        const sx = shakeAmp * Math.sin(t * 105);
        const sy = shakeAmp * Math.cos(t * 92);

        ctx.save();
        ctx.translate(sx, sy);

        // --- PHASE 1A (u < 0.34): 3-HEAVE MUSCULAR WALL PUSH -> CRACK -> CRACK -> SMASH! ---
        if (!isSmashed) {
          // Piecewise dramatic 3-heave push curve (push -> brace -> shove harder -> windup -> EXPLOSIVE THRUST!)
          let wallSplitNorm = 0;
          let pushStrain = 0;
          let crackLevel = 0;
          if (u < 0.14) {
            // Heave 1: Uğur rises huge & slams hands onto both walls -> Crack #1!
            const h1 = clamp(u / 0.14, 0, 1);
            wallSplitNorm = lerp(0.08, 0.34, E.o(h1));
            pushStrain = Math.sin(h1 * Math.PI) * 0.7 + h1 * 0.35;
            crackLevel = lerp(0.15, 0.48, E.o(h1));
          } else if (u < 0.26) {
            // Heave 2: Uğur leans forward & shoves the heavy KapsApp walls far wider -> Crack #2!
            const h2 = clamp((u - 0.14) / 0.12, 0, 1);
            wallSplitNorm = lerp(0.34, 0.68, E.io(h2));
            pushStrain = 0.55 + Math.sin(h2 * Math.PI) * 0.45;
            crackLevel = lerp(0.48, 0.86, E.o(h2));
          } else {
            // Heave 3: Quick coil back then FULL-POWER SMASH THRUST!
            const h3 = clamp((u - 0.26) / (smashU - 0.26), 0, 1);
            wallSplitNorm =
              h3 < 0.35
                ? lerp(0.68, 0.62, h3 / 0.35)
                : lerp(0.62, 1.08, E.o((h3 - 0.35) / 0.65));
            pushStrain = 0.85 + h3 * 0.45;
            crackLevel = lerp(0.86, 1.25, h3);
          }

          const maxSplitHalf = isCompact ? cssW * 0.3 : Math.min(cssW * 0.28, 340);
          const splitHalf = wallSplitNorm * maxSplitHalf;

          // 1) MASSIVE UĞUR emerging right through the widening chasm between the two KapsApp walls!
          const riseProg = E.o(clamp(u / 0.14, 0, 1));
          const ugurHeadH = isCompact
            ? Math.min(cssH * 0.42, 260)
            : Math.min(cssH * 0.48, 360);
          const ugurZoom = lerp(0.88, 1.18, clamp(u / smashU, 0, 1));
          const ugurChinY = lerp(cssH * 0.86, cssH * 0.58, riseProg) + Math.sin(t * 16) * pushStrain * 4;

          ctx.save();
          ctx.translate(cssW * 0.5, ugurChinY);
          ctx.scale(ugurZoom, ugurZoom);
          drawRealUgurBust(0, 0, ugurHeadH, u > 0.28 ? "smile" : "neutral", Math.sin(t * 9) * 0.03 * pushStrain);
          ctx.restore();

          // 2) HEAVY LEFT & RIGHT KAPSAPP WALLS BEING FORCED APART!
          const drawKapsAppWall = (side: "left" | "right") => {
            const dir = side === "left" ? -1 : 1;
            const wallEdgeX = cssW * 0.5 + dir * splitHalf;

            ctx.save();
            // Clip each heavy fractured wall with a jagged center seam!
            ctx.beginPath();
            if (side === "left") {
              ctx.moveTo(-140, -60);
              ctx.lineTo(wallEdgeX, -60);
              ctx.lineTo(wallEdgeX - 18, cssH * 0.22);
              ctx.lineTo(wallEdgeX + 12, cssH * 0.44);
              ctx.lineTo(wallEdgeX - 14, cssH * 0.68);
              ctx.lineTo(wallEdgeX + 10, cssH + 60);
              ctx.lineTo(-140, cssH + 60);
            } else {
              ctx.moveTo(cssW + 140, -60);
              ctx.lineTo(wallEdgeX, -60);
              ctx.lineTo(wallEdgeX - 18, cssH * 0.22);
              ctx.lineTo(wallEdgeX + 12, cssH * 0.44);
              ctx.lineTo(wallEdgeX - 14, cssH * 0.68);
              ctx.lineTo(wallEdgeX + 10, cssH + 60);
              ctx.lineTo(cssW + 140, cssH + 60);
            }
            ctx.closePath();
            ctx.clip();

            ctx.translate(dir * splitHalf, -wallSplitNorm * 16);
            ctx.rotate(dir * wallSplitNorm * 0.055);

            // Dark violet KapsApp surface
            ctx.fillStyle = "#0e081f";
            ctx.fillRect(0, 0, cssW, cssH);

            // Left sidebar
            if (!isCompact) {
              ctx.fillStyle = "#120a26";
              ctx.fillRect(0, 0, 210, cssH);
              ctx.strokeStyle = "rgba(139, 92, 246, 0.25)";
              ctx.strokeRect(0, 0, 210, cssH);
              ctx.fillStyle = "#ffffff";
              ctx.font = "900 18px system-ui, sans-serif";
              ctx.textAlign = "left";
              ctx.fillText("KA  KapsApp", 22, 42);
              for (let m = 0; m < 7; m++) {
                ctx.fillStyle = m === 1 ? "rgba(250,204,21,0.2)" : "rgba(255,255,255,0.06)";
                ctx.beginPath();
                ctx.roundRect(18, 78 + m * 42, 174, 30, 8);
                ctx.fill();
              }
            }

            const mainX = isCompact ? 16 : 238;
            const mainW = cssW - mainX - 20;

            // Header greeting card
            ctx.fillStyle = "#160d2e";
            ctx.beginPath();
            ctx.roundRect(mainX, 24, mainW, 96, 20);
            ctx.fill();
            ctx.strokeStyle = "rgba(139, 92, 246, 0.32)";
            ctx.lineWidth = 1.6;
            ctx.stroke();

            // Center Yılbaşı Çekilişi 2026 + Countdown Board
            const cardY = 144;
            const cardH = Math.min(230, cssH * 0.36);
            const cardGrad = ctx.createLinearGradient(mainX, cardY, mainX + mainW, cardY + cardH);
            cardGrad.addColorStop(0, "#060d1f");
            cardGrad.addColorStop(0.55, "#0b1938");
            cardGrad.addColorStop(1, "#07122a");
            ctx.fillStyle = cardGrad;
            ctx.beginPath();
            ctx.roundRect(mainX, cardY, mainW, cardH, 22);
            ctx.fill();
            ctx.strokeStyle = "rgba(250, 204, 21, 0.72)";
            ctx.lineWidth = 2.6;
            ctx.stroke();

            ctx.fillStyle = "#fde047";
            ctx.font = `900 ${isCompact ? 13 : 16}px 'Barlow Condensed', system-ui, sans-serif`;
            ctx.textAlign = "center";
            ctx.fillText("3 ARALIK · 10:46 YILBAŞI ÇEKİLİŞİ GERİ SAYIMI", cssW * 0.5, cardY + 38);

            ctx.fillStyle = "#ffffff";
            ctx.font = `900 ${isCompact ? 42 : 66}px monospace`;
            ctx.fillText("00 : 00 : 00", cssW * 0.5, cardY + cardH * 0.64);

            // Lower cards (Genel Sohbet + Günün Ders Akışı)
            const botY = cardY + cardH + 22;
            const botH = Math.max(120, cssH - botY - 24);
            ctx.fillStyle = "#140b2a";
            ctx.beginPath();
            ctx.roundRect(mainX, botY, mainW * 0.48, botH, 20);
            ctx.roundRect(mainX + mainW * 0.52, botY, mainW * 0.48, botH, 20);
            ctx.fill();
            ctx.strokeStyle = "rgba(139, 92, 246, 0.25)";
            ctx.stroke();

            ctx.restore();

            // 3D beveled glowing fractured glass wall thickness edge along the jagged crack!
            ctx.save();
            ctx.strokeStyle = `rgba(255, 248, 215, ${(0.65 + wallSplitNorm * 0.35).toFixed(2)})`;
            ctx.lineWidth = isCompact ? 5 : 8;
            ctx.lineJoin = "miter";
            ctx.beginPath();
            ctx.moveTo(wallEdgeX, -40);
            ctx.lineTo(wallEdgeX - 18, cssH * 0.22);
            ctx.lineTo(wallEdgeX + 12, cssH * 0.44);
            ctx.lineTo(wallEdgeX - 14, cssH * 0.68);
            ctx.lineTo(wallEdgeX + 10, cssH + 40);
            ctx.stroke();
            ctx.strokeStyle = "rgba(250, 204, 21, 0.75)";
            ctx.lineWidth = 2.5;
            ctx.stroke();
            ctx.restore();

            // Spiderweb glass fractures radiating DIRECTLY from where Uğur's hand pushes this wall!
            const palmImpactX = wallEdgeX + dir * (isCompact ? 12 : 20);
            const palmImpactY = cssH * 0.52;
            drawGlassFractureWeb(
              palmImpactX,
              palmImpactY,
              isCompact ? 190 : 340,
              crackLevel,
              side === "left" ? 0.22 : 0.74
            );
          };

          drawKapsAppWall("left");
          drawKapsAppWall("right");

          // 3) FOREGROUND: UĞUR'S REAL SUIT ARMS & ANATOMICAL 5-FINGER HANDS SHOVING BOTH WALLS APART!
          const handScale = isCompact ? 1.15 : Math.min(1.85, Math.max(1.35, cssW / 860));
          const shoulderOffset = ugurHeadH * 0.54 * ugurZoom;
          const shoulderY = ugurChinY + ugurHeadH * 0.22 * ugurZoom;
          const leftHandX = cssW * 0.5 - splitHalf + (isCompact ? 8 : 14);
          const rightHandX = cssW * 0.5 + splitHalf - (isCompact ? 8 : 14);
          const handsY = cssH * 0.52 + Math.sin(t * 22) * pushStrain * 3;

          drawRealisticPushingArmAndHand(
            cssW * 0.5 - shoulderOffset,
            shoulderY,
            leftHandX,
            handsY,
            -1,
            handScale,
            pushStrain
          );
          drawRealisticPushingArmAndHand(
            cssW * 0.5 + shoulderOffset,
            shoulderY,
            rightHandX,
            handsY,
            1,
            handScale,
            pushStrain
          );

          // Flying hairline glass splinters & sparks shooting off on Heave 1 & Heave 2 cracks!
          if (!rm && crackLevel > 0.25) {
            ctx.save();
            for (let sp = 0; sp < 18; sp++) {
              const pPhase = (t * 2.4 + sp * 0.37) % 1;
              const sideDir = sp % 2 === 0 ? -1 : 1;
              const baseX = cssW * 0.5 + sideDir * splitHalf;
              const baseY = cssH * (0.28 + ((sp * 19) % 46) * 0.01);
              const px = baseX + sideDir * pPhase * (60 + (sp % 5) * 32);
              const py = baseY - pPhase * 45 + pPhase * pPhase * 150;
              ctx.globalAlpha = (1 - pPhase) * 0.9;
              ctx.fillStyle = sp % 3 === 0 ? "#fde047" : "#f8fafc";
              ctx.save();
              ctx.translate(px, py);
              ctx.rotate(pPhase * 9 + sp);
              ctx.fillRect(-5, -2.5, 10, 5);
              ctx.restore();
            }
            ctx.restore();
          }
        } else {
          // --- PHASE 1B (u >= 0.34): MASSIVE KAPSAPP EXPLOSION + GIANT UĞUR FALLS ASLEEP (Z Zzz ZzZ)! ---

          // 1) GIANT REAL UĞUR (real suit torso + HUGE exact untouched WebP head!) filling foreground!
          const stepThrough = E.oBack(clamp((u - smashU) / 0.14, 0, 1));
          const bigHeadH = isCompact
            ? Math.min(cssH * 0.54, 320)
            : Math.min(cssH * 0.62, 460);
          const sleepTilt =
            u > 0.54
              ? lerp(0, 0.15, E.io(clamp((u - 0.54) / 0.15, 0, 1))) +
                Math.sin(t * 1.9) * 0.025
              : 0;
          const sleepBob = u > 0.54 ? Math.sin(t * 2.1) * 8 : 0;

          const headExpr: "neutral" | "smile" | "drowsy" | "asleep" =
            u < 0.46 ? "smile" : u < 0.55 ? "drowsy" : "asleep";

          // Golden-violet cinematic aura behind giant Uğur
          const auraR = bigHeadH * 0.95;
          const aura = ctx.createRadialGradient(
            cssW * 0.5,
            cssH * 0.48,
            14,
            cssW * 0.5,
            cssH * 0.5,
            auraR
          );
          aura.addColorStop(0, "rgba(250, 204, 21, 0.3)");
          aura.addColorStop(0.55, "rgba(139, 92, 246, 0.16)");
          aura.addColorStop(1, "rgba(0, 0, 0, 0)");
          ctx.fillStyle = aura;
          ctx.beginPath();
          ctx.arc(cssW * 0.5, cssH * 0.5, auraR, 0, Math.PI * 2);
          ctx.fill();

          // Real Uğur Bust (real suit + MASSIVE exact head!)
          ctx.save();
          ctx.translate(cssW * 0.5, cssH * 0.64 + sleepBob);
          const popScale = lerp(0.86, 1.0, stepThrough);
          ctx.scale(popScale, popScale);
          drawRealUgurBust(0, 0, bigHeadH, headExpr, sleepTilt);
          ctx.restore();

          // Follow-through of both real 5-finger hands flinging outward right after smashing the walls!
          if (postSmashSec < 0.9) {
            const flingU = E.o(clamp(postSmashSec / 0.9, 0, 1));
            const handScale = isCompact ? 1.25 : 1.7;
            ctx.save();
            ctx.globalAlpha = clamp(1 - (flingU - 0.55) / 0.45, 0, 1);
            drawRealisticPushingArmAndHand(
              cssW * 0.5 - bigHeadH * 0.58,
              cssH * 0.72,
              lerp(cssW * 0.22, -120, flingU),
              lerp(cssH * 0.52, cssH * 0.44, flingU),
              -1,
              handScale,
              1 - flingU
            );
            drawRealisticPushingArmAndHand(
              cssW * 0.5 + bigHeadH * 0.58,
              cssH * 0.72,
              lerp(cssW * 0.78, cssW + 120, flingU),
              lerp(cssH * 0.52, cssH * 0.44, flingU),
              1,
              handScale,
              1 - flingU
            );
            ctx.restore();
          }

          // Shattering 3D KapsApp UI Glass Shards exploding outward across the entire viewport!
          const shardT = postSmashSec;
          if (shardT < 2.9) {
            const shardAlpha = clamp(1 - (shardT - 1.5) / 1.4, 0, 1);
            ctx.save();
            ctx.globalAlpha = shardAlpha;
            for (const sh of SHARD_SPECS) {
              const px = (sh.x0 + sh.vx * shardT * 1.05) * cssW;
              const py = (sh.y0 + sh.vy * shardT * 1.0 + 0.58 * shardT * shardT) * cssH;
              if (py > cssH + 160 || px < -180 || px > cssW + 180) continue;
              const sw = sh.w * cssW;
              const shH = sh.h * cssH;
              ctx.save();
              ctx.translate(px, py);
              ctx.rotate(sh.rot0 + sh.vrot * shardT);
              // Jagged polygon glass shard
              ctx.fillStyle = sh.fill;
              ctx.beginPath();
              ctx.moveTo(-sw * 0.48, -shH * 0.42);
              ctx.lineTo(sw * 0.52, -shH * 0.34);
              ctx.lineTo(sw * 0.38, shH * 0.5);
              ctx.lineTo(-sw * 0.44, shH * 0.36);
              ctx.closePath();
              ctx.fill();
              ctx.strokeStyle = sh.border;
              ctx.lineWidth = sh.isGold ? 2.6 : 1.5;
              ctx.stroke();
              // Glass specular reflection glint
              ctx.fillStyle = "rgba(255,255,255,0.18)";
              ctx.beginPath();
              ctx.moveTo(-sw * 0.35, -shH * 0.32);
              ctx.lineTo(sw * 0.25, -shH * 0.24);
              ctx.lineTo(-sw * 0.15, shH * 0.18);
              ctx.closePath();
              ctx.fill();
              ctx.restore();
            }
            ctx.restore();
          }

          // Dual shockwave rings & impact flash right at smash detonation!
          if (postSmashSec < 0.78) {
            const flashU = clamp(postSmashSec / 0.78, 0, 1);
            ctx.fillStyle = `rgba(255, 252, 235, ${(1 - flashU) * 0.8})`;
            ctx.fillRect(-40, -40, cssW + 80, cssH + 80);
            ctx.strokeStyle = `rgba(250, 204, 21, ${(1 - flashU) * 0.95})`;
            ctx.lineWidth = 8 * (1 - flashU);
            ctx.beginPath();
            ctx.arc(cssW * 0.5, cssH * 0.5, 40 + flashU * Math.max(cssW, cssH) * 0.7, 0, Math.PI * 2);
            ctx.stroke();
            ctx.strokeStyle = `rgba(255, 255, 255, ${(1 - flashU) * 0.75})`;
            ctx.lineWidth = 4 * (1 - flashU);
            ctx.beginPath();
            ctx.arc(cssW * 0.5, cssH * 0.5, 20 + flashU * Math.max(cssW, cssH) * 0.45, 0, Math.PI * 2);
            ctx.stroke();
          }

          // Floating "Z", "Zzz", "ZzZ" sleep bubbles rising from Uğur's giant sleeping head!
          if (u >= 0.54) {
            const sleepProgress = clamp((u - 0.54) / 0.34, 0, 1);
            const zItems = [
              { text: "Z", delay: 0.0, size: isCompact ? 38 : 52, dx: 92 },
              { text: "Zzz", delay: 0.18, size: isCompact ? 46 : 64, dx: 148 },
              { text: "ZzZ", delay: 0.38, size: isCompact ? 54 : 74, dx: 118 },
              { text: "Zzz...", delay: 0.58, size: isCompact ? 42 : 58, dx: 176 },
            ];
            for (const z of zItems) {
              const zu = clamp((sleepProgress - z.delay) / 0.55, 0, 1);
              if (zu <= 0) continue;
              const zx =
                cssW * 0.5 +
                (isCompact ? z.dx * 0.62 : z.dx) +
                Math.sin(t * 3.5 + z.delay * 10) * 18;
              const zy = cssH * 0.34 - zu * (isCompact ? 115 : 175);
              const za = zu < 0.2 ? zu / 0.2 : clamp(1 - (zu - 0.72) / 0.28, 0, 1);
              ctx.save();
              ctx.globalAlpha = za;
              ctx.font = `900 ${z.size}px 'Barlow Condensed', system-ui, sans-serif`;
              ctx.textAlign = "center";
              ctx.lineWidth = 6;
              ctx.strokeStyle = "rgba(15, 23, 42, 0.85)";
              ctx.strokeText(z.text, zx, zy);
              ctx.fillStyle = "#fde047";
              ctx.fillText(z.text, zx, zy);
              ctx.restore();
            }

            // Playful bottom caption while he falls asleep
            const capAlpha = clamp((u - 0.56) / 0.08, 0, 1) * clamp(1 - (u - 0.82) / 0.12, 0, 1);
            if (capAlpha > 0.02) {
              ctx.save();
              ctx.globalAlpha = capAlpha;
              ctx.fillStyle = "rgba(9, 13, 24, 0.85)";
              const bw = Math.min(cssW - 32, 480);
              ctx.beginPath();
              ctx.roundRect((cssW - bw) * 0.5, cssH - 84, bw, 54, 16);
              ctx.fill();
              ctx.strokeStyle = "rgba(250, 204, 21, 0.65)";
              ctx.lineWidth = 2;
              ctx.stroke();
              ctx.fillStyle = "#fef08a";
              ctx.font = `900 ${isCompact ? 18 : 22}px 'Barlow Condensed', system-ui, sans-serif`;
              ctx.textAlign = "center";
              ctx.fillText("EYVAH! UĞUR EKRANI KIRDI AMA UYUYAKALDI...", cssW * 0.5, cssH - 50);
              ctx.restore();
            }
          }
        }

        ctx.restore(); // End shatter shake

        // --- PHASE 1C (u >= 0.78): SLOW LUMINOUS PURE-WHITE DREAM FADE ACROSS EVERYONE'S SCREEN! ---
        if (u >= 0.78) {
          const whiteU = E.io(clamp((u - 0.78) / 0.2, 0, 1));
          const rad = ctx.createRadialGradient(
            cssW * 0.5,
            cssH * 0.5,
            0,
            cssW * 0.5,
            cssH * 0.5,
            Math.max(cssW, cssH) * lerp(0.15, 1.05, whiteU)
          );
          rad.addColorStop(0, `rgba(255, 255, 255, ${clamp(whiteU * 1.35, 0, 1)})`);
          rad.addColorStop(0.65, `rgba(248, 250, 252, ${clamp(whiteU * 1.1, 0, 1)})`);
          rad.addColorStop(1, `rgba(255, 255, 255, ${whiteU})`);
          ctx.fillStyle = rad;
          ctx.fillRect(0, 0, cssW, cssH);
        }

        ctx.restore();
        return;
      }

      // =========================================================================
      // ACT 2 & ACT 3: EXTENDED BEŞİKTAŞ 2-1 COMEBACK DERBY DREAM + WAKE-UP POP
      // =========================================================================
      const u = input.mode === "wakeup" ? 1 : clamp(input.dreamU, 0, 1);
      const wakeU = input.mode === "wakeup" ? clamp(input.wakeupU, 0, 1) : 0;

      // Wake-up thought-bubble shrinking back to Uğur's real studio position
      let cloudClipActive = false;
      let bubbleCx = cssW * 0.5;
      let bubbleCy = cssH * 0.5;
      let bubbleRx = cssW * 0.72;
      let bubbleRy = cssH * 0.72;
      let overallAlpha = 1;

      if (input.mode === "wakeup") {
        const shrinkT = clamp(wakeU / 0.38, 0, 1);
        const targetHeadX = isCompact ? cssW * 0.5 : cssW * 0.16;
        const targetHeadY = isCompact ? cssH * 0.28 : cssH * 0.38;
        cloudClipActive = true;
        bubbleCx = lerp(cssW * 0.5, targetHeadX, E.io(shrinkT));
        bubbleCy = lerp(cssH * 0.5, targetHeadY, E.io(shrinkT));
        bubbleRx = lerp(cssW * 0.68, 22, E.io(shrinkT));
        bubbleRy = lerp(cssH * 0.68, 18, E.io(shrinkT));
        overallAlpha = wakeU > 0.36 ? clamp(1 - (wakeU - 0.36) / 0.1, 0, 1) : 1;
      }

      if (overallAlpha <= 0.01) {
        ctx.restore();
        return;
      }

      // Trailing comic thought bubbles leading down to Uğur's real studio head
      if (cloudClipActive) {
        const shrinkT = clamp(wakeU / 0.38, 0, 1);
        const tailTargetX = isCompact ? cssW * 0.5 : cssW * 0.15;
        const tailTargetY = isCompact ? cssH * 0.3 : cssH * 0.4;
        ctx.save();
        ctx.globalAlpha = overallAlpha * 0.94;
        for (let b = 0; b < 3; b++) {
          const frac = 0.28 + b * 0.26;
          const bx = lerp(bubbleCx, tailTargetX, frac);
          const by = lerp(bubbleCy, tailTargetY, frac) + Math.sin(t * 7 + b) * 3;
          const br = lerp(19 - b * 4, 4, shrinkT);
          ctx.beginPath();
          ctx.arc(bx, by, Math.max(3, br), 0, Math.PI * 2);
          ctx.fillStyle = "rgba(248, 250, 252, 0.95)";
          ctx.fill();
          ctx.strokeStyle = "rgba(148, 163, 184, 0.6)";
          ctx.lineWidth = 2;
          ctx.stroke();
        }
        ctx.restore();
      }

      ctx.save();
      ctx.globalAlpha = overallAlpha;
      if (cloudClipActive) {
        traceThoughtCloudPath(ctx, bubbleCx, bubbleCy, bubbleRx, bubbleRy, 14, t);
        ctx.clip();
      }

      // --- EXTENDED 5-PHASE COMEBACK SCORE & MATCH TIMELINE ---
      // Phase 1 (0.00..0.13): Uğur walks out onto pitch (0-0, 84')
      // Phase 2 (0.13..0.30): Beşiktaş concedes! GS scores at u=0.22 -> BJK 0 - 1 GS (86')
      // Phase 3 (0.30..0.58): Uğur equalizes at u=0.43 -> BJK 1 - 1 GS (89') + HUGE PRAISE!
      // Phase 4 (0.58..0.90): Uğur 2nd goal at u=0.69 -> BJK 2 - 1 GS (90+4') -> BEŞİKTAŞ WINS + MAX PRAISE!
      // Phase 5 (0.90..1.00): Dream clouds & wake-up!
      const gsGoalHitU = 0.22;
      const ugurGoal1HitU = 0.43;
      const ugurGoal2HitU = 0.69;

      const bjkScore = u >= ugurGoal2HitU ? 2 : u >= ugurGoal1HitU ? 1 : 0;
      const gsScore = u >= gsGoalHitU ? 1 : 0;
      const matchClock =
        u < 0.15
          ? "84'"
          : u < 0.31
          ? "86'"
          : u < 0.57
          ? "89'"
          : u < 0.77
          ? "90+4'"
          : "MS";

      const isCelebrating1 = u >= ugurGoal1HitU && u < 0.58;
      const isCelebrating2 = u >= ugurGoal2HitU;
      const isAnyBjkCelebration = isCelebrating1 || isCelebrating2;
      const postGoal1Sec = u >= ugurGoal1HitU ? (u - ugurGoal1HitU) * 39 : -1;
      const postGoal2Sec = u >= ugurGoal2HitU ? (u - ugurGoal2HitU) * 39 : -1;
      const postGsGoalSec = u >= gsGoalHitU ? (u - gsGoalHitU) * 39 : -1;

      const activeImpactShake =
        !rm &&
        ((postGoal1Sec >= 0 && postGoal1Sec < 0.7) ||
          (postGoal2Sec >= 0 && postGoal2Sec < 0.9))
          ? 12 *
            (postGoal2Sec >= 0 && postGoal2Sec < 0.9
              ? 1 - postGoal2Sec / 0.9
              : 1 - postGoal1Sec / 0.7)
          : 0;
      const shakeX = activeImpactShake > 0 ? Math.sin(t * 94) * activeImpactShake : 0;
      const shakeY = activeImpactShake > 0 ? Math.cos(t * 81) * activeImpactShake * 0.7 : 0;

      const dreamMelt = clamp((u - 0.9) / 0.1, 0, 1);
      const dreamWobbleX = !rm && dreamMelt > 0 ? Math.sin(t * 14) * dreamMelt * 11 : 0;
      const dreamSkew = !rm && dreamMelt > 0 ? Math.sin(t * 9.5) * dreamMelt * 0.055 : 0;

      ctx.save();
      ctx.translate(cssW * 0.5 + shakeX + dreamWobbleX, cssH * 0.5 + shakeY);
      if (Math.abs(dreamSkew) > 0.0005) {
        ctx.transform(1, 0, dreamSkew, 1, 0, 0);
      }
      ctx.translate(-cssW * 0.5, -cssH * 0.5);

      // --- 1. NIGHT STADIUM SKY, FLOODLIGHTS & VICTORY FIREWORKS ---
      const horizonY = cssH * 0.43;
      const skyGrad = ctx.createLinearGradient(0, 0, 0, horizonY);
      skyGrad.addColorStop(0, "#020612");
      skyGrad.addColorStop(0.55, "#08142b");
      skyGrad.addColorStop(1, "#122344");
      ctx.fillStyle = skyGrad;
      ctx.fillRect(0, 0, cssW, horizonY + 8);

      // Victory fireworks bursting in the night sky on Goal 1 & Goal 2!
      if (isAnyBjkCelebration && !rm) {
        const fwCenters = [
          { x: 0.22, y: 0.16, col: "#ffffff", off: 0 },
          { x: 0.5, y: 0.12, col: "#facc15", off: 0.4 },
          { x: 0.78, y: 0.17, col: "#f8fafc", off: 0.8 },
          { x: 0.36, y: 0.2, col: "#fde047", off: 1.2 },
          { x: 0.66, y: 0.15, col: "#ffffff", off: 1.6 },
        ];
        for (const fw of fwCenters) {
          const cycle = ((t * 1.15 + fw.off) % 1.4) / 1.4;
          const fx = cssW * fw.x;
          const fy = cssH * fw.y;
          const rays = 14;
          for (let r = 0; r < rays; r++) {
            const ang = (r / rays) * Math.PI * 2;
            const dist = cycle * (isCompact ? 46 : 78);
            const alpha = clamp(1 - cycle, 0, 1) * 0.9;
            ctx.fillStyle = fw.col;
            ctx.globalAlpha = overallAlpha * alpha;
            ctx.beginPath();
            ctx.arc(fx + Math.cos(ang) * dist, fy + Math.sin(ang) * dist + cycle * 14, 2.4, 0, Math.PI * 2);
            ctx.fill();
          }
        }
        ctx.globalAlpha = overallAlpha;
      }

      // 4 Floodlight Towers
      const towers = [0.1, 0.34, 0.66, 0.9];
      for (let i = 0; i < towers.length; i++) {
        const tx = cssW * towers[i];
        const ty = cssH * 0.08;
        ctx.strokeStyle = "rgba(148, 163, 184, 0.35)";
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(tx, horizonY - 22);
        ctx.lineTo(tx, ty);
        ctx.stroke();

        ctx.fillStyle = "#fffef0";
        ctx.fillRect(tx - 16, ty - 7, 32, 12);

        const beamPulse = isAnyBjkCelebration
          ? 0.22 + 0.12 * Math.abs(Math.sin(t * 10 + i * 1.4))
          : 0.12;
        const beamGrad = ctx.createLinearGradient(tx, ty, cssW * 0.5, cssH * 0.85);
        beamGrad.addColorStop(0, `rgba(255, 252, 230, ${beamPulse})`);
        beamGrad.addColorStop(0.55, `rgba(226, 232, 240, ${beamPulse * 0.35})`);
        beamGrad.addColorStop(1, "rgba(255, 255, 255, 0)");
        ctx.fillStyle = beamGrad;
        ctx.beginPath();
        ctx.moveTo(tx - 14, ty + 4);
        ctx.lineTo(tx + 14, ty + 4);
        ctx.lineTo(tx + (i < 2 ? 230 : 120), cssH * 0.94);
        ctx.lineTo(tx - (i < 2 ? 120 : 230), cssH * 0.94);
        ctx.closePath();
        ctx.fill();
      }

      // --- 2. PACKED STADIUM STANDS & LED BOARDS ---
      const standTop = cssH * 0.19;
      const standBot = horizonY;
      const standGrad = ctx.createLinearGradient(0, standTop, 0, standBot);
      standGrad.addColorStop(0, "#0b1120");
      standGrad.addColorStop(0.5, "#111827");
      standGrad.addColorStop(1, "#1e293b");
      ctx.fillStyle = standGrad;
      ctx.fillRect(0, standTop, cssW, standBot - standTop);

      // Tunnel Arch in center-left of stands (visible for Phase 1 walkout!)
      const tunnelX = cssW * 0.24;
      ctx.fillStyle = "#040814";
      ctx.beginPath();
      ctx.roundRect(tunnelX - 34, standBot - 68, 68, 54, [18, 18, 0, 0]);
      ctx.fill();
      ctx.strokeStyle = "rgba(255,255,255,0.45)";
      ctx.lineWidth = 2;
      ctx.stroke();

      // Animated Spectators
      const rows = 5;
      const cols = Math.min(54, Math.max(26, Math.floor(cssW / 24)));
      const jumpAmp = isAnyBjkCelebration ? 6.5 : 1.5;
      for (let r = 0; r < rows; r++) {
        const ry = lerp(standTop + 12, standBot - 22, r / (rows - 1));
        for (let c = 0; c < cols; c++) {
          const cx = ((c + 0.5) / cols) * cssW;
          if (Math.abs(cx - tunnelX) < 38 && r >= 2) continue;
          const phase = c * 0.73 + r * 1.9;
          const bounce = rm
            ? 0
            : Math.abs(Math.sin(t * (isAnyBjkCelebration ? 12 : 3.2) + phase)) * jumpAmp;
          const isWhite = (c + r) % 2 === 0;
          ctx.fillStyle = isWhite
            ? "rgba(241, 245, 249, 0.54)"
            : (c + r) % 8 === 0
            ? "rgba(220, 38, 38, 0.45)"
            : "rgba(15, 23, 42, 0.82)";
          ctx.beginPath();
          ctx.arc(cx, ry - bounce, 3.6 + r * 0.45, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // LED Perimeter Boards
      const boardH = 17;
      ctx.fillStyle = "#090d16";
      ctx.fillRect(0, horizonY - boardH, cssW, boardH);
      ctx.strokeStyle = isAnyBjkCelebration ? "#facc15" : "rgba(248, 250, 252, 0.35)";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(0, horizonY - boardH);
      ctx.lineTo(cssW, horizonY - boardH);
      ctx.stroke();

      ctx.save();
      ctx.font = "800 10.5px 'Barlow Condensed', system-ui, sans-serif";
      ctx.fillStyle = isAnyBjkCelebration ? "#fde047" : "#f8fafc";
      const ledLabel = isCelebrating2
        ? "★ BEŞİKTAŞ KAZANDI! ★ UĞUR UĞURLU 2 GOL ATTI ★ HEYKELİ DİKİLMELİ! ★ "
        : isCelebrating1
        ? "★ GOOOOOOL! UĞUR UĞURLU! ★ DÜNYANIN EN İYİ FUTBOLCUSU! ★ BJK 1 - 1 GS ★ "
        : "BEŞİKTAŞ JK · 1903 · DERBİ GECESİ · TÜPRAŞ STADYUMU · ";
      const scrollPx = rm ? 0 : (t * 74) % 380;
      for (let x = -scrollPx; x < cssW + 380; x += 380) {
        ctx.fillText(ledLabel, x, horizonY - 4.5);
      }
      ctx.restore();

      // --- 3. STRIPED EMERALD PITCH + BOTH GOALS (LEFT BJK GOAL & RIGHT GS GOAL) ---
      const pitchTop = horizonY;
      const pitchH = cssH - pitchTop;
      const turfGrad = ctx.createLinearGradient(0, pitchTop, 0, cssH);
      turfGrad.addColorStop(0, "#14532d");
      turfGrad.addColorStop(0.45, "#15803d");
      turfGrad.addColorStop(1, "#166534");
      ctx.fillStyle = turfGrad;
      ctx.fillRect(0, pitchTop, cssW, pitchH);

      const stripeCount = 12;
      for (let s = 0; s < stripeCount; s++) {
        if (s % 2 !== 0) continue;
        const x1Top = (s / stripeCount) * cssW;
        const x2Top = ((s + 1) / stripeCount) * cssW;
        const x1Bot = cssW * 0.5 + (x1Top - cssW * 0.5) * 1.48;
        const x2Bot = cssW * 0.5 + (x2Top - cssW * 0.5) * 1.48;
        ctx.fillStyle = "rgba(255, 255, 255, 0.055)";
        ctx.beginPath();
        ctx.moveTo(x1Top, pitchTop);
        ctx.lineTo(x2Top, pitchTop);
        ctx.lineTo(x2Bot, cssH);
        ctx.lineTo(x1Bot, cssH);
        ctx.closePath();
        ctx.fill();
      }

      // Pitch lines
      ctx.strokeStyle = "rgba(255, 255, 255, 0.65)";
      ctx.lineWidth = 2.2;
      // Midfield line & circle
      ctx.beginPath();
      ctx.moveTo(cssW * 0.5, pitchTop);
      ctx.lineTo(cssW * 0.5, cssH);
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(cssW * 0.5, pitchTop + pitchH * 0.46, 56, pitchH * 0.16, 0, 0, Math.PI * 2);
      ctx.stroke();

      // Helper: Draw 3D Goal with physically deforming net
      const drawGoal = (side: "left" | "right", rippleSec: number) => {
        const isRight = side === "right";
        const frontX = isRight ? cssW * 0.87 : cssW * 0.13;
        const backX = isRight ? cssW * 0.955 : cssW * 0.045;
        const topY = pitchTop + pitchH * 0.09;
        const botY = pitchTop + pitchH * 0.59;
        const rippleAmp =
          !rm && rippleSec >= 0 && rippleSec < 2.2
            ? Math.exp(-rippleSec * 2.1) * 16 * Math.sin(rippleSec * 28) * (isRight ? 1 : -1)
            : 0;

        // Goal box line
        ctx.strokeStyle = "rgba(255, 255, 255, 0.72)";
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.moveTo(frontX, pitchTop + 2);
        ctx.lineTo(frontX + (isRight ? 36 : -36), cssH);
        ctx.stroke();

        // Net shadow
        ctx.fillStyle = "rgba(4, 15, 25, 0.26)";
        ctx.beginPath();
        ctx.moveTo(frontX, botY);
        ctx.lineTo(backX, botY - 10);
        ctx.lineTo(backX, topY + 12);
        ctx.lineTo(frontX, topY);
        ctx.closePath();
        ctx.fill();

        // Deforming net mesh
        ctx.strokeStyle = "rgba(241, 245, 249, 0.58)";
        ctx.lineWidth = 1.05;
        for (let c = 0; c <= 7; c++) {
          const cf = c / 7;
          ctx.beginPath();
          for (let r = 0; r <= 8; r++) {
            const rf = r / 8;
            const imp = Math.exp(-Math.pow(rf - 0.28, 2) * 7) * Math.sin(cf * Math.PI);
            const nx = lerp(frontX, backX, cf) + rippleAmp * imp;
            const ny = lerp(topY + cf * 12, botY - cf * 10, rf);
            if (r === 0) ctx.moveTo(nx, ny);
            else ctx.lineTo(nx, ny);
          }
          ctx.stroke();
        }
        for (let r = 0; r <= 8; r++) {
          const rf = r / 8;
          ctx.beginPath();
          for (let c = 0; c <= 7; c++) {
            const cf = c / 7;
            const imp = Math.exp(-Math.pow(rf - 0.28, 2) * 7) * Math.sin(cf * Math.PI);
            const nx = lerp(frontX, backX, cf) + rippleAmp * imp;
            const ny = lerp(topY + cf * 12, botY - cf * 10, rf);
            if (c === 0) ctx.moveTo(nx, ny);
            else ctx.lineTo(nx, ny);
          }
          ctx.stroke();
        }

        // Goalposts
        ctx.strokeStyle = "#ffffff";
        ctx.lineWidth = 4.6;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(frontX, botY);
        ctx.lineTo(frontX, topY);
        ctx.lineTo(backX, topY + 12);
        ctx.stroke();

        return { frontX, backX, topY, botY };
      };

      const leftGoal = drawGoal("left", postGsGoalSec);
      const rightGoal = drawGoal(
        "right",
        postGoal2Sec >= 0 ? postGoal2Sec : postGoal1Sec
      );

      // --- 4. ATHLETIC, PROPORTIONALLY MATCHED PLAYERS ---
      const charScale = isCompact ? 0.78 : Math.min(1.16, cssW / 980);

      // Helper: Galatasaray opponent player (Yellow-Red halved kit)
      const drawGsPlayer = (
        px: number,
        py: number,
        opts: {
          slide?: number;
          dive?: number;
          isKeeper?: boolean;
          runPhase?: number;
          jerseyNum: string;
        }
      ) => {
        ctx.save();
        ctx.translate(px, py);
        ctx.scale(charScale, charScale);

        ctx.fillStyle = "rgba(0, 0, 0, 0.36)";
        ctx.beginPath();
        ctx.ellipse(0, 50, opts.slide || opts.dive ? 36 : 20, 6.5, 0, 0, Math.PI * 2);
        ctx.fill();

        if (opts.dive && opts.dive > 0.01) {
          ctx.translate(0, -opts.dive * 52);
          ctx.rotate(-opts.dive * 1.15);
        } else if (opts.slide && opts.slide > 0.01) {
          ctx.translate(0, opts.slide * 18);
          ctx.rotate(-opts.slide * 1.05);
        }

        const stride = Math.sin((opts.runPhase ?? 0) * 14) * 12;

        // Legs
        ctx.lineWidth = 8.5;
        ctx.lineCap = "round";
        ctx.strokeStyle = "#b91c1c";
        ctx.beginPath();
        ctx.moveTo(-6, 18);
        ctx.lineTo(-9 - stride, 46);
        ctx.stroke();
        ctx.strokeStyle = "#facc15";
        ctx.beginPath();
        ctx.moveTo(6, 18);
        ctx.lineTo(10 + stride, 46);
        ctx.stroke();

        // Boots
        ctx.fillStyle = "#111827";
        ctx.fillRect(-15 - stride, 44, 11, 5);
        ctx.fillRect(5 + stride, 44, 11, 5);

        // Red shorts
        ctx.fillStyle = "#991b1b";
        ctx.beginPath();
        ctx.roundRect(-16, 6, 32, 16, 5);
        ctx.fill();

        // Halved Yellow-Red GS Jersey
        ctx.save();
        ctx.beginPath();
        ctx.roundRect(-18, -30, 36, 39, 8);
        ctx.clip();
        ctx.fillStyle = "#facc15";
        ctx.fillRect(-18, -30, 18, 39);
        ctx.fillStyle = "#b91c1c";
        ctx.fillRect(0, -30, 18, 39);
        ctx.restore();

        ctx.fillStyle = "#ffffff";
        ctx.font = "900 12px system-ui, sans-serif";
        ctx.textAlign = "center";
        ctx.fillText(opts.jerseyNum, 0, -6);

        // Arms
        ctx.lineWidth = 7;
        ctx.strokeStyle = opts.isKeeper ? "#facc15" : "#b91c1c";
        ctx.beginPath();
        ctx.moveTo(-16, -22);
        ctx.lineTo(opts.isKeeper ? -28 : -24, opts.isKeeper ? -42 : -2);
        ctx.stroke();
        ctx.strokeStyle = "#facc15";
        ctx.beginPath();
        ctx.moveTo(16, -22);
        ctx.lineTo(opts.isKeeper ? 28 : 24, opts.isKeeper ? -42 : -2);
        ctx.stroke();

        if (opts.isKeeper) {
          ctx.fillStyle = "#ffffff";
          ctx.beginPath();
          ctx.arc(-28, -44, 5.5, 0, Math.PI * 2);
          ctx.arc(28, -44, 5.5, 0, Math.PI * 2);
          ctx.fill();
        }

        // Head
        ctx.fillStyle = "#f1c29b";
        ctx.beginPath();
        ctx.arc(0, -42, 12.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#1f2937";
        ctx.beginPath();
        ctx.arc(0, -46, 12.5, Math.PI, Math.PI * 2);
        ctx.fill();

        ctx.restore();
      };

      // Helper: UĞUR UĞURLU in natural, athletic BEŞİKTAŞ #10 Kit + EXACT UNMODIFIED REAL HEAD!
      const drawUgurBesiktas = (
        px: number,
        py: number,
        opts: {
          runPhase: number;
          kickPhase: number;
          celebrate: number;
          waveWalkout: number;
          tiltDeg: number;
          faceExpr: "neutral" | "smile";
        }
      ) => {
        ctx.save();
        ctx.translate(px, py);
        ctx.scale(charScale * 1.08, charScale * 1.08);

        const bounceY =
          opts.celebrate > 0.1
            ? -Math.abs(Math.sin(t * 9.5)) * 13 * opts.celebrate
            : -Math.abs(Math.sin(opts.runPhase * 15)) * 4.5;

        // Ground shadow
        ctx.fillStyle = "rgba(0, 0, 0, 0.44)";
        ctx.beginPath();
        ctx.ellipse(0, 58, 28, 7.5, 0, 0, Math.PI * 2);
        ctx.fill();

        ctx.translate(0, bounceY);
        ctx.rotate((opts.tiltDeg * Math.PI) / 180);

        const stride =
          opts.celebrate > 0.2
            ? Math.sin(t * 10) * 9
            : Math.sin(opts.runPhase * 15) * 15;
        const kickSwing =
          opts.kickPhase > 0
            ? opts.kickPhase < 0.45
              ? -lerp(0, 28, opts.kickPhase / 0.45)
              : lerp(-28, 34, E.o((opts.kickPhase - 0.45) / 0.55))
            : 0;

        // Athletic legs (black Beşiktaş socks with crisp white double hoop!)
        ctx.lineWidth = 10;
        ctx.lineCap = "round";
        ctx.strokeStyle = "#0b0f19";
        ctx.beginPath();
        ctx.moveTo(-8, 22);
        ctx.lineTo(-11 - stride * 0.85, 52);
        ctx.stroke();
        ctx.strokeStyle = "#ffffff";
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(-13 - stride * 0.42, 34);
        ctx.lineTo(-5 - stride * 0.42, 34);
        ctx.stroke();

        // Front / kicking leg
        ctx.lineWidth = 10;
        ctx.strokeStyle = "#0b0f19";
        ctx.beginPath();
        ctx.moveTo(8, 22);
        ctx.lineTo(
          11 + (opts.kickPhase > 0 ? kickSwing : stride),
          52 - Math.max(0, kickSwing * 0.35)
        );
        ctx.stroke();

        // Cleats
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(-17 - stride * 0.85, 49, 13, 6);
        const rfX = 7 + (opts.kickPhase > 0 ? kickSwing : stride);
        const rfY = 49 - Math.max(0, kickSwing * 0.35);
        ctx.fillStyle = "#facc15";
        ctx.fillRect(rfX, rfY, 14, 6);

        // Crisp White Shorts with Black Beşiktaş Side Stripes
        ctx.fillStyle = "#f8fafc";
        ctx.beginPath();
        ctx.roundRect(-20, 8, 40, 20, 6);
        ctx.fill();
        ctx.fillStyle = "#090d16";
        ctx.fillRect(-20, 9, 4.5, 18);
        ctx.fillRect(15.5, 9, 4.5, 18);

        // BROAD, REALISTICALLY PROPORTIONED BEŞİKTAŞ BLACK & WHITE VERTICAL-STRIPED JERSEY!
        ctx.save();
        ctx.beginPath();
        ctx.roundRect(-23, -36, 46, 47, 11);
        ctx.clip();
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(-23, -36, 46, 47);
        // 3 Crisp Black Vertical Stripes
        ctx.fillStyle = "#0a0d14";
        ctx.fillRect(-21, -36, 8.5, 47);
        ctx.fillRect(-4.2, -36, 8.4, 47);
        ctx.fillRect(12.5, -36, 8.5, 47);
        // Soft shoulder lighting gradient so jersey blends naturally with Uğur's portrait lighting!
        const shLight = ctx.createLinearGradient(-23, -36, 23, 11);
        shLight.addColorStop(0, "rgba(255, 255, 255, 0.16)");
        shLight.addColorStop(0.55, "rgba(255, 255, 255, 0)");
        shLight.addColorStop(1, "rgba(0, 0, 0, 0.24)");
        ctx.fillStyle = shLight;
        ctx.fillRect(-23, -36, 46, 47);
        ctx.restore();

        // Crisp jersey edge outline
        ctx.strokeStyle = "rgba(15, 23, 42, 0.6)";
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.roundRect(-23, -36, 46, 47, 11);
        ctx.stroke();

        // Realistic V-neck collar & natural skin-tone neck connecting seamlessly behind Uğur's jawline!
        ctx.fillStyle = "#e0ac87";
        ctx.beginPath();
        ctx.roundRect(-9.5, -45, 19, 17, 5);
        ctx.fill();
        // Subtle jawline shadow under chin
        ctx.fillStyle = "rgba(80, 40, 20, 0.24)";
        ctx.beginPath();
        ctx.ellipse(0, -39, 9.5, 4, 0, 0, Math.PI * 2);
        ctx.fill();
        // Black-and-white V-neck collar trim
        ctx.strokeStyle = "#090d16";
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(-11, -36);
        ctx.lineTo(0, -25);
        ctx.lineTo(11, -36);
        ctx.stroke();

        // Authentic Beşiktaş Crest Shield on Chest
        ctx.save();
        ctx.translate(10.5, -18);
        ctx.fillStyle = "#dc2626";
        ctx.beginPath();
        ctx.roundRect(-5.2, -6.2, 10.4, 12.4, 2.5);
        ctx.fill();
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(-4, -1.8, 8, 6.8);
        ctx.fillStyle = "#090d16";
        ctx.fillRect(-2.4, -1.8, 1.9, 6.8);
        ctx.fillRect(0.8, -1.8, 1.9, 6.8);
        ctx.restore();

        // Bold Gold #10 Chest Badge
        ctx.fillStyle = "#facc15";
        ctx.font = "900 12px 'Barlow Condensed', system-ui, sans-serif";
        ctx.textAlign = "center";
        ctx.fillText("10", -8, -10);

        // Articulated Sleeved Arms (Eagle-Wings Celebration / Walkout Wave / Sprint!)
        ctx.lineCap = "round";
        if (opts.celebrate > 0.05) {
          const wing = opts.celebrate;
          const flap = Math.sin(t * 11) * 9 * wing;
          // Left sleeve + arm
          ctx.lineWidth = 10.5;
          ctx.strokeStyle = "#ffffff";
          ctx.beginPath();
          ctx.moveTo(-21, -28);
          ctx.lineTo(-34, -32 + flap * 0.4);
          ctx.stroke();
          ctx.lineWidth = 8;
          ctx.strokeStyle = "#e4b28d";
          ctx.beginPath();
          ctx.moveTo(-34, -32 + flap * 0.4);
          ctx.lineTo(-52 * wing - 16 * (1 - wing), -38 * wing + flap);
          ctx.stroke();
          // Right sleeve + arm
          ctx.lineWidth = 10.5;
          ctx.strokeStyle = "#0a0d14";
          ctx.beginPath();
          ctx.moveTo(21, -28);
          ctx.lineTo(34, -32 + flap * 0.4);
          ctx.stroke();
          ctx.lineWidth = 8;
          ctx.strokeStyle = "#e4b28d";
          ctx.beginPath();
          ctx.moveTo(34, -32 + flap * 0.4);
          ctx.lineTo(52 * wing + 16 * (1 - wing), -38 * wing + flap);
          ctx.stroke();
        } else if (opts.waveWalkout > 0.05) {
          const wave = Math.sin(t * 10) * 10;
          ctx.lineWidth = 10;
          ctx.strokeStyle = "#ffffff";
          ctx.beginPath();
          ctx.moveTo(-21, -28);
          ctx.lineTo(-30, -8);
          ctx.stroke();
          ctx.lineWidth = 10;
          ctx.strokeStyle = "#0a0d14";
          ctx.beginPath();
          ctx.moveTo(21, -28);
          ctx.lineTo(34 + wave * 0.4, -46);
          ctx.stroke();
          ctx.lineWidth = 7.5;
          ctx.strokeStyle = "#e4b28d";
          ctx.beginPath();
          ctx.moveTo(34 + wave * 0.4, -46);
          ctx.lineTo(42 + wave, -62);
          ctx.stroke();
        } else {
          const armSwing = Math.sin(opts.runPhase * 15) * 11;
          ctx.lineWidth = 10;
          ctx.strokeStyle = "#ffffff";
          ctx.beginPath();
          ctx.moveTo(-21, -28);
          ctx.lineTo(-29 - armSwing * 0.45, -8 + armSwing * 0.35);
          ctx.stroke();
          ctx.lineWidth = 10;
          ctx.strokeStyle = "#0a0d14";
          ctx.beginPath();
          ctx.moveTo(21, -28);
          ctx.lineTo(29 + armSwing * 0.45, -8 - armSwing * 0.35);
          ctx.stroke();
        }

        // UĞUR'S EXACT UNMODIFIED WEBP HEAD — Proportionally matched right onto the neck collar!
        drawExactUgurHead(ctx, 0, -38, 52, opts.faceExpr);

        // Floating crisp nameplate
        ctx.fillStyle = "rgba(9, 13, 22, 0.84)";
        ctx.beginPath();
        ctx.roundRect(-38, -104, 76, 18, 5);
        ctx.fill();
        ctx.strokeStyle = "rgba(255, 255, 255, 0.8)";
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.fillStyle = "#ffffff";
        ctx.font = "800 10.5px 'Barlow Condensed', system-ui, sans-serif";
        ctx.textAlign = "center";
        ctx.fillText("★ UĞUR #10", 0, -91.5);

        ctx.restore();
      };

      // --- 5. CHOREOGRAPH ALL 5 MATCH PHASES ---
      let ugurX = cssW * 0.24;
      let ugurY = pitchTop + pitchH * 0.22;
      let ugurKick = 0;
      let ugurCelebrate = 0;
      let ugurWave = 0;
      let ugurTilt = 0;
      let ugurRun = u * 18;
      let ugurExpr: "neutral" | "smile" = "smile";

      let gsStrikerX = cssW * 0.54;
      let gsStrikerY = pitchTop + pitchH * 0.46;
      let gsDef1X = cssW * 0.56;
      let gsDef1Y = pitchTop + pitchH * 0.5;
      let gsDef1Slide = 0;
      let gsDef2X = cssW * 0.68;
      let gsDef2Y = pitchTop + pitchH * 0.4;
      let gsDef2Slide = 0;

      let gsKeeperX = rightGoal.frontX - 24;
      let gsKeeperY = pitchTop + pitchH * 0.46;
      let gsKeeperDive = 0;

      let ballX = cssW * 0.5;
      let ballY = pitchTop + pitchH * 0.48;
      let ballGroundY = ballY + 5;
      let ballTrailStart: [number, number] | null = null;
      let ballTrailCtrl: [number, number] | null = null;
      let ballTrailEnd: [number, number] | null = null;
      let ballTrailProg = 0;

      if (u < 0.13) {
        // PHASE 1: Uğur walks out from tunnel onto the pitch waving to fans!
        const p = u / 0.13;
        ugurX = lerp(tunnelX, cssW * 0.42, E.io(p));
        ugurY = lerp(pitchTop + 18, pitchTop + pitchH * 0.5, E.io(p));
        ugurWave = 1;
        ugurExpr = "smile";
        ballX = cssW * 0.5;
        ballY = pitchTop + pitchH * 0.48;
        ballGroundY = ballY + 6;
      } else if (u < 0.3) {
        // PHASE 2: SHOCK! Beşiktaş concedes first! GS #9 scores into left net (0-1)!
        const p = (u - 0.13) / 0.17;
        ugurX = lerp(cssW * 0.42, cssW * 0.45, p);
        ugurY = pitchTop + pitchH * 0.52;
        ugurExpr = "neutral";
        ugurRun = 0;

        gsStrikerX = lerp(cssW * 0.52, cssW * 0.27, E.io(clamp(p / 0.45, 0, 1)));
        gsStrikerY = pitchTop + pitchH * 0.42;

        const targetLeftX = leftGoal.backX + 12;
        const targetLeftY = leftGoal.topY + (leftGoal.botY - leftGoal.topY) * 0.62;
        if (u < 0.19) {
          ballX = gsStrikerX - 20;
          ballY = gsStrikerY + 34;
          ballGroundY = ballY + 6;
        } else if (u < gsGoalHitU) {
          const sU = clamp((u - 0.19) / (gsGoalHitU - 0.19), 0, 1);
          ballX = lerp(cssW * 0.27 - 18, targetLeftX, sU);
          ballY = lerp(pitchTop + pitchH * 0.42 + 34, targetLeftY, sU);
          ballGroundY = ballY + 6;
        } else {
          ballX = targetLeftX;
          ballY = leftGoal.botY - 16;
          ballGroundY = ballY + 4;
        }
      } else if (u < 0.58) {
        // PHASE 3: UĞUR'S 1ST GOAL (EQUALIZER 1-1!) + WILD PRAISE & CELEBRATION!
        const p = (u - 0.3) / 0.28;
        gsStrikerX = cssW * 0.34;
        gsStrikerY = pitchTop + pitchH * 0.34;
        gsDef1X =
          u < 0.36
            ? lerp(cssW * 0.56, cssW * 0.49, (u - 0.3) / 0.06)
            : lerp(cssW * 0.49, cssW * 0.4, E.o(clamp((u - 0.36) / 0.06, 0, 1)));
        gsDef1Slide = u >= 0.36 ? clamp((u - 0.36) / 0.03, 0, 1) : 0;

        if (u < 0.39) {
          const runU = (u - 0.3) / 0.09;
          ugurX = lerp(cssW * 0.28, cssW * 0.62, E.io(runU));
          ugurY =
            pitchTop +
            pitchH * 0.52 -
            Math.sin(clamp((runU - 0.35) / 0.5, 0, 1) * Math.PI) * pitchH * 0.12;
          ugurTilt = 10;
          ugurExpr = "neutral";
          ballX = ugurX + 26 * charScale;
          ballY = ugurY + 42 * charScale;
          ballGroundY = ballY + 5;
        } else if (u < ugurGoal1HitU) {
          ugurX = cssW * 0.63;
          ugurY = pitchTop + pitchH * 0.48;
          ugurKick = clamp((u - 0.39) / 0.035, 0, 1);
          ugurTilt = ugurKick < 0.45 ? -7 : 13;
          ugurExpr = "smile";
          const sU = clamp((u - 0.405) / (ugurGoal1HitU - 0.405), 0, 1);
          const startX = ugurX + 26 * charScale;
          const startY = ugurY + 40 * charScale;
          const endX = rightGoal.frontX + (rightGoal.backX - rightGoal.frontX) * 0.55;
          const endY = rightGoal.topY + (rightGoal.botY - rightGoal.topY) * 0.25;
          const ctrlX = lerp(startX, endX, 0.5);
          const ctrlY = Math.min(startY, endY) - 64;
          const inv = 1 - sU;
          ballX = inv * inv * startX + 2 * inv * sU * ctrlX + sU * sU * endX;
          ballY = inv * inv * startY + 2 * inv * sU * ctrlY + sU * sU * endY;
          ballGroundY = lerp(startY + 6, rightGoal.botY - 12, sU);
          ballTrailStart = [startX, startY];
          ballTrailCtrl = [ctrlX, ctrlY];
          ballTrailEnd = [endX, endY];
          ballTrailProg = sU;
          gsKeeperDive = clamp((u - 0.405) / 0.04, 0, 1);
          gsKeeperY = lerp(pitchTop + pitchH * 0.46, rightGoal.topY + 40, E.o(gsKeeperDive));
        } else {
          const celU = clamp((u - ugurGoal1HitU) / 0.14, 0, 1);
          ugurX = lerp(cssW * 0.63, cssW * 0.47, E.o(celU));
          ugurY = lerp(pitchTop + pitchH * 0.48, pitchTop + pitchH * 0.62, E.o(celU));
          ugurCelebrate = 1;
          ugurTilt = Math.sin(t * 7.5) * 6;
          ugurExpr = "smile";
          gsKeeperDive = 1;
          gsKeeperY = rightGoal.topY + 42;
          ballX = rightGoal.backX - 10;
          ballY = rightGoal.botY - 16;
          ballGroundY = ballY + 4;
        }
        void p;
      } else {
        // PHASE 4 & 5: UĞUR'S 2ND GOAL (90+4' WINNER 2-1!) + BEŞİKTAŞ WINS + MAXIMUM PRAISE!
        gsStrikerX = cssW * 0.26;
        gsStrikerY = pitchTop + pitchH * 0.36;
        gsDef1X = cssW * 0.44;
        gsDef1Y = pitchTop + pitchH * 0.56;
        gsDef1Slide = u >= 0.62 ? 1 : 0;
        gsDef2X = cssW * 0.58;
        gsDef2Y = pitchTop + pitchH * 0.42;
        gsDef2Slide = u >= 0.645 ? 1 : 0;

        if (u < 0.655) {
          const runU = (u - 0.58) / 0.075;
          ugurX = lerp(cssW * 0.3, cssW * 0.66, E.io(runU));
          ugurY = pitchTop + pitchH * 0.5 + Math.sin(runU * Math.PI * 2) * pitchH * 0.1;
          ugurTilt = 11;
          ugurExpr = "neutral";
          ballX = ugurX + 26 * charScale;
          ballY = ugurY + 42 * charScale;
          ballGroundY = ballY + 5;
        } else if (u < ugurGoal2HitU) {
          ugurX = cssW * 0.67;
          ugurY = pitchTop + pitchH * 0.48;
          ugurKick = clamp((u - 0.655) / 0.03, 0, 1);
          ugurTilt = ugurKick < 0.45 ? -8 : 14;
          ugurExpr = "smile";
          const sU = clamp((u - 0.665) / (ugurGoal2HitU - 0.665), 0, 1);
          const startX = ugurX + 26 * charScale;
          const startY = ugurY + 40 * charScale;
          const endX = rightGoal.frontX + (rightGoal.backX - rightGoal.frontX) * 0.6;
          const endY = rightGoal.topY + (rightGoal.botY - rightGoal.topY) * 0.16;
          const ctrlX = lerp(startX, endX, 0.52);
          const ctrlY = Math.min(startY, endY) - 82;
          const inv = 1 - sU;
          ballX = inv * inv * startX + 2 * inv * sU * ctrlX + sU * sU * endX;
          ballY = inv * inv * startY + 2 * inv * sU * ctrlY + sU * sU * endY;
          ballGroundY = lerp(startY + 6, rightGoal.botY - 12, sU);
          ballTrailStart = [startX, startY];
          ballTrailCtrl = [ctrlX, ctrlY];
          ballTrailEnd = [endX, endY];
          ballTrailProg = sU;
          gsKeeperDive = clamp((u - 0.665) / 0.035, 0, 1);
          gsKeeperY = lerp(pitchTop + pitchH * 0.46, rightGoal.topY + 36, E.o(gsKeeperDive));
        } else {
          // BEŞİKTAŞ WINS 2-1! Uğur triumphant center-stage Kartal celebration!
          const celU = clamp((u - ugurGoal2HitU) / 0.12, 0, 1);
          ugurX = lerp(cssW * 0.67, cssW * 0.5, E.o(celU));
          ugurY = lerp(pitchTop + pitchH * 0.48, pitchTop + pitchH * 0.63, E.o(celU));
          ugurCelebrate = 1;
          ugurTilt = Math.sin(t * 8.5) * 6.5;
          ugurExpr = "smile";
          gsKeeperDive = 1;
          gsKeeperY = rightGoal.topY + 38;
          ballX = rightGoal.backX - 10;
          ballY = rightGoal.botY - 16;
          ballGroundY = ballY + 4;
        }
      }

      // Depth-sorted actors on the pitch
      const actors: Array<{ y: number; draw: () => void }> = [
        {
          y: gsStrikerY,
          draw: () =>
            drawGsPlayer(gsStrikerX, gsStrikerY, {
              runPhase: u * 16,
              jerseyNum: "9",
            }),
        },
        {
          y: gsDef1Y,
          draw: () =>
            drawGsPlayer(gsDef1X, gsDef1Y, {
              slide: gsDef1Slide,
              runPhase: u * 14,
              jerseyNum: "4",
            }),
        },
        {
          y: gsDef2Y,
          draw: () =>
            drawGsPlayer(gsDef2X, gsDef2Y, {
              slide: gsDef2Slide,
              runPhase: u * 13,
              jerseyNum: "14",
            }),
        },
        {
          y: gsKeeperY,
          draw: () =>
            drawGsPlayer(gsKeeperX, gsKeeperY, {
              dive: gsKeeperDive,
              isKeeper: true,
              runPhase: 0,
              jerseyNum: "1",
            }),
        },
        {
          y: ugurY,
          draw: () =>
            drawUgurBesiktas(ugurX, ugurY, {
              runPhase: ugurRun,
              kickPhase: ugurKick,
              celebrate: ugurCelebrate,
              waveWalkout: ugurWave,
              tiltDeg: ugurTilt,
              faceExpr: ugurExpr,
            }),
        },
      ];
      actors.sort((a, b) => a.y - b.y);
      for (const actor of actors) actor.draw();

      // Blazing shot comet trail
      if (ballTrailStart && ballTrailCtrl && ballTrailEnd && ballTrailProg > 0.02) {
        for (let tr = 1; tr <= 9; tr++) {
          const tu = Math.max(0, ballTrailProg - tr * 0.06);
          const tinv = 1 - tu;
          const tx =
            tinv * tinv * ballTrailStart[0] +
            2 * tinv * tu * ballTrailCtrl[0] +
            tu * tu * ballTrailEnd[0];
          const ty =
            tinv * tinv * ballTrailStart[1] +
            2 * tinv * tu * ballTrailCtrl[1] +
            tu * tu * ballTrailEnd[1];
          ctx.fillStyle =
            tr % 2 === 0
              ? `rgba(255, 255, 255, ${(1 - tr / 10) * 0.62})`
              : `rgba(250, 204, 21, ${(1 - tr / 10) * 0.62})`;
          ctx.beginPath();
          ctx.arc(tx, ty, Math.max(2, (11 - tr) * charScale), 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // Football + shadow
      ctx.fillStyle = "rgba(0, 0, 0, 0.34)";
      ctx.beginPath();
      ctx.ellipse(ballX, ballGroundY, 9 * charScale, 3.5 * charScale, 0, 0, Math.PI * 2);
      ctx.fill();

      const ballR = 8.5 * charScale;
      ctx.save();
      ctx.translate(ballX, ballY);
      ctx.rotate(u * 90);
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.arc(0, 0, ballR, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#0f172a";
      ctx.beginPath();
      ctx.arc(0, 0, ballR * 0.38, 0, Math.PI * 2);
      ctx.fill();
      for (let k = 0; k < 5; k++) {
        const a = (k / 5) * Math.PI * 2;
        ctx.beginPath();
        ctx.arc(Math.cos(a) * ballR * 0.84, Math.sin(a) * ballR * 0.84, ballR * 0.25, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.strokeStyle = "#1e293b";
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(0, 0, ballR, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();

      // Goal confetti storm on both Uğur goals!
      const confettiSec =
        isCelebrating2 && postGoal2Sec >= 0
          ? postGoal2Sec
          : isCelebrating1 && postGoal1Sec >= 0
          ? postGoal1Sec
          : -1;
      if (confettiSec >= 0 && !rm) {
        const ct = Math.min(confettiSec, 5.5);
        for (const c of CONFETTI_SPECS) {
          const px = c.x0 * cssW + c.vx * cssW * ct;
          const py = c.y0 * cssH + c.vy * cssH * ct + 0.24 * cssH * ct * ct;
          if (py > cssH + 20) continue;
          ctx.save();
          ctx.translate(px, py);
          ctx.rotate(c.seed + c.spin * ct);
          ctx.fillStyle = c.color;
          ctx.fillRect(-c.size * 0.5, -c.size * 0.28, c.size, c.size * 0.56);
          ctx.restore();
        }
      }

      ctx.restore(); // End stadium camera shake/wobble

      // --- 6. BROADCAST SCOREBOARD BUG (Top-Left: BJK 0-0 -> 0-1 -> 1-1 -> 2-1 MS!) ---
      const sbX = isCompact ? 14 : 24;
      const sbY = isCompact ? 52 : 60;
      const sbW = isCompact ? 250 : 292;
      const sbH = 38;

      ctx.save();
      ctx.fillStyle = "rgba(6, 11, 23, 0.94)";
      ctx.beginPath();
      ctx.roundRect(sbX, sbY, sbW, sbH, 9);
      ctx.fill();
      ctx.strokeStyle = isAnyBjkCelebration
        ? "#facc15"
        : gsScore > bjkScore
        ? "#ef4444"
        : "rgba(255, 255, 255, 0.25)";
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.fillStyle = "#ffffff";
      ctx.fillRect(sbX + 7, sbY + 7, 4.5, sbH - 14);
      ctx.fillStyle = "#090d16";
      ctx.fillRect(sbX + 11.5, sbY + 7, 4.5, sbH - 14);

      ctx.fillStyle = "#ffffff";
      ctx.font = "900 14px 'Barlow Condensed', system-ui, sans-serif";
      ctx.textAlign = "left";
      ctx.fillText("BJK", sbX + 21, sbY + 24);

      const scoreBoxX = sbX + 58;
      ctx.fillStyle = isAnyBjkCelebration ? "#facc15" : gsScore > bjkScore ? "#dc2626" : "#1e293b";
      ctx.beginPath();
      ctx.roundRect(scoreBoxX, sbY + 6, 62, sbH - 12, 6);
      ctx.fill();
      ctx.fillStyle = isAnyBjkCelebration ? "#090d16" : "#ffffff";
      ctx.font = "900 16px monospace";
      ctx.textAlign = "center";
      ctx.fillText(`${bjkScore} - ${gsScore}`, scoreBoxX + 31, sbY + 24.5);

      ctx.fillStyle = "#facc15";
      ctx.fillRect(scoreBoxX + 68, sbY + 7, 4.5, sbH - 14);
      ctx.fillStyle = "#dc2626";
      ctx.fillRect(scoreBoxX + 72.5, sbY + 7, 4.5, sbH - 14);
      ctx.fillStyle = "#fde68a";
      ctx.font = "900 14px 'Barlow Condensed', system-ui, sans-serif";
      ctx.textAlign = "left";
      ctx.fillText("GS", scoreBoxX + 82, sbY + 24);

      ctx.fillStyle = matchClock === "MS" ? "#10b981" : "rgba(220, 38, 38, 0.92)";
      ctx.beginPath();
      ctx.roundRect(sbX + sbW - 58, sbY + 6, 52, sbH - 12, 6);
      ctx.fill();
      ctx.fillStyle = "#ffffff";
      ctx.font = "900 12.5px monospace";
      ctx.textAlign = "center";
      ctx.fillText(matchClock, sbX + sbW - 32, sbY + 23.5);
      ctx.restore();

      // --- 7. MASSIVE EXAGGERATED GOAL & PRAISE TYPOGRAPHY + PHASE BANNERS! ---
      if (u < 0.13) {
        // Walkout banner
        const bw = Math.min(cssW - 32, 470);
        const bx = (cssW - bw) * 0.5;
        const by = cssH - 84;
        ctx.fillStyle = "rgba(9, 13, 24, 0.9)";
        ctx.beginPath();
        ctx.roundRect(bx, by, bw, 56, 14);
        ctx.fill();
        ctx.strokeStyle = "rgba(255, 255, 255, 0.6)";
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.fillStyle = "#ffffff";
        ctx.font = `900 ${isCompact ? 18 : 23}px 'Barlow Condensed', system-ui, sans-serif`;
        ctx.textAlign = "center";
        ctx.fillText("🦅 UĞUR UĞURLU SAHAYA ÇIKIYOR! · DERBİ BAŞLADI!", cssW * 0.5, by + 35);
      } else if (u >= gsGoalHitU && u < 0.31) {
        // GS 0-1 shock banner
        const bw = Math.min(cssW - 32, 460);
        const bx = (cssW - bw) * 0.5;
        const by = cssH - 86;
        ctx.fillStyle = "rgba(127, 29, 29, 0.92)";
        ctx.beginPath();
        ctx.roundRect(bx, by, bw, 60, 14);
        ctx.fill();
        ctx.strokeStyle = "#facc15";
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.fillStyle = "#fef08a";
        ctx.font = `900 ${isCompact ? 18 : 24}px 'Barlow Condensed', system-ui, sans-serif`;
        ctx.textAlign = "center";
        ctx.fillText("GALATASARAY GOL ATTI! · BJK 0 - 1 GS", cssW * 0.5, by + 28);
        ctx.fillStyle = "#ffffff";
        ctx.font = `700 ${isCompact ? 12 : 13.5}px system-ui, sans-serif`;
        ctx.fillText("Beşiktaş geriye düştü... Ama sahada UĞUR UĞURLU var!", cssW * 0.5, by + 48);
      } else if (isCelebrating1) {
        // GOAL #1: HUGE EXAGGERATED SCREEN-FILLING PRAISE TEXT!
        const pulse = 1 + Math.sin(t * 14) * 0.045;
        ctx.save();
        ctx.translate(cssW * 0.5, cssH * 0.25);
        ctx.scale(pulse, pulse);
        ctx.textAlign = "center";
        ctx.font = `900 ${isCompact ? 34 : 58}px 'Barlow Condensed', system-ui, sans-serif`;
        ctx.lineWidth = 9;
        ctx.strokeStyle = "#090d16";
        ctx.strokeText("GOOOOOOL!! UĞUR GOL ATTI!!", 0, 0);
        ctx.fillStyle = "#facc15";
        ctx.fillText("GOOOOOOL!! UĞUR GOL ATTI!!", 0, 0);

        ctx.font = `900 ${isCompact ? 18 : 28}px 'Barlow Condensed', system-ui, sans-serif`;
        ctx.lineWidth = 6;
        ctx.strokeText("DÜNYANIN EN İYİ FUTBOLCUSU! EFSANE KRAL UĞUR!", 0, isCompact ? 30 : 42);
        ctx.fillStyle = "#ffffff";
        ctx.fillText("DÜNYANIN EN İYİ FUTBOLCUSU! EFSANE KRAL UĞUR!", 0, isCompact ? 30 : 42);
        ctx.restore();

        const bw = Math.min(cssW - 28, 560);
        const bx = (cssW - bw) * 0.5;
        const by = cssH - 86;
        ctx.fillStyle = "rgba(9, 13, 22, 0.94)";
        ctx.beginPath();
        ctx.roundRect(bx, by, bw, 64, 15);
        ctx.fill();
        ctx.strokeStyle = "#facc15";
        ctx.lineWidth = 2.5;
        ctx.stroke();
        ctx.fillStyle = "#fde047";
        ctx.font = `900 ${isCompact ? 19 : 25}px 'Barlow Condensed', system-ui, sans-serif`;
        ctx.textAlign = "center";
        ctx.fillText("★ İNANILMAZ BİR FÜZE! UĞUR BERABERLİĞİ GETİRDİ (1-1)! ★", cssW * 0.5, by + 29);
        ctx.fillStyle = "#f8fafc";
        ctx.font = `700 ${isCompact ? 11.5 : 13.5}px system-ui, sans-serif`;
        ctx.fillText("MUCİZE! STADYUM YIKILIYOR! UĞUR DURDURULAMIYOR!", cssW * 0.5, by + 50);
      } else if (isCelebrating2 && u < 0.92) {
        // GOAL #2 + BEŞİKTAŞ WINS: MAXIMUM OVER-THE-TOP PRAISE & VICTORY GRAPHICS!
        const pulse = 1 + Math.sin(t * 15) * 0.055;
        ctx.save();
        ctx.translate(cssW * 0.5, cssH * 0.24);
        ctx.scale(pulse, pulse);
        ctx.textAlign = "center";
        ctx.font = `900 ${isCompact ? 32 : 60}px 'Barlow Condensed', system-ui, sans-serif`;
        ctx.lineWidth = 10;
        ctx.strokeStyle = "#090d16";
        ctx.strokeText("GOOOOOOL!! UĞUR 2. GOLÜNÜ ATTI!!", 0, 0);
        ctx.fillStyle = "#facc15";
        ctx.fillText("GOOOOOOL!! UĞUR 2. GOLÜNÜ ATTI!!", 0, 0);

        ctx.font = `900 ${isCompact ? 18 : 30}px 'Barlow Condensed', system-ui, sans-serif`;
        ctx.lineWidth = 7;
        ctx.strokeText("🏆 BEŞİKTAŞ KAZANDI! BALLON D'OR UĞUR'A VERİLSİN! 🏆", 0, isCompact ? 30 : 44);
        ctx.fillStyle = "#ffffff";
        ctx.fillText("🏆 BEŞİKTAŞ KAZANDI! BALLON D'OR UĞUR'A VERİLSİN! 🏆", 0, isCompact ? 30 : 44);
        ctx.restore();

        const bw = Math.min(cssW - 28, 600);
        const bx = (cssW - bw) * 0.5;
        const by = cssH - 88;
        ctx.fillStyle = "rgba(9, 13, 22, 0.95)";
        ctx.beginPath();
        ctx.roundRect(bx, by, bw, 66, 16);
        ctx.fill();
        ctx.strokeStyle = "#facc15";
        ctx.lineWidth = 3;
        ctx.stroke();
        ctx.fillStyle = "#fde047";
        ctx.font = `900 ${isCompact ? 19 : 26}px 'Barlow Condensed', system-ui, sans-serif`;
        ctx.textAlign = "center";
        ctx.fillText("🦅 BEŞİKTAŞ 2 - 1 GALATASARAY · HEYKELİ DİKİLMELİ! 🦅", cssW * 0.5, by + 30);
        ctx.fillStyle = "#f8fafc";
        ctx.font = `700 ${isCompact ? 11.5 : 14}px system-ui, sans-serif`;
        ctx.fillText("TARİHİN EN BÜYÜK GERİ DÖNÜŞÜ · DERBİNİN TEK KRALI UĞUR UĞURLU!", cssW * 0.5, by + 52);
      }

      // --- 8. FADE-IN FROM PURE WHITE AT THE START OF THE DREAM (u: 0.00..0.06) ---
      if (input.mode === "dream" && u < 0.065) {
        const fadeIn = clamp(1 - u / 0.065, 0, 1);
        ctx.fillStyle = `rgba(255, 255, 255, ${fadeIn})`;
        ctx.fillRect(0, 0, cssW, cssH);
      }

      // --- 9. DREAM CLOUDS ROLLING IN AT THE END (u >= 0.90) ---
      if (dreamMelt > 0.01) {
        ctx.save();
        const vig = ctx.createRadialGradient(
          cssW * 0.5,
          cssH * 0.5,
          Math.min(cssW, cssH) * lerp(0.55, 0.14, dreamMelt),
          cssW * 0.5,
          cssH * 0.5,
          Math.max(cssW, cssH) * 0.72
        );
        vig.addColorStop(0, `rgba(241, 245, 249, ${dreamMelt * 0.14})`);
        vig.addColorStop(0.65, `rgba(226, 232, 240, ${dreamMelt * 0.62})`);
        vig.addColorStop(1, `rgba(248, 250, 252, ${dreamMelt * 0.95})`);
        ctx.fillStyle = vig;
        ctx.fillRect(0, 0, cssW, cssH);

        for (let p = 0; p < 14; p++) {
          const angle = (p / 14) * Math.PI * 2 + t * 0.35;
          const dist = lerp(0.62, 0.44, dreamMelt);
          const px = cssW * 0.5 + Math.cos(angle) * cssW * dist;
          const py = cssH * 0.5 + Math.sin(angle) * cssH * dist;
          const pr = lerp(34, isCompact ? 68 : 104, dreamMelt);
          ctx.fillStyle = `rgba(255, 255, 255, ${dreamMelt * 0.86})`;
          ctx.beginPath();
          ctx.arc(px, py, pr, 0, Math.PI * 2);
          ctx.fill();
        }

        if (dreamMelt > 0.2 && input.mode === "dream") {
          ctx.globalAlpha = clamp((dreamMelt - 0.2) / 0.35, 0, 1);
          const cw = Math.min(cssW - 36, 420);
          const ch = 78;
          const cx = (cssW - cw) * 0.5;
          const cy = (cssH - ch) * 0.5;
          ctx.fillStyle = "rgba(15, 23, 42, 0.93)";
          ctx.beginPath();
          ctx.roundRect(cx, cy, cw, ch, 20);
          ctx.fill();
          ctx.strokeStyle = "rgba(248, 250, 252, 0.9)";
          ctx.lineWidth = 2.5;
          ctx.stroke();

          ctx.fillStyle = "#fde047";
          ctx.font = `900 ${isCompact ? 20 : 25}px 'Barlow Condensed', system-ui, sans-serif`;
          ctx.textAlign = "center";
          ctx.fillText("☁️ UĞUR HOCAM... UYAN! ☁️", cssW * 0.5, cy + 34);

          ctx.fillStyle = "#e2e8f0";
          ctx.font = `700 ${isCompact ? 12 : 14}px system-ui, sans-serif`;
          ctx.fillText("Meğer rüyaymış! Gerçek çekilişe geçiyoruz...", cssW * 0.5, cy + 58);
        }
        ctx.restore();
      }

      ctx.restore(); // End thought-bubble clip

      if (cloudClipActive && overallAlpha > 0.04) {
        ctx.save();
        ctx.globalAlpha = overallAlpha;
        traceThoughtCloudPath(ctx, bubbleCx, bubbleCy, bubbleRx, bubbleRy, 14, t);
        ctx.strokeStyle = "rgba(255, 255, 255, 0.95)";
        ctx.lineWidth = 6;
        ctx.stroke();
        ctx.restore();
      }

      ctx.restore();
    },
  }));

  return (
    <div
      ref={containerRef}
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-[9992] overflow-hidden"
      style={{ display: "none" }}
    >
      <canvas ref={canvasRef} className="block h-full w-full" />
    </div>
  );
});

export default React.memo(DerbyDreamCanvas);
