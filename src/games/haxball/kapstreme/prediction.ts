import { getGoalLineX } from "../stadiums";
import {
  COLLISION_MASK,
  type HaxBallEntity,
  type HaxPlayerEntity,
  type HaxSegment,
  type HaxStadium,
} from "../types";
import type { BallTrajectoryPoint, KickEvaluation, PlayerInterceptInfo } from "./types";

const clamp = (n: number, lo: number, hi: number) => (n < lo ? lo : n > hi ? hi : n);

interface BallState {
  x: number;
  y: number;
  vx: number;
  vy: number;
  bounced: boolean;
}

/**
 * Steps a virtual ball forward by 1 physics tick using the exact same equations
 * as HaxBallSimulation.stepPhysics (integration, damping, ball-mask segments,
 * goalposts, and outer arena bounds).
 */
export function stepVirtualBall(
  b: BallState,
  radius: number,
  stadium: HaxStadium,
  ballBounciness: number,
): void {
  b.x += b.vx;
  b.y += b.vy;
  b.vx *= stadium.ballDamping;
  b.vy *= stadium.ballDamping;

  const bounceRatio = ballBounciness / 0.5;
  const segments = stadium.segments;
  const posts = stadium.goalPosts;

  // Resolve against ball-colliding segments (1 clean pass matches 99.9% of free-flight bounces)
  for (let i = 0; i < segments.length; i++) {
    const seg: HaxSegment = segments[i];
    if ((seg.cMask & COLLISION_MASK.BALL) === 0) continue;

    const abx = seg.x1 - seg.x0;
    const aby = seg.y1 - seg.y0;
    const abLenSq = abx * abx + aby * aby;
    if (abLenSq < 1e-6) continue;

    let t = ((b.x - seg.x0) * abx + (b.y - seg.y0) * aby) / abLenSq;
    if (t < 0) t = 0;
    else if (t > 1) t = 1;

    const cx = seg.x0 + t * abx;
    const cy = seg.y0 + t * aby;
    const dx = b.x - cx;
    const dy = b.y - cy;
    const distSq = dx * dx + dy * dy;
    if (distSq >= radius * radius || distSq === 0) continue;

    const dist = Math.sqrt(distSq);
    const nx = dx / dist;
    const ny = dy / dist;
    const overlap = radius - dist;
    b.x += nx * overlap;
    b.y += ny * overlap;

    const vn = b.vx * nx + b.vy * ny;
    if (vn < 0) {
      const clampedB = clamp(seg.bCoef * bounceRatio, 0.05, 0.98);
      b.vx -= (1 + clampedB) * vn * nx;
      b.vy -= (1 + clampedB) * vn * ny;
      b.bounced = true;
    }
  }

  // Resolve against solid goalposts
  for (let i = 0; i < posts.length; i++) {
    const post = posts[i];
    const dx = b.x - post.x;
    const dy = b.y - post.y;
    const minDist = radius + post.radius;
    const distSq = dx * dx + dy * dy;
    if (distSq >= minDist * minDist || distSq === 0) continue;

    const dist = Math.sqrt(distSq);
    const nx = dx / dist;
    const ny = dy / dist;
    const overlap = minDist - dist;
    b.x += nx * overlap;
    b.y += ny * overlap;

    const vn = b.vx * nx + b.vy * ny;
    if (vn < 0) {
      const bCoef = Math.min(0.95, post.bCoef * bounceRatio + 0.15);
      b.vx -= (1 + bCoef) * vn * nx;
      b.vy -= (1 + bCoef) * vn * ny;
      b.bounced = true;
    }
  }

  // Clamp to outer bounds
  const maxX = stadium.width - radius;
  const maxY = stadium.height - radius;
  if (b.x < -maxX) {
    b.x = -maxX;
    if (b.vx < 0) {
      b.vx = -b.vx * ballBounciness;
      b.bounced = true;
    }
  } else if (b.x > maxX) {
    b.x = maxX;
    if (b.vx > 0) {
      b.vx = -b.vx * ballBounciness;
      b.bounced = true;
    }
  }
  if (b.y < -maxY) {
    b.y = -maxY;
    if (b.vy < 0) {
      b.vy = -b.vy * ballBounciness;
      b.bounced = true;
    }
  } else if (b.y > maxY) {
    b.y = maxY;
    if (b.vy > 0) {
      b.vy = -b.vy * ballBounciness;
      b.bounced = true;
    }
  }
}

/**
 * Predicts the ball's future trajectory for up to `horizonTicks` ticks using real KapsBall physics.
 */
export function predictBallTrajectory(
  ball: HaxBallEntity,
  stadium: HaxStadium,
  ballBounciness: number,
  horizonTicks?: number,
): BallTrajectoryPoint[] {
  const effectiveHorizon =
    horizonTicks ?? Math.min(110, Math.max(64, Math.round(stadium.fieldWidth * 0.16)));
  const gx = getGoalLineX(stadium);
  const goalYLimit = stadium.goalHalfHeight - ball.radius * 0.25;
  const scoreXLimit = gx + ball.radius * 0.85;

  const state: BallState = {
    x: Number.isFinite(ball.x) ? ball.x : 0,
    y: Number.isFinite(ball.y) ? ball.y : 0,
    vx: Number.isFinite(ball.vx) ? ball.vx : 0,
    vy: Number.isFinite(ball.vy) ? ball.vy : 0,
    bounced: false,
  };

  const points: BallTrajectoryPoint[] = new Array(effectiveHorizon + 1);
  const initInY = Math.abs(state.y) < goalYLimit;
  points[0] = {
    tick: 0,
    x: state.x,
    y: state.y,
    vx: state.vx,
    vy: state.vy,
    bounced: false,
    entersRedGoal: initInY && state.x < -scoreXLimit,
    entersBlueGoal: initInY && state.x > scoreXLimit,
  };

  for (let t = 1; t <= effectiveHorizon; t++) {
    stepVirtualBall(state, ball.radius, stadium, ballBounciness);
    const inY = Math.abs(state.y) < goalYLimit;
    points[t] = {
      tick: t,
      x: state.x,
      y: state.y,
      vx: state.vx,
      vy: state.vy,
      bounced: state.bounced,
      entersRedGoal: inY && state.x < -scoreXLimit,
      entersBlueGoal: inY && state.x > scoreXLimit,
    };
    // Early-fill if ball has entered a goal
    if (points[t].entersRedGoal || points[t].entersBlueGoal) {
      points.length = t + 1;
      break;
    }
    // Truncate cleanly once ball is essentially stationary (all callers clamp to trajectory.length - 1)
    if (state.vx * state.vx + state.vy * state.vy < 0.0004) {
      points.length = t + 1;
      break;
    }
  }

  return points;
}

/**
 * Estimates how many ticks a player needs to reach within `reach` units of `(tx, ty)`,
 * factoring in current velocity, turning/braking cost, damping, and speed multiplier.
 */
export function estimatePlayerArrivalTicks(
  px: number,
  py: number,
  pvx: number,
  pvy: number,
  tx: number,
  ty: number,
  reach: number,
  stadium: HaxStadium,
  playerSpeedMultiplier: number,
): number {
  const dx = tx - px;
  const dy = ty - py;
  const dist = Math.hypot(dx, dy);
  const rem = dist - reach;
  if (rem <= 0) return 0;

  const acc = Math.max(0.02, stadium.playerAcceleration * playerSpeedMultiplier);
  const damp = stadium.playerDamping;
  const vMax = (acc * damp) / Math.max(0.005, 1 - damp);

  const ux = dx / dist;
  const uy = dy / dist;
  const vAlong = pvx * ux + pvy * uy;
  const vPerp = Math.abs(pvx * -uy + pvy * ux);

  const reversePenalty = vAlong < 0 ? (-vAlong / acc) * 0.82 : 0;
  const perpPenalty = (vPerp / acc) * 0.32;

  const ramp = 1 - Math.exp(-rem / Math.max(18, vMax * 13));
  const startSpeed = Math.max(0, vAlong);
  const avgSpeed = Math.max(
    acc * 2.4,
    startSpeed * (1 - ramp * 0.58) + vMax * (0.34 + 0.64 * ramp),
  );

  return rem / avgSpeed + reversePenalty + perpPenalty;
}

/**
 * Computes the earliest tick along `trajectory` where `player` can intercept the ball.
 */
export function findPlayerIntercept(
  player: HaxPlayerEntity,
  trajectory: BallTrajectoryPoint[],
  ballRadius: number,
  stadium: HaxStadium,
  playerSpeedMultiplier: number,
  goalDir: 1 | -1,
): PlayerInterceptInfo {
  const reach = player.radius + ballRadius + 3.5;
  const len = trajectory.length;
  const p0 = trajectory[0];
  const ownX = -goalDir * getGoalLineX(stadium);
  const goalSide = (player.x - ownX) * goalDir <= (p0.x - ownX) * goalDir + 6;

  // Fast-path when ball is stationary (single arrival calculation)
  if (len <= 2 && p0.vx * p0.vx + p0.vy * p0.vy < 0.0004) {
    const arrive = estimatePlayerArrivalTicks(
      player.x,
      player.y,
      player.vx,
      player.vy,
      p0.x,
      p0.y,
      reach,
      stadium,
      playerSpeedMultiplier,
    );
    return {
      playerId: player.id,
      team: player.team === "red" ? "red" : "blue",
      tick: Math.ceil(arrive),
      x: p0.x,
      y: p0.y,
      margin: -arrive,
      goalSide,
    };
  }

  // Check every tick early (0..18) and every 2 ticks after for ultra-fast scan
  let bestTick = len - 1;
  let bestMargin = -999;

  for (let i = 0; i < len; i += i < 18 ? 1 : 2) {
    const pt = trajectory[i];
    const arrive = estimatePlayerArrivalTicks(
      player.x,
      player.y,
      player.vx,
      player.vy,
      pt.x,
      pt.y,
      reach,
      stadium,
      playerSpeedMultiplier,
    );
    const margin = pt.tick - arrive;
    if (margin >= -0.25) {
      return {
        playerId: player.id,
        team: player.team === "red" ? "red" : "blue",
        tick: pt.tick,
        x: pt.x,
        y: pt.y,
        margin,
        goalSide,
      };
    }
    if (margin > bestMargin) {
      bestMargin = margin;
      bestTick = i;
    }
  }

  const fallbackPt = trajectory[bestTick];
  const finalArrive = estimatePlayerArrivalTicks(
    player.x,
    player.y,
    player.vx,
    player.vy,
    fallbackPt.x,
    fallbackPt.y,
    reach,
    stadium,
    playerSpeedMultiplier,
  );
  return {
    playerId: player.id,
    team: player.team === "red" ? "red" : "blue",
    tick: Math.ceil(finalArrive),
    x: fallbackPt.x,
    y: fallbackPt.y,
    margin: fallbackPt.tick - finalArrive,
    goalSide,
  };
}

/**
 * Simulates kicking the ball RIGHT NOW from `bot` using exact HaxBall kick physics,
 * evaluating direct goals, wall-rebound bank goals, own-goal danger, opponent blocks,
 * and teammate pass value.
 */
export function evaluateCurrentKick(
  bot: HaxPlayerEntity,
  ball: HaxBallEntity,
  teammates: HaxPlayerEntity[],
  opponents: HaxPlayerEntity[],
  stadium: HaxStadium,
  kickPowerMultiplier: number,
  playerSpeedMultiplier: number,
  ballBounciness: number,
  horizonTicks = 62,
): KickEvaluation {
  const dir: 1 | -1 = bot.team === "red" ? 1 : -1;
  const dx = ball.x - bot.x;
  const dy = ball.y - bot.y;
  const dist = Math.hypot(dx, dy) || 1;
  const nx = dx / dist;
  const ny = dy / dist;

  const strength = stadium.kickStrength * kickPowerMultiplier;
  const state: BallState = {
    x: ball.x,
    y: ball.y,
    vx: nx * strength + bot.vx * 0.15,
    vy: ny * strength + bot.vy * 0.15,
    bounced: false,
  };

  return simulateKickState(
    state,
    bot.id,
    dir,
    ball.radius,
    teammates,
    opponents,
    stadium,
    playerSpeedMultiplier,
    ballBounciness,
    horizonTicks,
  );
}

/**
 * Simulates a hypothetical kick along unit vector `(nx, ny)` from a planned strike position.
 */
export function evaluatePlannedKickVector(
  nx: number,
  ny: number,
  ballX: number,
  ballY: number,
  botVx: number,
  botVy: number,
  botId: string,
  dir: 1 | -1,
  ballRadius: number,
  teammates: HaxPlayerEntity[],
  opponents: HaxPlayerEntity[],
  stadium: HaxStadium,
  kickPowerMultiplier: number,
  playerSpeedMultiplier: number,
  ballBounciness: number,
  horizonTicks = 56,
  evaluatePasses = false,
  abortOnBlocked = false,
): KickEvaluation {
  const strength = stadium.kickStrength * kickPowerMultiplier;
  const state: BallState = {
    x: ballX,
    y: ballY,
    vx: nx * strength + botVx * 0.15,
    vy: ny * strength + botVy * 0.15,
    bounced: false,
  };
  return simulateKickState(
    state,
    botId,
    dir,
    ballRadius,
    teammates,
    opponents,
    stadium,
    playerSpeedMultiplier,
    ballBounciness,
    horizonTicks,
    evaluatePasses,
    abortOnBlocked,
  );
}

function simulateKickState(
  state: BallState,
  botId: string,
  dir: 1 | -1,
  ballRadius: number,
  teammates: HaxPlayerEntity[],
  opponents: HaxPlayerEntity[],
  stadium: HaxStadium,
  playerSpeedMultiplier: number,
  ballBounciness: number,
  horizonTicks: number,
  evaluatePasses = true,
  abortOnBlocked = false,
): KickEvaluation {
  const gx = getGoalLineX(stadium);
  const oppGoalX = dir * gx;
  const ownGoalX = -oppGoalX;
  const goalYLimit = stadium.goalHalfHeight - ballRadius * 0.25;
  const scoreXLimit = gx + ballRadius * 0.85;
  const startX = state.x;

  let scoresOwnGoal = false;
  let scoresOppGoal = false;
  let goalTick = -1;
  let bouncedGoal = false;
  let minOppInterceptMargin = 999;
  let blockedImmediately = false;
  let oppInterceptedSoFar = false;
  let bestPassTargetId: string | null = null;
  let bestPassScore = -999;

  for (let t = 1; t <= horizonTicks; t++) {
    stepVirtualBall(state, ballRadius, stadium, ballBounciness);

    const inY = Math.abs(state.y) < goalYLimit;
    const entersRed = inY && state.x < -scoreXLimit;
    const entersBlue = inY && state.x > scoreXLimit;
    const entersOwn = dir === 1 ? entersRed : entersBlue;
    const entersOpp = dir === 1 ? entersBlue : entersRed;

    if (entersOwn) {
      scoresOwnGoal = true;
      break;
    }

    // Detect immediate collision with an adjacent teammate (avoid kicking into teammate's back)
    if (t <= 6 && teammates.length > 1) {
      for (let m = 0; m < teammates.length; m++) {
        const mate = teammates[m];
        if (mate.id === botId || mate.team === "spectator") continue;
        const mdx = state.x - (mate.x + mate.vx * t * 0.7);
        const mdy = state.y - (mate.y + mate.vy * t * 0.7);
        const blockR = mate.radius + ballRadius + 1.5;
        if (mdx * mdx + mdy * mdy < blockR * blockR) {
          blockedImmediately = true;
          break;
        }
      }
      if (abortOnBlocked && blockedImmediately) break;
    }

    // Check opponent interception along trajectory
    let bestOppArr = 999;
    for (let j = 0; j < opponents.length; j++) {
      const opp = opponents[j];
      if (opp.team === "spectator") continue;
      // Fast immediate body-block check in first 12 ticks
      if (t <= 12) {
        const odx = state.x - (opp.x + opp.vx * t * 0.7);
        const ody = state.y - (opp.y + opp.vy * t * 0.7);
        const blockR = opp.radius + ballRadius + 4;
        if (odx * odx + ody * ody < blockR * blockR) {
          blockedImmediately = true;
          oppInterceptedSoFar = true;
          bestOppArr = Math.min(bestOppArr, t - 2);
          continue;
        }
      }
      // Sample detailed opponent arrival every 3 ticks (or right at goal crossing)
      if (t % 3 === 0 || entersOpp) {
        const arr = estimatePlayerArrivalTicks(
          opp.x,
          opp.y,
          opp.vx,
          opp.vy,
          state.x,
          state.y,
          opp.radius + ballRadius + 2.5,
          stadium,
          playerSpeedMultiplier,
        );
        if (arr < bestOppArr) bestOppArr = arr;
      }
    }

    if (bestOppArr < 999) {
      const margin = bestOppArr - t;
      if (margin < minOppInterceptMargin) minOppInterceptMargin = margin;
      if (margin < 1.0) oppInterceptedSoFar = true;
    }

    if (entersOpp) {
      scoresOppGoal = true;
      goalTick = t;
      bouncedGoal = state.bounced;
      break;
    }

    if (abortOnBlocked && (blockedImmediately || minOppInterceptMargin < -4.5)) {
      break;
    }

    // Ball has virtually stopped and cannot reach a goal
    if (state.vx * state.vx + state.vy * state.vy < 0.015) {
      break;
    }

    // Evaluate passing to teammates ONLY if enabled and no opponent has intercepted earlier in flight!
    if (
      evaluatePasses &&
      !blockedImmediately &&
      !oppInterceptedSoFar &&
      t >= 6 &&
      t <= 42 &&
      t % 4 === 0 &&
      teammates.length > 1
    ) {
      for (let m = 0; m < teammates.length; m++) {
        const mate = teammates[m];
        if (mate.id === botId || mate.team === "spectator") continue;
        // Skip deep goal_protector when we are already in the attacking half
        if ((oppGoalX - startX) * dir < stadium.fieldWidth * 0.95 && (oppGoalX - mate.x) * dir > stadium.fieldWidth * 1.25) {
          continue;
        }
        const mateArr = estimatePlayerArrivalTicks(
          mate.x,
          mate.y,
          mate.vx,
          mate.vy,
          state.x,
          state.y,
          mate.radius + ballRadius + 6,
          stadium,
          playerSpeedMultiplier,
        );
        if (mateArr <= t + 5) {
          let oppAtPass = 999;
          for (let j = 0; j < opponents.length; j++) {
            const opp = opponents[j];
            if (opp.team === "spectator") continue;
            const oArr = estimatePlayerArrivalTicks(
              opp.x,
              opp.y,
              opp.vx,
              opp.vy,
              state.x,
              state.y,
              opp.radius + ballRadius + 4,
              stadium,
              playerSpeedMultiplier,
            );
            if (oArr < oppAtPass) oppAtPass = oArr;
          }
          const timeAdvantage = oppAtPass - Math.max(t, mateArr);
          if (timeAdvantage > 4.5) {
            const forwardGain = (state.x - startX) * dir;
            const lateralSwitch = Math.abs(state.y - ballRadius) > 0 ? Math.abs(state.y - (mate.y - mate.vy * 4)) : 0;
            const distToOppGoal = Math.hypot(oppGoalX - state.x, state.y);
            const goalProximity = 1 - clamp(distToOppGoal / (stadium.fieldWidth * 1.8), 0, 1);
            const score =
              timeAdvantage * 0.045 +
              clamp(forwardGain / 160, -0.35, 0.85) +
              goalProximity * 0.65 -
              Math.min(0.15, lateralSwitch * 0.0004);
            if (score > bestPassScore) {
              bestPassScore = score;
              bestPassTargetId = mate.id;
            }
          }
        }
      }
    }
  }

  // Own-goal proximity penalty even if it didn't quite cross
  const distToOwnGoal = Math.hypot(state.x - ownGoalX, state.y);
  const headingOwnGoal = state.vx * dir < -0.5 && (state.x - ownGoalX) * dir < stadium.fieldWidth * 0.45;
  const ownDanger = scoresOwnGoal
    ? -10
    : headingOwnGoal && Math.abs(state.y) < stadium.goalHalfHeight * 1.45
      ? -3.0
      : distToOwnGoal < stadium.goalHalfHeight * 1.15 && (state.x - startX) * dir < -15
        ? -2.0
        : 0;

  const progressX = (state.x - startX) * dir;
  const safetyScore =
    ownDanger +
    (blockedImmediately ? -1.4 : 0.35) +
    clamp(progressX / 220, -1.0, 1.2) +
    clamp(minOppInterceptMargin / 25, -0.8, 0.8);

  return {
    scoresOwnGoal,
    scoresOppGoal,
    goalTick,
    bouncedGoal,
    minOppInterceptMargin,
    blockedImmediately,
    passTargetId: bestPassTargetId,
    passScore: bestPassScore,
    progressX,
    safetyScore,
    finalX: state.x,
    finalY: state.y,
  };
}
