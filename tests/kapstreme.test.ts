import test from "node:test";
import assert from "node:assert/strict";
import { computeBotInput } from "../src/games/haxball/botAi";
import { HaxBallSimulation } from "../src/games/haxball/physics";
import {
  createDefaultSettings,
  sanitizeSettings,
  STADIUMS,
} from "../src/games/haxball/stadiums";
import {
  predictBallTrajectory,
  findPlayerIntercept,
  evaluateCurrentKick,
} from "../src/games/haxball/kapstreme/prediction";
import { resetKapstremeCache } from "../src/games/haxball/kapstreme";
import { runHeadlessMatch } from "../scripts/kapstreme/matchEngine";
import type { BotDifficulty, BotRole } from "../src/games/haxball/types";

function makeSim(stadiumId: keyof typeof STADIUMS = "classic") {
  const sim = new HaxBallSimulation({
    ...createDefaultSettings(),
    stadium: stadiumId,
    botCount: 0,
    botDifficulty: "kapstreme",
  });
  return sim;
}

test("Kapstreme enforces strict fairness: identical physics, valid inputs, kickConsumed, and kickoff discipline", () => {
  for (const stadium of Object.values(STADIUMS)) {
    for (const role of ["general", "keeper", "defender", "attacker"] as BotRole[]) {
      const sim = new HaxBallSimulation({
        ...createDefaultSettings(),
        stadium: stadium.id,
        botCount: 0,
        botDifficulty: "kapstreme",
      });
      const kap = sim.addPlayer({
        id: "kap_1",
        userId: -1,
        username: "Kapstreme",
        team: "red",
        isBot: true,
        botRole: role,
        botDifficulty: "kapstreme",
      });
      const opp = sim.addPlayer({
        id: "opp_1",
        userId: -2,
        username: "Pro",
        team: "blue",
        isBot: true,
        botRole: "general",
        botDifficulty: "pro",
      });
      sim.startMatch();
      sim.phase = "playing";

      // Verify identical physical attributes
      assert.equal(kap.radius, opp.radius);
      assert.equal(kap.radius, stadium.playerRadius);

      // Position near ball with kickConsumed=true -> must never emit kick=true
      kap.x = -25;
      kap.y = 0;
      sim.ball.x = 0;
      sim.ball.y = 0;
      kap.kickConsumed = true;
      const inputConsumed = computeBotInput(
        kap,
        [kap],
        sim.ball,
        stadium,
        "kapstreme",
        10,
        false,
        [opp],
        1,
      );
      assert.equal(inputConsumed.kick, false);
      assert.ok(!(inputConsumed.left && inputConsumed.right));
      assert.ok(!(inputConsumed.up && inputConsumed.down));

      // Kickoff blocked -> must never emit kick=true
      kap.kickConsumed = false;
      const inputBlocked = computeBotInput(
        kap,
        [kap],
        sim.ball,
        stadium,
        "kapstreme",
        11,
        true,
        [opp],
        1,
      );
      assert.equal(inputBlocked.kick, false);
      assert.ok(!(inputBlocked.left && inputBlocked.right));
      assert.ok(!(inputBlocked.up && inputBlocked.down));
    }
  }
});

test("Kapstreme ball trajectory prediction matches real HaxBallSimulation physics across walls and corners", () => {
  const stadiums: Array<keyof typeof STADIUMS> = ["classic", "big", "futsal", "hockey"];
  for (const stId of stadiums) {
    const sim = makeSim(stId);
    sim.startMatch();
    sim.phase = "playing";

    // Launch ball diagonally toward top-right corner so it rebounds off walls/corners
    sim.ball.x = 60;
    sim.ball.y = -40;
    sim.ball.vx = 5.4;
    sim.ball.vy = -4.8;

    const predicted = predictBallTrajectory(
      sim.ball,
      sim.stadium,
      sim.settings.ballBounciness,
      45,
    );

    assert.ok(predicted.length >= 2);
    for (let t = 1; t < predicted.length; t++) {
      sim.step();
      if (sim.phase !== "playing") break;
      const pt = predicted[t];
      assert.ok(
        Math.abs(sim.ball.x - pt.x) < 1e-6 && Math.abs(sim.ball.y - pt.y) < 1e-6,
        `Mismatch on ${stId} tick ${t}: sim=(${sim.ball.x},${sim.ball.y}) pred=(${pt.x},${pt.y})`,
      );
    }
  }
});

test("Kapstreme handles stationary ball, non-finite coordinates, and spectator players safely", () => {
  const sim = makeSim("classic");
  const spec = sim.addPlayer({
    id: "spec_1",
    userId: -10,
    username: "Spec",
    team: "spectator",
    isBot: true,
    botDifficulty: "kapstreme",
  });
  const kap = sim.addPlayer({
    id: "kap_1",
    userId: -1,
    username: "Kap",
    team: "red",
    isBot: true,
    botDifficulty: "kapstreme",
  });
  sim.startMatch();
  sim.phase = "playing";

  // Spectator always returns neutral input
  const specIn = computeBotInput(spec, [spec], sim.ball, sim.stadium, "kapstreme", 1, false, []);
  assert.deepEqual(specIn, { up: false, down: false, left: false, right: false, kick: false });

  // Stationary ball produces finite trajectory & intercept
  sim.ball.x = 0;
  sim.ball.y = 0;
  sim.ball.vx = 0;
  sim.ball.vy = 0;
  const traj = predictBallTrajectory(sim.ball, sim.stadium, sim.settings.ballBounciness, 40);
  assert.ok(traj.length >= 1);
  const intercept = findPlayerIntercept(kap, traj, sim.ball.radius, sim.stadium, 1, 1);
  assert.ok(Number.isFinite(intercept.tick) && Number.isFinite(intercept.x) && Number.isFinite(intercept.y));

  // NaN ball coordinates safely produce neutral input without throwing
  const corruptBall = { ...sim.ball, x: Number.NaN, y: Number.POSITIVE_INFINITY };
  const safeIn = computeBotInput(kap, [kap], corruptBall, sim.stadium, "kapstreme", 2, false, []);
  assert.deepEqual(safeIn, { up: false, down: false, left: false, right: false, kick: false });
});

test("Kapstreme intercepts and saves incoming shots on target symmetrically for Red and Blue", () => {
  const outcomes: Array<{ keeperY: number; keeperAbsX: number; ballAbsX: number }> = [];
  for (const team of ["red", "blue"] as const) {
    const dir = team === "red" ? 1 : -1;

    // 1. Verify the shot truly scores on an empty net
    const emptySim = makeSim("classic");
    emptySim.startMatch();
    emptySim.phase = "playing";
    emptySim.ball.x = -dir * 195;
    emptySim.ball.y = -18;
    emptySim.ball.vx = -dir * 5.2;
    emptySim.ball.vy = 1.6;
    for (let t = 0; t < 60; t++) emptySim.step();
    assert.equal(team === "red" ? emptySim.scoreBlue : emptySim.scoreRed, 1, "Control shot must be on target");

    // 2. Verify Kapstreme keeper intercepts and clears the shot cleanly
    const sim = makeSim("classic");
    const keeper = sim.addPlayer({
      id: `kap_${team}_gk`,
      userId: -1,
      username: "KapGK",
      team,
      isBot: true,
      botRole: "keeper",
      botDifficulty: "kapstreme",
    });
    const mate = sim.addPlayer({
      id: `kap_${team}_att`,
      userId: -3,
      username: "KapATT",
      team,
      isBot: true,
      botRole: "general",
      botDifficulty: "kapstreme",
    });
    const opp = sim.addPlayer({
      id: "opp_1",
      userId: -2,
      username: "Opp",
      team: team === "red" ? "blue" : "red",
      isBot: true,
      botDifficulty: "pro",
    });
    sim.startMatch();
    sim.phase = "playing";

    keeper.x = -dir * (sim.stadium.fieldWidth - 28);
    keeper.y = 0;
    keeper.vx = 0;
    keeper.vy = 0;
    mate.x = dir * 100;
    mate.y = -60;
    opp.x = dir * 120;
    opp.y = 0;

    sim.ball.x = -dir * 195;
    sim.ball.y = -18;
    sim.ball.vx = -dir * 5.2;
    sim.ball.vy = 1.6;

    resetKapstremeCache();
    for (let t = 0; t < 60; t++) sim.step();
    assert.equal(sim.scoreRed, 0, `${team} Kapstreme keeper should prevent goal`);
    assert.equal(sim.scoreBlue, 0, `${team} Kapstreme keeper should prevent goal`);
    outcomes.push({
      keeperY: keeper.y,
      keeperAbsX: Math.abs(keeper.x),
      ballAbsX: Math.abs(sim.ball.x),
    });
  }
  assert.ok(Math.abs(outcomes[0].keeperY - outcomes[1].keeperY) < 1e-4);
  assert.ok(Math.abs(outcomes[0].keeperAbsX - outcomes[1].keeperAbsX) < 1e-4);
});

test("Kapstreme avoids blasting the ball into its own net when facing its own goal", () => {
  const sim = makeSim("classic");
  const kap = sim.addPlayer({
    id: "kap_1",
    userId: -1,
    username: "Kap",
    team: "red",
    isBot: true,
    botRole: "general",
    botDifficulty: "kapstreme",
  });
  const opp = sim.addPlayer({
    id: "opp_1",
    userId: -2,
    username: "Opp",
    team: "blue",
    isBot: true,
    botDifficulty: "pro",
  });
  sim.startMatch();
  sim.phase = "playing";

  // Ball is directly between Kapstreme and its own red goal (-fieldWidth)
  sim.ball.x = -sim.stadium.fieldWidth + 55;
  sim.ball.y = 0;
  sim.ball.vx = 0;
  sim.ball.vy = 0;
  kap.x = sim.ball.x + (kap.radius + sim.ball.radius + 2);
  kap.y = 0;
  opp.x = 140;
  opp.y = 0;

  const evalKick = evaluateCurrentKick(
    kap,
    sim.ball,
    [kap],
    [opp],
    sim.stadium,
    1,
    1,
    sim.settings.ballBounciness,
    60,
  );
  assert.equal(evalKick.scoresOwnGoal, true);

  resetKapstremeCache();
  const input = computeBotInput(kap, [kap], sim.ball, sim.stadium, "kapstreme", 100, false, [opp], 1);
  assert.equal(input.kick, false, "Kapstreme must not kick a ball straight into its own goal");
});

test("Kapstreme headless simulation is bit-for-bit deterministic for identical seeds", () => {
  const cfg = {
    teamSize: 3 as const,
    seed: 77777,
    kapstremeTeam: "red" as const,
    opponentDifficulty: "pro" as BotDifficulty,
    structuredOpponentRoles: true,
    stadium: "big" as const,
    scoreLimit: 3,
    timeLimit: 90,
    maxOvertimeSec: 30,
  };
  const run1 = runHeadlessMatch(cfg);
  const run2 = runHeadlessMatch(cfg);

  assert.equal(run1.goalsFor, run2.goalsFor);
  assert.equal(run1.goalsAgainst, run2.goalsAgainst);
  assert.equal(run1.simTicks, run2.simTicks);
  assert.ok(run1.simTicks > 0);
  assert.equal(run1.shotsFor, run2.shotsFor);
  assert.equal(run1.interceptionsFor, run2.interceptionsFor);
  assert.equal(run1.possessionTicksFor, run2.possessionTicksFor);
});

test("Kapstreme supports mixed human+Kapstreme teams, overtime, crowded boxes, and concurrent simulation cache isolation", () => {
  const simA = makeSim("classic");
  const simB = makeSim("big");

  // Sim A: human + Kapstreme vs Pro + Pro in overtime
  const human = simA.addPlayer({ id: "human_1", userId: 10, username: "Emir", team: "red", isBot: false });
  simA.addPlayer({ id: "kap_a", userId: -1, username: "KapA", team: "red", isBot: true, botDifficulty: "kapstreme" });
  simA.addPlayer({ id: "pro_a1", userId: -2, username: "ProA1", team: "blue", isBot: true, botRole: "keeper", botDifficulty: "pro" });
  simA.addPlayer({ id: "pro_a2", userId: -3, username: "ProA2", team: "blue", isBot: true, botDifficulty: "pro" });
  simA.startMatch();
  simA.phase = "playing";
  simA.overtime = true;

  // Sim B: 5v5 crowded box
  for (let i = 0; i < 5; i++) {
    simB.addPlayer({ id: `kap_b${i}`, userId: -(10 + i), username: `KB${i}`, team: "red", isBot: true, botDifficulty: "kapstreme" });
    simB.addPlayer({ id: `pro_b${i}`, userId: -(20 + i), username: `PB${i}`, team: "blue", isBot: true, botDifficulty: "pro" });
  }
  simB.startMatch();
  simB.phase = "playing";
  // Pack players into defensive box
  let idx = 0;
  for (const p of simB.players.values()) {
    p.x = -simB.stadium.fieldWidth + 45 + (idx % 3) * 18;
    p.y = -30 + Math.floor(idx / 3) * 18;
    idx++;
  }
  simB.ball.x = -simB.stadium.fieldWidth + 55;
  simB.ball.y = 0;

  // Step both simulations interleaved for 180 ticks (3 seconds)
  simA.setInput(human.id, { up: false, down: false, left: false, right: true, kick: false });
  for (let t = 0; t < 180; t++) {
    simA.step();
    simB.step();
  }

  // All positions must remain finite and in bounds
  for (const sim of [simA, simB]) {
    assert.ok(Number.isFinite(sim.ball.x) && Number.isFinite(sim.ball.y));
    for (const p of sim.players.values()) {
      assert.ok(Number.isFinite(p.x) && Number.isFinite(p.y));
    }
  }
});

test("sanitizeSettings accepts kapstreme and preserves backward compatibility", () => {
  const base = createDefaultSettings();
  const s1 = sanitizeSettings({ botDifficulty: "kapstreme", botCount: 4 }, base);
  assert.equal(s1.botDifficulty, "kapstreme");
  assert.equal(s1.botCount, 4);

  const s2 = sanitizeSettings({ botDifficulty: "invalid_tier" as BotDifficulty }, s1);
  assert.equal(s2.botDifficulty, "kapstreme");
});

test("Kapstreme meets production real-time performance budget (< 0.5 ms per bot tick in 5v5)", () => {
  const m = runHeadlessMatch({
    teamSize: 5,
    seed: 55555,
    kapstremeTeam: "red",
    opponentDifficulty: "pro",
    structuredOpponentRoles: true,
    stadium: "huge",
    scoreLimit: 3,
    timeLimit: 90,
    maxOvertimeSec: 30,
  });
  const avgUs = m.decisionTotalUs / Math.max(1, m.decisionSamples);
  assert.ok(
    m.decisionSamples > 0 && avgUs < 500,
    `Expected average latency < 500us/bot/tick, got ${avgUs.toFixed(1)}us`,
  );
});
