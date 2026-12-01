import React, { forwardRef, useEffect, useImperativeHandle, useRef } from "react";
import { E, clamp, fbm, lerp } from "./drawMath";

export interface BurstOptions {
  kind?: "dust" | "confetti" | "spark";
  sp?: number;
  up?: number;
  life?: number;
  g?: number;
  hue?: number;
  sat?: number;
  lit?: number;
  w?: number;
  h?: number;
  drag?: number;
  ang?: number;
  spread?: number;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  max: number;
  g: number;
  kind: "dust" | "confetti" | "spark";
  rot: number;
  vr: number;
  w: number;
  h: number;
  hue: number;
  sat: number;
  lit: number;
  drag: number;
}

interface SnowFlake {
  /** Normalized 0..1 position so flakes stay crisp & round at any aspect ratio */
  xn: number;
  yn: number;
  r: number;
  sp: number;
  ph: number;
  amp: number;
  a: number;
}

interface Shockwave {
  xn: number;
  yn: number;
  r0: number;
  r1: number;
  a0: number;
  age: number;
  dur: number;
}

export type StudioLightingMode =
  | "normal"
  | "blackout"
  | "frozen"
  | "disco"
  | "suspense"
  | "turbo";

export interface StudioStepOptions {
  lampOn: number;
  snowFade: number;
  dustRate: number;
  snowSpeedScale?: number;
  lightingMode?: StudioLightingMode;
  reducedMotion?: boolean;
}

export interface BroadcastStageCanvasHandle {
  step: (t: number, dt: number, opts: StudioStepOptions) => void;
  burstNorm: (xNorm: number, yNorm: number, count: number, opt?: BurstOptions) => void;
  shockNorm: (xNorm: number, yNorm: number, r0?: number, r1?: number, a0?: number) => void;
  triggerFlash: (intensity: number) => void;
  clearFx: () => void;
}

const LAMPS = [
  { x: 250, y: -40, tx: 430, sp: 0.21, hue: 34, w: 150, len: 1000 },
  { x: 800, y: -60, tx: 820, sp: 0.17, hue: 30, w: 190, len: 1050 },
  { x: 1340, y: -40, tx: 1120, sp: 0.25, hue: 26, w: 160, len: 1000 },
  { x: 560, y: -70, tx: 1090, sp: 0.13, hue: 8, w: 118, len: 1060 },
  { x: 1180, y: -70, tx: 640, sp: 0.11, hue: 142, w: 112, len: 1060 },
] as const;

const FLOOR = 826;

/**
 * Full studio broadcast backdrop + foreground FX canvases ported from reference HTML.
 * Uses aspect-ratio-matched FX backing resolution so snow, confetti, sparks, and shockwaves
 * remain 1:1 crisp circles/squares with zero stretching on desktop, tablet, and mobile.
 */
export const BroadcastBackdropLayer = forwardRef<
  BroadcastStageCanvasHandle,
  { reducedMotion?: boolean }
>(function BroadcastBackdropLayer({ reducedMotion = false }, ref) {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const bgcRef = useRef<HTMLCanvasElement | null>(null);
  const ledRef = useRef<HTMLCanvasElement | null>(null);
  const crowdRef = useRef<HTMLCanvasElement | null>(null);
  const fxcRef = useRef<HTMLCanvasElement | null>(null);
  const grainRef = useRef<HTMLCanvasElement | null>(null);
  const flashRef = useRef<HTMLDivElement | null>(null);

  const fxRef = useRef<Particle[]>([]);
  const shocksRef = useRef<Shockwave[]>([]);
  const snowRef = useRef<SnowFlake[]>([]);
  const grainsRef = useRef<HTMLCanvasElement[]>([]);
  const sizeRef = useRef({ w: 1200, h: 675 });
  const metaRef = useRef({ frameN: 0, grainI: 0, flashV: 0 });

  // Match fxc backing store aspect ratio to container (capped at 1200px max dim for 60fps perf)
  useEffect(() => {
    const el = rootRef.current;
    const fxc = fxcRef.current;
    if (!el || !fxc || typeof ResizeObserver === "undefined") return;
    const syncSize = () => {
      const r = el.getBoundingClientRect();
      if (r.width < 10 || r.height < 10) return;
      const maxDim = 1150;
      const scale = Math.min(1, maxDim / Math.max(r.width, r.height));
      const bw = Math.max(240, Math.round(r.width * scale));
      const bh = Math.max(240, Math.round(r.height * scale));
      if (fxc.width !== bw || fxc.height !== bh) {
        fxc.width = bw;
        fxc.height = bh;
        sizeRef.current = { w: bw, h: bh };
      }
    };
    syncSize();
    const ro = new ResizeObserver(syncSize);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Initialize snow, static crowd silhouettes, and 6 pre-rendered film grain frames once
  useEffect(() => {
    if (snowRef.current.length === 0) {
      const flakes: SnowFlake[] = [];
      for (let i = 0; i < 105; i++) {
        const d = Math.random();
        flakes.push({
          xn: Math.random(),
          yn: Math.random(),
          r: 0.9 + d * 2.4,
          sp: 14 + d * 42,
          ph: Math.random() * 6.2832,
          amp: 8 + d * 26,
          a: 0.12 + d * 0.42,
        });
      }
      snowRef.current = flakes;
    }

    const crowdCanvas = crowdRef.current;
    if (crowdCanvas) {
      const cw = crowdCanvas.getContext("2d");
      if (cw) {
        cw.clearRect(0, 0, 1600, 150);
        for (let row = 0; row < 3; row++) {
          cw.fillStyle = `rgba(${4 + row * 3},${6 + row * 4},${12 + row * 5},1)`;
          const yb = 150 - row * 26;
          const n = 66 - row * 6;
          for (let i = 0; i < n; i++) {
            const seed = Math.sin(i * 41.3 + row * 19.7) * 0.5;
            const x = (i + 0.5) * (1600 / n) + seed * 16;
            const r = 7 + Math.abs(seed) * 6 + row * 1.2;
            cw.beginPath();
            cw.arc(x, yb - r * 2.4, r, 0, 6.2832);
            cw.fill();
            cw.beginPath();
            cw.ellipse(x, yb + r * 1.4, r * 1.9, r * 2.6, 0, 0, 6.2832);
            cw.fill();
          }
        }
      }
    }

    if (grainsRef.current.length === 0 && typeof document !== "undefined") {
      const buffers: HTMLCanvasElement[] = [];
      for (let k = 0; k < 6; k++) {
        const c = document.createElement("canvas");
        c.width = 400;
        c.height = 225;
        const g = c.getContext("2d");
        if (g) {
          const img = g.createImageData(400, 225);
          const a = img.data;
          for (let i = 0; i < a.length; i += 4) {
            const v = (Math.random() * 255) | 0;
            a[i] = v;
            a[i + 1] = v;
            a[i + 2] = v;
            a[i + 3] = 255;
          }
          g.putImageData(img, 0, 0);
        }
        buffers.push(c);
      }
      grainsRef.current = buffers;
    }
  }, []);

  const spawnBurstPx = (x: number, y: number, n: number, opt: BurstOptions = {}) => {
    const list = fxRef.current;
    if (list.length > 320) {
      list.splice(0, list.length - 260);
    }
    const { w } = sizeRef.current;
    const spScale = clamp(w / 1150, 0.48, 1.0);
    for (let i = 0; i < n; i++) {
      const a =
        opt.ang !== undefined
          ? opt.ang + (Math.random() - 0.5) * (opt.spread ?? 6.2832)
          : Math.random() * 6.2832;
      const sp = (opt.sp ?? 220) * spScale * (0.35 + Math.random());
      list.push({
        x,
        y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp - (opt.up ?? 0) * spScale,
        life: 0,
        max: opt.life ?? 1.6,
        g: (opt.g === undefined ? 420 : opt.g) * spScale,
        kind: opt.kind ?? "dust",
        rot: Math.random() * 6.2832,
        vr: (Math.random() - 0.5) * 14,
        w: (opt.w ?? 5 + Math.random() * 8) * clamp(spScale, 0.72, 1.0),
        h: (opt.h ?? 7 + Math.random() * 10) * clamp(spScale, 0.72, 1.0),
        hue: opt.hue === undefined ? 38 + Math.random() * 22 : opt.hue,
        sat: opt.sat === undefined ? 95 : opt.sat,
        lit: opt.lit === undefined ? 55 + Math.random() * 30 : opt.lit,
        drag: opt.drag ?? 1.1,
      });
    }
  };

  useImperativeHandle(ref, () => ({
    burstNorm(xNorm: number, yNorm: number, count: number, opt?: BurstOptions) {
      const { w, h } = sizeRef.current;
      spawnBurstPx(xNorm * w, yNorm * h, count, opt);
    },
    shockNorm(xNorm: number, yNorm: number, r0 = 52, r1 = 380, a0 = 0.8) {
      shocksRef.current.push({
        xn: xNorm,
        yn: yNorm,
        r0,
        r1,
        a0,
        age: 0,
        dur: 0.72,
      });
    },
    triggerFlash(intensity: number) {
      metaRef.current.flashV = Math.max(metaRef.current.flashV, clamp(intensity, 0, 0.45));
    },
    clearFx() {
      fxRef.current.length = 0;
      shocksRef.current.length = 0;
      metaRef.current.flashV = 0;
      if (flashRef.current) flashRef.current.style.opacity = "0";
    },
    step(t: number, dt: number, opts: StudioStepOptions) {
      const m = metaRef.current;
      m.frameN++;
      const rm = Boolean(opts.reducedMotion || reducedMotion);

      // 1. Volumetric studio spotlights & floor (`bgc`)
      const bgc = bgcRef.current;
      const bx = bgc?.getContext("2d");
      if (bx && bgc) {
        const W = 800;
        const H = 450;
        const K = 0.5;
        bx.clearRect(0, 0, W, H);
        const sky = bx.createLinearGradient(0, 0, 0, H);
        sky.addColorStop(0, "#070a14");
        sky.addColorStop(0.52, "#0a0f1d");
        sky.addColorStop(0.72, "#070a12");
        sky.addColorStop(1, "#030508");
        bx.fillStyle = sky;
        bx.fillRect(0, 0, W, H);

        const fl = bx.createLinearGradient(0, FLOOR * K - 20, 0, H);
        fl.addColorStop(0, "rgba(24,30,46,.95)");
        fl.addColorStop(0.35, "rgba(10,13,22,.98)");
        fl.addColorStop(1, "#04060a");
        bx.fillStyle = fl;
        bx.fillRect(0, FLOOR * K - 14, W, H - (FLOOR * K - 14));

        bx.globalCompositeOperation = "lighter";
        const mode = opts.lightingMode ?? "normal";
        const sweepMult = mode === "disco" ? 2.8 : mode === "turbo" ? 2.3 : mode === "suspense" ? 0.35 : 1.0;
        for (let i = 0; i < LAMPS.length; i++) {
          const L = LAMPS[i];
          if (mode === "suspense" && i !== 1) continue;
          const on = clamp(opts.lampOn * 3 - i * 0.42, 0, 1);
          if (on <= 0.001) continue;
          const flick =
            mode === "blackout"
              ? (Math.sin(t * 28 + i * 7) > 0.72 ? 0.45 : 0.04)
              : rm
              ? 0.94
              : 0.86 + 0.14 * fbm(i * 31 + t * 5.5);
          const sway = rm ? 0 : Math.sin(t * L.sp * 2 * sweepMult + i * 1.7) * (mode === "disco" ? 155 : 95);
          const tx = (L.tx + sway) * K;
          const ty = (FLOOR + 30) * K;
          const sx = L.x * K;
          const sy = L.y * K;
          const ang = Math.atan2(ty - sy, tx - sx);
          const hw = (L.w * K) / 2;
          const ex = sx + Math.cos(ang) * L.len * K;
          const ey = sy + Math.sin(ang) * L.len * K;
          const px = -Math.sin(ang);
          const py = Math.cos(ang);
          const g = bx.createLinearGradient(sx, sy, ex, ey);
          const hue =
            mode === "frozen"
              ? 198 + (i % 2) * 14
              : mode === "blackout"
              ? i % 2 === 0
                ? 2
                : 215
              : mode === "disco"
              ? (L.hue + t * 95 + i * 55) % 360
              : mode === "turbo"
              ? 42 + (i % 2) * 10
              : L.hue;
          const alBase = mode === "disco" ? 0.22 : mode === "turbo" ? 0.21 : mode === "frozen" ? 0.15 : 0.17;
          const al = alBase * on * flick;
          g.addColorStop(0, `hsla(${hue},92%,72%,${al})`);
          g.addColorStop(0.45, `hsla(${hue},92%,62%,${al * 0.42})`);
          g.addColorStop(1, `hsla(${hue},92%,55%,0)`);
          bx.fillStyle = g;
          bx.beginPath();
          bx.moveTo(sx + px * hw * 0.22, sy + py * hw * 0.22);
          bx.lineTo(ex + px * hw * 2.5, ey + py * hw * 2.5);
          bx.lineTo(ex - px * hw * 2.5, ey - py * hw * 2.5);
          bx.lineTo(sx - px * hw * 0.22, sy - py * hw * 0.22);
          bx.closePath();
          bx.fill();

          const pg = bx.createRadialGradient(tx, ty - 6, 0, tx, ty - 6, 150 * K);
          pg.addColorStop(0, `hsla(${hue},95%,66%,${0.17 * on * flick})`);
          pg.addColorStop(1, `hsla(${hue},95%,60%,0)`);
          bx.fillStyle = pg;
          bx.save();
          bx.translate(tx, ty - 6);
          bx.scale(1, 0.26);
          bx.beginPath();
          bx.arc(0, 0, 150 * K, 0, 6.2832);
          bx.fill();
          bx.restore();

          const hg = bx.createRadialGradient(sx, sy, 0, sx, sy, 46 * K);
          hg.addColorStop(0, `hsla(${hue},100%,85%,${0.6 * on * flick})`);
          hg.addColorStop(1, `hsla(${hue},100%,70%,0)`);
          bx.fillStyle = hg;
          bx.beginPath();
          bx.arc(sx, sy, 46 * K, 0, 6.2832);
          bx.fill();
        }
        bx.globalCompositeOperation = "source-over";
      }

      // 2. LED backdrop wall (every 2nd frame)
      if (m.frameN % 2 === 0 || m.frameN <= 2) {
        const led = ledRef.current?.getContext("2d");
        if (led) {
          const W = 750;
          const H = 310;
          const lt = rm ? 1.2 : t;
          led.clearRect(0, 0, W, H);
          const g = led.createLinearGradient(0, 0, 0, H);
          g.addColorStop(0, "#070d1e");
          g.addColorStop(1, "#04070f");
          led.fillStyle = g;
          led.fillRect(0, 0, W, H);
          led.save();
          led.globalCompositeOperation = "lighter";
          for (let i = 0; i < 7; i++) {
            const ph = (lt * 0.17 + i * 0.142) % 1;
            const r = ph * 470;
            led.strokeStyle = `hsla(${34 - i * 2},92%,${50 + i * 3}%,${
              0.3 * (1 - ph) * (1 - ph)
            })`;
            led.lineWidth = 2 + ph * 9;
            led.beginPath();
            led.ellipse(W * 0.5, H * 0.62, r, r * 0.62, 0, 0, 6.2832);
            led.stroke();
          }
          for (let i = 0; i < 22; i++) {
            const x = ((i * 41 + lt * 26) % (W + 90)) - 45;
            const a = 0.05 + 0.05 * Math.sin(lt * 2.1 + i);
            led.fillStyle = `hsla(${i % 7 === 0 ? 2 : i % 5 === 0 ? 140 : 36},90%,62%,${a})`;
            led.fillRect(x, 0, 3, H);
          }
          for (let i = 0; i < 9; i++) {
            const fx2 = ((i * 97 + lt * 17) % (W + 120)) - 60;
            const fy = 60 + ((i * 53 + lt * 9) % (H - 40));
            const rr = 9 + (i % 4) * 5;
            const rot = lt * 0.5 + i;
            led.save();
            led.translate(fx2, fy);
            led.rotate(rot);
            led.strokeStyle = `hsla(42,80%,70%,${0.07 + 0.04 * Math.sin(lt + i)})`;
            led.lineWidth = 1.6;
            for (let s = 0; s < 3; s++) {
              const an = (s * Math.PI) / 3;
              led.beginPath();
              led.moveTo(-Math.cos(an) * rr, -Math.sin(an) * rr);
              led.lineTo(Math.cos(an) * rr, Math.sin(an) * rr);
              led.stroke();
            }
            led.restore();
          }
          const vg = led.createRadialGradient(W / 2, H * 0.55, 40, W / 2, H * 0.55, W * 0.62);
          vg.addColorStop(0, "rgba(255,190,90,.10)");
          vg.addColorStop(1, "rgba(0,0,0,.55)");
          led.fillStyle = vg;
          led.fillRect(0, 0, W, H);
          led.restore();
        }
      }

      // 3. Ambient gold dust & square-pixel particle/snow/shockwave sim
      const { w: fw, h: fh } = sizeRef.current;
      if (!rm && Math.random() < dt * opts.dustRate) {
        spawnBurstPx(Math.random() * fw, fh + 8, 1, {
          kind: "dust",
          sp: 16,
          life: 5.2,
          g: -16,
          hue: 40,
          w: 3 + Math.random() * 4,
          drag: 0.25,
        });
      }

      const snowSpeed = opts.snowSpeedScale === undefined ? 1 : opts.snowSpeedScale;
      if (!rm && snowSpeed > 0.001) {
        for (const s of snowRef.current) {
          s.yn += (s.sp * dt * snowSpeed) / Math.max(300, fh);
          s.xn += (Math.sin(t * 0.55 + s.ph) * s.amp * dt * snowSpeed) / Math.max(300, fw);
          if (s.yn > 1.02) {
            s.yn = -0.02;
            s.xn = Math.random();
          }
          if (s.xn < -0.02) s.xn = 1.02;
          else if (s.xn > 1.02) s.xn = -0.02;
        }
      }

      const list = fxRef.current;
      for (let i = list.length - 1; i >= 0; i--) {
        const p = list[i];
        p.life += dt;
        if (p.life > p.max) {
          list.splice(i, 1);
          continue;
        }
        p.vy += p.g * dt;
        const d = Math.exp(-p.drag * dt);
        p.vx *= d;
        p.vy *= d;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.rot += p.vr * dt;
      }

      const shocks = shocksRef.current;
      for (let i = shocks.length - 1; i >= 0; i--) {
        shocks[i].age += dt;
        if (shocks[i].age >= shocks[i].dur) {
          shocks.splice(i, 1);
        }
      }

      // 4. Foreground FX canvas (`fxc`) in 1:1 square backing pixels
      const fxc = fxcRef.current;
      const fx = fxc?.getContext("2d");
      if (fx && fxc) {
        fx.clearRect(0, 0, fxc.width, fxc.height);

        // Snow (always crisp circles at any viewport aspect ratio)
        if (!rm && opts.snowFade > 0.01) {
          fx.globalCompositeOperation = "lighter";
          for (const s of snowRef.current) {
            const sx = s.xn * fxc.width;
            const sy = s.yn * fxc.height;
            const rad = s.r * 2.2;
            fx.globalAlpha = s.a * opts.snowFade;
            const g = fx.createRadialGradient(sx, sy, 0, sx, sy, rad);
            g.addColorStop(0, "rgba(255,252,246,.95)");
            g.addColorStop(0.45, "rgba(226,238,255,.42)");
            g.addColorStop(1, "rgba(200,225,255,0)");
            fx.fillStyle = g;
            fx.beginPath();
            fx.arc(sx, sy, rad, 0, 6.2832);
            fx.fill();
          }
        }

        // Particles
        for (const p of list) {
          const u = p.life / p.max;
          const al = u < 0.12 ? u / 0.12 : 1 - Math.pow(u, 2.1);
          if (al <= 0) continue;
          fx.globalAlpha = clamp(al, 0, 1);
          if (p.kind === "dust") {
            fx.globalCompositeOperation = "lighter";
            const r = p.w * (1 - u * 0.4);
            const g = fx.createRadialGradient(p.x, p.y, 0, p.x, p.y, r);
            g.addColorStop(0, `hsla(${p.hue},${p.sat}%,${Math.min(96, p.lit + 25)}%,.95)`);
            g.addColorStop(1, `hsla(${p.hue},${p.sat}%,${p.lit}%,0)`);
            fx.fillStyle = g;
            fx.beginPath();
            fx.arc(p.x, p.y, r, 0, 6.2832);
            fx.fill();
          } else if (p.kind === "confetti") {
            fx.globalCompositeOperation = "source-over";
            fx.save();
            fx.translate(p.x, p.y);
            fx.rotate(p.rot);
            const sq = Math.abs(Math.cos(p.rot * 1.3));
            fx.fillStyle = `hsl(${p.hue},${p.sat}%,${p.lit}%)`;
            fx.fillRect(-p.w / 2, (-p.h / 2) * sq, p.w, p.h * sq);
            fx.restore();
          } else if (p.kind === "spark") {
            fx.globalCompositeOperation = "lighter";
            fx.strokeStyle = `hsla(${p.hue},100%,${p.lit}%,1)`;
            fx.lineWidth = 2.2;
            fx.beginPath();
            fx.moveTo(p.x, p.y);
            fx.lineTo(p.x - p.vx * 0.036, p.y - p.vy * 0.036);
            fx.stroke();
          }
        }

        // Expanding golden shockwaves
        fx.globalCompositeOperation = "lighter";
        const rScale = clamp(fxc.width / 1150, 0.55, 1.0);
        for (const sh of shocks) {
          const u = clamp(sh.age / sh.dur, 0, 1);
          const r = lerp(sh.r0, sh.r1, E.o(u)) * rScale;
          fx.globalAlpha = (1 - u) * sh.a0;
          fx.strokeStyle = "rgba(255,214,140,0.92)";
          fx.lineWidth = 3.0 * (1 - u) + 0.6;
          fx.beginPath();
          fx.ellipse(sh.xn * fxc.width, sh.yn * fxc.height, r * 0.5, r * 0.3, 0, 0, 6.2832);
          fx.stroke();
        }

        fx.globalAlpha = 1;
        fx.globalCompositeOperation = "source-over";
      }

      // 5. Film grain (every 4th frame)
      if (!rm && m.frameN % 4 === 0 && grainsRef.current.length > 0) {
        const gx = grainRef.current?.getContext("2d");
        if (gx) {
          m.grainI = (m.grainI + 1) % grainsRef.current.length;
          gx.clearRect(0, 0, 400, 225);
          gx.drawImage(grainsRef.current[m.grainI], 0, 0);
        }
      }

      // 6. Flash decay
      if (m.flashV > 0.001) {
        m.flashV *= Math.exp(-7.5 * dt);
        if (m.flashV < 0.002) m.flashV = 0;
        if (flashRef.current) {
          flashRef.current.style.opacity = m.flashV.toFixed(3);
        }
      }
    },
  }));

  return (
    <div ref={rootRef} aria-hidden="true" className="pointer-events-none absolute inset-0">
      {/* Studio background lighting canvas */}
      <canvas
        ref={bgcRef}
        width={800}
        height={450}
        className="pointer-events-none absolute inset-0 z-0 h-full w-full"
      />

      {/* Studio architectural set: LED wall, concentric rings, truss, floor glow, audience crowd */}
      <div className="pointer-events-none absolute inset-0 z-[5] overflow-hidden">
        <div className="absolute left-1/2 top-[3%] h-[66%] max-h-[540px] w-[94%] -translate-x-1/2 overflow-hidden rounded-t-[36px] rounded-b-[16px] opacity-95">
          <canvas ref={ledRef} width={750} height={310} className="block h-full w-full" />
        </div>

        {/* Concentric golden studio rings */}
        {[0, 1, 2, 3, 4].map((i) => (
          <div
            key={i}
            className="absolute left-1/2 rounded-full border-2 border-amber-300/15 -translate-x-1/2"
            style={{
              width: `${35 + i * 14.5}%`,
              height: `${Math.min(540, 220 + i * 75)}px`,
              top: `${90 + i * 16}px`,
              opacity: 0.42 - i * 0.06,
            }}
          />
        ))}

        {/* Overhead stage truss */}
        <div
          className="absolute inset-x-0 top-0 h-11 opacity-50"
          style={{
            background:
              "repeating-linear-gradient(90deg, rgba(255,255,255,0.07) 0 2px, transparent 2px 26px), linear-gradient(180deg, rgba(255,255,255,0.06), transparent)",
          }}
        />

        {/* Warm golden floor reflection */}
        <div
          className="absolute left-1/2 bottom-[-10%] h-[320px] w-[112%] -translate-x-1/2 blur-[6px]"
          style={{
            background:
              "radial-gradient(60% 70% at 50% 0%, rgba(243,187,76,0.22), rgba(243,187,76,0) 70%)",
          }}
        />

        {/* Blurred studio audience silhouette */}
        <canvas
          ref={crowdRef}
          width={1600}
          height={150}
          className="absolute inset-x-0 bottom-[6%] h-[130px] w-full opacity-70 blur-[1.4px]"
        />
      </div>

      {/* Foreground FX canvas: crisp square-pixel falling snow, gold dust, sparks, confetti, shockwaves */}
      <canvas
        ref={fxcRef}
        width={1150}
        height={650}
        className="pointer-events-none absolute inset-0 z-30 h-full w-full"
      />

      {/* Cinematic vignette, film grain, and dynamic golden flash */}
      <div
        className="pointer-events-none absolute inset-0 z-40"
        style={{
          background:
            "radial-gradient(130% 100% at 50% 45%, rgba(0,0,0,0) 48%, rgba(0,0,0,0.44) 85%, rgba(0,0,0,0.74) 100%)",
        }}
      />
      <canvas
        ref={grainRef}
        width={400}
        height={225}
        className="pointer-events-none absolute inset-0 z-[41] h-full w-full opacity-[0.05] mix-blend-overlay"
      />
      <div
        ref={flashRef}
        className="pointer-events-none absolute inset-0 z-[42] bg-amber-100 opacity-0"
      />
    </div>
  );
});

export default React.memo(BroadcastBackdropLayer);
