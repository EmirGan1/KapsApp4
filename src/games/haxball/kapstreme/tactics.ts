import { getGoalLineX } from "../stadiums";
import type { HaxBallEntity, HaxBotMatchContext, HaxPlayerEntity, HaxStadium } from "../types";
import { findPlayerIntercept, predictBallTrajectory } from "./prediction";
import type {
  DynamicRole,
  KapstremeParams,
  PlayerInterceptInfo,
  TacticalMode,
  TeamFramePlan,
} from "./types";

interface TeamMemory {
  lastTick: number;
  mode: TacticalMode;
  modeHoldUntilTick: number;
  lastRoles: Map<string, DynamicRole>;
}

const MAX_CACHE_ENTRIES = 32;
const planCache = new Map<string, TeamFramePlan>();
const teamMemoryMap = new Map<string, TeamMemory>();

/** Clears internal frame & tactical hysteresis caches (useful for isolated tests/benchmarks). */
export function resetKapstremeCache(): void {
  planCache.clear();
  teamMemoryMap.clear();
}

function buildRosterKey(teammates: HaxPlayerEntity[], opponents: HaxPlayerEntity[]): string {
  let key = "";
  for (let i = 0; i < teammates.length; i++) {
    const p = teammates[i];
    if (p.team !== "spectator") key += p.id + (p.botRole?.[0] || "g") + ",";
  }
  key += "|";
  for (let i = 0; i < opponents.length; i++) {
    const p = opponents[i];
    if (p.team !== "spectator") key += p.id + ",";
  }
  return key;
}

function selectTacticalMode(
  team: "red" | "blue",
  dir: 1 | -1,
  ball: HaxBallEntity,
  teammates: HaxPlayerEntity[],
  opponents: HaxPlayerEntity[],
  stadium: HaxStadium,
  tick: number,
  possession: "red" | "blue" | "contested",
  context: HaxBotMatchContext | undefined,
  params: KapstremeParams,
  mem: TeamMemory,
): TacticalMode {
  const myScore = context ? (team === "red" ? context.scoreRed : context.scoreBlue) : 0;
  const oppScore = context ? (team === "red" ? context.scoreBlue : context.scoreRed) : 0;
  const scoreDiff = myScore - oppScore;
  const timeLeft =
    context && context.timeLimit > 0 ? Math.max(0, context.timeLimit - context.elapsedSec) : Infinity;
  const overtime = Boolean(context?.overtime);

  const gx = getGoalLineX(stadium);
  const oppGoalX = dir * gx;
  const ownGoalX = -oppGoalX;
  const ballProgress = (ball.x - ownGoalX) * dir / Math.max(1, 2 * gx); // 0 = own goal, 1 = opp goal

  // Check opponent defensive structure (how many opponents are actually guarding their goal)
  let oppDeepCount = 0;
  let oppForwardCount = 0;
  for (let i = 0; i < opponents.length; i++) {
    const o = opponents[i];
    if (o.team === "spectator") continue;
    const distFromOppGoal = (oppGoalX - o.x) * dir;
    if (distFromOppGoal < stadium.fieldWidth * 0.45) oppDeepCount++;
    if (distFromOppGoal > stadium.fieldWidth * 1.05) oppForwardCount++;
  }

  let desired: TacticalMode = "balanced";
  let urgent = false;

  if (overtime) {
    // Golden goal: tight discipline, zero reckless overcommit, ruthless counter
    desired = possession === team && oppDeepCount === 0 ? "counterattack" : "balanced";
    urgent = true;
  } else if (scoreDiff < 0 && (timeLeft <= params.lateGameSec || scoreDiff <= -2)) {
    desired = "late_pressure";
    urgent = true;
  } else if (scoreDiff >= params.leadDefenseMargin || (scoreDiff > 0 && timeLeft <= params.lateGameSec)) {
    desired = "defensive";
    urgent = scoreDiff > 0 && timeLeft <= 15;
  } else if (
    possession === team &&
    ballProgress < 0.62 &&
    oppForwardCount >= Math.max(1, Math.ceil(opponents.length * 0.55)) &&
    oppDeepCount === 0
  ) {
    desired = "counterattack";
  } else if (teammates.length >= 2 && oppDeepCount >= Math.max(2, Math.ceil(opponents.length * 0.6))) {
    desired = "possession";
  } else if (oppDeepCount === 0 && opponents.length >= 1) {
    // Opponent left their goal unguarded -> punish decisively!
    desired = "aggressive";
  }

  // Hysteresis to prevent mode flickering
  if (desired === mem.mode) {
    return mem.mode;
  }
  if (urgent || tick >= mem.modeHoldUntilTick) {
    mem.mode = desired;
    mem.modeHoldUntilTick = tick + 90; // hold at least 1.5s unless urgent
  }
  return mem.mode;
}

function getRoleTemplate(teamSize: number): DynamicRole[] {
  if (teamSize <= 1) return ["primary_attacker"];
  if (teamSize === 2) return ["primary_attacker", "goal_protector"];
  if (teamSize === 3) return ["goal_protector", "primary_attacker", "support_attacker"];
  if (teamSize === 4) return ["goal_protector", "defender", "primary_attacker", "support_attacker"];
  const slots: DynamicRole[] = [
    "goal_protector",
    "defender",
    "primary_attacker",
    "support_attacker",
    "playmaker",
  ];
  while (slots.length < teamSize) {
    slots.push("interceptor");
  }
  return slots;
}

function assignDynamicRoles(
  teammates: HaxPlayerEntity[],
  dir: 1 | -1,
  ballX: number,
  ballY: number,
  ballSpeed: number,
  stadium: HaxStadium,
  intercepts: Map<string, PlayerInterceptInfo>,
  prevRoles: Map<string, DynamicRole>,
  params: KapstremeParams,
): Map<string, DynamicRole> {
  const active = teammates
    .filter((p) => p.team !== "spectator")
    .sort((a, b) => a.id.localeCompare(b.id));
  const n = active.length;
  const result = new Map<string, DynamicRole>();
  if (n === 0) return result;
  if (n === 1) {
    result.set(active[0].id, active[0].botRole === "keeper" ? "goal_protector" : "primary_attacker");
    return result;
  }

  const slots = getRoleTemplate(n);
  const gx = getGoalLineX(stadium);
  const ownX = -dir * gx;
  const oppX = dir * gx;

  // Ideal anchor coordinates for each role slot
  const anchorForRole = (role: DynamicRole): { x: number; y: number } => {
    const ballGoalDist = Math.max(0, (ballX - ownX) * dir);
    switch (role) {
      case "goal_protector":
        return { x: ownX + dir * params.keeperBaseDepth, y: Math.max(-stadium.goalHalfHeight * 0.6, Math.min(stadium.goalHalfHeight * 0.6, ballY * 0.35)) };
      case "defender":
        return {
          x: ownX + dir * Math.max(stadium.fieldWidth * 0.24, ballGoalDist * params.defenderLineRatio),
          y: ballY * 0.45,
        };
      case "interceptor":
        return {
          x: ownX + dir * Math.min(stadium.fieldWidth * 1.2, ballGoalDist * 0.72 + params.interceptorOffset * 0.4),
          y: -ballY * 0.35,
        };
      case "support_attacker":
        return {
          x: Math.max(-gx * 0.85, Math.min(gx * 0.85, ballX + dir * params.supportLeadX)),
          y: (ballY >= 0 ? -1 : 1) * stadium.fieldHeight * params.supportSpreadY,
        };
      case "playmaker":
        return {
          x: Math.max(-gx * 0.8, Math.min(gx * 0.8, ballX - dir * 45)),
          y: (ballY >= 0 ? -1 : 1) * stadium.fieldHeight * 0.28,
        };
      case "primary_attacker":
      default:
        return { x: ballX, y: ballY };
    }
  };

  // When ball is travelling fast (e.g. a pass/rebound), reduce primary_attacker stickiness so the receiver takes over instantly!
  const fastBall = ballSpeed > 2.1;

  // Build N x N cost matrix
  const costs: number[][] = new Array(n);
  for (let i = 0; i < n; i++) {
    const p = active[i];
    const info = intercepts.get(p.id);
    const prev = prevRoles.get(p.id);
    const row = new Array<number>(n);

    for (let s = 0; s < n; s++) {
      const role = slots[s];
      let c = 0;

      if (role === "primary_attacker") {
        const arrTicks = info ? info.tick : 50;
        // Heavily favor whoever arrives earliest AND is goal-side of the ball
        c = arrTicks * 9.0 + (info && !info.goalSide ? 40 : 0);
        // Human teammates close to ball should naturally take primary_attacker so bots support them
        if (!p.isBot && arrTicks < 22) c -= 45;
      } else {
        const anchor = anchorForRole(role);
        c = Math.hypot(p.x - anchor.x, p.y - anchor.y);
      }

      // Respect explicit user-selected bot roles (keeper / defender / attacker)
      if (p.isBot && p.botRole === "keeper") {
        c += role === "goal_protector" ? -1200 : 1200;
      } else if (p.isBot && p.botRole === "defender") {
        if (role === "defender" || role === "interceptor") c -= 180;
        else if (role === "goal_protector") c += 220;
        else if (role === "support_attacker") c += 140;
      } else if (p.isBot && p.botRole === "attacker") {
        if (role === "primary_attacker" || role === "support_attacker") c -= 150;
        else if (role === "goal_protector") c += 360;
      } else if (!p.isBot && role === "goal_protector") {
        // Don't force a human into goal_protector if bots can cover goal
        c += 280;
      }

      // Extra keeper bias: player closest to own goal naturally covers goal
      if (role === "goal_protector") {
        const distOwn = Math.hypot(p.x - ownX, p.y);
        c = distOwn * 1.1 + (p.isBot && p.botRole === "keeper" ? -1200 : 0) + (!p.isBot ? 280 : 0);
        // Keep stability on goal_protector unless someone is dramatically closer
        if (prev === "goal_protector") c -= params.roleHysteresis * 2.0;
      } else if (prev === role) {
        c -= role === "primary_attacker" && fastBall ? params.roleHysteresis * 0.25 : params.roleHysteresis;
      }

      // Encourage support_attacker to be forward-positioned already
      if (role === "support_attacker") {
        const distOpp = Math.hypot(oppX - p.x, p.y);
        c += distOpp * 0.15;
      }

      row[s] = c;
    }
    costs[i] = row;
  }

  // Optimal assignment: exact DFS for N <= 5 (max 120 permutations -> <0.005ms), greedy+2opt for N > 5
  if (n <= 5) {
    const used = new Array<boolean>(n).fill(false);
    const current = new Array<number>(n);
    const best = new Array<number>(n);
    let bestTotal = Infinity;

    const dfs = (playerIdx: number, accCost: number) => {
      if (accCost >= bestTotal) return;
      if (playerIdx === n) {
        bestTotal = accCost;
        for (let k = 0; k < n; k++) best[k] = current[k];
        return;
      }
      const row = costs[playerIdx];
      for (let s = 0; s < n; s++) {
        if (used[s]) continue;
        used[s] = true;
        current[playerIdx] = s;
        dfs(playerIdx + 1, accCost + row[s]);
        used[s] = false;
      }
    };
    dfs(0, 0);

    for (let i = 0; i < n; i++) {
      result.set(active[i].id, slots[best[i]]);
    }
  } else {
    // Greedy + 2-opt swaps for N > 5
    const assignedSlot = new Array<number>(n).fill(-1);
    const slotTaken = new Array<boolean>(n).fill(false);
    for (let step = 0; step < n; step++) {
      let bi = -1;
      let bs = -1;
      let bc = Infinity;
      for (let i = 0; i < n; i++) {
        if (assignedSlot[i] !== -1) continue;
        for (let s = 0; s < n; s++) {
          if (slotTaken[s]) continue;
          if (costs[i][s] < bc) {
            bc = costs[i][s];
            bi = i;
            bs = s;
          }
        }
      }
      if (bi !== -1 && bs !== -1) {
        assignedSlot[bi] = bs;
        slotTaken[bs] = true;
      }
    }
    for (let pass = 0; pass < 3; pass++) {
      for (let i = 0; i < n; i++) {
        for (let j = i + 1; j < n; j++) {
          const si = assignedSlot[i];
          const sj = assignedSlot[j];
          if (costs[i][sj] + costs[j][si] < costs[i][si] + costs[j][sj]) {
            assignedSlot[i] = sj;
            assignedSlot[j] = si;
          }
        }
      }
    }
    for (let i = 0; i < n; i++) {
      result.set(active[i].id, slots[assignedSlot[i]]);
    }
  }

  return result;
}

/**
 * Computes (or retrieves cached) per-tick team tactical plan, ball trajectory,
 * player interception table, adaptive mode, and conflict-free role assignment.
 */
export function getOrBuildTeamFramePlan(
  team: "red" | "blue",
  teammates: HaxPlayerEntity[],
  opponents: HaxPlayerEntity[],
  ball: HaxBallEntity,
  stadium: HaxStadium,
  tick: number,
  context: HaxBotMatchContext | undefined,
  params: KapstremeParams,
): TeamFramePlan {
  const rosterKey = buildRosterKey(teammates, opponents);
  const cacheKey = `${team}:${stadium.id}:${rosterKey}`;

  const cached = planCache.get(cacheKey);
  if (cached && cached.tick === tick) {
    return cached;
  }

  let mem = teamMemoryMap.get(cacheKey);
  if (!mem || tick <= 1 || tick < mem.lastTick) {
    mem = {
      lastTick: tick,
      mode: "balanced",
      modeHoldUntilTick: 0,
      lastRoles: new Map(),
    };
    if (teamMemoryMap.size >= MAX_CACHE_ENTRIES) {
      const oldestKey = teamMemoryMap.keys().next().value;
      if (oldestKey !== undefined) teamMemoryMap.delete(oldestKey);
    }
    teamMemoryMap.set(cacheKey, mem);
  }
  mem.lastTick = tick;

  const dir: 1 | -1 = team === "red" ? 1 : -1;
  const speedMult = context?.playerSpeedMultiplier ?? 1.0;
  const ballBounce = context?.ballBounciness ?? 0.5;

  // 1. Exact physics ball trajectory prediction (once per team per tick!)
  const trajectory = predictBallTrajectory(ball, stadium, ballBounce);

  // Detect goal threats on the predicted trajectory
  let threatTick = -1;
  let threatX = ball.x;
  let threatY = ball.y;
  let oppThreatTick = -1;
  for (let i = 0; i < trajectory.length; i++) {
    const pt = trajectory[i];
    const entersOwn = dir === 1 ? pt.entersRedGoal : pt.entersBlueGoal;
    const entersOpp = dir === 1 ? pt.entersBlueGoal : pt.entersRedGoal;
    if (entersOwn && threatTick === -1) {
      threatTick = pt.tick;
      threatX = pt.x;
      threatY = pt.y;
    }
    if (entersOpp && oppThreatTick === -1) {
      oppThreatTick = pt.tick;
    }
  }

  // 2. Interception timings for all teammates and opponents
  const intercepts = new Map<string, PlayerInterceptInfo>();
  let bestMateIntercept: PlayerInterceptInfo | null = null;
  let bestOppIntercept: PlayerInterceptInfo | null = null;

  for (let i = 0; i < teammates.length; i++) {
    const p = teammates[i];
    if (p.team === "spectator") continue;
    const info = findPlayerIntercept(p, trajectory, ball.radius, stadium, speedMult, dir);
    intercepts.set(p.id, info);
    if (!bestMateIntercept || info.tick < bestMateIntercept.tick) {
      bestMateIntercept = info;
    }
  }
  for (let i = 0; i < opponents.length; i++) {
    const p = opponents[i];
    if (p.team === "spectator") continue;
    const info = findPlayerIntercept(p, trajectory, ball.radius, stadium, speedMult, (-dir) as 1 | -1);
    intercepts.set(p.id, info);
    if (!bestOppIntercept || info.tick < bestOppIntercept.tick) {
      bestOppIntercept = info;
    }
  }

  const mateTicks = bestMateIntercept ? bestMateIntercept.tick : 999;
  const oppTicks = bestOppIntercept ? bestOppIntercept.tick : 999;
  const ballPossessionTeam: "red" | "blue" | "contested" =
    mateTicks + 4 < oppTicks
      ? team
      : oppTicks + 4 < mateTicks
        ? team === "red"
          ? "blue"
          : "red"
        : "contested";

  // 3. Adaptive tactical mode with hysteresis
  const mode = selectTacticalMode(
    team,
    dir,
    ball,
    teammates,
    opponents,
    stadium,
    tick,
    ballPossessionTeam,
    context,
    params,
    mem,
  );

  // 4. Conflict-free optimal role assignment
  const leadPt = bestMateIntercept ?? trajectory[Math.min(10, trajectory.length - 1)];
  const roles = assignDynamicRoles(
    teammates,
    dir,
    leadPt.x,
    leadPt.y,
    Math.hypot(ball.vx, ball.vy),
    stadium,
    intercepts,
    mem.lastRoles,
    params,
  );
  mem.lastRoles = roles;

  let primaryAttackerId: string | null = null;
  let goalProtectorId: string | null = null;
  for (const [pid, role] of roles) {
    if (role === "primary_attacker") primaryAttackerId = pid;
    else if (role === "goal_protector") goalProtectorId = pid;
  }

  const plan: TeamFramePlan = {
    tick,
    team,
    stadiumId: stadium.id,
    rosterKey,
    mode,
    trajectory,
    threatTick,
    threatX,
    threatY,
    oppThreatTick,
    bestMateIntercept,
    bestOppIntercept,
    intercepts,
    roles,
    primaryAttackerId,
    goalProtectorId,
    ballPossessionTeam,
  };

  if (planCache.size >= MAX_CACHE_ENTRIES) {
    const oldest = planCache.keys().next().value;
    if (oldest !== undefined) planCache.delete(oldest);
  }
  planCache.set(cacheKey, plan);
  return plan;
}
