export const DEG = 180 / Math.PI;
export const RAD = Math.PI / 180;

export function clamp(v: number, a: number, b: number): number {
  return v < a ? a : v > b ? b : v;
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export type EaseFn = (t: number) => number;

export const E = {
  lin: (t: number) => t,
  io: (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
  o: (t: number) => 1 - Math.pow(1 - t, 3),
  o4: (t: number) => 1 - Math.pow(1 - t, 4),
  oExpo: (t: number) => (t >= 1 ? 1 : 1 - Math.pow(2, -10 * t)),
  i: (t: number) => t * t * t,
  io2: (t: number) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2),
  back: (t: number) => {
    const c = 1.70158;
    const s = c + 1;
    return 1 + s * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2);
  },
  oBack: (t: number) => {
    const c = 2.2;
    const s = c + 1;
    return 1 + s * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2);
  },
  ss: (t: number) => t * t * (3 - 2 * t),
} as const;

export type KeyframePoint = readonly [time: number, value: number, ease?: EaseFn];

/** Keyframe evaluator ported directly from reference draw timeline */
export function evalKeyframes(
  t: number,
  pts: readonly KeyframePoint[],
  def: EaseFn = E.io
): number {
  if (pts.length === 0) return 0;
  if (t <= pts[0][0]) return pts[0][1];
  const n = pts.length;
  for (let i = 0; i < n - 1; i++) {
    const a = pts[i];
    const b = pts[i + 1];
    if (t <= b[0]) {
      const d = b[0] - a[0] || 1;
      const u = clamp((t - a[0]) / d, 0, 1);
      const ease = b[2] || a[2] || def;
      return a[1] + (b[1] - a[1]) * ease(u);
    }
  }
  return pts[n - 1][1];
}

// Deterministic smooth value noise (identical structure to reference HTML)
const NS = new Float32Array(512);
for (let i = 0; i < 512; i++) {
  const s = Math.sin(i * 12.9898 + 78.233) * 43758.5453;
  NS[i] = (s - Math.floor(s)) * 2 - 1;
}

export function noise1(x: number): number {
  const i = Math.floor(x);
  const f = x - i;
  const a = NS[i & 511];
  const b = NS[(i + 1) & 511];
  const u = f * f * (3 - 2 * f);
  return a + (b - a) * u;
}

export function fbm(x: number): number {
  return noise1(x) * 0.6 + noise1(x * 2.3 + 11) * 0.26 + noise1(x * 4.7 + 37) * 0.14;
}

// Exact Uğur rig geometry from reference HTML
export const UGUR_SHOULDER: readonly [number, number] = [684, 506];
export const UGUR_ELBOW: readonly [number, number] = [707, 648];
export const UGUR_L1 = Math.hypot(
  UGUR_ELBOW[0] - UGUR_SHOULDER[0],
  UGUR_ELBOW[1] - UGUR_SHOULDER[1]
);
export const UGUR_R1 = Math.atan2(
  UGUR_ELBOW[1] - UGUR_SHOULDER[1],
  UGUR_ELBOW[0] - UGUR_SHOULDER[0]
);
export const UGUR_L2 = 276.3;
export const UGUR_R2 = 75.1 * RAD;
export const UGUR_REST_TIP: readonly [number, number] = [
  UGUR_ELBOW[0] + UGUR_L2 * Math.cos(UGUR_R2),
  UGUR_ELBOW[1] + UGUR_L2 * Math.sin(UGUR_R2),
];
export const UGUR_MAX_REACH = (UGUR_L1 + UGUR_L2) * 0.965;

/** 2-bone analytical IK solver for Uğur's right arm (exact formula from reference HTML) */
export function solveUgurIk(tx: number, ty: number): [number, number] {
  const dx = tx - UGUR_SHOULDER[0];
  const dy = ty - UGUR_SHOULDER[1];
  const rawD = Math.hypot(dx, dy);
  const d = clamp(rawD, Math.abs(UGUR_L1 - UGUR_L2) + 4, UGUR_L1 + UGUR_L2 - 0.4);
  const psi = Math.atan2(dy, dx);
  const cosA = clamp(
    (UGUR_L1 * UGUR_L1 + d * d - UGUR_L2 * UGUR_L2) / (2 * UGUR_L1 * d),
    -1,
    1
  );
  const a = Math.acos(cosA);
  const p1 = psi + a;
  const ex = UGUR_SHOULDER[0] + UGUR_L1 * Math.cos(p1);
  const ey = UGUR_SHOULDER[1] + UGUR_L1 * Math.sin(p1);
  const p2 = Math.atan2(ty - ey, tx - ex);
  const a1 = (p1 - UGUR_R1) * DEG;
  const a2 = (p2 - UGUR_R2) * DEG - a1;
  return [a1, a2];
}

export function clampHandTarget(tx: number, ty: number): [number, number] {
  const dx = tx - UGUR_SHOULDER[0];
  const dy = ty - UGUR_SHOULDER[1];
  const d = Math.hypot(dx, dy);
  if (d > UGUR_MAX_REACH && d > 0.001) {
    return [
      UGUR_SHOULDER[0] + (dx / d) * UGUR_MAX_REACH,
      UGUR_SHOULDER[1] + (dy / d) * UGUR_MAX_REACH,
    ];
  }
  return [tx, ty];
}

export type CeremonyPhase =
  | "waiting"
  | "intro_closeup"
  | "pullback_reach"
  | "activate_table"
  | "drawing"
  | "completed";

/**
 * Maps KapsApp's existing synchronized ceremony state (status, elapsedMs, countdownMs)
 * into cinematic animation phase without altering any backend or draw timing.
 */
export function getCeremonyPhase(
  status: "waiting" | "drawing" | "completed",
  elapsedMs: number,
  countdownMs: number
): CeremonyPhase {
  if (status === "waiting") return "waiting";
  if (status === "completed") return "completed";
  const cd = Math.max(1500, countdownMs);
  if (elapsedMs < cd * 0.48) return "intro_closeup";
  if (elapsedMs < cd * 0.94) return "pullback_reach";
  if (elapsedMs < cd + 320) return "activate_table";
  return "drawing";
}
