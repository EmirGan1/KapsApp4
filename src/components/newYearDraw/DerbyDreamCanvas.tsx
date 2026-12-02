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
  head: AssetLayer;
  mouth: AssetSequence;
  eye: AssetSequence;
}

const A = rawAssets as unknown as UgurAssetsSubset;

export interface DerbyDreamFrameInput {
  mode: "hidden" | "dream" | "wakeup";
  /** 0..1 progress inside the derby dream act */
  dreamU: number;
  /** 0..1 progress inside the dream wake-up act */
  wakeupU: number;
  ambientTime: number;
  reducedMotion: boolean;
}

export interface DerbyDreamCanvasHandle {
  renderFrame: (input: DerbyDreamFrameInput) => void;
}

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

const CONFETTI_SPECS: ConfettiSpec[] = Array.from({ length: 78 }, (_, i) => {
  const s = (i * 2654435761) >>> 0;
  const r1 = (s % 1000) / 1000;
  const r2 = ((s >> 8) % 1000) / 1000;
  const r3 = ((s >> 16) % 1000) / 1000;
  const palette = ["#ffffff", "#111827", "#f8fafc", "#facc15", "#0f172a", "#e2e8f0"];
  return {
    seed: r1 * Math.PI * 2,
    x0: i % 2 === 0 ? 0.06 + r1 * 0.25 : 0.69 + r1 * 0.25,
    y0: 0.14 + r2 * 0.26,
    vx: (i % 2 === 0 ? 1 : -1) * (0.15 + r3 * 0.45),
    vy: -(0.18 + r2 * 0.36),
    size: 5 + (i % 5) * 2.2,
    spin: (r3 - 0.5) * 14,
    color: palette[i % palette.length],
  };
});

/** Draws a classic scalloped cartoon thought-bubble path centered at (cx, cy) with radii (rx, ry). */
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

  // Preload Uğur's real WebP face sprites (head + normal/smile mouth + normal/happy eyes)
  const imgsRef = useRef<{
    head: HTMLImageElement | null;
    mouthNeutral: HTMLImageElement | null;
    mouthSmile: HTMLImageElement | null;
    eyeNeutral: HTMLImageElement | null;
    eyeSmile: HTMLImageElement | null;
  }>({
    head: null,
    mouthNeutral: null,
    mouthSmile: null,
    eyeNeutral: null,
    eyeSmile: null,
  });

  useEffect(() => {
    const loadImg = (src: string, onLoad: (img: HTMLImageElement) => void) => {
      if (!src) return;
      const img = new Image();
      img.decoding = "async";
      img.onload = () => onLoad(img);
      img.src = src;
    };
    loadImg(A.head.src, (img) => {
      imgsRef.current.head = img;
    });
    if (A.mouth.frames[0]) {
      loadImg(A.mouth.frames[0], (img) => {
        imgsRef.current.mouthNeutral = img;
      });
    }
    const bigSmileSrc = A.mouth.frames[A.mouth.frames.length - 1] ?? A.mouth.frames[0];
    if (bigSmileSrc) {
      loadImg(bigSmileSrc, (img) => {
        imgsRef.current.mouthSmile = img;
      });
    }
    if (A.eye.frames[0]) {
      loadImg(A.eye.frames[0], (img) => {
        imgsRef.current.eyeNeutral = img;
      });
    }
    const happyEyeSrc = A.eye.frames[Math.min(4, A.eye.frames.length - 1)] ?? A.eye.frames[0];
    if (happyEyeSrc) {
      loadImg(happyEyeSrc, (img) => {
        imgsRef.current.eyeSmile = img;
      });
    }
  }, []);

  useImperativeHandle(ref, () => ({
    renderFrame(input: DerbyDreamFrameInput) {
      const wrap = containerRef.current;
      const canvas = canvasRef.current;
      if (!wrap || !canvas) return;

      const shouldShow =
        input.mode === "dream" || (input.mode === "wakeup" && input.wakeupU < 0.48);

      if (!shouldShow) {
        if (wrap.style.display !== "none") {
          wrap.style.display = "none";
        }
        return;
      }

      if (wrap.style.display !== "block") {
        wrap.style.display = "block";
      }

      // Sync crisp high-DPI canvas buffer size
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

      const u = input.mode === "wakeup" ? 1 : clamp(input.dreamU, 0, 1);
      const wakeU = input.mode === "wakeup" ? clamp(input.wakeupU, 0, 1) : 0;
      const t = input.ambientTime;
      const rm = input.reducedMotion;
      const isCompact = cssW < 640;

      // --- DREAM WAKE-UP CLOUD SHRINK & THOUGHT-BUBBLE POP ---
      let cloudClipActive = false;
      let bubbleCx = cssW * 0.5;
      let bubbleCy = cssH * 0.5;
      let bubbleRx = cssW * 0.72;
      let bubbleRy = cssH * 0.72;
      let overallAlpha = 1;

      if (input.mode === "wakeup") {
        // 0..0.38: stadium shrinks into thought-bubble floating toward Uğur's real head on the left!
        const shrinkT = clamp(wakeU / 0.38, 0, 1);
        const targetHeadX = isCompact ? cssW * 0.5 : cssW * 0.14;
        const targetHeadY = isCompact ? cssH * 0.24 : cssH * 0.32;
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

      // Draw shrinking cloud shadow + trailing thought bubbles behind the clipped stadium during wakeup
      if (cloudClipActive) {
        const shrinkT = clamp(wakeU / 0.38, 0, 1);
        const tailTargetX = isCompact ? cssW * 0.5 : cssW * 0.13;
        const tailTargetY = isCompact ? cssH * 0.28 : cssH * 0.34;
        ctx.save();
        ctx.globalAlpha = overallAlpha * 0.92;
        for (let b = 0; b < 3; b++) {
          const frac = 0.28 + b * 0.26;
          const bx = lerp(bubbleCx, tailTargetX, frac);
          const by = lerp(bubbleCy, tailTargetY, frac) + Math.sin(t * 7 + b) * 3;
          const br = lerp(18 - b * 4, 4, shrinkT);
          ctx.beginPath();
          ctx.arc(bx, by, Math.max(3, br), 0, Math.PI * 2);
          ctx.fillStyle = "rgba(248, 250, 252, 0.92)";
          ctx.fill();
          ctx.strokeStyle = "rgba(148, 163, 184, 0.55)";
          ctx.lineWidth = 2;
          ctx.stroke();
        }
        ctx.restore();
      }

      // Apply thought-bubble clip during wakeup
      ctx.save();
      ctx.globalAlpha = overallAlpha;
      if (cloudClipActive) {
        traceThoughtCloudPath(ctx, bubbleCx, bubbleCy, bubbleRx, bubbleRy, 14, t);
        ctx.clip();
      }

      // --- CAMERA TRANSFORM (subtle shot zoom + goal impact shake + dream ripple wobble) ---
      const goalHitU = 0.54;
      const isGoalScored = u >= goalHitU;
      const postGoalSec = isGoalScored ? (u - goalHitU) * 18.5 : 0;

      // Brief dramatic zoom onto Uğur as he strikes the ball, then wide stadium eruption
      const shotZoom = rm
        ? 1
        : u >= 0.4 && u < 0.55
        ? lerp(1, 1.12, Math.sin(((u - 0.4) / 0.15) * Math.PI))
        : u >= 0.55 && u < 0.8
        ? lerp(1.06, 1.0, clamp((u - 0.55) / 0.25, 0, 1))
        : 1;

      // Impact shake right when the ball hits the top corner net!
      const impactShake =
        !rm && isGoalScored && postGoalSec < 0.65
          ? (1 - postGoalSec / 0.65) * 11
          : 0;
      const shakeX = impactShake > 0 ? Math.sin(t * 95) * impactShake : 0;
      const shakeY = impactShake > 0 ? Math.cos(t * 82) * impactShake * 0.7 : 0;

      // Dream unravel ripple wobble at the end (u >= 0.82)
      const dreamMelt = clamp((u - 0.82) / 0.18, 0, 1);
      const dreamWobbleX = !rm && dreamMelt > 0 ? Math.sin(t * 14) * dreamMelt * 10 : 0;
      const dreamSkew = !rm && dreamMelt > 0 ? Math.sin(t * 9.5) * dreamMelt * 0.055 : 0;

      ctx.save();
      ctx.translate(cssW * 0.5 + shakeX + dreamWobbleX, cssH * 0.5 + shakeY);
      if (Math.abs(dreamSkew) > 0.0005) {
        ctx.transform(1, 0, dreamSkew, 1, 0, 0);
      }
      ctx.scale(shotZoom, shotZoom);
      ctx.translate(-cssW * 0.5, -cssH * 0.5);

      // --- 1. NIGHT STADIUM SKY & ROOF ---
      const horizonY = cssH * 0.44;
      const skyGrad = ctx.createLinearGradient(0, 0, 0, horizonY);
      skyGrad.addColorStop(0, "#020612");
      skyGrad.addColorStop(0.55, "#08142b");
      skyGrad.addColorStop(1, "#122344");
      ctx.fillStyle = skyGrad;
      ctx.fillRect(0, 0, cssW, horizonY + 8);

      // Stadium floodlight towers & volumetric light beams
      const towers = [0.1, 0.34, 0.66, 0.9];
      for (let i = 0; i < towers.length; i++) {
        const tx = cssW * towers[i];
        const ty = cssH * 0.09;
        // Tower mast
        ctx.strokeStyle = "rgba(148, 163, 184, 0.35)";
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(tx, horizonY - 22);
        ctx.lineTo(tx, ty);
        ctx.stroke();

        // Floodlight bank
        ctx.fillStyle = "#fffef0";
        ctx.fillRect(tx - 16, ty - 7, 32, 12);

        // Volumetric beam
        const beamPulse = isGoalScored
          ? 0.2 + 0.12 * Math.abs(Math.sin(t * 9 + i * 1.4))
          : 0.13;
        const beamGrad = ctx.createLinearGradient(tx, ty, cssW * 0.5, cssH * 0.85);
        beamGrad.addColorStop(0, `rgba(255, 252, 230, ${beamPulse})`);
        beamGrad.addColorStop(0.55, `rgba(226, 232, 240, ${beamPulse * 0.35})`);
        beamGrad.addColorStop(1, "rgba(255, 255, 255, 0)");
        ctx.fillStyle = beamGrad;
        ctx.beginPath();
        ctx.moveTo(tx - 14, ty + 4);
        ctx.lineTo(tx + 14, ty + 4);
        ctx.lineTo(tx + (i < 2 ? 220 : 120), cssH * 0.92);
        ctx.lineTo(tx - (i < 2 ? 120 : 220), cssH * 0.92);
        ctx.closePath();
        ctx.fill();

        // Lamp bloom halo
        const halo = ctx.createRadialGradient(tx, ty, 2, tx, ty, 44);
        halo.addColorStop(0, "rgba(255, 253, 240, 0.9)");
        halo.addColorStop(0.35, "rgba(255, 248, 210, 0.32)");
        halo.addColorStop(1, "rgba(255, 255, 255, 0)");
        ctx.fillStyle = halo;
        ctx.beginPath();
        ctx.arc(tx, ty, 44, 0, Math.PI * 2);
        ctx.fill();
      }

      // --- 2. PACKED STADIUM STANDS & WAVING BEŞİKTAŞ CROWD ---
      const standTop = cssH * 0.19;
      const standBot = horizonY;
      const standGrad = ctx.createLinearGradient(0, standTop, 0, standBot);
      standGrad.addColorStop(0, "#0b1120");
      standGrad.addColorStop(0.5, "#111827");
      standGrad.addColorStop(1, "#1e293b");
      ctx.fillStyle = standGrad;
      ctx.fillRect(0, standTop, cssW, standBot - standTop);

      // Animated black-and-white roaring spectators + waving scarves
      const rows = 5;
      const cols = Math.min(48, Math.max(24, Math.floor(cssW / 24)));
      const jumpAmp = isGoalScored ? 5.5 : 1.4;
      for (let r = 0; r < rows; r++) {
        const ry = lerp(standTop + 12, standBot - 16, r / (rows - 1));
        for (let c = 0; c < cols; c++) {
          const cx = ((c + 0.5) / cols) * cssW;
          const phase = c * 0.73 + r * 1.9;
          const bounce = rm ? 0 : Math.abs(Math.sin(t * (isGoalScored ? 11 : 3.2) + phase)) * jumpAmp;
          const isWhite = (c + r) % 2 === 0;
          ctx.fillStyle = isWhite
            ? "rgba(241, 245, 249, 0.52)"
            : (c + r) % 7 === 0
            ? "rgba(220, 38, 38, 0.45)"
            : "rgba(15, 23, 42, 0.78)";
          ctx.beginPath();
          ctx.arc(cx, ry - bounce, 3.6 + r * 0.45, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // Waving black-and-white giant banners in stands on Goal!
      if (isGoalScored) {
        const flagPositions = [0.14, 0.28, 0.44, 0.62, 0.82];
        for (let f = 0; f < flagPositions.length; f++) {
          const fx = cssW * flagPositions[f];
          const fy = standTop + 26 + (f % 2) * 16;
          const wave = rm ? 0 : Math.sin(t * 12 + f * 1.7) * 10;
          ctx.strokeStyle = "#cbd5e1";
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(fx, fy + 26);
          ctx.lineTo(fx + wave * 0.4, fy - 14);
          ctx.stroke();

          ctx.fillStyle = f % 2 === 0 ? "#ffffff" : "#090d16";
          ctx.beginPath();
          ctx.moveTo(fx + wave * 0.4, fy - 14);
          ctx.lineTo(fx + 28 + wave, fy - 8);
          ctx.lineTo(fx + 24 + wave, fy + 8);
          ctx.lineTo(fx + wave * 0.2, fy + 4);
          ctx.closePath();
          ctx.fill();
          ctx.strokeStyle = f % 2 === 0 ? "#090d16" : "#ffffff";
          ctx.lineWidth = 1.5;
          ctx.stroke();
        }
      }

      // LED Perimeter Advertising Boards
      const boardH = 16;
      ctx.fillStyle = "#090d16";
      ctx.fillRect(0, horizonY - boardH, cssW, boardH);
      ctx.strokeStyle = isGoalScored ? "#facc15" : "rgba(248, 250, 252, 0.35)";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(0, horizonY - boardH);
      ctx.lineTo(cssW, horizonY - boardH);
      ctx.stroke();

      ctx.save();
      ctx.font = "800 10px 'Barlow Condensed', system-ui, sans-serif";
      ctx.fillStyle = isGoalScored ? "#fde047" : "#f8fafc";
      const ledLabel = isGoalScored
        ? "★ GOOOOOL! UĞUR UĞURLU ★ BEŞİKTAŞ 1 - 0 GALATASARAY ★ 90+4' ★ "
        : "BEŞİKTAŞ JK · 1903 · DERBİ GECESİ · KAPSAPP CANLI YAYIN · ";
      const scrollPx = rm ? 0 : (t * 68) % 340;
      for (let x = -scrollPx; x < cssW + 340; x += 340) {
        ctx.fillText(ledLabel, x, horizonY - 4.5);
      }
      ctx.restore();

      // --- 3. LUSH STRIPED EMERALD PITCH & MARKINGS ---
      const pitchTop = horizonY;
      const pitchH = cssH - pitchTop;
      const turfGrad = ctx.createLinearGradient(0, pitchTop, 0, cssH);
      turfGrad.addColorStop(0, "#14532d");
      turfGrad.addColorStop(0.45, "#15803d");
      turfGrad.addColorStop(1, "#166534");
      ctx.fillStyle = turfGrad;
      ctx.fillRect(0, pitchTop, cssW, pitchH);

      // Perspective mowed grass stripes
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

      // Crisp white pitch lines (goal line, penalty box, 6-yard box, penalty spot)
      const goalLineX = cssW * 0.85;
      const goalPostTopY = pitchTop + pitchH * 0.06;
      const goalPostBotY = pitchTop + pitchH * 0.58;
      const goalBackX = cssW * 0.94;

      ctx.strokeStyle = "rgba(255, 255, 255, 0.72)";
      ctx.lineWidth = 2.5;
      // Right goal line (perspective diagonal)
      ctx.beginPath();
      ctx.moveTo(goalLineX - 18, pitchTop + 2);
      ctx.lineTo(goalLineX + 44, cssH);
      ctx.stroke();

      // Penalty area box
      const penLeftTopX = cssW * 0.54;
      const penLeftBotX = cssW * 0.49;
      const penTopY = pitchTop + pitchH * 0.08;
      const penBotY = pitchTop + pitchH * 0.84;
      ctx.beginPath();
      ctx.moveTo(goalLineX - 12, penTopY);
      ctx.lineTo(penLeftTopX, penTopY);
      ctx.lineTo(penLeftBotX, penBotY);
      ctx.lineTo(goalLineX + 34, penBotY);
      ctx.stroke();

      // Penalty arc (D-arc)
      ctx.beginPath();
      ctx.ellipse(
        penLeftTopX - 14,
        (penTopY + penBotY) * 0.5,
        34,
        pitchH * 0.16,
        0,
        Math.PI * 0.55,
        Math.PI * 1.45
      );
      ctx.stroke();

      // Penalty spot
      ctx.fillStyle = "rgba(255, 255, 255, 0.85)";
      ctx.beginPath();
      ctx.arc(cssW * 0.67, pitchTop + pitchH * 0.44, 3.5, 0, Math.PI * 2);
      ctx.fill();

      // --- 4. 3D PERSPECTIVE GOAL FRAME + PHYSICALLY RIPPLING NET ---
      const netRippleAmp =
        !rm && isGoalScored
          ? Math.exp(-postGoalSec * 2.1) * 16 * Math.sin(postGoalSec * 28)
          : 0;

      // Net shadow inside goal
      ctx.fillStyle = "rgba(4, 15, 25, 0.28)";
      ctx.beginPath();
      ctx.moveTo(goalLineX - 4, goalPostBotY);
      ctx.lineTo(goalBackX, goalPostBotY - 12);
      ctx.lineTo(goalBackX, goalPostTopY + 14);
      ctx.lineTo(goalLineX - 6, goalPostTopY);
      ctx.closePath();
      ctx.fill();

      // Deforming white net mesh
      ctx.strokeStyle = "rgba(241, 245, 249, 0.58)";
      ctx.lineWidth = 1.1;
      const netCols = 8;
      const netRows = 9;
      for (let c = 0; c <= netCols; c++) {
        const cf = c / netCols;
        ctx.beginPath();
        for (let r = 0; r <= netRows; r++) {
          const rf = r / netRows;
          // Higher ripple near the top corner where the ball strikes!
          const impactWeight = Math.exp(-Math.pow(rf - 0.22, 2) * 8) * Math.sin(cf * Math.PI);
          const nx = lerp(goalLineX - 5, goalBackX, cf) + netRippleAmp * impactWeight;
          const ny =
            lerp(goalPostTopY + cf * 14, goalPostBotY - cf * 12, rf) -
            Math.abs(netRippleAmp) * 0.25 * impactWeight;
          if (r === 0) ctx.moveTo(nx, ny);
          else ctx.lineTo(nx, ny);
        }
        ctx.stroke();
      }
      for (let r = 0; r <= netRows; r++) {
        const rf = r / netRows;
        ctx.beginPath();
        for (let c = 0; c <= netCols; c++) {
          const cf = c / netCols;
          const impactWeight = Math.exp(-Math.pow(rf - 0.22, 2) * 8) * Math.sin(cf * Math.PI);
          const nx = lerp(goalLineX - 5, goalBackX, cf) + netRippleAmp * impactWeight;
          const ny =
            lerp(goalPostTopY + cf * 14, goalPostBotY - cf * 12, rf) -
            Math.abs(netRippleAmp) * 0.25 * impactWeight;
          if (c === 0) ctx.moveTo(nx, ny);
          else ctx.lineTo(nx, ny);
        }
        ctx.stroke();
      }

      // Crisp white metallic goalposts & crossbar
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = 5;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.beginPath();
      ctx.moveTo(goalLineX - 8, goalPostBotY);
      ctx.lineTo(goalLineX - 8, goalPostTopY);
      ctx.lineTo(goalBackX, goalPostTopY + 14);
      ctx.stroke();
      // Back stanchion
      ctx.strokeStyle = "rgba(226, 232, 240, 0.72)";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(goalBackX, goalPostTopY + 14);
      ctx.lineTo(goalBackX, goalPostBotY - 12);
      ctx.lineTo(goalLineX - 8, goalPostBotY);
      ctx.stroke();

      // --- 5. CHOREOGRAPHED PLAYER POSITIONS ---
      const charScale = isCompact ? 0.78 : Math.min(1.12, cssW / 960);

      // Helper: Draw a Galatasaray player (yellow & red halved jersey)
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

        // Ground shadow
        ctx.fillStyle = "rgba(0, 0, 0, 0.36)";
        ctx.beginPath();
        ctx.ellipse(0, 44, opts.slide || opts.dive ? 34 : 18, 6, 0, 0, Math.PI * 2);
        ctx.fill();

        if (opts.dive && opts.dive > 0.01) {
          // Full-stretch diving goalkeeper!
          const d = opts.dive;
          ctx.translate(0, -d * 48);
          ctx.rotate(-d * 1.18);
        } else if (opts.slide && opts.slide > 0.01) {
          // Desperate sliding tackle whiff!
          const s = opts.slide;
          ctx.translate(0, s * 16);
          ctx.rotate(-s * 1.05);
        }

        const stride = Math.sin((opts.runPhase ?? 0) * 14) * 11;

        // Legs (yellow-red socks + boots)
        ctx.lineWidth = 7.5;
        ctx.lineCap = "round";
        ctx.strokeStyle = "#b91c1c";
        ctx.beginPath();
        ctx.moveTo(-5, 16);
        ctx.lineTo(-8 - stride, 40);
        ctx.stroke();
        ctx.strokeStyle = "#facc15";
        ctx.beginPath();
        ctx.moveTo(5, 16);
        ctx.lineTo(9 + stride, 40);
        ctx.stroke();

        // Boots
        ctx.fillStyle = "#111827";
        ctx.fillRect(-13 - stride, 38, 10, 5);
        ctx.fillRect(5 + stride, 38, 10, 5);

        // Red shorts
        ctx.fillStyle = "#991b1b";
        ctx.beginPath();
        ctx.roundRect(-13, 6, 26, 15, 4);
        ctx.fill();

        // GS Halved Yellow & Red Jersey
        ctx.save();
        ctx.beginPath();
        ctx.roundRect(-14, -24, 28, 32, 6);
        ctx.clip();
        ctx.fillStyle = "#facc15"; // Sarı
        ctx.fillRect(-14, -24, 14, 32);
        ctx.fillStyle = "#b91c1c"; // Kırmızı
        ctx.fillRect(0, -24, 14, 32);
        ctx.restore();

        // Jersey number
        ctx.fillStyle = "#ffffff";
        ctx.font = "900 11px system-ui, sans-serif";
        ctx.textAlign = "center";
        ctx.fillText(opts.jerseyNum, 0, -4);

        // Arms
        ctx.lineWidth = 6.5;
        ctx.strokeStyle = opts.isKeeper ? "#facc15" : "#b91c1c";
        ctx.beginPath();
        ctx.moveTo(-12, -18);
        ctx.lineTo(opts.isKeeper ? -24 : -20, opts.isKeeper ? -38 : -2);
        ctx.stroke();
        ctx.strokeStyle = "#facc15";
        ctx.beginPath();
        ctx.moveTo(12, -18);
        ctx.lineTo(opts.isKeeper ? 24 : 20, opts.isKeeper ? -38 : -2);
        ctx.stroke();

        // Goalkeeper gloves
        if (opts.isKeeper) {
          ctx.fillStyle = "#ffffff";
          ctx.beginPath();
          ctx.arc(-24, -40, 5, 0, Math.PI * 2);
          ctx.arc(24, -40, 5, 0, Math.PI * 2);
          ctx.fill();
        }

        // Stylized opponent head
        ctx.fillStyle = "#f1c29b";
        ctx.beginPath();
        ctx.arc(0, -35, 11.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#1f2937";
        ctx.beginPath();
        ctx.arc(0, -39, 11.5, Math.PI, Math.PI * 2);
        ctx.fill();

        ctx.restore();
      };

      // Helper: Draw UĞUR UĞURLU in his BEŞİKTAŞ Black & White Vertical-Striped Jersey + REAL WebP Head!
      const drawUgurBesiktas = (
        px: number,
        py: number,
        opts: {
          runPhase: number;
          kickPhase: number;
          celebrate: number;
          tiltDeg: number;
        }
      ) => {
        ctx.save();
        ctx.translate(px, py);
        ctx.scale(charScale * 1.12, charScale * 1.12);

        const bounceY = opts.celebrate > 0.1
          ? -Math.abs(Math.sin(t * 9)) * 12 * opts.celebrate
          : -Math.abs(Math.sin(opts.runPhase * 16)) * 5;

        // Ground shadow
        ctx.fillStyle = "rgba(0, 0, 0, 0.42)";
        ctx.beginPath();
        ctx.ellipse(0, 48, 22, 6.5, 0, 0, Math.PI * 2);
        ctx.fill();

        ctx.translate(0, bounceY);
        ctx.rotate((opts.tiltDeg * Math.PI) / 180);

        const stride = opts.celebrate > 0.2
          ? Math.sin(t * 10) * 8
          : Math.sin(opts.runPhase * 16) * 14;
        const kickSwing =
          opts.kickPhase > 0
            ? opts.kickPhase < 0.45
              ? -lerp(0, 26, opts.kickPhase / 0.45) // Wind-up back!
              : lerp(-26, 30, E.o((opts.kickPhase - 0.45) / 0.55)) // Follow-through strike!
            : 0;

        // Back leg (black sock with white hoop + cleat)
        ctx.lineWidth = 8.5;
        ctx.lineCap = "round";
        ctx.strokeStyle = "#0f172a";
        ctx.beginPath();
        ctx.moveTo(-6, 18);
        ctx.lineTo(-9 - stride * 0.85, 43);
        ctx.stroke();
        // White sock hoop
        ctx.strokeStyle = "#ffffff";
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(-10 - stride * 0.4, 28);
        ctx.lineTo(-4 - stride * 0.4, 28);
        ctx.stroke();

        // Front / kicking leg
        ctx.lineWidth = 8.5;
        ctx.strokeStyle = "#0f172a";
        ctx.beginPath();
        ctx.moveTo(6, 18);
        ctx.lineTo(9 + (opts.kickPhase > 0 ? kickSwing : stride), 43 - Math.max(0, kickSwing * 0.35));
        ctx.stroke();

        // Cleats with gold trim
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(-14 - stride * 0.85, 41, 12, 5);
        const rightFootX = 6 + (opts.kickPhase > 0 ? kickSwing : stride);
        const rightFootY = 41 - Math.max(0, kickSwing * 0.35);
        ctx.fillStyle = "#facc15";
        ctx.fillRect(rightFootX, rightFootY, 13, 5.5);

        // Crisp White Shorts with Black Beşiktaş Side Trim
        ctx.fillStyle = "#f8fafc";
        ctx.beginPath();
        ctx.roundRect(-15, 7, 30, 16, 4);
        ctx.fill();
        ctx.fillStyle = "#090d16";
        ctx.fillRect(-15, 8, 3.5, 14);
        ctx.fillRect(11.5, 8, 3.5, 14);

        // BEŞİKTAŞ BLACK & WHITE VERTICAL-STRIPED JERSEY!
        ctx.save();
        ctx.beginPath();
        ctx.roundRect(-16, -28, 32, 37, 7);
        ctx.clip();
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(-16, -28, 32, 37);
        // 3 bold vertical black stripes
        ctx.fillStyle = "#0a0d14";
        ctx.fillRect(-15, -28, 6.5, 37);
        ctx.fillRect(-3.2, -28, 6.4, 37);
        ctx.fillRect(8.5, -28, 6.5, 37);
        // Collar V-neck trim
        ctx.fillStyle = "#0a0d14";
        ctx.beginPath();
        ctx.moveTo(-7, -28);
        ctx.lineTo(0, -21);
        ctx.lineTo(7, -28);
        ctx.closePath();
        ctx.fill();
        ctx.restore();

        // Crisp Jersey Outline
        ctx.strokeStyle = "rgba(15, 23, 42, 0.55)";
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.roundRect(-16, -28, 32, 37, 7);
        ctx.stroke();

        // Beşiktaş Crest Shield on Chest (red top + black/white stripes + white star)
        ctx.save();
        ctx.translate(7.5, -15);
        ctx.fillStyle = "#dc2626";
        ctx.beginPath();
        ctx.roundRect(-4.2, -5, 8.4, 10, 2);
        ctx.fill();
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(-3.2, -1.5, 6.4, 5.5);
        ctx.fillStyle = "#090d16";
        ctx.fillRect(-1.8, -1.5, 1.5, 5.5);
        ctx.fillRect(0.9, -1.5, 1.5, 5.5);
        ctx.restore();

        // Bold #10 Badge on Front
        ctx.fillStyle = "#facc15";
        ctx.font = "900 10px 'Barlow Condensed', system-ui, sans-serif";
        ctx.textAlign = "center";
        ctx.fillText("10", -5, -8);

        // Arms — during celebration spread wide like an EAGLE (Kartal Pozu)!
        ctx.lineCap = "round";
        ctx.lineWidth = 7.5;
        if (opts.celebrate > 0.05) {
          const wing = opts.celebrate;
          const flap = Math.sin(t * 11) * 8 * wing;
          // Left eagle wing
          ctx.strokeStyle = "#ffffff";
          ctx.beginPath();
          ctx.moveTo(-14, -22);
          ctx.lineTo(-40 * wing - 12 * (1 - wing), -30 * wing + flap);
          ctx.stroke();
          // Right eagle wing
          ctx.strokeStyle = "#0a0d14";
          ctx.beginPath();
          ctx.moveTo(14, -22);
          ctx.lineTo(40 * wing + 12 * (1 - wing), -30 * wing + flap);
          ctx.stroke();
          // Hands
          ctx.fillStyle = "#f1c29b";
          ctx.beginPath();
          ctx.arc(-41 * wing - 12 * (1 - wing), -30 * wing + flap, 4.2, 0, Math.PI * 2);
          ctx.arc(41 * wing + 12 * (1 - wing), -30 * wing + flap, 4.2, 0, Math.PI * 2);
          ctx.fill();
        } else {
          const armSwing = Math.sin(opts.runPhase * 16) * 10;
          ctx.strokeStyle = "#ffffff";
          ctx.beginPath();
          ctx.moveTo(-14, -22);
          ctx.lineTo(-22 - armSwing * 0.5, -5 + armSwing * 0.4);
          ctx.stroke();
          ctx.strokeStyle = "#0a0d14";
          ctx.beginPath();
          ctx.moveTo(14, -22);
          ctx.lineTo(22 + armSwing * 0.5, -5 - armSwing * 0.4);
          ctx.stroke();
        }

        // UĞUR'S REAL EMBEDDED WEBP HEAD + SMILING MOUTH + EYES!
        const imgs = imgsRef.current;
        if (imgs.head && imgs.head.complete && imgs.head.naturalWidth > 0) {
          const hBox = A.head.box;
          const targetHeadH = 54;
          const s = targetHeadH / hBox[3];
          const drawW = hBox[2] * s;
          const drawH = hBox[3] * s;
          const dx = -drawW * 0.5;
          const dy = -26 - drawH * 0.88;

          ctx.drawImage(imgs.head, dx, dy, drawW, drawH);

          const activeMouth =
            opts.celebrate > 0.1 || u >= 0.52 ? imgs.mouthSmile : imgs.mouthNeutral;
          if (activeMouth && activeMouth.complete && activeMouth.naturalWidth > 0) {
            const mBox = A.mouth.box;
            ctx.drawImage(
              activeMouth,
              dx + (mBox[0] - hBox[0]) * s,
              dy + (mBox[1] - hBox[1]) * s,
              mBox[2] * s,
              mBox[3] * s
            );
          }

          const activeEye = opts.celebrate > 0.1 || u >= 0.52 ? imgs.eyeSmile : imgs.eyeNeutral;
          if (activeEye && activeEye.complete && activeEye.naturalWidth > 0) {
            const eBox = A.eye.box;
            ctx.drawImage(
              activeEye,
              dx + (eBox[0] - hBox[0]) * s,
              dy + (eBox[1] - hBox[1]) * s,
              eBox[2] * s,
              eBox[3] * s
            );
          }
        } else {
          // Graceful vector fallback while WebP decodes on first frame
          ctx.fillStyle = "#f1c29b";
          ctx.beginPath();
          ctx.arc(0, -40, 14, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = "#111827";
          ctx.beginPath();
          ctx.arc(0, -44, 14, Math.PI, Math.PI * 2);
          ctx.fill();
        }

        // Floating name tag above Uğur ("#10 UĞUR")
        ctx.fillStyle = "rgba(9, 13, 22, 0.78)";
        ctx.beginPath();
        ctx.roundRect(-34, -92, 68, 17, 5);
        ctx.fill();
        ctx.strokeStyle = "rgba(255, 255, 255, 0.75)";
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.fillStyle = "#ffffff";
        ctx.font = "800 10px 'Barlow Condensed', system-ui, sans-serif";
        ctx.textAlign = "center";
        ctx.fillText("★ UĞUR #10", 0, -80);

        ctx.restore();
      };

      // --- Compute Positions Along the Choreographed Derby Timeline ---
      // 1) GS Defender (#4): intercepts at midfield, slides and whiffs!
      const defX =
        u < 0.24
          ? lerp(cssW * 0.52, cssW * 0.44, u / 0.24)
          : u < 0.4
          ? lerp(cssW * 0.44, cssW * 0.34, E.o((u - 0.24) / 0.16))
          : cssW * 0.34;
      const defY =
        u < 0.24
          ? pitchTop + pitchH * 0.48
          : u < 0.4
          ? lerp(pitchTop + pitchH * 0.48, pitchTop + pitchH * 0.56, (u - 0.24) / 0.16)
          : pitchTop + pitchH * 0.56;
      const defSlide = u >= 0.24 && u < 0.5 ? clamp((u - 0.24) / 0.08, 0, 1) : u >= 0.5 ? 0.6 : 0;

      // 2) GS Goalkeeper (#1): stands near goal line, dives full-stretch toward top corner!
      const gkBaseX = goalLineX - 24;
      const gkBaseY = pitchTop + pitchH * 0.46;
      const gkDiveU = clamp((u - 0.48) / 0.14, 0, 1);
      const gkX = lerp(gkBaseX, goalLineX - 18, gkDiveU);
      const gkY = lerp(gkBaseY, goalPostTopY + (goalPostBotY - goalPostTopY) * 0.44, E.o(gkDiveU));

      // 3) UĞUR (#10 Beşiktaş): sprints in -> cuts past defender -> fires rocket -> Kartal celebration!
      let ugurX = cssW * 0.14;
      let ugurY = pitchTop + pitchH * 0.52;
      let ugurKick = 0;
      let ugurCelebrate = 0;
      let ugurTilt = 6;
      let ugurRunPhase = u * 8;

      if (u < 0.42) {
        const p = u / 0.42;
        ugurX = lerp(cssW * 0.13, cssW * 0.58, E.io(p));
        // Deft little sidestep up around the sliding defender at u=0.22..0.34!
        const dodge = Math.sin(clamp((u - 0.18) / 0.22, 0, 1) * Math.PI) * (-pitchH * 0.14);
        ugurY = pitchTop + pitchH * 0.52 + dodge;
        ugurTilt = 9;
      } else if (u < 0.54) {
        // Shot wind-up & thunderous volley!
        ugurX = lerp(cssW * 0.58, cssW * 0.61, (u - 0.42) / 0.12);
        ugurY = pitchTop + pitchH * 0.48;
        ugurKick = clamp((u - 0.42) / 0.09, 0, 1);
        ugurTilt = ugurKick < 0.45 ? -7 : 12;
        ugurRunPhase = 0.42 * 8;
      } else {
        // GOAL! Uğur sprints jubilantly toward center foreground with Eagle Wings!
        const celU = clamp((u - 0.54) / 0.24, 0, 1);
        ugurX = lerp(cssW * 0.61, cssW * 0.46, E.o(celU));
        ugurY = lerp(pitchTop + pitchH * 0.48, pitchTop + pitchH * 0.62, E.o(celU));
        ugurCelebrate = clamp((u - 0.55) / 0.08, 0, 1);
        ugurTilt = Math.sin(t * 7) * 5;
      }

      // Draw GS Defender, GS Goalkeeper, and Uğur in depth order (sorted by Y)
      const actors: Array<{ y: number; draw: () => void }> = [
        {
          y: defY,
          draw: () =>
            drawGsPlayer(defX, defY, {
              slide: defSlide,
              runPhase: u * 7,
              jerseyNum: "4",
            }),
        },
        {
          y: gkY,
          draw: () =>
            drawGsPlayer(gkX, gkY, {
              dive: gkDiveU,
              isKeeper: true,
              runPhase: 0,
              jerseyNum: "1",
            }),
        },
        {
          y: ugurY,
          draw: () =>
            drawUgurBesiktas(ugurX, ugurY, {
              runPhase: ugurRunPhase,
              kickPhase: ugurKick,
              celebrate: ugurCelebrate,
              tiltDeg: ugurTilt,
            }),
        },
      ];
      actors.sort((a, b) => a.y - b.y);
      for (const actor of actors) actor.draw();

      // --- 6. SOCCER BALL + BLAZING CURLER COMET TRAIL ---
      const topCornerX = goalLineX + (goalBackX - goalLineX) * 0.56;
      const topCornerY = goalPostTopY + (goalPostBotY - goalPostTopY) * 0.22;
      let ballX = ugurX + 26 * charScale;
      let ballY = ugurY + 34 * charScale;
      let ballGroundY = ballY + 4;
      let ballSpin = u * 35;

      if (u < 0.46) {
        // Dribbling tightly at Uğur's right boot
        const dribbleTap = Math.abs(Math.sin(u * 42)) * 10;
        ballX = ugurX + (24 + dribbleTap) * charScale;
        ballY = ugurY + 36 * charScale - Math.abs(Math.sin(u * 42)) * 5;
        ballGroundY = ugurY + 40 * charScale;
      } else if (u < 0.54) {
        // THUNDERBOLT CURLER INTO THE TOP-RIGHT CORNER (90'a Çatal)!
        const shotU = clamp((u - 0.46) / 0.08, 0, 1);
        const startX = cssW * 0.61 + 24 * charScale;
        const startY = pitchTop + pitchH * 0.48 + 34 * charScale;
        const ctrlX = lerp(startX, topCornerX, 0.55);
        const ctrlY = Math.min(startY, topCornerY) - 68;
        const inv = 1 - shotU;
        ballX = inv * inv * startX + 2 * inv * shotU * ctrlX + shotU * shotU * topCornerX;
        ballY = inv * inv * startY + 2 * inv * shotU * ctrlY + shotU * shotU * topCornerY;
        ballGroundY = lerp(startY + 6, goalPostBotY - 12, shotU);
        ballSpin = u * 90;

        // Glowing black-white-gold comet trail behind the shot!
        for (let tr = 1; tr <= 8; tr++) {
          const tu = Math.max(0, shotU - tr * 0.065);
          const tinv = 1 - tu;
          const tx = tinv * tinv * startX + 2 * tinv * tu * ctrlX + tu * tu * topCornerX;
          const ty = tinv * tinv * startY + 2 * tinv * tu * ctrlY + tu * tu * topCornerY;
          ctx.fillStyle =
            tr % 2 === 0
              ? `rgba(255, 255, 255, ${(1 - tr / 9) * 0.55})`
              : `rgba(250, 204, 21, ${(1 - tr / 9) * 0.55})`;
          ctx.beginPath();
          ctx.arc(tx, ty, Math.max(2, (11 - tr) * charScale), 0, Math.PI * 2);
          ctx.fill();
        }
      } else {
        // Ball drops inside the back of the net and bounces gently!
        const dropU = clamp((u - 0.54) / 0.14, 0, 1);
        ballX = lerp(topCornerX, goalBackX - 10, E.o(dropU));
        const bounce = Math.abs(Math.sin(dropU * Math.PI * 2.5)) * (1 - dropU) * 18;
        ballY = lerp(topCornerY, goalPostBotY - 18, E.o(dropU)) - bounce;
        ballGroundY = goalPostBotY - 14;
      }

      // Ball ground shadow
      ctx.fillStyle = "rgba(0, 0, 0, 0.34)";
      ctx.beginPath();
      ctx.ellipse(ballX, ballGroundY, 9 * charScale, 3.5 * charScale, 0, 0, Math.PI * 2);
      ctx.fill();

      // Classic white/black pentagon football
      const ballR = 8.5 * charScale;
      ctx.save();
      ctx.translate(ballX, ballY);
      ctx.rotate(ballSpin);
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
        ctx.arc(Math.cos(a) * ballR * 0.85, Math.sin(a) * ballR * 0.85, ballR * 0.25, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.strokeStyle = "#1e293b";
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(0, 0, ballR, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();

      // Goal Impact Shockwave Rings right at top corner (u = 0.54..0.66)
      if (isGoalScored && postGoalSec < 1.1) {
        const ringU = clamp(postGoalSec / 1.1, 0, 1);
        ctx.strokeStyle = `rgba(255, 255, 255, ${(1 - ringU) * 0.85})`;
        ctx.lineWidth = 4 * (1 - ringU);
        ctx.beginPath();
        ctx.arc(topCornerX, topCornerY, 16 + ringU * 145, 0, Math.PI * 2);
        ctx.stroke();

        ctx.strokeStyle = `rgba(250, 204, 21, ${(1 - ringU) * 0.75})`;
        ctx.lineWidth = 2.5 * (1 - ringU);
        ctx.beginPath();
        ctx.arc(topCornerX, topCornerY, 8 + ringU * 105, 0, Math.PI * 2);
        ctx.stroke();
      }

      // --- 7. BLACK-WHITE-GOLD GOAL CONFETTI BURST ---
      if (isGoalScored && !rm) {
        const ct = Math.min(postGoalSec, 5.2);
        for (const c of CONFETTI_SPECS) {
          const px = c.x0 * cssW + c.vx * cssW * ct;
          const py = c.y0 * cssH + c.vy * cssH * ct + 0.26 * cssH * ct * ct;
          if (py > cssH + 20) continue;
          ctx.save();
          ctx.translate(px, py);
          ctx.rotate(c.seed + c.spin * ct);
          ctx.fillStyle = c.color;
          ctx.fillRect(-c.size * 0.5, -c.size * 0.28, c.size, c.size * 0.56);
          ctx.restore();
        }
      }

      ctx.restore(); // End camera zoom/shake/wobble transform

      // --- 8. AUTHENTIC FOOTBALL BROADCAST SCOREBUG (Top-Left) ---
      const sbX = isCompact ? 12 : 20;
      const sbY = isCompact ? 50 : 56;
      const sbW = isCompact ? 236 : 272;
      const sbH = 34;

      ctx.save();
      // Scorebug card background
      ctx.fillStyle = "rgba(6, 11, 23, 0.92)";
      ctx.beginPath();
      ctx.roundRect(sbX, sbY, sbW, sbH, 8);
      ctx.fill();
      ctx.strokeStyle = isGoalScored ? "#facc15" : "rgba(255, 255, 255, 0.25)";
      ctx.lineWidth = isGoalScored ? 2 : 1;
      ctx.stroke();

      // BJK Black/White stripe accent bar
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(sbX + 6, sbY + 6, 4, sbH - 12);
      ctx.fillStyle = "#090d16";
      ctx.fillRect(sbX + 10, sbY + 6, 4, sbH - 12);

      // Team BJK
      ctx.fillStyle = "#ffffff";
      ctx.font = "900 13px 'Barlow Condensed', system-ui, sans-serif";
      ctx.textAlign = "left";
      ctx.fillText("BJK", sbX + 19, sbY + 21.5);

      // Score Pill
      const scoreBoxX = sbX + 54;
      ctx.fillStyle = isGoalScored ? "#facc15" : "#1e293b";
      ctx.beginPath();
      ctx.roundRect(scoreBoxX, sbY + 5, 58, sbH - 10, 5);
      ctx.fill();
      ctx.fillStyle = isGoalScored ? "#090d16" : "#ffffff";
      ctx.font = "900 15px monospace";
      ctx.textAlign = "center";
      ctx.fillText(isGoalScored ? "1 - 0" : "0 - 0", scoreBoxX + 29, sbY + 22);

      // Team GS + Yellow/Red accent bar
      ctx.fillStyle = "#facc15";
      ctx.fillRect(scoreBoxX + 64, sbY + 6, 4, sbH - 12);
      ctx.fillStyle = "#dc2626";
      ctx.fillRect(scoreBoxX + 68, sbY + 6, 4, sbH - 12);
      ctx.fillStyle = "#fde68a";
      ctx.font = "900 13px 'Barlow Condensed', system-ui, sans-serif";
      ctx.textAlign = "left";
      ctx.fillText("GS", scoreBoxX + 77, sbY + 21.5);

      // Match Clock (90+4')
      ctx.fillStyle = "rgba(220, 38, 38, 0.9)";
      ctx.beginPath();
      ctx.roundRect(sbX + sbW - 56, sbY + 5, 50, sbH - 10, 5);
      ctx.fill();
      ctx.fillStyle = "#ffffff";
      ctx.font = "800 12px monospace";
      ctx.textAlign = "center";
      ctx.fillText("90+4'", sbX + sbW - 31, sbY + 21.5);
      ctx.restore();

      // --- 9. GOAL CELEBRATION BROADCAST BANNER (u: 0.54..0.84) ---
      if (isGoalScored && u < 0.87) {
        const inU = clamp((u - 0.54) / 0.05, 0, 1);
        const outU = u > 0.8 ? clamp(1 - (u - 0.8) / 0.07, 0, 1) : 1;
        const bannerAlpha = inU * outU;
        const bw = Math.min(cssW - 28, 490);
        const bh = isCompact ? 62 : 70;
        const bx = (cssW - bw) * 0.5;
        const by = cssH - bh - (isCompact ? 16 : 22);

        ctx.save();
        ctx.globalAlpha = bannerAlpha;
        // Black-and-white diagonal broadcast ribbon
        const bGrad = ctx.createLinearGradient(bx, by, bx + bw, by);
        bGrad.addColorStop(0, "#090d16");
        bGrad.addColorStop(0.5, "#18181b");
        bGrad.addColorStop(1, "#090d16");
        ctx.fillStyle = bGrad;
        ctx.beginPath();
        ctx.roundRect(bx, by, bw, bh, 14);
        ctx.fill();
        ctx.strokeStyle = "#facc15";
        ctx.lineWidth = 2.5;
        ctx.stroke();

        // Left BJK vertical stripes inside banner
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(bx + 12, by + 12, 6, bh - 24);
        ctx.fillStyle = "#000000";
        ctx.fillRect(bx + 18, by + 12, 6, bh - 24);
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(bx + 24, by + 12, 6, bh - 24);

        ctx.fillStyle = "#facc15";
        ctx.font = `900 ${isCompact ? 21 : 27}px 'Barlow Condensed', system-ui, sans-serif`;
        ctx.textAlign = "center";
        ctx.fillText("GOOOOOL! UĞUR UĞURLU!", cssW * 0.5 + 10, by + (isCompact ? 29 : 34));

        ctx.fillStyle = "#f8fafc";
        ctx.font = `700 ${isCompact ? 11 : 13}px system-ui, sans-serif`;
        ctx.fillText("BEŞİKTAŞ 1 - 0 GALATASARAY · 90+4' DERBİ ZAFERİ!", cssW * 0.5 + 10, by + bh - 13);
        ctx.restore();
      }

      // --- 10. "IT WAS ALL A DREAM!" HAZY CLOUD VIGNETTE & WAKE-UP CALLOUT (u >= 0.81) ---
      if (dreamMelt > 0.01) {
        ctx.save();
        // Dreamy soft white pastel vignette closing inward
        const vig = ctx.createRadialGradient(
          cssW * 0.5,
          cssH * 0.5,
          Math.min(cssW, cssH) * lerp(0.55, 0.14, dreamMelt),
          cssW * 0.5,
          cssH * 0.5,
          Math.max(cssW, cssH) * 0.72
        );
        vig.addColorStop(0, `rgba(241, 245, 249, ${dreamMelt * 0.12})`);
        vig.addColorStop(0.65, `rgba(226, 232, 240, ${dreamMelt * 0.58})`);
        vig.addColorStop(1, `rgba(248, 250, 252, ${dreamMelt * 0.94})`);
        ctx.fillStyle = vig;
        ctx.fillRect(0, 0, cssW, cssH);

        // Fluffy perimeter dream clouds rolling in
        const puffCount = 14;
        for (let p = 0; p < puffCount; p++) {
          const angle = (p / puffCount) * Math.PI * 2 + t * 0.35;
          const dist = lerp(0.62, 0.44, dreamMelt);
          const px = cssW * 0.5 + Math.cos(angle) * cssW * dist;
          const py = cssH * 0.5 + Math.sin(angle) * cssH * dist;
          const pr = lerp(32, isCompact ? 64 : 96, dreamMelt);
          ctx.fillStyle = `rgba(255, 255, 255, ${dreamMelt * 0.82})`;
          ctx.beginPath();
          ctx.arc(px, py, pr, 0, Math.PI * 2);
          ctx.fill();
        }

        // Bold dream-break callout pill in center
        if (dreamMelt > 0.22 && input.mode === "dream") {
          const textAlpha = clamp((dreamMelt - 0.22) / 0.35, 0, 1);
          ctx.globalAlpha = textAlpha;
          const cw = Math.min(cssW - 36, 400);
          const ch = 76;
          const cx = (cssW - cw) * 0.5;
          const cy = (cssH - ch) * 0.5;
          ctx.fillStyle = "rgba(15, 23, 42, 0.92)";
          ctx.beginPath();
          ctx.roundRect(cx, cy, cw, ch, 20);
          ctx.fill();
          ctx.strokeStyle = "rgba(248, 250, 252, 0.85)";
          ctx.lineWidth = 2.5;
          ctx.stroke();

          ctx.fillStyle = "#fde047";
          ctx.font = `900 ${isCompact ? 20 : 24}px 'Barlow Condensed', system-ui, sans-serif`;
          ctx.textAlign = "center";
          ctx.fillText("☁️ UĞUR HOCAM... UYAN! ☁️", cssW * 0.5, cy + 33);

          ctx.fillStyle = "#e2e8f0";
          ctx.font = `700 ${isCompact ? 12 : 14}px system-ui, sans-serif`;
          ctx.fillText("Meğer rüyaymış! Gerçek çekiliş ekranına dönülüyor...", cssW * 0.5, cy + 56);
        }
        ctx.restore();
      }

      ctx.restore(); // End cloud clip

      // Crisp white thought-cloud border outline during wakeup shrink!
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
      className="pointer-events-none absolute inset-0 z-[52] overflow-hidden rounded-3xl"
      style={{ display: "none" }}
    >
      <canvas ref={canvasRef} className="block h-full w-full" />
    </div>
  );
});

export default React.memo(DerbyDreamCanvas);
