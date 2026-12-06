# Kapstreme AI — Engineering, Optimization & Benchmark Validation Report

## 1. Executive Summary

**Kapstreme** is the new highest AI difficulty tier in **KapsBall** (KapsApp's 2D HaxBall-style multiplayer football game). Built exclusively on legitimate physics prediction, tactical planning, utility-based kick evaluation, and coordinated multi-agent role allocation—with **zero stat boosts or unfair advantages**—Kapstreme decisively outperforms existing `Pro` bots across every supported team size (`1v1`, `2v2`, `3v3`, `4v4`, and `5v5`).

In an independent **5,000-match final validation suite** (`1,000` matches per team size, validation seed `90001`, completely separate from all development and parameter-tuning seeds):

- **Overall Win Rate**: **89.16%** (`4,458` wins, `406` draws, `136` losses — **97.28% unbeaten rate**)
- **Lowest Team-Size Win Rate**: **84.20%** (`5v5`, 95% Wilson CI: `81.81%–86.33%`), up **+71.70 percentage points** from initial `baseline_v1` (`12.50%`)
- **Win Rate vs. Standard Production (General-Role) Pro Bots**: **99.27%** (`2,978 / 3,000` matches; **100.00%** in `3v3`, `4v4`, and `5v5`)
- **Win Rate vs. Structured-Role Pro Bots** (dedicated Pro `keeper` + `defender` + `attacker` rosters): **74.00%** (`1,480 / 2,000` matches, with most remaining matches ending in low-scoring draws rather than losses)
- **Total Goals**: **11,430 scored vs. 649 conceded** (**+2.16** average goal differential per match; **17.6 : 1** goal ratio)
- **Real-Time Efficiency**: **20.3–21.8 µs/bot/tick** average decision latency (`~0.021 ms`, `< 0.15%` of a 60 Hz frame budget)

---

## 2. Strict Fairness & Architecture Guarantees

Kapstreme obeys every rule of KapsBall identically to human players and `easy` / `normal` / `pro` bots:

- **Identical Physics**: Same `playerAcceleration`, `playerDamping`, `kickStrength`, `playerRadius`, `kickReach`, collision restitution, and `kickConsumed` release requirement in `src/games/haxball/physics.ts`.
- **Legitimate Inputs Only**: Returns standard boolean `{ up, down, left, right, kick }` inputs—never opposing keys (`up && down` or `left && right`), never kicks while `kickoffBlocked` or `kickConsumed` is true.
- **Legitimate State Only**: Uses only observable entities (ball position/velocity, active players, stadium geometry, scoreboard/clock context) and zero hidden server state.
- **Preserved Legacy Tiers**: `easy`, `normal`, and `pro` bots in `src/games/haxball/botAi.ts` remain bit-for-bit untouched.
- **Production Isolation**: All headless benchmarking and parameter-optimization scripts live strictly under `scripts/kapstreme/` and `benchmarks/kapstreme/` and never execute inside the production web server or touch the database.

---

## 3. Codebase & Pro-Bot Weakness Analysis

Initial inspection of `src/games/haxball/physics.ts` and `src/games/haxball/botAi.ts` revealed five structural limitations in existing `Pro` bots:

1. **Linear Ball Leading Without Wall/Corner Physics**: `Pro` leads the ball using `ball.x + ball.vx * lead` without simulating wall bounces, rounded stadium corners, or goalpost deflections, causing mistimed interceptions on angled shots and bank rebounds.
2. **Linear Goalkeeper Projection**: `Pro` keepers project `onTarget` linearly (`ball.y + ball.vy * crossFrames`) and ignore touchline wall bounces until *after* impact—creating a decisive tactical opening for wall-bank shots and cross-box one-touch passes.
3. **Static Roster Indexing Without Dynamic Role Assignment**: `Pro` assigns behavior using static alphabetical player-ID sorting rather than real-time interception arrival times, leaving teammates chasing the same ball or abandoning goal cover during transitions.
4. **No Multi-Step Kick Outcome Simulation**: `Pro` checks only basic vector cosine alignment (`kickAlignCos = 0.72`) rather than simulating whether a kick clears defenders, threatens own goal, or reaches an open teammate.
5. **No Game-State Adaptation**: `Pro` plays identically whether leading by 2 goals with 20 seconds left, trailing late, or playing sudden-death golden-goal overtime.

---

## 4. Kapstreme Intelligence System Architecture

Implemented cleanly under `src/games/haxball/kapstreme/`:

| Module | Responsibility |
| --- | --- |
| `prediction.ts` | Exact KapsBall virtual ball physics (`stepVirtualBall`, `predictBallTrajectory` with stadium-adaptive 64–110 tick horizon), velocity/turn-aware arrival estimator (`estimatePlayerArrivalTicks`), earliest intercept finder (`findPlayerIntercept`), and full multi-tick kick simulator (`evaluateCurrentKick`, `evaluatePlannedKickVector`) with early exit on negligible velocity and optional pass-skipping for hot-path speed. |
| `steering.ts` | Full-throttle 8-way bang-bang `"sprint"` steering for maximum acceleration, velocity-compensated `"arrive"` / `"hold"` braking, and 5.2-tick `avoidBall` wrap-around navigation to prevent accidental own-goal nudges. |
| `tactics.ts` | Per-tick cached team planner (`getOrBuildTeamFramePlan`), adaptive tactical mode state machine with hysteresis (`balanced`, `aggressive`, `possession`, `defensive`, `counterattack`, `late_pressure`), and exact minimum-cost dynamic role assignment (`primary_attacker`, `goal_protector`, `support_attacker`, `midfield_sweeper`, `wide_flanker`) using exhaustive DFS (`N ≤ 5`) or greedy + 2-opt (`N > 5`). |
| `index.ts` | Context-aware decision engine integrating 7-target direct goal scanning, 6-target wall-bank shot solver, one-touch cross-box pass leading, 7-angle kickoff scanner, surgical 1v1 dueling, zero-own-goal goalkeeper recovery, 2v2 midfield sweeper discipline, 4v4/5v5 box-overload attack waves, and wall-pin deadlock breaking. |
| `types.ts` | Typed parameter schema and optimizer-verified `DEFAULT_KAPSTREME_PARAMS`. |

---

## 5. Iterative Optimization Progression

Every engineering change was benchmarked on a deterministic 200-match dev suite (`40` matches per team size, `seed=1001`, 50% General-Role Pro + 50% Structured-Role Pro, side-swapped across varied stadiums):

| Version | Overall Win% | Lowest Mode Win% | Avg GD | Key Architectural Change / Finding |
| --- | ---: | ---: | ---: | --- |
| `baseline_v1` | 32.00% | 12.50% (1v1) | +0.14 | Initial prototype; overly cautious `arrive` braking and conservative kick alignment let Pro win ball races. |
| `iter_v2` | 56.00% | 45.00% (3v3) | +1.19 | Added full-throttle 8-way `"sprint"` steering and faster intercept chasing. |
| `iter_v3` | 83.00% | 70.00% (5v5) | +2.08 | Added exact minimum-cost dynamic role assignment, anti-own-goal 5.2-tick wrap-around, and direct 7-corner finishing. |
| `iter_v4` *(reverted)* | 75.00% | 62.50% (5v5) | +1.82 | **Rejected**: Overly conservative shot thresholds + reckless 2v2 keeper overload lowered scoring and increased draws. |
| `iter_v5` *(reverted)* | 63.00% | 47.50% (4v4) | +1.32 | **Rejected**: Slow wide-flank dribbling raised possession (~80%) but cut goals in half because kicks travel 2.2× faster than player sprint speed. |
| `iter_v6` | 85.00% | 77.50% (4v4) | +2.08 | Restored high-tempo shooting + added 6-target wall-bank solver exploiting Pro keeper linear projection. |
| `iter_v7` | 86.00% | 75.00% (5v5) | +2.05 | Fixed `prediction.ts` pass-interception bug (`oppInterceptedSoFar`) + adjacent teammate block check (`t ≤ 6`). |
| `iter_v8` | 90.50% | 82.50% (4v4) | +2.08 | Restored 1v1 surgical split (`40-0-0`, `120-1` GF-GA) + fast rebound handoff when `ballSpeed > 2.1`. |
| `iter_v9` | 88.50% | 77.50% (2v2) | +2.25 | Applied 4-round automated optimizer checkpoint parameters (`seed=2026`, improved tuning-seed incumbent from `70%` lowest / `81%` overall to `80%` lowest / `91%` overall); new record Avg GD `+2.25`. |
| `iter_v10` *(final)* | **89.50%** | **80.00%** (4v4) | **+2.25** | Tightened 2v2 keeper rush discipline (`2v2` +5.0% to `82.5%`) + hot-path CPU optimizations cutting latency from `27–52 µs` down to `17.6–23.3 µs` in team modes. |

---

## 6. Independent 5,000-Match Final Validation Results

- **Command / Seed**: Validation seed `90001` (`1,000` independent matches per team size, `5,000` total, 4 worker threads, 1,400 MB worker cap, `scoreLimit=3`, `timeLimit=180s`, `maxOvertimeSec=60s`, alternating sides and alternating General-Role vs. Structured-Role `Pro` opponents).
- **Artifacts**: `benchmarks/kapstreme/final_validation_5000.json` and `benchmarks/kapstreme/final_validation_5000.csv`.
- **Total Wall Time**: `1,863.39 s` across 4 workers | **Peak Memory**: `347.4 MB` RSS.

### 6.1 Summary Table Across All Team Sizes

| Mode | Matches | W–D–L | Win Rate | 95% Wilson CI | Unbeaten% | GF–GA (Avg GD) | vs. General Pro | vs. Structured Pro |
| --- | ---: | :---: | ---: | :---: | ---: | :---: | ---: | ---: |
| **1v1** | 1,000 | 981–1–18 | **98.10%** | 97.05% – 98.78% | 98.20% | 2,943–85 (+2.86) | 98.10% | N/A |
| **2v2** | 1,000 | 866–110–24 | **86.60%** | 84.35% – 88.57% | 97.60% | 2,097–313 (+1.78) | 99.40% | 73.80% |
| **3v3** | 1,000 | 914–63–23 | **91.40%** | 89.50% – 92.98% | 97.70% | 2,281–98 (+2.18) | 100.00% | 82.80% |
| **4v4** | 1,000 | 855–115–30 | **85.50%** | 83.18% – 87.55% | 97.00% | 2,027–53 (+1.97) | 100.00% | 71.03% |
| **5v5** | 1,000 | 842–117–41 | **84.20%** | 81.81% – 86.33% | 95.90% | 2,082–100 (+1.98) | 100.00% | 68.41% |
| **TOTAL** | **5,000** | **4,458–406–136** | **89.16%** | **88.27% – 89.99%** | **97.28%** | **11,430–649 (+2.16)** | **99.27%** | **74.00%** |

### 6.2 Tactical, Defensive & Runtime Efficiency Metrics

| Mode | Shot Conv% | Interceptions / Match | Pass Acc% | Possession% | Defensive Eff% | Mistakes / Match | Avg Latency (µs/bot) | Sim Speed (ticks/s) |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| **1v1** | 17.51% | 29.06 | — | 70.79% | 99.66% | 0.013 | 21.76 µs | 23,661 |
| **2v2** | 6.24% | 43.46 | 15.12% | 59.50% | 99.13% | 0.047 | 21.15 µs | 11,843 |
| **3v3** | 5.54% | 38.42 | 29.96% | 70.40% | 99.72% | 0.046 | 21.23 µs | 7,994 |
| **4v4** | 4.86% | 41.17 | 27.15% | 70.88% | 99.84% | 0.024 | 20.71 µs | 6,073 |
| **5v5** | 3.98% | 41.44 | 38.40% | 71.85% | 99.70% | 0.063 | 20.27 µs | 5,003 |

### 6.3 Honest Limitations & Realistic Ceiling Analysis

- **Structured-Role Pro Goalkeepers in High-Density Modes (`4v4`/`5v5`)**: Against standard production `Pro` teams (`general` role), Kapstreme wins **99.27%** overall and **100.00%** across 1,500 matches in `3v3–5v5`. Against hand-configured structured `Pro` teams parking a dedicated goalkeeper plus two defenders inside a crowded goal mouth on `big` / `huge` stadiums, physical body-blocking creates a natural draw rate (`11.5%–11.7%` draws in `4v4`/`5v5`), even though Kapstreme holds `~71%` possession and concedes only `0.05–0.10` goals per match (`3.0%–4.1%` loss rate).
- **Rare Own-Goal Deflections in Crowded Boxes**: In `5v5`, `62` of the `100` goals conceded across `1,000` matches (`0.062/match`) came from chaotic multi-body pinball deflections inside the defensive box when multiple discs collide simultaneously. Strict physics fairness prevents teleporting or overriding momentum during multi-disc collisions.

---

## 7. UI, Persistence & Test Verification

- **UI Integration**:
  - `HaxBallCustomizePanel.tsx`: Added **Kapstreme** as the highest tier (`Kolay`, `Normal`, `Pro`, `Kapstreme`) with distinct amber visual highlight, accessible `aria-pressed` segmented controls, and the official description: *"The ultimate KapsBall AI. Advanced prediction, adaptive tactics, exceptional precision, and coordinated team intelligence."*
  - `HaxBallLobbyBrowser.tsx`: Displays active bot count and difficulty (highlighting `Kapstreme`) in room list metadata and supports searching rooms by bot difficulty.
  - `HaxBallGame.tsx`: Displays active bot count and difficulty in the in-room lobby header and persists user `draftSettings` (sanitized via `sanitizeSettings`) in `localStorage`.
- **Automated Tests (`46 / 46` passing, `0` failures)**:
  - All 37 pre-existing HaxBall tests (`tests/haxball*.test.ts`) pass unchanged, confirming full backward compatibility for `easy`, `normal`, `pro`, `botCount`, `botRoles`, replays, display, and match reports.
  - Added 9 dedicated test suites in `tests/kapstreme.test.ts` verifying strict fairness, exact ball-trajectory physics accuracy across walls/corners, Red/Blue mirror-symmetric shot saving, own-goal prevention, bit-for-bit seed determinism, mixed human+Kapstreme teams, overtime/crowded-box stability, concurrent simulation cache isolation, settings sanitizer compatibility, and `< 0.5 ms` real-time latency budget.

---

## 8. File Inventory

### Created Files
- `src/games/haxball/kapstreme/types.ts` — Parameter schema, tactical types, and optimizer-verified defaults.
- `src/games/haxball/kapstreme/prediction.ts` — Exact virtual ball physics, arrival estimator, intercept scanner, and kick evaluator.
- `src/games/haxball/kapstreme/steering.ts` — Optimal 8-way sprint/arrive/hold steering and anti-own-goal wrap-around.
- `src/games/haxball/kapstreme/tactics.ts` — Per-tick cached team planner, adaptive mode state machine, and optimal dynamic role assignment.
- `src/games/haxball/kapstreme/index.ts` — Main Kapstreme AI decision controller.
- `scripts/kapstreme/matchEngine.ts` — Seeded headless match runner, Wilson 95% CI, loss diagnostics, and telemetry.
- `scripts/kapstreme/worker.ts` — Bounded-memory worker-thread match executor.
- `scripts/kapstreme/benchmark.ts` — Multi-worker CLI benchmark & shard merger exporting JSON/CSV.
- `scripts/kapstreme/optimize.ts` — Automated checkpointed coordinate-search parameter optimizer with regression guards.
- `tests/kapstreme.test.ts` — Unit, fairness, trajectory, determinism, edge-case, and performance tests.
- `benchmarks/kapstreme/final_validation_5000.{json,csv}` (plus `baseline_v1`, `iter_v2..v10`, `optimizer_checkpoint.json`).
- `docs/KAPSTREME_BENCHMARK_REPORT.md` — This report.

### Modified Files
- `src/games/haxball/types.ts` — Added `"kapstreme"` to `BotDifficulty`, optional `botDifficulty` on `HaxPlayerEntity` & `HaxRoomSummary`, and `HaxBotMatchContext`.
- `src/games/haxball/stadiums.ts` — Updated `sanitizeSettings` to validate `"kapstreme"`.
- `src/games/haxball/physics.ts` — Added per-player `botDifficulty` support and passed legitimate `HaxBotMatchContext` into `computeBotInput`.
- `src/games/haxball/botAi.ts` — Routed `"kapstreme"` to `computeKapstremeInput` while preserving `easy`, `normal`, and `pro` unchanged.
- `src/server/haxballServer.ts` — Exposed `botDifficulty` in `getRoomSummaries()`.
- `src/components/games/haxball/HaxBallCustomizePanel.tsx` — Added Kapstreme selector tier, labels, and descriptions.
- `src/components/games/haxball/HaxBallLobbyBrowser.tsx` — Displayed bot difficulty in room rows and room search.
- `src/components/games/haxball/HaxBallGame.tsx` — Displayed active bot difficulty in room header and persisted sanitized `draftSettings`.

---

## 9. Reproduction & Operational Commands

```bash
# Run all HaxBall + Kapstreme automated tests
node --import tsx --test tests/haxball*.test.ts tests/kapstreme.test.ts

# Run quick 200-match dev benchmark (40 per team size)
node --import tsx scripts/kapstreme/benchmark.ts --matches 40 --seed 1001 --workers 4 --label dev_check

# Run full 5,000-match independent validation (1,000 per team size, seed 90001)
node --import tsx scripts/kapstreme/benchmark.ts --matches 1000 --seed 90001 --workers 4 --max-memory-mb 1400 --label kapstreme_final_validation_5000 --out final_validation_5000

# Run automated checkpointed parameter optimizer
node --import tsx scripts/kapstreme/optimize.ts --matches 20 --seed 2026 --rounds 4 --workers 4
```

**Rollback Note**: Because `kapstreme` is isolated in `src/games/haxball/kapstreme/` and legacy `easy` / `normal` / `pro` tiers are untouched, reverting Kapstreme requires zero database migrations and cannot impact existing saved settings (`sanitizeSettings` safely falls back to `normal` for unknown strings).
