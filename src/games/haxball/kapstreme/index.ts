import { getGoalLineX } from "../stadiums";
import type {
  HaxBallEntity,
  HaxBotMatchContext,
  HaxInputState,
  HaxPlayerEntity,
  HaxStadium,
} from "../types";
import {
  estimatePlayerArrivalTicks,
  evaluateCurrentKick,
  evaluatePlannedKickVector,
} from "./prediction";
import { computeOptimalSteering, computeWrapAroundTarget, isFiniteBall } from "./steering";
import { getOrBuildTeamFramePlan, resetKapstremeCache } from "./tactics";
import {
  DEFAULT_KAPSTREME_PARAMS,
  type DynamicRole,
  type KapstremeParams,
  type TeamFramePlan,
} from "./types";

export { DEFAULT_KAPSTREME_PARAMS, resetKapstremeCache };
export type { KapstremeParams };

const clamp = (n: number, lo: number, hi: number) => (n < lo ? lo : n > hi ? hi : n);

let activeParams: KapstremeParams = { ...DEFAULT_KAPSTREME_PARAMS };

export function setKapstremeParams(patch: Partial<KapstremeParams>): void {
  activeParams = { ...DEFAULT_KAPSTREME_PARAMS, ...patch };
  resetKapstremeCache();
}

export function getKapstremeParams(): KapstremeParams {
  return activeParams;
}

interface AimChoice {
  aimX: number;
  aimY: number;
  isPass: boolean;
  isBank: boolean;
  isDirectShotOpen: boolean;
  score: number;
}

function getKickHorizon(stadium: HaxStadium): number {
  return Math.min(118, Math.max(66, Math.round(stadium.fieldWidth * 0.175)));
}

/**
 * Selects the highest-value strike vector from `(bx, by)`:
 * - 7 direct goal mouth targets (far-post placement away from keeper)
 * - 4 wall-bank angles off top/bottom touchlines (bypasses advanced keepers & linear defenders)
 * - Open cross-box teammate passes (crushes structured keepers in 2v2-5v5)
 * - Corner cutbacks & keeper-drag lateral dribble angles
 */
function selectBestAimTarget(
  bot: HaxPlayerEntity,
  bx: number,
  by: number,
  dir: 1 | -1,
  teammates: HaxPlayerEntity[],
  opponents: HaxPlayerEntity[],
  stadium: HaxStadium,
  ballRadius: number,
  kickPowerMultiplier: number,
  playerSpeedMultiplier: number,
  ballBounciness: number,
  nearestOppToBall: number,
  params: KapstremeParams,
): AimChoice {
  const gx = getGoalLineX(stadium);
  const oppGoalX = dir * gx;
  const postR = Math.max(0, ...stadium.goalPosts.map((p) => p.radius));
  const safeGoalY = Math.max(10, stadium.goalHalfHeight - ballRadius - postR - 2.5);
  const distToOppGoal = (oppGoalX - bx) * dir;
  const oppList = opponents.filter((o) => o.team !== "spectator");
  const kickHorizon = getKickHorizon(stadium);

  // Behind-goal hockey exit
  if (stadium.behindGoalPlayable && distToOppGoal < 6) {
    const outSign = by >= 0 ? 1 : -1;
    return {
      aimX: oppGoalX - dir * 52,
      aimY: outSign * (stadium.goalHalfHeight + 34),
      isPass: false,
      isBank: false,
      isDirectShotOpen: false,
      score: 1.0,
    };
  }

  let best: AimChoice = {
    aimX: oppGoalX,
    aimY: clamp(-by * 0.25, -safeGoalY * 0.65, safeGoalY * 0.65),
    isPass: false,
    isBank: false,
    isDirectShotOpen: false,
    score: -1e9,
  };

  // Identify opponent's deepest keeper/defender
  let oppKeeper: HaxPlayerEntity | null = null;
  let minOppDistGoal = Infinity;
  for (let j = 0; j < oppList.length; j++) {
    const o = oppList[j];
    const dGoal = Math.hypot(oppGoalX - o.x, o.y);
    if (dGoal < minOppDistGoal) {
      minOppDistGoal = dGoal;
      oppKeeper = o;
    }
  }
  const hasDeepKeeper = Boolean(
    oppKeeper && (oppGoalX - oppKeeper.x) * dir < stadium.fieldWidth * 0.58,
  );

  // 1. Direct goal targets (7 corners/lanes)
  const yFracs = [-0.92, -0.64, -0.32, 0, 0.32, 0.64, 0.92];
  const kickSpeed = Math.max(2.5, stadium.kickStrength * kickPowerMultiplier);

  for (let i = 0; i < yFracs.length; i++) {
    const ty = yFracs[i] * safeGoalY;
    const dx = oppGoalX - bx;
    const dy = ty - by;
    const len = Math.hypot(dx, dy) || 1;
    const ux = dx / len;
    const uy = dy / len;

    let minLaneClear = 999;
    let minInterceptMargin = 999;
    for (let j = 0; j < oppList.length; j++) {
      const o = oppList[j];
      const relX = o.x - bx;
      const relY = o.y - by;
      const proj = relX * ux + relY * uy;
      if (proj <= -8 || proj >= len + 24) continue;

      const tFlight = proj / kickSpeed;
      const oPredX = o.x + o.vx * Math.min(tFlight, 14);
      const oPredY = o.y + o.vy * Math.min(tFlight, 14);
      const perp = Math.abs((oPredX - bx) * -uy + (oPredY - by) * ux) - (o.radius + ballRadius);
      if (perp < minLaneClear) minLaneClear = perp;

      const hitX = bx + ux * clamp(proj, 0, len);
      const hitY = by + uy * clamp(proj, 0, len);
      const oppArr = estimatePlayerArrivalTicks(
        o.x,
        o.y,
        o.vx,
        o.vy,
        hitX,
        hitY,
        o.radius + ballRadius + 2,
        stadium,
        playerSpeedMultiplier,
      );
      const margin = oppArr - tFlight;
      if (margin < minInterceptMargin) minInterceptMargin = margin;
    }

    const strikeX = bx - ux * (bot.radius + ballRadius + 1);
    const strikeY = by - uy * (bot.radius + ballRadius + 1);
    const alignDist = Math.hypot(strikeX - bot.x, strikeY - bot.y);

    const farFromKeeperBonus =
      hasDeepKeeper && oppKeeper
        ? clamp(
            Math.abs(ty - (oppKeeper.y + oppKeeper.vy * 8)) / (stadium.goalHalfHeight * 1.25),
            0,
            1,
          ) * 1.15
        : 0;
    const openShot = minLaneClear >= 6 && minInterceptMargin >= -0.5;
    const score =
      (openShot
        ? 3.7 + Math.min(2.0, minInterceptMargin / 9)
        : clamp(minLaneClear / 15, -2.8, 1.2) + clamp(minInterceptMargin / 15, -1.8, 0.6)) +
      farFromKeeperBonus -
      alignDist * 0.0052;

    if (score > best.score) {
      best = {
        aimX: oppGoalX,
        aimY: ty,
        isPass: false,
        isBank: false,
        isDirectShotOpen: openShot,
        score,
      };
    }
  }

  // 2. Lethal 6-Target Wall-Bank Shots (exploits keepers who project shots linearly!)
  const botDistToIntercept = Math.hypot(bx - bot.x, by - bot.y);
  if (
    botDistToIntercept < 135 &&
    distToOppGoal > 42 &&
    distToOppGoal < stadium.fieldWidth * 1.38 &&
    (!best.isDirectShotOpen || hasDeepKeeper)
  ) {
    const wallY = stadium.fieldHeight - ballRadius;
    const bankTargets = [
      { sign: -1, goalY: -safeGoalY * 0.52 },
      { sign: -1, goalY: 0 },
      { sign: -1, goalY: safeGoalY * 0.45 },
      { sign: 1, goalY: safeGoalY * 0.52 },
      { sign: 1, goalY: 0 },
      { sign: 1, goalY: -safeGoalY * 0.45 },
    ];
    for (let b = 0; b < bankTargets.length; b++) {
      const bt = bankTargets[b];
      const mirroredY = bt.sign * (2 * wallY) - bt.goalY;
      const dx = oppGoalX - bx;
      const dy = mirroredY - by;
      const len = Math.hypot(dx, dy) || 1;
      const ux = dx / len;
      const uy = dy / len;
      if (ux * dir < 0.30) continue;

      const strikeX = bx - ux * (bot.radius + ballRadius + 1);
      const strikeY = by - uy * (bot.radius + ballRadius + 1);
      const alignDist = Math.hypot(strikeX - bot.x, strikeY - bot.y);
      if (nearestOppToBall < 62 && alignDist > 42) continue;

      const simEval = evaluatePlannedKickVector(
        ux,
        uy,
        bx,
        by,
        bot.vx,
        bot.vy,
        bot.id,
        dir,
        ballRadius,
        teammates,
        opponents,
        stadium,
        kickPowerMultiplier,
        playerSpeedMultiplier,
        ballBounciness,
        kickHorizon,
        false,
        true,
      );
      // Remember: keepers project linear trajectories and only react AFTER the wall bounce,
      // so bank shots beat keepers even when raw straight-line arrival margin is slightly negative!
      const minBankMargin = teammates.length <= 1 ? 0.2 : -3.2;
      if (
        simEval.scoresOppGoal &&
        simEval.bouncedGoal &&
        !simEval.blockedImmediately &&
        simEval.minOppInterceptMargin >= minBankMargin
      ) {
        const bankScore =
          3.65 +
          Math.min(1.8, (simEval.minOppInterceptMargin + 3.2) / 8) +
          (hasDeepKeeper && !best.isDirectShotOpen ? 1.15 : 0.2) -
          alignDist * 0.0075 -
          (1 - params.bankShotThreshold);
        if (bankScore > best.score) {
          best = {
            aimX: bx + ux * 160,
            aimY: by + uy * 160,
            isPass: false,
            isBank: true,
            isDirectShotOpen: true,
            score: bankScore,
          };
        }
      }
    }
  }

  // 3. Cross-box & wide-switch passes to open teammates (aimed slightly behind X for one-touch finish!)
  if (teammates.length > 1 && !best.isDirectShotOpen) {
    const inCornerOrWide =
      Math.abs(by) > stadium.goalHalfHeight * 0.78 && distToOppGoal < stadium.fieldWidth * 0.9;
    for (let i = 0; i < teammates.length; i++) {
      const m = teammates[i];
      if (m.id === bot.id || m.team === "spectator") continue;
      if (distToOppGoal < stadium.fieldWidth * 0.95 && (oppGoalX - m.x) * dir > stadium.fieldWidth * 1.25) {
        continue;
      }
      const mx = clamp(m.x + m.vx * 6 - dir * 12, -gx + 26, gx - 26);
      const my = clamp(m.y + m.vy * 6, -stadium.fieldHeight + 24, stadium.fieldHeight - 24);
      const forward = (mx - bx) * dir;
      if (forward < -35 && !inCornerOrWide) continue;
      const passDist = Math.hypot(mx - bx, my - by);
      if (passDist < 62 || passDist > stadium.fieldWidth * 1.25) continue;

      const ux = (mx - bx) / passDist;
      const uy = (my - by) / passDist;

      let minOppClear = 999;
      let minOppPassMargin = 999;
      for (let j = 0; j < oppList.length; j++) {
        const o = oppList[j];
        const proj = (o.x - bx) * ux + (o.y - by) * uy;
        if (proj <= -6 || proj >= passDist + 16) continue;
        const tFlight = Math.max(1, proj / kickSpeed);
        const oPredX = o.x + o.vx * Math.min(tFlight, 12);
        const oPredY = o.y + o.vy * Math.min(tFlight, 12);
        const perp = Math.abs((oPredX - bx) * -uy + (oPredY - by) * ux) - (o.radius + ballRadius + 4);
        if (perp < minOppClear) minOppClear = perp;

        const hitX = bx + ux * clamp(proj, 0, passDist);
        const hitY = by + uy * clamp(proj, 0, passDist);
        const oArr = estimatePlayerArrivalTicks(
          o.x,
          o.y,
          o.vx,
          o.vy,
          hitX,
          hitY,
          o.radius + ballRadius + 3.5,
          stadium,
          playerSpeedMultiplier,
        );
        const margin = oArr - tFlight;
        if (margin < minOppPassMargin) minOppPassMargin = margin;
      }
      if (minOppClear < 11 || minOppPassMargin < 1.2) continue;

      let nearestToMate = 999;
      for (let j = 0; j < oppList.length; j++) {
        const d = Math.hypot(oppList[j].x - mx, oppList[j].y - my);
        if (d < nearestToMate) nearestToMate = d;
      }
      if (nearestToMate < 38) continue;

      const mateDistToGoal = Math.hypot(oppGoalX - mx, my);
      const myDistToGoal = Math.hypot(oppGoalX - bx, by);
      const oppositeSideOfKeeper =
        oppKeeper &&
        Math.sign(my - oppKeeper.y) !== Math.sign(by - oppKeeper.y) &&
        Math.abs(my - oppKeeper.y) > 34 &&
        mateDistToGoal < stadium.fieldWidth * 0.78;

      const passScore =
        2.2 +
        clamp((myDistToGoal - mateDistToGoal) / 120, -0.2, 1.5) +
        (oppositeSideOfKeeper ? 1.95 : 0) +
        (inCornerOrWide ? 1.15 : 0) +
        Math.min(0.55, (nearestToMate - 38) / 95) -
        params.passValueThreshold * 0.35;

      if (passScore > best.score) {
        best = {
          aimX: mx,
          aimY: my,
          isPass: true,
          isBank: false,
          isDirectShotOpen: false,
          score: passScore,
        };
      }
    }
  }

  // 4. Corner cutback ONLY when trapped deep in the attacking corner behind the post line
  if (!best.isDirectShotOpen && !best.isPass && !best.isBank) {
    if (distToOppGoal < 95 && Math.abs(by) > stadium.goalHalfHeight + 8) {
      best = {
        aimX: oppGoalX - dir * 68,
        aimY: -Math.sign(by || 1) * stadium.goalHalfHeight * 0.48,
        isPass: false,
        isBank: false,
        isDirectShotOpen: false,
        score: 2.35,
      };
    }
  }

  return best;
}

/**
 * Optimal Goal Protector positioning:
 * - Zero own-goals (strict goal-side recovery if ball gets behind keeper!)
 * - Exact physics shot interception
 * - Aggressive 2v2 offensive overload when safe
 */
function computeGoalProtectorTarget(
  bot: HaxPlayerEntity,
  dir: 1 | -1,
  ball: HaxBallEntity,
  plan: TeamFramePlan,
  teammates: HaxPlayerEntity[],
  opponents: HaxPlayerEntity[],
  stadium: HaxStadium,
  playerSpeedMultiplier: number,
  params: KapstremeParams,
): { tx: number; ty: number; steerMode: "sprint" | "arrive" | "hold"; avoidBall: boolean; emergencyClear: boolean } {
  const gx = getGoalLineX(stadium);
  const ownX = -dir * gx;
  const homeDepth = stadium.behindGoalPlayable ? 50 : params.keeperBaseDepth;
  const maxY = Math.max(4, stadium.goalHalfHeight - bot.radius * 0.62);
  const ballGoalDist = Math.max(0, (ball.x - ownX) * dir);
  const botGoalDist = (bot.x - ownX) * dir;

  // 0. ANTI-OWN-GOAL WIDE RECOVERY: if ball slipped behind keeper near own goal, wrap WIDE around it to center of net!
  if (ballGoalDist < 115 && botGoalDist > ballGoalDist + 6 && plan.threatTick < 0) {
    const wrapSign = ball.y >= 0 ? -1 : 1;
    const safeY = clamp(ball.y + wrapSign * (bot.radius + ball.radius + 18), -maxY, maxY);
    return {
      tx: ownX + dir * Math.min(18, homeDepth),
      ty: safeY,
      steerMode: "sprint",
      avoidBall: true,
      emergencyClear: false,
    };
  }

  // 1. IMMEDIATE SHOT INTERCEPTION along exact physics trajectory (NEVER avoidBall on a live shot!)
  if (plan.threatTick >= 0) {
    const traj = plan.trajectory;
    const reach = bot.radius + ball.radius + 3.0;
    for (let i = 0; i < traj.length; i++) {
      const pt = traj[i];
      if ((pt.x - ownX) * dir < 6) continue;
      const arr = estimatePlayerArrivalTicks(
        bot.x,
        bot.y,
        bot.vx,
        bot.vy,
        pt.x,
        pt.y,
        reach,
        stadium,
        playerSpeedMultiplier,
      );
      if (arr <= pt.tick + 1.5) {
        return {
          tx: pt.x - dir * 5,
          ty: pt.y,
          steerMode: "sprint",
          avoidBall: false,
          emergencyClear: true,
        };
      }
    }
    return {
      tx: ownX + dir * Math.min(homeDepth, Math.max(10, botGoalDist)),
      ty: clamp(plan.threatY, -maxY, maxY),
      steerMode: "sprint",
      avoidBall: false,
      emergencyClear: true,
    };
  }

  // 2. CHALLENGE CLOSE DRIBBLER from goal side (never backpedal!)
  const myInfo = plan.intercepts.get(bot.id);
  const myArr = myInfo ? myInfo.tick : 99;
  const oppArr = plan.bestOppIntercept ? plan.bestOppIntercept.tick : 999;
  const mateOutfieldCloser = teammates.some(
    (m) =>
      m.id !== bot.id &&
      m.team !== "spectator" &&
      (plan.intercepts.get(m.id)?.tick ?? 999) + 3 < myArr,
  );

  const oppCarrier = opponents.find(
    (o) =>
      o.team !== "spectator" &&
      Math.hypot(ball.x - o.x, ball.y - o.y) <= o.radius + ball.radius + 26 &&
      (o.x - ball.x) * dir > -o.radius * 0.6,
  );
  const carrierInDanger =
    Boolean(oppCarrier) &&
    ballGoalDist < stadium.fieldWidth * 0.54 &&
    Math.abs(ball.y) < stadium.goalHalfHeight * 1.9 &&
    (ball.x - bot.x) * dir > 2 &&
    !mateOutfieldCloser;

  if (carrierInDanger) {
    const contactOffset = bot.radius + ball.radius - 2;
    const currentDepth = Math.max(bot.radius, botGoalDist);
    const targetDepth = clamp(
      ballGoalDist - contactOffset,
      bot.radius,
      Math.max(currentDepth, stadium.fieldWidth * 0.46),
    );
    return {
      tx: ownX + dir * Math.max(currentDepth, targetDepth),
      ty: clamp(ball.y + ball.vy * 4, -stadium.goalHalfHeight * 1.35, stadium.goalHalfHeight * 1.35),
      steerMode: "sprint",
      avoidBall: false,
      emergencyClear: true,
    };
  }

  // 3. SWEEPER RUSH on loose ball strictly goal-side when winning race cleanly
  const activeMates = teammates.filter((m) => m.team !== "spectator").length;
  const rushMaxFrac = activeMates === 2 ? Math.max(0.5, params.keeperRushMaxFrac - 0.06) : params.keeperRushMaxFrac;
  const rushMargin = activeMates === 2 ? params.keeperRushMargin + 1.5 : params.keeperRushMargin;
  const inRushZone = ballGoalDist < stadium.fieldWidth * rushMaxFrac;
  const cleanRushWin = myArr + rushMargin < oppArr && !mateOutfieldCloser;
  if (inRushZone && cleanRushWin && myInfo && botGoalDist <= ballGoalDist + 2) {
    const strikeX = myInfo.x - dir * (bot.radius + ball.radius - 1);
    const strikeY = myInfo.y;
    return {
      tx: strikeX,
      ty: strikeY,
      steerMode: "sprint",
      avoidBall: false,
      emergencyClear: true,
    };
  }

  // 4. SAFE 2v2 MIDFIELD SWEEPER: when our attacker has pinned the ball deep in opp third and no cherry-picker lurks,
  // step up to midfield to recycle clearances immediately while keeping goal safe!
  const oppBehindMid = opponents.some(
    (o) => o.team !== "spectator" && (o.x - ownX) * dir < stadium.fieldWidth * 0.88,
  );
  if (
    activeMates === 2 &&
    bot.botRole !== "keeper" &&
    ballGoalDist > stadium.fieldWidth * 1.24 &&
    !oppBehindMid &&
    plan.mode !== "defensive"
  ) {
    const pushFrac = plan.mode === "late_pressure" || plan.mode === "aggressive" ? 0.82 : 0.72;
    const tx = ownX + dir * (stadium.fieldWidth * pushFrac);
    const ty = clamp(ball.y * 0.3, -stadium.goalHalfHeight * 0.8, stadium.goalHalfHeight * 0.8);
    return {
      tx,
      ty,
      steerMode: Math.hypot(tx - bot.x, ty - bot.y) < 34 ? "hold" : "sprint",
      avoidBall: false,
      emergencyClear: false,
    };
  }

  // 5. ANGLE-CUTTING GOAL PROTECTION (disciplined depth — zero own goals, zero lobbed goals!)
  const leadIdx = Math.min(12, plan.trajectory.length - 1);
  const bx = plan.trajectory[leadIdx].x;
  const by = plan.trajectory[leadIdx].y;
  const leadGoalDist = Math.max(homeDepth, (bx - ownX) * dir);

  const advanceScale =
    plan.mode === "defensive"
      ? params.keeperAngleAdvance * 0.7
      : params.keeperAngleAdvance * 0.92;

  const depth = clamp(
    homeDepth + Math.min(stadium.fieldWidth * advanceScale, leadGoalDist * advanceScale),
    homeDepth,
    Math.max(homeDepth, Math.min(stadium.fieldWidth * 0.28, leadGoalDist - bot.radius - ball.radius - 10)),
  );
  const frac = clamp(depth / Math.max(homeDepth, leadGoalDist), 0, 1);
  const tx = ownX + dir * depth;
  const ty = clamp(by * frac * 0.92, -maxY, maxY);

  return {
    tx,
    ty,
    steerMode: Math.hypot(tx - bot.x, ty - bot.y) < 32 ? "hold" : "sprint",
    avoidBall: (bot.x - ball.x) * dir > 4 && Math.hypot(ball.x - bot.x, ball.y - bot.y) < 56,
    emergencyClear: false,
  };
}

/**
 * Positioning for Defender, Interceptor, Support Attacker, and Playmaker roles.
 * Includes dynamic attacking push-up in 4v4/5v5 to overwhelm structured keepers!
 */
function computeSupportRoleTarget(
  role: DynamicRole,
  bot: HaxPlayerEntity,
  dir: 1 | -1,
  ball: HaxBallEntity,
  plan: TeamFramePlan,
  teammates: HaxPlayerEntity[],
  opponents: HaxPlayerEntity[],
  stadium: HaxStadium,
  params: KapstremeParams,
): { tx: number; ty: number; steerMode: "sprint" | "arrive" | "hold"; avoidBall: boolean } {
  const gx = getGoalLineX(stadium);
  const ownX = -dir * gx;
  const oppX = dir * gx;
  const leadPt = plan.bestMateIntercept ?? plan.trajectory[Math.min(12, plan.trajectory.length - 1)];
  const bx = leadPt.x;
  const by = leadPt.y;
  const ballGoalDist = Math.max(0, (bx - ownX) * dir);

  const inOwnHalf = (ball.x - ownX) * dir < stadium.fieldWidth * 0.92;
  const wrongSideClose =
    inOwnHalf && (bot.x - ball.x) * dir > 3 && Math.hypot(ball.x - bot.x, ball.y - bot.y) < 54;

  // Defender emergency shot block
  if (plan.threatTick >= 0 && role === "defender") {
    const info = plan.intercepts.get(bot.id);
    if (info && info.tick <= plan.threatTick && (info.x - ownX) * dir > 24 && (bot.x - info.x) * dir <= 2) {
      return { tx: info.x - dir * 5, ty: info.y, steerMode: "sprint", avoidBall: false };
    }
  }

  if (role === "defender") {
    // Dynamic 4v4/5v5 push-up: when ball is in opponent's half and no opponent is cherry-picking, step up as top-of-box rebound shooter!
    if (ballGoalDist > stadium.fieldWidth * 1.04 && plan.mode !== "defensive") {
      const oppAttackersHigh = opponents.some(
        (o) => o.team !== "spectator" && (o.x - ownX) * dir < stadium.fieldWidth * 0.78,
      );
      if (!oppAttackersHigh) {
        const pushDepth = ballGoalDist > stadium.fieldWidth * 1.38 ? 1.34 : 1.18;
        const tx = ownX + dir * stadium.fieldWidth * pushDepth;
        const ty = clamp(-by * 0.3, -stadium.goalHalfHeight * 0.8, stadium.goalHalfHeight * 0.8);
        return {
          tx,
          ty,
          steerMode: Math.hypot(tx - bot.x, ty - bot.y) < 36 ? "hold" : "sprint",
          avoidBall: wrongSideClose,
        };
      }
    }

    const ratio =
      plan.mode === "defensive"
        ? params.defenderLineRatio * 0.78
        : plan.mode === "late_pressure" || plan.mode === "aggressive"
          ? params.defenderLineRatio * 1.22
          : params.defenderLineRatio;

    let depth = clamp(
      ballGoalDist * ratio,
      stadium.fieldWidth * 0.25,
      stadium.fieldWidth * (plan.mode === "defensive" ? 0.8 : 1.12),
    );
    let ty = by * 0.45;

    let mostDangerousOpp: HaxPlayerEntity | null = null;
    let bestThreat = -Infinity;
    for (let i = 0; i < opponents.length; i++) {
      const o = opponents[i];
      if (o.team === "spectator") continue;
      const oDistOwn = (o.x - ownX) * dir;
      if (oDistOwn < stadium.fieldWidth * 1.15) {
        const threat = stadium.fieldWidth - oDistOwn - Math.abs(o.y) * 0.35;
        if (threat > bestThreat) {
          bestThreat = threat;
          mostDangerousOpp = o;
        }
      }
    }
    if (mostDangerousOpp && plan.ballPossessionTeam !== plan.team) {
      const markX = (mostDangerousOpp.x + ownX + dir * 45) * 0.5;
      const markDepth = clamp(
        (markX - ownX) * dir,
        stadium.fieldWidth * 0.22,
        stadium.fieldWidth * 0.92,
      );
      depth = depth * 0.6 + markDepth * 0.4;
      ty = ty * 0.55 + mostDangerousOpp.y * 0.45;
    }

    const tx = ownX + dir * depth;
    return {
      tx,
      ty: clamp(ty, -stadium.fieldHeight * 0.65, stadium.fieldHeight * 0.65),
      steerMode: Math.hypot(tx - bot.x, ty - bot.y) < 35 ? "hold" : "sprint",
      avoidBall: wrongSideClose,
    };
  }

  if (role === "interceptor") {
    const oppLead = plan.bestOppIntercept;
    const ox = oppLead ? oppLead.x : bx;
    const oy = oppLead ? oppLead.y : by;
    const shadeDir = plan.ballPossessionTeam === plan.team ? 1 : -1;
    const tx = clamp(ox + dir * (shadeDir * params.interceptorOffset), -gx * 0.78, gx * 0.78);
    const ty = clamp(
      oy * 0.25 + (oy >= 0 ? -1 : 1) * stadium.fieldHeight * 0.3,
      -stadium.fieldHeight * 0.7,
      stadium.fieldHeight * 0.7,
    );
    return {
      tx,
      ty,
      steerMode: Math.hypot(tx - bot.x, ty - bot.y) < 35 ? "hold" : "sprint",
      avoidBall: wrongSideClose,
    };
  }

  // support_attacker & playmaker form a lethal 2-man receiving triangle!
  if (plan.ballPossessionTeam !== plan.team && ballGoalDist < stadium.fieldWidth * 0.52) {
    const tx = ownX + dir * clamp(ballGoalDist + 70, stadium.fieldWidth * 0.45, stadium.fieldWidth * 1.05);
    const ty = (role === "playmaker" ? 1 : -1) * (by >= 0 ? 1 : -1) * stadium.fieldHeight * 0.38;
    return { tx, ty, steerMode: "sprint", avoidBall: wrongSideClose };
  }

  const flankSign = by >= 0 ? -1 : 1;
  const distToOppGoal = (oppX - bx) * dir;
  let tx: number;
  let ty: number;

  if (role === "playmaker") {
    // Top-of-the-box rebound & cutback specialist (sits behind box to smash keeper saves & cutbacks!)
    const distFromOpp = clamp(stadium.fieldWidth * 0.34, 155, 225);
    tx =
      dir === 1
        ? clamp(bx - 18, ownX + stadium.fieldWidth * 0.62, oppX - distFromOpp)
        : clamp(bx + 18, oppX + distFromOpp, ownX - stadium.fieldWidth * 0.62);
    ty = -flankSign * stadium.goalHalfHeight * 0.38;
  } else {
    // support_attacker: ruthless far-post ONE-TOUCH strike runner (always behind goal line so kx*dir > 0!)
    if (distToOppGoal < 235) {
      const strikeBackOff = clamp(distToOppGoal * 0.62 + 32, 84, 165);
      tx = oppX - dir * strikeBackOff;
      ty = flankSign * stadium.goalHalfHeight * 0.64;
    } else {
      const rawTx = bx + dir * Math.min(78, params.supportLeadX);
      const maxForwardX = oppX - dir * 110;
      tx =
        dir === 1
          ? clamp(rawTx, ownX + stadium.fieldWidth * 0.58, maxForwardX)
          : clamp(rawTx, maxForwardX, ownX - stadium.fieldWidth * 0.58);
      ty = flankSign * stadium.fieldHeight * Math.min(0.46, params.supportSpreadY);
    }
  }

  // Stay strictly clear of primary attacker's direct shooting lane to opponent goal!
  const primary = plan.primaryAttackerId
    ? teammates.find((m) => m.id === plan.primaryAttackerId)
    : null;
  if (primary) {
    const sx = oppX - bx;
    const sy = 0 - by;
    const sLen = Math.hypot(sx, sy) || 1;
    const perpToLane = Math.abs((tx - bx) * (-sy / sLen) + (ty - by) * (sx / sLen));
    if (perpToLane < bot.radius + ball.radius + 22 && (tx - bx) * dir > -10) {
      ty = clamp(ty + flankSign * 40, -stadium.fieldHeight * 0.8, stadium.fieldHeight * 0.8);
    }
  }

  return {
    tx,
    ty: clamp(ty, -stadium.fieldHeight * 0.8, stadium.fieldHeight * 0.8),
    steerMode: Math.hypot(tx - bot.x, ty - bot.y) < 30 ? "hold" : "sprint",
    avoidBall: wrongSideClose,
  };
}

/**
 * Kickoff intelligence (7-angle exact physics scan + center-circle defense).
 */
function computeKickoffInput(
  bot: HaxPlayerEntity,
  role: DynamicRole,
  dir: 1 | -1,
  kickoffBlocked: boolean,
  ball: HaxBallEntity,
  teammates: HaxPlayerEntity[],
  opponents: HaxPlayerEntity[],
  stadium: HaxStadium,
  kickPowerMultiplier: number,
  playerSpeedMultiplier: number,
  ballBounciness: number,
  context: HaxBotMatchContext | undefined,
  params: KapstremeParams,
): HaxInputState {
  const gx = getGoalLineX(stadium);
  const ownX = -dir * gx;
  const kickHorizon = getKickHorizon(stadium);

  if (kickoffBlocked) {
    let tx: number;
    let ty: number;
    if (role === "goal_protector") {
      tx = ownX + dir * (stadium.behindGoalPlayable ? 48 : Math.min(20, params.keeperBaseDepth));
      ty = 0;
    } else if (role === "primary_attacker") {
      const oppKicker = opponents
        .filter((o) => o.team !== "spectator")
        .sort((a, b) => Math.hypot(a.x, a.y) - Math.hypot(b.x, b.y))[0];
      const mirrorY = oppKicker ? clamp(-oppKicker.y * 0.95, -40, 40) : 0;
      const circleR = stadium.centerCircleRadius + bot.radius + 1.5;
      const angle = Math.atan2(mirrorY, -dir * circleR);
      tx = Math.cos(angle) * circleR;
      ty = Math.sin(angle) * circleR;
      if (dir === 1 && tx > -bot.radius - 2) tx = -bot.radius - 2;
      if (dir === -1 && tx < bot.radius + 2) tx = bot.radius + 2;
    } else if (role === "defender") {
      tx = ownX * 0.52;
      ty = 0;
    } else if (role === "support_attacker") {
      tx = -dir * (stadium.centerCircleRadius + 30);
      ty = -stadium.fieldHeight * 0.42;
    } else {
      tx = -dir * (stadium.centerCircleRadius + 30);
      ty = stadium.fieldHeight * 0.42;
    }
    return computeOptimalSteering(bot, tx, ty, stadium, playerSpeedMultiplier, params, {
      mode: "hold",
      teammates,
    });
  }

  if (role !== "primary_attacker") {
    let tx: number;
    let ty: number;
    if (role === "goal_protector") {
      tx = ownX + dir * (stadium.behindGoalPlayable ? 48 : Math.min(20, params.keeperBaseDepth));
      ty = 0;
    } else if (role === "defender") {
      tx = ownX * 0.52;
      ty = 0;
    } else if (role === "support_attacker") {
      tx = -dir * 28;
      ty = -stadium.fieldHeight * 0.48;
    } else {
      tx = -dir * 28;
      ty = stadium.fieldHeight * 0.48;
    }
    return computeOptimalSteering(bot, tx, ty, stadium, playerSpeedMultiplier, params, {
      mode: "hold",
      teammates,
    });
  }

  const strikeR = bot.radius + ball.radius + 1.5;
  const paritySign = ((context?.scoreRed ?? 0) + (context?.scoreBlue ?? 0)) % 2 === 0 ? 1 : -1;
  const angleCandidates = [
    0,
    0.22 * paritySign,
    -0.22 * paritySign,
    0.44 * paritySign,
    -0.44 * paritySign,
    0.68 * paritySign,
    -0.68 * paritySign,
  ];

  let bestAngle = 0.25 * paritySign;
  let bestScore = -1e9;
  for (let i = 0; i < angleCandidates.length; i++) {
    const ang = angleCandidates[i];
    const ux = dir * Math.cos(ang);
    const uy = Math.sin(ang);
    const ev = evaluatePlannedKickVector(
      ux,
      uy,
      ball.x,
      ball.y,
      bot.vx,
      bot.vy,
      bot.id,
      dir,
      ball.radius,
      teammates,
      opponents,
      stadium,
      kickPowerMultiplier,
      playerSpeedMultiplier,
      ballBounciness,
      kickHorizon,
    );
    if (ev.scoresOwnGoal) continue;
    let sc = ev.safetyScore;
    if (ev.scoresOppGoal) sc += 12 + clamp(ev.minOppInterceptMargin, -6, 15) * 0.5;
    else if (ev.passTargetId && !ev.blockedImmediately) sc += 3.8 + ev.passScore;
    else if (!ev.blockedImmediately) sc += clamp(ev.progressX / 140, 0, 2.2);
    const sx = ball.x - ux * strikeR;
    const sy = ball.y - uy * strikeR;
    sc -= Math.hypot(sx - bot.x, sy - bot.y) * 0.008;
    if (sc > bestScore) {
      bestScore = sc;
      bestAngle = ang;
    }
  }

  const ux = dir * Math.cos(bestAngle);
  const uy = Math.sin(bestAngle);
  const tx = ball.x - ux * (bot.radius + ball.radius - 3);
  const ty = ball.y - uy * (bot.radius + ball.radius + params.kickoffAngleOffset * 0.12);

  const move = computeOptimalSteering(bot, tx, ty, stadium, playerSpeedMultiplier, params, {
    mode: "sprint",
  });

  const dist = Math.hypot(ball.x - bot.x, ball.y - bot.y);
  const kickReach = bot.radius + ball.radius + 4.5;
  if (dist <= kickReach && !bot.kickConsumed && dist > 0.001) {
    const evalKick = evaluateCurrentKick(
      bot,
      ball,
      teammates,
      opponents,
      stadium,
      kickPowerMultiplier,
      playerSpeedMultiplier,
      ballBounciness,
      kickHorizon,
    );
    if (
      !evalKick.scoresOwnGoal &&
      (evalKick.scoresOppGoal || (!evalKick.blockedImmediately && evalKick.progressX > 65))
    ) {
      move.kick = true;
    }
  }
  return move;
}

/**
 * Main Kapstreme AI decision entry point.
 */
export function computeKapstremeInput(
  bot: HaxPlayerEntity,
  teammates: HaxPlayerEntity[],
  ball: HaxBallEntity,
  stadium: HaxStadium,
  tick: number,
  kickoffBlocked: boolean,
  opponents: HaxPlayerEntity[] = [],
  kickPowerMultiplier = 1,
  context?: HaxBotMatchContext,
  overrideParams?: KapstremeParams,
): HaxInputState {
  const neutral: HaxInputState = { up: false, down: false, left: false, right: false, kick: false };

  if (
    !bot ||
    !ball ||
    !stadium ||
    (bot.team !== "red" && bot.team !== "blue") ||
    !Number.isFinite(bot.x) ||
    !Number.isFinite(bot.y) ||
    !isFiniteBall(ball)
  ) {
    return neutral;
  }

  const params = overrideParams ?? activeParams;
  const team = bot.team;
  const dir: 1 | -1 = team === "red" ? 1 : -1;
  const speedMult = clamp(context?.playerSpeedMultiplier ?? 1.0, 0.5, 2.0);
  const ballBounce = clamp(context?.ballBounciness ?? 0.5, 0.2, 0.98);
  const kickMult = clamp(kickPowerMultiplier || 1.0, 0.4, 2.0);
  const kickHorizon = getKickHorizon(stadium);

  const plan = getOrBuildTeamFramePlan(
    team,
    teammates,
    opponents,
    ball,
    stadium,
    tick,
    context,
    params,
  );
  const role: DynamicRole = plan.roles.get(bot.id) ?? "primary_attacker";

  const isKickoff = kickoffBlocked || context?.phase === "kickoff";
  if (isKickoff) {
    return computeKickoffInput(
      bot,
      role,
      dir,
      kickoffBlocked,
      ball,
      teammates,
      opponents,
      stadium,
      kickMult,
      speedMult,
      ballBounce,
      context,
      params,
    );
  }

  const gx = getGoalLineX(stadium);
  const ownX = -dir * gx;
  const oppX = dir * gx;
  const distToBall = Math.hypot(ball.x - bot.x, ball.y - bot.y);
  const kickReach = bot.radius + ball.radius + 4.5;
  const activeTeamSize = teammates.filter((m) => m.team !== "spectator").length;

  let nearestOppToBall = Infinity;
  let nearestOppToBot = Infinity;
  let nearestOppEntity: HaxPlayerEntity | null = null;
  for (let i = 0; i < opponents.length; i++) {
    const o = opponents[i];
    if (o.team === "spectator") continue;
    const db = Math.hypot(ball.x - o.x, ball.y - o.y);
    if (db < nearestOppToBall) {
      nearestOppToBall = db;
      nearestOppEntity = o;
    }
    const dp = Math.hypot(bot.x - o.x, bot.y - o.y);
    if (dp < nearestOppToBot) nearestOppToBot = dp;
  }

  let tx = ball.x;
  let ty = ball.y;
  let steerMode: "sprint" | "arrive" | "hold" = "sprint";
  let avoidBall = false;
  let emergencyClear = false;
  let currentAim: AimChoice | null = null;

  if (role === "goal_protector") {
    const gp = computeGoalProtectorTarget(
      bot,
      dir,
      ball,
      plan,
      teammates,
      opponents,
      stadium,
      speedMult,
      params,
    );
    tx = gp.tx;
    ty = gp.ty;
    steerMode = gp.steerMode;
    avoidBall = gp.avoidBall;
    emergencyClear = gp.emergencyClear;
  } else if (role !== "primary_attacker") {
    const sup = computeSupportRoleTarget(
      role,
      bot,
      dir,
      ball,
      plan,
      teammates,
      opponents,
      stadium,
      params,
    );
    tx = sup.tx;
    ty = sup.ty;
    steerMode = sup.steerMode;
    avoidBall = sup.avoidBall;
  } else {
    // PRIMARY ATTACKER & 1v1 DUELIST
    const myInfo = plan.intercepts.get(bot.id);
    const myArr = myInfo ? myInfo.tick : 50;
    const oppArr = plan.bestOppIntercept ? plan.bestOppIntercept.tick : 999;
    const ballGoalDist = Math.max(0, (ball.x - ownX) * dir);
    const hasGoalProtectorBehind =
      plan.goalProtectorId !== null && plan.goalProtectorId !== bot.id;

    // 1. CRITICAL GOAL-LINE SAVE when no keeper is behind us
    if (!hasGoalProtectorBehind && plan.threatTick >= 0) {
      const traj = plan.trajectory;
      let foundSave = false;
      for (let i = 0; i < traj.length; i++) {
        const pt = traj[i];
        if ((pt.x - ownX) * dir < 6) continue;
        const arr = estimatePlayerArrivalTicks(
          bot.x,
          bot.y,
          bot.vx,
          bot.vy,
          pt.x,
          pt.y,
          bot.radius + ball.radius + 3,
          stadium,
          speedMult,
        );
        if (arr <= pt.tick + 1.5) {
          tx = pt.x - dir * 6;
          ty = pt.y;
          steerMode = "sprint";
          avoidBall = false;
          foundSave = true;
          emergencyClear = true;
          break;
        }
      }
      if (!foundSave) {
        tx = ownX + dir * 18;
        ty = clamp(plan.threatY, -stadium.goalHalfHeight + 10, stadium.goalHalfHeight - 10);
        steerMode = "sprint";
        emergencyClear = true;
      }
    } else if (
      activeTeamSize === 1 &&
      oppArr + Math.max(5.5, params.duelShadowLagMargin) < myArr &&
      nearestOppToBall < 75 &&
      nearestOppEntity !== null &&
      (nearestOppEntity.x - ball.x) * dir > -4 &&
      (bot.x - ball.x) * dir <= 10
    ) {
      const sx = plan.bestOppIntercept ? plan.bestOppIntercept.x : ball.x;
      const sy = plan.bestOppIntercept ? plan.bestOppIntercept.y : ball.y;
      const toOwnX = ownX - sx;
      const toOwnY = 0 - sy;
      const dOwn = Math.hypot(toOwnX, toOwnY) || 1;
      const shadowDist =
        ballGoalDist < stadium.fieldWidth * 0.65
          ? clamp(dOwn * 0.22, 24, Math.min(36, params.duelShadowDepth))
          : clamp(dOwn * 0.28, 30, params.duelShadowDepth);
      tx = sx + (toOwnX / dOwn) * shadowDist;
      ty = sy + (toOwnY / dOwn) * shadowDist;
      steerMode = Math.hypot(tx - bot.x, ty - bot.y) > 32 ? "sprint" : "arrive";
      emergencyClear = ballGoalDist < stadium.fieldWidth * 0.55;
    } else {
      // 2. RELENTLESS INTERCEPTION, ALIGNMENT, DRIBBLE-CARRY & FINISHING
      const useLead = distToBall > kickReach + 4 && myInfo && myInfo.tick > 0;
      const ix = useLead ? myInfo.x : ball.x;
      const iy = useLead ? myInfo.y : ball.y;

      const aim = selectBestAimTarget(
        bot,
        ix,
        iy,
        dir,
        teammates,
        opponents,
        stadium,
        ball.radius,
        kickMult,
        speedMult,
        ballBounce,
        nearestOppToBall,
        params,
      );
      currentAim = aim;

      const adx = aim.aimX - ix;
      const ady = aim.aimY - iy;
      const aLen = Math.hypot(adx, ady) || 1;
      const ux = adx / aLen;
      const uy = ady / aLen;

      let strikeUx = ux;
      let strikeUy = uy;
      if (distToBall < 72) {
        const kickSpeed = stadium.kickStrength * kickMult;
        const compX = ux * kickSpeed - bot.vx * 0.15;
        const compY = uy * kickSpeed - bot.vy * 0.15;
        const cLen = Math.hypot(compX, compY) || 1;
        strikeUx = compX / cLen;
        strikeUy = compY / cLen;
      }

      const alignmentDot =
        distToBall > 0.01
          ? ((ball.x - bot.x) / distToBall) * strikeUx + ((ball.y - bot.y) / distToBall) * strikeUy
          : 1;

      const contested5050 = Math.abs(myArr - oppArr) <= 8 && nearestOppToBall < 110;
      let offset: number;
      if (contested5050 && (bot.x - ball.x) * dir <= 4) {
        offset = bot.radius + ball.radius - 5;
      } else if (distToBall > 80) {
        offset = bot.radius + ball.radius + Math.min(18, params.approachOffsetFar);
      } else if (alignmentDot > 0.76) {
        offset = bot.radius + ball.radius - 5;
      } else {
        offset = bot.radius + ball.radius + params.approachOffsetNear;
      }

      const desiredX = ix - strikeUx * offset;
      const desiredY = iy - strikeUy * offset;

      const wrapped = computeWrapAroundTarget(
        bot,
        ball.x,
        ball.y,
        desiredX,
        desiredY,
        ball.radius,
        stadium,
        dir,
        params.wrapMargin,
      );

      tx = wrapped.tx;
      ty = wrapped.ty;
      avoidBall = wrapped.avoidBall;
      steerMode =
        !avoidBall && distToBall < 34 && alignmentDot < 0.65 && nearestOppToBall > 85
          ? "arrive"
          : "sprint";
    }
  }

  const move = computeOptimalSteering(bot, tx, ty, stadium, speedMult, params, {
    mode: steerMode,
    avoidBall,
    avoidBallX: ball.x,
    avoidBallY: ball.y,
    avoidBallRadius:
      role === "goal_protector" || role === "defender"
        ? bot.radius + ball.radius + 9
        : bot.radius + ball.radius + 4,
    teammates: role === "primary_attacker" ? undefined : teammates,
  });

  // 3. HIGH-TEMPO EXACT PHYSICS KICK EXECUTION (1v1 surgical precision + 2v2-5v5 relentless box siege!)
  if (distToBall > 0.001 && distToBall <= kickReach && !bot.kickConsumed) {
    const evalKick = evaluateCurrentKick(
      bot,
      ball,
      teammates,
      opponents,
      stadium,
      kickMult,
      speedMult,
      ballBounce,
      kickHorizon,
    );

    if (!evalKick.scoresOwnGoal) {
      const kx = (ball.x - bot.x) / distToBall;
      const ballGoalDist = Math.max(0, (ball.x - ownX) * dir);
      const inDangerZone = ballGoalDist < stadium.fieldWidth * params.clearDangerZoneFrac;
      const effectivePressureRadius =
        activeTeamSize > 1 ? params.pressureRadius + 8 : params.pressureRadius;
      const effectiveShotMargin =
        activeTeamSize > 1 ? params.shotOpenMargin - 0.6 : params.shotOpenMargin;
      const underPressure =
        nearestOppToBall < effectivePressureRadius || nearestOppToBot < effectivePressureRadius;
      const immediateChallenge = nearestOppToBall < bot.radius + ball.radius + 16;
      const distToOppGoal = (oppX - ball.x) * dir;
      const clearsForward = kx * dir > 0.14 && evalKick.progressX > 32;
      const ballSpeed = Math.hypot(ball.vx, ball.vy);

      let shouldKick = false;

      // A. Direct Goal or Wall-Bank Goal
      if (evalKick.scoresOppGoal && !evalKick.blockedImmediately) {
        if (evalKick.minOppInterceptMargin >= effectiveShotMargin) {
          shouldKick = true;
        } else if (evalKick.bouncedGoal && evalKick.minOppInterceptMargin >= (activeTeamSize === 1 ? -1.0 : -4.8)) {
          shouldKick = true;
        } else if (
          activeTeamSize === 1
            ? evalKick.goalTick <= 22 && evalKick.minOppInterceptMargin >= -4.5
            : evalKick.goalTick <= 30 && evalKick.minOppInterceptMargin >= -6.5
        ) {
          shouldKick = true;
        } else if (activeTeamSize > 1 && distToOppGoal < stadium.fieldWidth * 0.96) {
          shouldKick = true;
        } else if (immediateChallenge && evalKick.minOppInterceptMargin >= -6.0) {
          shouldKick = true;
        }
      }

      // B. Emergency Save / Own-Half Clearance
      if (!shouldKick && (emergencyClear || plan.threatTick >= 0 || inDangerZone)) {
        if (plan.threatTick >= 0 && kx * dir > 0.05 && evalKick.safetyScore > -1.0) {
          shouldKick = true;
        } else if (
          (role === "goal_protector" || role === "defender") &&
          clearsForward &&
          (!evalKick.blockedImmediately || immediateChallenge)
        ) {
          shouldKick = true;
        } else if (inDangerZone && underPressure && clearsForward && evalKick.safetyScore > -0.3) {
          shouldKick = true;
        }
      }

      // C. Verified Unintercepted Pass
      if (
        !shouldKick &&
        activeTeamSize > 1 &&
        evalKick.passTargetId !== null &&
        !evalKick.blockedImmediately &&
        evalKick.passScore >= params.passValueThreshold
      ) {
        const passEncouraged =
          underPressure ||
          Boolean(currentAim?.isPass) ||
          Math.abs(ball.y) > stadium.goalHalfHeight * 0.78 ||
          distToOppGoal > stadium.fieldWidth * 0.4;
        if (passEncouraged) {
          shouldKick = true;
        }
      }

      // D. 50/50 Tackle Win & Wall-Pin Deadlock Breaker
      if (!shouldKick && immediateChallenge && kx * dir > 0.14 && evalKick.safetyScore > -0.35) {
        if (
          !evalKick.blockedImmediately ||
          (nearestOppEntity && (nearestOppEntity.x - ball.x) * dir < 12)
        ) {
          shouldKick = true;
        }
      }
      // Break stationary wall/corner pin deadlocks in team games cleanly
      if (
        !shouldKick &&
        activeTeamSize > 1 &&
        ballSpeed < 0.35 &&
        nearestOppToBall < bot.radius + ball.radius + 14 &&
        kx * dir > -0.15 &&
        evalKick.safetyScore > -0.5
      ) {
        shouldKick = true;
      }

      // E. Team-Play Power Box-Entry & Corner Cross (surgical in 2v2, relentless bombardment in 3v3-5v5!)
      if (!shouldKick && activeTeamSize > 1 && !evalKick.blockedImmediately && !inDangerZone) {
        const allowClosePowerDrive = activeTeamSize >= 3 || distToOppGoal > 210 || underPressure;
        const powerDriveToBox =
          allowClosePowerDrive &&
          kx * dir > 0.42 &&
          evalKick.progressX > 95 &&
          Math.abs(evalKick.finalY) < stadium.goalHalfHeight * 1.18 &&
          (distToOppGoal < stadium.fieldWidth * 0.96 || underPressure);
        const cornerCross =
          distToOppGoal < 145 &&
          Math.abs(ball.y) > stadium.goalHalfHeight * 0.95 &&
          Math.abs(evalKick.finalY) < stadium.goalHalfHeight * 0.9 &&
          (oppX - evalKick.finalX) * dir < 160;
        if (powerDriveToBox || cornerCross) {
          shouldKick = true;
        }
      }

      if (shouldKick) {
        move.kick = true;
      }
    }
  }

  return move;
}
