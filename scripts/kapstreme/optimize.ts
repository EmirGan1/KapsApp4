import fs from "fs";
import os from "os";
import path from "path";
import { Worker } from "worker_threads";
import {
  DEFAULT_KAPSTREME_PARAMS,
  type KapstremeParams,
} from "../../src/games/haxball/kapstreme";
import {
  aggregateMetrics,
  mulberry32,
  pickStadiumForMatch,
  type AggregatedConfigStats,
  type MatchConfig,
  type SingleMatchMetrics,
} from "./matchEngine";

interface OptimizeArgs {
  rounds: number;
  matchesPerConfig: number;
  seed: number;
  workers: number;
  maxMemoryMb: number;
  outDir: string;
}

interface CandidateEval {
  label: string;
  params: KapstremeParams;
  configs: AggregatedConfigStats[];
  lowestWinRate: number;
  overallWinRate: number;
  avgGoalDiff: number;
  mistakesPerMatch: number;
  avgLatencyUs: number;
  compositeScore: number;
  wallSec: number;
}

function parseArgs(): OptimizeArgs {
  const argv = process.argv.slice(2);
  const getVal = (flag: string, fallback: string) => {
    const idx = argv.indexOf(flag);
    return idx >= 0 && idx + 1 < argv.length ? argv[idx + 1] : fallback;
  };
  const cpuCount = Math.max(1, os.cpus().length);
  return {
    rounds: Math.max(1, Number(getVal("--rounds", "6")) || 6),
    matchesPerConfig: Math.max(10, Number(getVal("--matches", "30")) || 30),
    seed: Number(getVal("--seed", "2026")) || 2026,
    workers: Math.min(cpuCount, Math.max(1, Number(getVal("--workers", String(Math.min(4, cpuCount)))) || 4)),
    maxMemoryMb: Math.max(256, Number(getVal("--max-memory-mb", "1400")) || 1400),
    outDir: getVal("--out", "benchmarks/kapstreme"),
  };
}

function buildSchedule(
  teamSize: 1 | 2 | 3 | 4 | 5,
  matchesPerConfig: number,
  baseSeed: number,
  params: KapstremeParams,
): MatchConfig[] {
  const rand = mulberry32(baseSeed);
  const out: MatchConfig[] = [];
  for (let i = 0; i < matchesPerConfig; i++) {
    const seed = baseSeed + i * 31 + 7;
    out.push({
      teamSize,
      seed,
      kapstremeTeam: i % 2 === 0 ? "red" : "blue",
      opponentDifficulty: "pro",
      structuredOpponentRoles: teamSize === 1 ? false : i % 2 === 1,
      stadium: pickStadiumForMatch(teamSize, rand),
      scoreLimit: 3,
      timeLimit: 180,
      maxOvertimeSec: 60,
      kapstremeParams: params,
    });
  }
  return out;
}

function scoreEvaluation(configs: AggregatedConfigStats[]): {
  lowestWinRate: number;
  overallWinRate: number;
  avgGoalDiff: number;
  mistakesPerMatch: number;
  avgLatencyUs: number;
  compositeScore: number;
} {
  let totalMatches = 0;
  let totalWins = 0;
  let totalGD = 0;
  let totalMistakes = 0;
  let totalLat = 0;
  let lowestWinRate = 1;

  for (const c of configs) {
    totalMatches += c.matches;
    totalWins += c.wins;
    totalGD += c.goalsFor - c.goalsAgainst;
    totalMistakes += c.preventableMistakesPerMatch * c.matches;
    totalLat += c.avgDecisionLatencyUs * c.matches;
    if (c.winRate < lowestWinRate) lowestWinRate = c.winRate;
  }

  const overallWinRate = totalMatches > 0 ? totalWins / totalMatches : 0;
  const avgGoalDiff = totalMatches > 0 ? totalGD / totalMatches : 0;
  const mistakesPerMatch = totalMatches > 0 ? totalMistakes / totalMatches : 0;
  const avgLatencyUs = totalMatches > 0 ? totalLat / totalMatches : 0;

  const latencyPen = Math.max(0, avgLatencyUs - 150) * 0.02;
  const compositeScore =
    lowestWinRate * 1000 +
    overallWinRate * 500 +
    avgGoalDiff * 18 -
    mistakesPerMatch * 25 -
    latencyPen;

  return {
    lowestWinRate,
    overallWinRate,
    avgGoalDiff,
    mistakesPerMatch,
    avgLatencyUs,
    compositeScore,
  };
}

async function runParallelEval(
  label: string,
  params: KapstremeParams,
  args: OptimizeArgs,
): Promise<CandidateEval> {
  const start = Date.now();
  const teamSizes: Array<1 | 2 | 3 | 4 | 5> = [1, 2, 3, 4, 5];
  const allMatches: MatchConfig[] = [];
  for (const ts of teamSizes) {
    allMatches.push(...buildSchedule(ts, args.matchesPerConfig, args.seed + ts * 10000, params));
  }

  const buckets: MatchConfig[][] = Array.from({ length: args.workers }, () => []);
  for (let i = 0; i < allMatches.length; i++) {
    buckets[i % args.workers].push(allMatches[i]);
  }

  const workerPath = path.resolve(process.cwd(), "scripts/kapstreme/worker.ts");
  const allResults: SingleMatchMetrics[] = [];

  await Promise.all(
    buckets
      .filter((b) => b.length > 0)
      .map(
        (batch, idx) =>
          new Promise<void>((resolve, reject) => {
            const w = new Worker(workerPath, {
              workerData: {
                configs: batch,
                maxMemoryMb: args.maxMemoryMb,
              },
              execArgv: ["--import", "tsx"],
            });
            w.on("message", (msg: { results: SingleMatchMetrics[] }) => {
              allResults.push(...msg.results);
            });
            w.on("error", reject);
            w.on("exit", (code) => {
              if (code !== 0) reject(new Error(`Optimizer worker ${idx} exited with code ${code}`));
              else resolve();
            });
          }),
      ),
  );

  const configs = teamSizes.map((ts) =>
    aggregateMetrics(
      ts,
      allResults.filter((r) => r.teamSize === ts),
    ),
  );
  const metrics = scoreEvaluation(configs);
  return {
    label,
    params: { ...params },
    configs,
    ...metrics,
    wallSec: (Date.now() - start) / 1000,
  };
}

interface ParamMutationSpec {
  name: string;
  patch: Partial<KapstremeParams>;
}

function buildCuratedCandidates(base: KapstremeParams): ParamMutationSpec[] {
  return [
    {
      name: "tighter_shot_and_pass_tempo",
      patch: {
        shotOpenMargin: Math.max(-3.0, base.shotOpenMargin - 0.6),
        passValueThreshold: Math.max(0.32, base.passValueThreshold - 0.1),
        pressureRadius: Math.min(76, base.pressureRadius + 8),
      },
    },
    {
      name: "sharper_bank_and_support",
      patch: {
        bankShotThreshold: Math.min(0.92, base.bankShotThreshold + 0.12),
        supportLeadX: Math.min(120, base.supportLeadX + 12),
        supportSpreadY: Math.max(0.34, base.supportSpreadY - 0.06),
      },
    },
    {
      name: "faster_role_rotation_and_keeper_rush",
      patch: {
        roleHysteresis: Math.max(12, base.roleHysteresis - 6),
        keeperRushMargin: Math.max(5.0, base.keeperRushMargin - 1.5),
        keeperRushMaxFrac: Math.min(0.66, base.keeperRushMaxFrac + 0.06),
      },
    },
    {
      name: "higher_defender_line_and_press",
      patch: {
        defenderLineRatio: Math.min(0.58, base.defenderLineRatio + 0.06),
        clearDangerZoneFrac: Math.max(0.32, base.clearDangerZoneFrac - 0.05),
        pursuitLookahead: Math.max(7.5, base.pursuitLookahead - 1.2),
      },
    },
    {
      name: "tighter_spacing_and_approach",
      patch: {
        approachOffsetFar: Math.max(14, base.approachOffsetFar - 4),
        approachOffsetNear: Math.max(1.2, base.approachOffsetNear - 0.8),
        teammateSpacingRadius: Math.min(72, base.teammateSpacingRadius + 10),
      },
    },
    {
      name: "aggressive_bank_and_box_press",
      patch: {
        bankShotThreshold: Math.min(0.95, base.bankShotThreshold + 0.18),
        shotOpenMargin: Math.max(-2.8, base.shotOpenMargin - 0.8),
        defenderLineRatio: Math.min(0.56, base.defenderLineRatio + 0.05),
      },
    },
  ];
}

async function main() {
  const args = parseArgs();
  fs.mkdirSync(args.outDir, { recursive: true });
  const checkpointPath = path.join(args.outDir, "optimizer_checkpoint.json");

  let incumbentParams: KapstremeParams = { ...DEFAULT_KAPSTREME_PARAMS };
  console.log(
    `[Kapstreme Optimizer] rounds=${args.rounds}, matches/cfg=${args.matchesPerConfig} (${args.matchesPerConfig * 5} total/eval), seed=${args.seed}, workers=${args.workers}`,
  );

  let incumbent = await runParallelEval("incumbent_init", incumbentParams, args);
  const history: Array<{
    round: number;
    label: string;
    accepted: boolean;
    lowestWinRate: number;
    overallWinRate: number;
    avgGoalDiff: number;
    mistakesPerMatch: number;
    avgLatencyUs: number;
    compositeScore: number;
    perMode: Record<string, number>;
    params: KapstremeParams;
  }> = [];

  const summarize = (ev: CandidateEval) => {
    const modes = ev.configs.map((c) => `${c.label}:${(c.winRate * 100).toFixed(1)}%`).join(" ");
    return `lowest=${(ev.lowestWinRate * 100).toFixed(1)}% overall=${(ev.overallWinRate * 100).toFixed(1)}% gd=${ev.avgGoalDiff >= 0 ? "+" : ""}${ev.avgGoalDiff.toFixed(2)} err=${ev.mistakesPerMatch.toFixed(2)} lat=${ev.avgLatencyUs.toFixed(1)}us score=${ev.compositeScore.toFixed(1)} [${modes}] (${ev.wallSec.toFixed(1)}s)`;
  };

  console.log(`[Init] ${summarize(incumbent)}`);
  history.push({
    round: 0,
    label: incumbent.label,
    accepted: true,
    lowestWinRate: incumbent.lowestWinRate,
    overallWinRate: incumbent.overallWinRate,
    avgGoalDiff: incumbent.avgGoalDiff,
    mistakesPerMatch: incumbent.mistakesPerMatch,
    avgLatencyUs: incumbent.avgLatencyUs,
    compositeScore: incumbent.compositeScore,
    perMode: Object.fromEntries(incumbent.configs.map((c) => [c.label, Number((c.winRate * 100).toFixed(2))])),
    params: incumbent.params,
  });

  const specs = buildCuratedCandidates(incumbentParams).slice(0, args.rounds);

  for (let r = 0; r < specs.length; r++) {
    const spec = specs[r];
    const candidateParams: KapstremeParams = { ...incumbentParams, ...spec.patch };
    const ev = await runParallelEval(spec.name, candidateParams, args);

    // Accept ONLY if composite improves AND lowest win rate does not regress AND overall win rate does not regress by >1%
    const improved =
      ev.compositeScore > incumbent.compositeScore + 0.5 &&
      ev.lowestWinRate >= incumbent.lowestWinRate - 0.001 &&
      ev.overallWinRate >= incumbent.overallWinRate - 0.005;

    console.log(
      `[Round ${r + 1}/${specs.length} ${spec.name}] ${improved ? "ACCEPTED" : "REJECTED"} | ${summarize(ev)}`,
    );

    if (improved) {
      incumbent = ev;
      incumbentParams = { ...ev.params };
    }

    history.push({
      round: r + 1,
      label: spec.name,
      accepted: improved,
      lowestWinRate: ev.lowestWinRate,
      overallWinRate: ev.overallWinRate,
      avgGoalDiff: ev.avgGoalDiff,
      mistakesPerMatch: ev.mistakesPerMatch,
      avgLatencyUs: ev.avgLatencyUs,
      compositeScore: ev.compositeScore,
      perMode: Object.fromEntries(ev.configs.map((c) => [c.label, Number((c.winRate * 100).toFixed(2))])),
      params: ev.params,
    });

    fs.writeFileSync(
      checkpointPath,
      JSON.stringify(
        {
          updatedAt: new Date().toISOString(),
          seed: args.seed,
          matchesPerConfig: args.matchesPerConfig,
          bestParams: incumbentParams,
          bestSummary: {
            lowestWinRate: incumbent.lowestWinRate,
            overallWinRate: incumbent.overallWinRate,
            avgGoalDiff: incumbent.avgGoalDiff,
            mistakesPerMatch: incumbent.mistakesPerMatch,
            avgLatencyUs: incumbent.avgLatencyUs,
            perMode: Object.fromEntries(
              incumbent.configs.map((c) => [c.label, Number((c.winRate * 100).toFixed(2))]),
            ),
          },
          history,
        },
        null,
        2,
      ),
    );
  }

  console.log(`\n[Optimizer Complete] Best: ${summarize(incumbent)}`);
  console.log(`Saved checkpoint to ${checkpointPath}`);
}

main().catch((err) => {
  console.error("[Optimizer Error]", err);
  process.exit(1);
});
