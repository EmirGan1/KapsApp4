import type { HaxBallEntity, HaxInputState, HaxPlayerEntity, HaxStadium } from "../types";
import type { KapstremeParams } from "./types";

const clamp = (n: number, lo: number, hi: number) => (n < lo ? lo : n > hi ? hi : n);

const ACTIONS: ReadonlyArray<{ ax: number; ay: number; ux: number; uy: number }> = [
  { ax: 0, ay: 0, ux: 0, uy: 0 },
  { ax: 1, ay: 0, ux: 1, uy: 0 },
  { ax: -1, ay: 0, ux: -1, uy: 0 },
  { ax: 0, ay: 1, ux: 0, uy: 1 },
  { ax: 0, ay: -1, ux: 0, uy: -1 },
  { ax: 1, ay: 1, ux: Math.SQRT1_2, uy: Math.SQRT1_2 },
  { ax: 1, ay: -1, ux: Math.SQRT1_2, uy: -Math.SQRT1_2 },
  { ax: -1, ay: 1, ux: -Math.SQRT1_2, uy: Math.SQRT1_2 },
  { ax: -1, ay: -1, ux: -Math.SQRT1_2, uy: -Math.SQRT1_2 },
];

export interface SteerOptions {
  /**
   * "sprint": 100% full-throttle minimum-time bang-bang control with velocity-lead drift cancellation.
   * "arrive": tight curved approach with light braking so bot hits alignment point cleanly.
   * "hold": full coasting brake to park dead-center on a defensive anchor without overshoot.
   */
  mode?: "sprint" | "arrive" | "hold";
  avoidBall?: boolean;
  avoidBallX?: number;
  avoidBallY?: number;
  avoidBallRadius?: number;
  teammates?: HaxPlayerEntity[];
  kickHeld?: boolean;
}

/**
 * Physics-exact 8-way / 9-action velocity-compensated steering controller.
 * - "sprint" NEVER brakes prematurely or pulses (0,0); it selects the exact unit thrust direction
 *   maximizing progress along the velocity-compensated vector to target (minimum-time pursuit).
 * - "arrive" / "hold" project real damping coasting distance to stop cleanly without oscillation.
 */
export function computeOptimalSteering(
  bot: HaxPlayerEntity,
  rawTx: number,
  rawTy: number,
  stadium: HaxStadium,
  playerSpeedMultiplier: number,
  params: KapstremeParams,
  opts: SteerOptions = {},
): HaxInputState {
  const boundX = stadium.behindGoalPlayable
    ? stadium.fieldWidth - bot.radius - 2
    : stadium.width - bot.radius - 2;
  const boundY = stadium.behindGoalPlayable
    ? stadium.fieldHeight - bot.radius - 2
    : stadium.height - bot.radius - 2;

  let tx = clamp(Number.isFinite(rawTx) ? rawTx : 0, -boundX, boundX);
  let ty = clamp(Number.isFinite(rawTy) ? rawTy : 0, -boundY, boundY);

  // Teammate anti-clumping repulsion for off-ball roles
  if (opts.teammates && opts.teammates.length > 1) {
    let repX = 0;
    let repY = 0;
    const minSep = params.teammateSpacingRadius;
    for (let i = 0; i < opts.teammates.length; i++) {
      const m = opts.teammates[i];
      if (m.id === bot.id || m.team === "spectator") continue;
      const dx = bot.x - m.x;
      const dy = bot.y - m.y;
      const d = Math.hypot(dx, dy);
      if (d > 0.01 && d < minSep) {
        const push = ((minSep - d) / minSep) * minSep * params.teammateRepulsionWeight;
        repX += (dx / d) * push;
        repY += (dy / d) * push;
      }
    }
    tx = clamp(tx + repX, -boundX, boundX);
    ty = clamp(ty + repY, -boundY, boundY);
  }

  const baseAcc = opts.kickHeld ? stadium.playerKickingAcceleration : stadium.playerAcceleration;
  const acc = Math.max(0.02, baseAcc * playerSpeedMultiplier);
  const damp = stadium.playerDamping;
  const naturalCoast = damp / Math.max(0.005, 1 - damp); // ~24 on classic
  const mode = opts.mode ?? "sprint";

  const dxNow = tx - bot.x;
  const dyNow = ty - bot.y;
  const distNow = Math.hypot(dxNow, dyNow);

  const avoidBall = Boolean(opts.avoidBall);
  const abx = opts.avoidBallX ?? 0;
  const aby = opts.avoidBallY ?? 0;
  const abMinR = opts.avoidBallRadius ?? bot.radius + 10 + 4;
  const abMinRSq = abMinR * abMinR;

  if (mode === "sprint" && distNow > 2.0) {
    // Full-throttle minimum-time bang-bang steering!
    // Velocity-lead vector cancels lateral drift cleanly while ALWAYS thrusting at 100% power!
    const kLead = distNow > 90 ? clamp(params.pursuitLookahead * 0.48, 2.5, 6.5) : clamp(params.pursuitLookahead * 0.62, 3.5, 8.0);
    const desX = tx - (bot.x + bot.vx * kLead);
    const desY = ty - (bot.y + bot.vy * kLead);
    const desLen = Math.hypot(desX, desY);
    const uxTarget = desLen > 0.01 ? desX / desLen : dxNow / distNow;
    const uyTarget = desLen > 0.01 ? desY / desLen : dyNow / distNow;

    let bestIdx = 1;
    let bestScore = -Infinity;

    // Evaluate ONLY the 8 full-thrust unit directions (never stall with (0,0) in sprint mode!)
    for (let i = 1; i < ACTIONS.length; i++) {
      const a = ACTIONS[i];
      let score = a.ux * uxTarget + a.uy * uyTarget;

      if (avoidBall) {
        const vx1 = bot.vx + a.ux * acc;
        const vy1 = bot.vy + a.uy * acc;
        const x1 = bot.x + vx1;
        const y1 = bot.y + vy1;
        const bdx = x1 - abx;
        const bdy = y1 - aby;
        const bDistSq = bdx * bdx + bdy * bdy;
        if (bDistSq < abMinRSq) {
          score -= (abMinR - Math.sqrt(bDistSq)) * 0.72;
        }
        const x2 = x1 + vx1 * damp * 5.2;
        const y2 = y1 + vy1 * damp * 5.2;
        const bdx2 = x2 - abx;
        const bdy2 = y2 - aby;
        const bDist2Sq = bdx2 * bdx2 + bdy2 * bdy2;
        if (bDist2Sq < abMinRSq) {
          score -= (abMinR - Math.sqrt(bDist2Sq)) * 0.42;
        }
      }

      if (score > bestScore) {
        bestScore = score;
        bestIdx = i;
      }
    }

    const chosen = ACTIONS[bestIdx];
    return {
      up: chosen.ay < 0,
      down: chosen.ay > 0,
      left: chosen.ax < 0,
      right: chosen.ax > 0,
      kick: false,
    };
  }

  // "arrive" or "hold" mode: project braking rest position to park dead-center without overshoot
  const lookahead =
    mode === "hold"
      ? naturalCoast * params.precisionLookahead
      : Math.min(8.5, naturalCoast * 0.34);

  let bestIdx = 0;
  let bestCost = Infinity;

  for (let i = 0; i < ACTIONS.length; i++) {
    const a = ACTIONS[i];
    const vx1 = bot.vx + a.ux * acc;
    const vy1 = bot.vy + a.uy * acc;
    const x1 = bot.x + vx1;
    const y1 = bot.y + vy1;
    const nvx = vx1 * damp;
    const nvy = vy1 * damp;

    const px = x1 + nvx * lookahead;
    const py = y1 + nvy * lookahead;

    const ex = tx - px;
    const ey = ty - py;
    let cost = ex * ex + ey * ey;

    if (i === 0 && distNow < 2.2 && bot.vx * bot.vx + bot.vy * bot.vy < 0.04) {
      cost -= 2.0;
    }

    if (avoidBall) {
      const bdx = x1 - abx;
      const bdy = y1 - aby;
      const bDistSq = bdx * bdx + bdy * bdy;
      if (bDistSq < abMinRSq) {
        const pen = abMinR - Math.sqrt(bDistSq);
        cost += pen * pen * 180;
      }
    }

    if (cost < bestCost) {
      bestCost = cost;
      bestIdx = i;
    }
  }

  const chosen = ACTIONS[bestIdx];
  return {
    up: chosen.ay < 0,
    down: chosen.ay > 0,
    left: chosen.ax < 0,
    right: chosen.ax > 0,
    kick: false,
  };
}

/**
 * Computes a clean wrap-around waypoint ONLY when the bot is genuinely on the wrong side of the ball
 * and driving straight would knock the ball backward toward its own goal.
 * Uses the full outer stadium apron so bots NEVER get stuck on wall or corner balls!
 */
export function computeWrapAroundTarget(
  bot: HaxPlayerEntity,
  ballX: number,
  ballY: number,
  desiredStrikeX: number,
  desiredStrikeY: number,
  ballRadius: number,
  stadium: HaxStadium,
  dir: 1 | -1,
  wrapMargin: number,
): { tx: number; ty: number; avoidBall: boolean } {
  // If bot is already goal-side of the ball, NEVER wrap or avoid — drive straight to strike!
  if ((bot.x - ballX) * dir <= 2) {
    return { tx: desiredStrikeX, ty: desiredStrikeY, avoidBall: false };
  }

  // Check if direct path from bot to desiredStrike passes through the ball disc
  const vx = desiredStrikeX - bot.x;
  const vy = desiredStrikeY - bot.y;
  const vLenSq = vx * vx + vy * vy;
  if (vLenSq < 1) {
    return { tx: desiredStrikeX, ty: desiredStrikeY, avoidBall: false };
  }

  const t = clamp(((ballX - bot.x) * vx + (ballY - bot.y) * vy) / vLenSq, 0, 1);
  const cx = bot.x + t * vx;
  const cy = bot.y + t * vy;
  const clearDist = Math.hypot(ballX - cx, ballY - cy);
  const safeR = bot.radius + ballRadius + Math.min(10, wrapMargin);

  // Only wrap if the segment actually intersects the ball disc while bot is ahead of ball
  if (clearDist >= safeR * 0.85 || t <= 0.04 || t >= 0.96) {
    return { tx: desiredStrikeX, ty: desiredStrikeY, avoidBall: false };
  }

  // Use the real playable outer apron bounds so wall balls can always be wrapped cleanly!
  const maxY = (stadium.behindGoalPlayable ? stadium.fieldHeight : stadium.height) - bot.radius - 3;
  const upperY = ballY - safeR;
  const lowerY = ballY + safeR;

  let wrapSign: number;
  if (upperY < -maxY) {
    wrapSign = 1;
  } else if (lowerY > maxY) {
    wrapSign = -1;
  } else {
    const botSide = bot.y - ballY;
    if (Math.abs(botSide) > 4) {
      wrapSign = botSide >= 0 ? 1 : -1;
    } else {
      wrapSign = ballY > 0 ? -1 : 1;
    }
  }

  const tx = ballX - dir * (bot.radius + ballRadius + 4);
  const ty = clamp(ballY + wrapSign * safeR, -maxY, maxY);
  // Only activate repulsion when dangerously close to bumping ball backward toward own goal
  const distNow = Math.hypot(bot.x - ballX, bot.y - ballY);
  return { tx, ty, avoidBall: distNow < safeR * 1.35 };
}

export function isFiniteBall(ball: HaxBallEntity): boolean {
  return (
    Number.isFinite(ball.x) &&
    Number.isFinite(ball.y) &&
    Number.isFinite(ball.vx) &&
    Number.isFinite(ball.vy)
  );
}
