import fs from "fs";
import os from "os";
import path from "path";
import { performance } from "perf_hooks";
import { Worker } from "worker_threads";
import {
  aggregateMetrics,
  mulberry32,
  pickStadiumForMatch,
  runHeadlessMatch,
  wilsonCi95,
  type AggregatedConfigStats,
  type MatchConfig,
  type SingleMatchMetrics,
} from "./matchEngine";
import type { KapstremeParams } from "../../src/games/haxball/kapstreme";
import type { BotDifficulty } from "../../src/games/haxball/types";

export interface BenchmarkRunOptions {
  matchesPerConfig: number;
  startIndex?: number;
  baseSeed: number;
  workers: number;
  maxMemoryMb: number;
  opponentDifficulty: BotDifficulty;
  scoreLimit: number;
  timeLimit: number;
  maxOvertimeSec: number;
  teamSizes: Array<1 | 2 | 3 | 4 | 5>;
  kapstremeParams?: Partial<KapstremeParams>;
  label?: string;
}

export interface BenchmarkSuiteResult {
  label: string;
  timestamp: string;
  baseSeed: number;
  opponentDifficulty: BotDifficulty;
  matchesPerConfig: number;
  totalMatches: number;
  workersUsed: number;
  wallDurationSec: number;
  overallWinRate: number;
  lowestConfigWinRate: number;
  overallAvgGoalDiff: number;
  peakMemoryRssMb: number;
  peakHeapUsedMb: number;
  configs: AggregatedConfigStats[];
}

export function buildMatchConfigs(opts: BenchmarkRunOptions): MatchConfig[] {
  const configs: MatchConfig[] = [];
  const startIdx = opts.startIndex ?? 0;
  for (const teamSize of opts.teamSizes) {
    for (let offset = 0; offset < opts.matchesPerConfig; offset++) {
      const i = startIdx + offset;
      const seed = (opts.baseSeed + teamSize * 100003 + i * 7919) >>> 0;
      const rand = mulberry32(seed ^ 0x9e3779b9);
      const stadium = pickStadiumForMatch(teamSize, rand);
      const kapstremeTeam: "red" | "blue" = i % 2 === 0 ? "red" : "blue";
      // Alternate between default general Pro bots and structured (keeper/defender/attacker) Pro bots
      const structuredOpponentRoles = teamSize > 1 && Math.floor(i / 2) % 2 === 1;
      configs.push({
        teamSize,
        seed,
        kapstremeTeam,
        opponentDifficulty: opts.opponentDifficulty,
        structuredOpponentRoles,
        stadium,
        scoreLimit: opts.scoreLimit,
        timeLimit: opts.timeLimit,
        maxOvertimeSec: opts.maxOvertimeSec,
        kapstremeParams: opts.kapstremeParams,
      });
    }
  }
  return configs;
}

export async function runBenchmarkSuite(opts: BenchmarkRunOptions): Promise<BenchmarkSuiteResult> {
  const tStart = performance.now();
  const allConfigs = buildMatchConfigs(opts);
  const cpuCount = os.cpus().length;
  const workerCount = Math.max(1, Math.min(opts.workers, cpuCount, allConfigs.length));

  let allResults: SingleMatchMetrics[] = [];
  let peakRssMb = process.memoryUsage().rss / (1024 * 1024);
  let peakHeapMb = process.memoryUsage().heapUsed / (1024 * 1024);

  if (workerCount === 1) {
    for (const cfg of allConfigs) {
      allResults.push(runHeadlessMatch(cfg));
    }
    peakRssMb = Math.max(peakRssMb, process.memoryUsage().rss / (1024 * 1024));
    peakHeapMb = Math.max(peakHeapMb, process.memoryUsage().heapUsed / (1024 * 1024));
  } else {
    // Round-robin partition so each worker gets balanced team sizes
    const buckets: MatchConfig[][] = Array.from({ length: workerCount }, () => []);
    for (let i = 0; i < allConfigs.length; i++) {
      buckets[i % workerCount].push(allConfigs[i]);
    }

    const workerPath = path.resolve(process.cwd(), "scripts/kapstreme/worker.ts");
    const workerPromises = buckets.map(
      (bucket) =>
        new Promise<{
          results: SingleMatchMetrics[];
          abortedForMemory: boolean;
          memoryRssMb: number;
          heapUsedMb: number;
        }>((resolve, reject) => {
          const w = new Worker(workerPath, {
            workerData: { configs: bucket, maxMemoryMb: opts.maxMemoryMb },
            execArgv: ["--import", "tsx"],
          });
          w.on("message", (msg) => resolve(msg));
          w.on("error", reject);
          w.on("exit", (code) => {
            if (code !== 0) reject(new Error(`Worker exited with code ${code}`));
          });
        }),
    );

    const workerOutputs = await Promise.all(workerPromises);
    for (const out of workerOutputs) {
      allResults.push(...out.results);
      if (out.memoryRssMb > peakRssMb) peakRssMb = out.memoryRssMb;
      if (out.heapUsedMb > peakHeapMb) peakHeapMb = out.heapUsedMb;
    }
  }

  const bySize = new Map<1 | 2 | 3 | 4 | 5, SingleMatchMetrics[]>();
  for (const ts of opts.teamSizes) bySize.set(ts, []);
  for (const r of allResults) {
    bySize.get(r.teamSize)?.push(r);
  }

  const configs: AggregatedConfigStats[] = opts.teamSizes.map((ts) =>
    aggregateMetrics(ts, bySize.get(ts) || []),
  );

  const totalMatches = allResults.length;
  const totalWins = configs.reduce((s, c) => s + c.wins, 0);
  const totalGoalDiff = configs.reduce((s, c) => s + (c.goalsFor - c.goalsAgainst), 0);
  const lowestConfigWinRate = configs.reduce((m, c) => Math.min(m, c.winRate), 1);

  return {
    label: opts.label || "kapstreme_benchmark",
    timestamp: new Date().toISOString(),
    baseSeed: opts.baseSeed,
    opponentDifficulty: opts.opponentDifficulty,
    matchesPerConfig: opts.matchesPerConfig,
    totalMatches,
    workersUsed: workerCount,
    wallDurationSec: (performance.now() - tStart) / 1000,
    overallWinRate: totalMatches > 0 ? totalWins / totalMatches : 0,
    lowestConfigWinRate,
    overallAvgGoalDiff: totalMatches > 0 ? totalGoalDiff / totalMatches : 0,
    peakMemoryRssMb: Number(peakRssMb.toFixed(1)),
    peakHeapUsedMb: Number(peakHeapMb.toFixed(1)),
    configs,
  };
}

export function formatSummaryTable(res: BenchmarkSuiteResult): string {
  const lines: string[] = [];
  lines.push(
    `\n=== ${res.label} (${res.totalMatches} matches, seed=${res.baseSeed}, workers=${res.workersUsed}, ${res.wallDurationSec.toFixed(2)}s, peakRSS=${res.peakMemoryRssMb}MB) ===`,
  );
  lines.push(
    "Mode | Matches | W-D-L | Win% (95% CI) | GF-GA (Diff) | GenOpp% | StrOpp% | Conv% | Poss% | Def% | Lat(us) | LossCauses",
  );
  for (const c of res.configs) {
    const wr = (c.winRate * 100).toFixed(2);
    const ci = `${(c.winRateCi95Low * 100).toFixed(1)}-${(c.winRateCi95High * 100).toFixed(1)}%`;
    const diff = c.avgGoalDiff >= 0 ? `+${c.avgGoalDiff.toFixed(2)}` : c.avgGoalDiff.toFixed(2);
    const causes = Object.entries(c.lossBreakdown)
      .map(([k, v]) => `${k}:${v}`)
      .join(",");
    lines.push(
      `${c.label.padEnd(4)} | ${String(c.matches).padStart(7)} | ${c.wins}-${c.draws}-${c.losses} | ${wr}% (${ci}) | ${c.goalsFor}-${c.goalsAgainst} (${diff}) | ${(c.generalOppWinRate * 100).toFixed(1)}% | ${(c.structuredOppWinRate * 100).toFixed(1)}% | ${(c.shotConversionRate * 100).toFixed(1)}% | ${c.possessionPct.toFixed(1)}% | ${(c.defensiveEffectiveness * 100).toFixed(1)}% | ${c.avgDecisionLatencyUs.toFixed(1)}/${c.worstDecisionLatencyUs.toFixed(0)} | ${causes || "-"}`,
    );
  }
  lines.push(
    `OVERALL: Win=${(res.overallWinRate * 100).toFixed(2)}% | Lowest=${(res.lowestConfigWinRate * 100).toFixed(2)}% | AvgGD=${res.overallAvgGoalDiff >= 0 ? "+" : ""}${res.overallAvgGoalDiff.toFixed(2)}`,
  );
  return lines.join("\n");
}

export function saveBenchmarkArtifacts(res: BenchmarkSuiteResult, outDir: string, baseName: string): void {
  fs.mkdirSync(outDir, { recursive: true });
  const jsonPath = path.join(outDir, `${baseName}.json`);
  const csvPath = path.join(outDir, `${baseName}.csv`);
  fs.writeFileSync(jsonPath, JSON.stringify(res, null, 2), "utf8");

  const header = [
    "mode",
    "matches",
    "wins",
    "draws",
    "losses",
    "win_rate",
    "ci95_low",
    "ci95_high",
    "goals_for",
    "goals_against",
    "avg_goal_diff",
    "shot_conversion_rate",
    "interceptions_per_match",
    "passing_accuracy",
    "possession_pct",
    "defensive_effectiveness",
    "preventable_mistakes_per_match",
    "avg_decision_latency_us",
    "worst_decision_latency_us",
    "sim_ticks_per_sec",
    "matches_per_sec",
    "general_opp_win_rate",
    "structured_opp_win_rate",
  ].join(",");

  const rows = res.configs.map((c) =>
    [
      c.label,
      c.matches,
      c.wins,
      c.draws,
      c.losses,
      c.winRate.toFixed(6),
      c.winRateCi95Low.toFixed(6),
      c.winRateCi95High.toFixed(6),
      c.goalsFor,
      c.goalsAgainst,
      c.avgGoalDiff.toFixed(4),
      c.shotConversionRate.toFixed(4),
      c.interceptionsPerMatch.toFixed(3),
      c.passingAccuracy.toFixed(4),
      c.possessionPct.toFixed(2),
      c.defensiveEffectiveness.toFixed(4),
      c.preventableMistakesPerMatch.toFixed(4),
      c.avgDecisionLatencyUs.toFixed(2),
      c.worstDecisionLatencyUs.toFixed(2),
      c.simTicksPerSec.toFixed(1),
      c.matchesPerSec.toFixed(2),
      c.generalOppWinRate.toFixed(4),
      c.structuredOppWinRate.toFixed(4),
    ].join(","),
  );

  fs.writeFileSync(csvPath, [header, ...rows].join("\n") + "\n", "utf8");
}

// CLI execution entry point
const isMain = process.argv[1]?.endsWith("benchmark.ts");
if (isMain) {
  const args = process.argv.slice(2);
  const getArg = (name: string, fallback: string) => {
    const idx = args.indexOf(`--${name}`);
    return idx >= 0 && args[idx + 1] ? args[idx + 1] : fallback;
  };

  const mergeArg = getArg("merge", "");
  if (mergeArg) {
    const outDir = path.resolve(process.cwd(), "benchmarks/kapstreme");
    const outName = getArg("out", "final_validation_5000");
    const label = getArg("label", "kapstreme_final_validation");
    const files = mergeArg.split(",").map((s) => s.trim()).filter(Boolean);
    const parts: BenchmarkSuiteResult[] = files.map((f) => {
      const fullPath = f.endsWith(".json") ? path.resolve(outDir, f) : path.resolve(outDir, `${f}.json`);
      return JSON.parse(fs.readFileSync(fullPath, "utf8")) as BenchmarkSuiteResult;
    });
    const grouped = new Map<1 | 2 | 3 | 4 | 5, AggregatedConfigStats[]>();
    for (const p of parts) {
      for (const c of p.configs) {
        const list = grouped.get(c.teamSize) || [];
        list.push(c);
        grouped.set(c.teamSize, list);
      }
    }
    const configs: AggregatedConfigStats[] = Array.from(grouped.entries())
      .sort((a, b) => a[0] - b[0])
      .map(([teamSize, items]) => {
        if (items.length === 1) return items[0];
        const matches = items.reduce((s, x) => s + x.matches, 0);
        const wins = items.reduce((s, x) => s + x.wins, 0);
        const draws = items.reduce((s, x) => s + x.draws, 0);
        const losses = items.reduce((s, x) => s + x.losses, 0);
        const goalsFor = items.reduce((s, x) => s + x.goalsFor, 0);
        const goalsAgainst = items.reduce((s, x) => s + x.goalsAgainst, 0);
        const [ciLow, ciHigh] = wilsonCi95(wins, matches);
        const wAvg = (fn: (x: AggregatedConfigStats) => number) =>
          matches > 0 ? items.reduce((s, x) => s + fn(x) * x.matches, 0) / matches : 0;
        const lossBreakdown: Record<string, number> = {};
        for (const x of items) {
          for (const [k, v] of Object.entries(x.lossBreakdown)) {
            lossBreakdown[k] = (lossBreakdown[k] || 0) + v;
          }
        }
        return {
          teamSize,
          label: `${teamSize}v${teamSize}`,
          matches,
          wins,
          draws,
          losses,
          winRate: matches > 0 ? wins / matches : 0,
          winRateCi95Low: ciLow,
          winRateCi95High: ciHigh,
          goalsFor,
          goalsAgainst,
          avgGoalDiff: matches > 0 ? (goalsFor - goalsAgainst) / matches : 0,
          shotConversionRate: wAvg((x) => x.shotConversionRate),
          interceptionsPerMatch: wAvg((x) => x.interceptionsPerMatch),
          passingAccuracy: wAvg((x) => x.passingAccuracy),
          possessionPct: wAvg((x) => x.possessionPct),
          defensiveEffectiveness: wAvg((x) => x.defensiveEffectiveness),
          preventableMistakesPerMatch: wAvg((x) => x.preventableMistakesPerMatch),
          avgDecisionLatencyUs: wAvg((x) => x.avgDecisionLatencyUs),
          worstDecisionLatencyUs: Math.max(...items.map((x) => x.worstDecisionLatencyUs)),
          simTicksPerSec: wAvg((x) => x.simTicksPerSec),
          matchesPerSec: wAvg((x) => x.matchesPerSec),
          totalSimTicks: items.reduce((s, x) => s + x.totalSimTicks, 0),
          totalWallMs: items.reduce((s, x) => s + x.totalWallMs, 0),
          generalOppWinRate: wAvg((x) => x.generalOppWinRate),
          structuredOppWinRate: wAvg((x) => x.structuredOppWinRate),
          lossBreakdown,
        };
      });
    const totalMatches = configs.reduce((s, c) => s + c.matches, 0);
    const totalWins = configs.reduce((s, c) => s + c.wins, 0);
    const totalGoalDiff = configs.reduce((s, c) => s + (c.goalsFor - c.goalsAgainst), 0);
    const lowestConfigWinRate = configs.reduce((m, c) => Math.min(m, c.winRate), 1);
    const merged: BenchmarkSuiteResult = {
      label,
      timestamp: new Date().toISOString(),
      baseSeed: parts[0]?.baseSeed ?? 0,
      opponentDifficulty: parts[0]?.opponentDifficulty ?? "pro",
      matchesPerConfig: configs[0]?.matches ?? 0,
      totalMatches,
      workersUsed: Math.max(...parts.map((p) => p.workersUsed)),
      wallDurationSec: Number(parts.reduce((s, p) => s + p.wallDurationSec, 0).toFixed(2)),
      overallWinRate: totalMatches > 0 ? totalWins / totalMatches : 0,
      lowestConfigWinRate,
      overallAvgGoalDiff: totalMatches > 0 ? totalGoalDiff / totalMatches : 0,
      peakMemoryRssMb: Math.max(...parts.map((p) => p.peakMemoryRssMb)),
      peakHeapUsedMb: Math.max(...parts.map((p) => p.peakHeapUsedMb)),
      configs,
    };
    console.log(formatSummaryTable(merged));
    saveBenchmarkArtifacts(merged, outDir, outName);
    console.log(`Merged ${parts.length} shards into benchmarks/kapstreme/${outName}.{json,csv}`);
  } else {
    const matchesPerConfig = Math.max(2, Number(getArg("matches", "40")));
    const startIndex = Math.max(0, Number(getArg("start-index", "0")));
    const baseSeed = Number(getArg("seed", "1337"));
    const workers = Math.max(1, Number(getArg("workers", String(Math.min(4, Math.max(1, os.cpus().length))))));
    const maxMemoryMb = Math.max(256, Number(getArg("max-memory-mb", "1536")));
    const label = getArg("label", "kapstreme_v1");
    const outName = getArg("out", "");
    const opp = getArg("opponent", "pro") as BotDifficulty;
    const modesArg = getArg("modes", "1,2,3,4,5");
    const teamSizes = modesArg
      .split(",")
      .map((s) => Number(s.trim()))
      .filter((n): n is 1 | 2 | 3 | 4 | 5 => n >= 1 && n <= 5);

    runBenchmarkSuite({
      matchesPerConfig,
      startIndex,
      baseSeed,
      workers,
      maxMemoryMb,
      opponentDifficulty: opp,
      scoreLimit: 3,
      timeLimit: 180,
      maxOvertimeSec: 60,
      teamSizes: teamSizes.length > 0 ? teamSizes : [1, 2, 3, 4, 5],
      label,
    })
      .then((res) => {
        console.log(formatSummaryTable(res));
        if (outName) {
          saveBenchmarkArtifacts(res, path.resolve(process.cwd(), "benchmarks/kapstreme"), outName);
          console.log(`Saved benchmark artifacts to benchmarks/kapstreme/${outName}.{json,csv}`);
        }
      })
      .catch((err) => {
        console.error("Benchmark failed:", err);
        process.exitCode = 1;
      });
  }
}
