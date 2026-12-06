import { performance } from "perf_hooks";
import { HaxBallSimulation } from "../../src/games/haxball/physics";
import { createDefaultSettings, getGoalLineX } from "../../src/games/haxball/stadiums";
import {
  resetKapstremeCache,
  setKapstremeParams,
  type KapstremeParams,
} from "../../src/games/haxball/kapstreme";
import type { BotDifficulty, BotRole, StadiumId } from "../../src/games/haxball/types";

export interface MatchConfig {
  teamSize: 1 | 2 | 3 | 4 | 5;
  seed: number;
  kapstremeTeam: "red" | "blue";
  opponentDifficulty: BotDifficulty;
  structuredOpponentRoles: boolean;
  stadium: StadiumId;
  scoreLimit: number;
  timeLimit: number;
  maxOvertimeSec: number;
  kapstremeParams?: Partial<KapstremeParams>;
}

export interface SingleMatchMetrics {
  teamSize: 1 | 2 | 3 | 4 | 5;
  seed: number;
  kapstremeTeam: "red" | "blue";
  stadium: StadiumId;
  structuredOpponentRoles: boolean;
  outcome: "win" | "draw" | "loss";
  goalsFor: number;
  goalsAgainst: number;
  ownGoalsConceded: number;
  shotsFor: number;
  shotsAgainst: number;
  shotsOnTargetFor: number;
  interceptionsFor: number;
  passAttemptsFor: number;
  passCompletionsFor: number;
  possessionTicksFor: number;
  possessionTicksAgainst: number;
  simTicks: number;
  elapsedSec: number;
  wallMs: number;
  decisionSamples: number;
  decisionTotalUs: number;
  decisionMaxUs: number;
  lossReasons: string[];
}

export interface AggregatedConfigStats {
  teamSize: 1 | 2 | 3 | 4 | 5;
  label: string;
  matches: number;
  wins: number;
  draws: number;
  losses: number;
  winRate: number;
  winRateCi95Low: number;
  winRateCi95High: number;
  goalsFor: number;
  goalsAgainst: number;
  avgGoalDiff: number;
  shotConversionRate: number;
  interceptionsPerMatch: number;
  passingAccuracy: number;
  possessionPct: number;
  defensiveEffectiveness: number;
  preventableMistakesPerMatch: number;
  avgDecisionLatencyUs: number;
  worstDecisionLatencyUs: number;
  totalSimTicks: number;
  totalWallMs: number;
  simTicksPerSec: number;
  matchesPerSec: number;
  structuredOppWinRate: number;
  generalOppWinRate: number;
  lossBreakdown: Record<string, number>;
}

/** Deterministic PRNG (Mulberry32) for reproducible match seeding. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Picks authentic stadium pool appropriate for each team size. */
export function pickStadiumForMatch(teamSize: 1 | 2 | 3 | 4 | 5, rand: () => number): StadiumId {
  const pools: Record<1 | 2 | 3 | 4 | 5, StadiumId[]> = {
    1: ["classic", "small", "rounded"],
    2: ["classic", "rounded", "big"],
    3: ["classic", "big", "futsal"],
    4: ["big", "futsal", "huge"],
    5: ["big", "huge", "futsal"],
  };
  const pool = pools[teamSize];
  return pool[Math.floor(rand() * pool.length)];
}

function getStructuredRoles(teamSize: 1 | 2 | 3 | 4 | 5): BotRole[] {
  if (teamSize === 1) return ["general"];
  if (teamSize === 2) return ["keeper", "attacker"];
  if (teamSize === 3) return ["keeper", "defender", "attacker"];
  if (teamSize === 4) return ["keeper", "defender", "attacker", "general"];
  return ["keeper", "defender", "defender", "attacker", "attacker"];
}

/** Wilson 95% confidence interval for a binomial proportion. */
export function wilsonCi95(successes: number, total: number): [number, number] {
  if (total <= 0) return [0, 0];
  const z = 1.959963984540054;
  const p = successes / total;
  const z2 = z * z;
  const denom = 1 + z2 / total;
  const center = (p + z2 / (2 * total)) / denom;
  const margin = (z * Math.sqrt((p * (1 - p) + z2 / (4 * total)) / total)) / denom;
  return [Math.max(0, center - margin), Math.min(1, center + margin)];
}

/**
 * Runs a single completely legitimate headless match using the real HaxBallSimulation.
 * Identical physics, rules, and speed limits apply to both teams.
 */
export function runHeadlessMatch(cfg: MatchConfig): SingleMatchMetrics {
  const wallStart = performance.now();
  const rand = mulberry32(cfg.seed);

  if (cfg.kapstremeParams) {
    setKapstremeParams(cfg.kapstremeParams);
  }
  resetKapstremeCache();

  const sim = new HaxBallSimulation({
    ...createDefaultSettings(),
    stadium: cfg.stadium,
    scoreLimit: cfg.scoreLimit,
    timeLimit: cfg.timeLimit,
    botCount: 0,
    botDifficulty: cfg.opponentDifficulty,
  });

  const oppTeam: "red" | "blue" = cfg.kapstremeTeam === "red" ? "blue" : "red";
  const oppRoles = cfg.structuredOpponentRoles
    ? getStructuredRoles(cfg.teamSize)
    : Array.from({ length: cfg.teamSize }, () => "general" as BotRole);

  for (let i = 0; i < cfg.teamSize; i++) {
    sim.addPlayer({
      id: `kap_${i + 1}`,
      userId: -(100 + i),
      username: `Kapstreme_${i + 1}`,
      avatar: `K${i + 1}`,
      team: cfg.kapstremeTeam,
      isBot: true,
      botRole: "general",
      botDifficulty: "kapstreme",
    });
    sim.addPlayer({
      id: `opp_${i + 1}`,
      userId: -(200 + i),
      username: `Opp_${i + 1}`,
      avatar: `P${i + 1}`,
      team: oppTeam,
      isBot: true,
      botRole: oppRoles[i],
      botDifficulty: cfg.opponentDifficulty,
    });
  }

  sim.startMatch();

  // Apply symmetric, balanced starting perturbations to eliminate single-trajectory bias
  const jitterX = (rand() - 0.5) * 18;
  const jitterY = (rand() - 0.5) * 26;
  for (let i = 0; i < cfg.teamSize; i++) {
    const k = sim.players.get(`kap_${i + 1}`);
    const o = sim.players.get(`opp_${i + 1}`);
    if (k && o) {
      const jy = (rand() - 0.5) * 22 + jitterY * 0.4;
      const jx = (rand() - 0.5) * 12 + jitterX * 0.4;
      const kSide = k.team === "red" ? -1 : 1;
      const oSide = o.team === "red" ? -1 : 1;
      const maxX = sim.stadium.fieldWidth - k.radius - 12;
      const maxY = sim.stadium.fieldHeight - k.radius - 12;
      if (k.botRole !== "keeper") {
        k.x = Math.max(-maxX, Math.min(maxX, k.x + kSide * jx));
        k.y = Math.max(-maxY, Math.min(maxY, k.y + jy));
      }
      if (o.botRole !== "keeper") {
        o.x = Math.max(-maxX, Math.min(maxX, o.x + oSide * jx));
        o.y = Math.max(-maxY, Math.min(maxY, o.y + jy));
      }
    }
  }

  // Randomize initial kickoff team evenly across seeds (paired with side-swapping)
  if ((cfg.seed & 1) === 1) {
    sim.kickoffTeam = "blue";
  }

  let ownGoalsConceded = 0;
  let interceptionsFor = 0;
  let passAttemptsFor = 0;
  let passCompletionsFor = 0;
  let lastTouchTeam: "red" | "blue" | null = null;
  let lastTouchId: string | null = null;
  let pendingPassFromId: string | null = null;
  let pendingPassExpireTick = -1;
  const lossReasons: string[] = [];

  // Sample decision latency periodically (every 30 ticks) to avoid timing overhead skewing simulation speed
  let decisionSamples = 0;
  let decisionTotalUs = 0;
  let decisionMaxUs = 0;

  const maxTicks = Math.round((cfg.timeLimit + cfg.maxOvertimeSec + 35) * 60);
  const gx = getGoalLineX(sim.stadium);

  for (let stepIdx = 0; stepIdx < maxTicks && sim.phase !== "match_over"; stepIdx++) {
    const prevPhase = sim.phase;
    const sampleLatency = (stepIdx & 31) === 0;
    const t0 = sampleLatency ? performance.now() : 0;
    const events = sim.step();
    if (sampleLatency) {
      const elapsedUs = (performance.now() - t0) * 1000 / Math.max(1, cfg.teamSize * 2);
      decisionSamples++;
      decisionTotalUs += elapsedUs;
      if (elapsedUs > decisionMaxUs) decisionMaxUs = elapsedUs;
    }

    // Track turnovers/interceptions and passing sequences
    const curTouchTeam = sim.ball.lastTouchTeam;
    const curTouchId = sim.ball.lastTouchId;
    if (curTouchId !== lastTouchId && curTouchTeam !== null) {
      if (lastTouchTeam === oppTeam && curTouchTeam === cfg.kapstremeTeam) {
        interceptionsFor++;
      }
      if (
        pendingPassFromId !== null &&
        sim.tick <= pendingPassExpireTick &&
        curTouchTeam === cfg.kapstremeTeam &&
        curTouchId !== pendingPassFromId
      ) {
        passCompletionsFor++;
        pendingPassFromId = null;
      } else if (curTouchTeam === oppTeam) {
        pendingPassFromId = null;
      }
      lastTouchTeam = curTouchTeam;
      lastTouchId = curTouchId;
    }

    // Detect kick-based passes by Kapstreme
    for (let e = 0; e < events.length; e++) {
      const ev = events[e];
      if (ev.type === "kick" && ev.team === cfg.kapstremeTeam && cfg.teamSize > 1) {
        // Count non-shot kicks from outside direct close finish as potential pass/clearance attempts
        const kDir = cfg.kapstremeTeam === "red" ? 1 : -1;
        const distOpp = (kDir * gx - sim.ball.x) * kDir;
        if (distOpp > 95) {
          passAttemptsFor++;
          pendingPassFromId = sim.ball.lastTouchId;
          pendingPassExpireTick = sim.tick + 75;
        }
      }
      if (ev.type === "goal" && ev.team === oppTeam) {
        if (sim.goalBanner?.isOwnGoal) {
          ownGoalsConceded++;
          lossReasons.push("own_goal");
        } else if (sim.elapsedSec < 4.5) {
          lossReasons.push("kickoff_conceded");
        } else {
          // Check if our goal was empty when scored on
          const ownX = (cfg.kapstremeTeam === "red" ? -1 : 1) * gx;
          let minDistOwn = Infinity;
          for (const p of sim.players.values()) {
            if (p.team === cfg.kapstremeTeam) {
              const d = Math.hypot(p.x - ownX, p.y);
              if (d < minDistOwn) minDistOwn = d;
            }
          }
          if (minDistOwn > 130) lossReasons.push("open_net_counter");
          else lossReasons.push("beaten_in_box");
        }
      }
    }

    // End overtime cleanly if maxOvertimeSec reached
    if (sim.overtime && sim.elapsedSec >= cfg.timeLimit + cfg.maxOvertimeSec) {
      break;
    }
    void prevPhase;
  }

  const goalsFor = cfg.kapstremeTeam === "red" ? sim.scoreRed : sim.scoreBlue;
  const goalsAgainst = cfg.kapstremeTeam === "red" ? sim.scoreBlue : sim.scoreRed;
  const outcome: "win" | "draw" | "loss" =
    goalsFor > goalsAgainst ? "win" : goalsFor < goalsAgainst ? "loss" : "draw";

  const shotsFor = cfg.kapstremeTeam === "red" ? sim.stats.redShots : sim.stats.blueShots;
  const shotsAgainst = cfg.kapstremeTeam === "red" ? sim.stats.blueShots : sim.stats.redShots;
  let shotsOnTargetFor = 0;
  for (const p of sim.players.values()) {
    if (p.team === cfg.kapstremeTeam) shotsOnTargetFor += p.shotsOnTarget || 0;
  }

  const possessionTicksFor =
    cfg.kapstremeTeam === "red" ? sim.stats.redPossessionTicks : sim.stats.bluePossessionTicks;
  const possessionTicksAgainst =
    cfg.kapstremeTeam === "red" ? sim.stats.bluePossessionTicks : sim.stats.redPossessionTicks;

  return {
    teamSize: cfg.teamSize,
    seed: cfg.seed,
    kapstremeTeam: cfg.kapstremeTeam,
    stadium: cfg.stadium,
    structuredOpponentRoles: cfg.structuredOpponentRoles,
    outcome,
    goalsFor,
    goalsAgainst,
    ownGoalsConceded,
    shotsFor,
    shotsAgainst,
    shotsOnTargetFor,
    interceptionsFor,
    passAttemptsFor,
    passCompletionsFor,
    possessionTicksFor,
    possessionTicksAgainst,
    simTicks: sim.tick,
    elapsedSec: sim.elapsedSec,
    wallMs: performance.now() - wallStart,
    decisionSamples,
    decisionTotalUs,
    decisionMaxUs,
    lossReasons,
  };
}

export function aggregateMetrics(
  teamSize: 1 | 2 | 3 | 4 | 5,
  results: SingleMatchMetrics[],
): AggregatedConfigStats {
  const matches = results.length;
  let wins = 0;
  let draws = 0;
  let losses = 0;
  let goalsFor = 0;
  let goalsAgainst = 0;
  let ownGoals = 0;
  let shotsFor = 0;
  let shotsAgainst = 0;
  let interceptions = 0;
  let passAtt = 0;
  let passComp = 0;
  let possFor = 0;
  let possAgainst = 0;
  let totalSimTicks = 0;
  let totalWallMs = 0;
  let decisionSamples = 0;
  let decisionTotalUs = 0;
  let worstDecisionLatencyUs = 0;
  let structMatches = 0;
  let structWins = 0;
  let genMatches = 0;
  let genWins = 0;
  const lossBreakdown: Record<string, number> = {};

  for (const r of results) {
    if (r.outcome === "win") wins++;
    else if (r.outcome === "draw") draws++;
    else losses++;
    goalsFor += r.goalsFor;
    goalsAgainst += r.goalsAgainst;
    ownGoals += r.ownGoalsConceded;
    shotsFor += r.shotsFor;
    shotsAgainst += r.shotsAgainst;
    interceptions += r.interceptionsFor;
    passAtt += r.passAttemptsFor;
    passComp += r.passCompletionsFor;
    possFor += r.possessionTicksFor;
    possAgainst += r.possessionTicksAgainst;
    totalSimTicks += r.simTicks;
    totalWallMs += r.wallMs;
    decisionSamples += r.decisionSamples;
    decisionTotalUs += r.decisionTotalUs;
    if (r.decisionMaxUs > worstDecisionLatencyUs) worstDecisionLatencyUs = r.decisionMaxUs;

    if (r.structuredOpponentRoles) {
      structMatches++;
      if (r.outcome === "win") structWins++;
    } else {
      genMatches++;
      if (r.outcome === "win") genWins++;
    }
    for (const reason of r.lossReasons) {
      lossBreakdown[reason] = (lossBreakdown[reason] || 0) + 1;
    }
  }

  const winRate = matches > 0 ? wins / matches : 0;
  const [ciLow, ciHigh] = wilsonCi95(wins, matches);
  const totalPoss = possFor + possAgainst;

  return {
    teamSize,
    label: `${teamSize}v${teamSize}`,
    matches,
    wins,
    draws,
    losses,
    winRate,
    winRateCi95Low: ciLow,
    winRateCi95High: ciHigh,
    goalsFor,
    goalsAgainst,
    avgGoalDiff: matches > 0 ? (goalsFor - goalsAgainst) / matches : 0,
    shotConversionRate: shotsFor > 0 ? goalsFor / shotsFor : 0,
    interceptionsPerMatch: matches > 0 ? interceptions / matches : 0,
    passingAccuracy: passAtt > 0 ? passComp / passAtt : 0,
    possessionPct: totalPoss > 0 ? (possFor / totalPoss) * 100 : 50,
    defensiveEffectiveness:
      shotsAgainst > 0 ? Math.max(0, 1 - goalsAgainst / Math.max(shotsAgainst, goalsAgainst)) : 1,
    preventableMistakesPerMatch:
      matches > 0 ? (ownGoals + (lossBreakdown["open_net_counter"] || 0)) / matches : 0,
    avgDecisionLatencyUs: decisionSamples > 0 ? decisionTotalUs / decisionSamples : 0,
    worstDecisionLatencyUs,
    totalSimTicks,
    totalWallMs,
    simTicksPerSec: totalWallMs > 0 ? (totalSimTicks / totalWallMs) * 1000 : 0,
    matchesPerSec: totalWallMs > 0 ? (matches / totalWallMs) * 1000 : 0,
    structuredOppWinRate: structMatches > 0 ? structWins / structMatches : 0,
    generalOppWinRate: genMatches > 0 ? genWins / genMatches : 0,
    lossBreakdown,
  };
}
