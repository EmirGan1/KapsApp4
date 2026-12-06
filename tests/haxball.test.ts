import test from "node:test";
import assert from "node:assert/strict";
import { HaxBallSimulation } from "../src/games/haxball/physics";
import { createDefaultSettings, sanitizeSettings, STADIUMS } from "../src/games/haxball/stadiums";
import { HaxBallServerManager } from "../src/server/haxballServer";

function createFakeIo() {
  const emitted: Array<{ room?: string; event: string; payload: any }> = [];
  const io: any = {
    emit(event: string, payload: any) {
      emitted.push({ event, payload });
    },
    to(room: string) {
      return {
        emit(event: string, payload: any) {
          emitted.push({ room, event, payload });
        },
      };
    },
    sockets: {
      sockets: new Map(),
    },
  };
  return { io, emitted };
}

test("HaxBall physics: kickoff barrier blocks defending team until kickoff team touches ball, and edge-triggered kick launches ball", () => {
  const sim = new HaxBallSimulation({ ...createDefaultSettings(), botCount: 0, stadium: "classic" });
  const red = sim.addPlayer({ id: "p_red", userId: 1, username: "RedOne", team: "red" });
  const blue = sim.addPlayer({ id: "p_blue", userId: 2, username: "BlueOne", team: "blue" });
  sim.startMatch();

  assert.equal(sim.phase, "kickoff");
  assert.equal(sim.kickoffTeam, "red");

  // Defending team (blue) tries to walk left across halfway line into center circle -> blocked!
  blue.x = 120;
  blue.y = 0;
  sim.setInput("p_blue", { left: true });
  for (let i = 0; i < 90; i++) sim.step();
  assert.ok(
    blue.x >= sim.stadium.centerCircleRadius + blue.radius - 1,
    `Expected blue to stay outside center circle during red kickoff, got x=${blue.x}`,
  );
  assert.equal(sim.phase, "kickoff");

  // Red positions right beside ball and presses kick -> launches ball + transitions phase to playing
  sim.setInput("p_blue", {});
  red.x = -20;
  red.y = 0;
  red.vx = 0;
  red.vy = 0;
  sim.setInput("p_red", { kick: true });
  const evs = sim.step();

  assert.equal(sim.phase, "playing");
  assert.ok(evs.some((e) => e.type === "kick"), "Expected kick event");
  assert.ok(sim.ball.vx > 3.5, `Expected strong positive ball velocity after kick, got vx=${sim.ball.vx}`);

  // Holding kick without releasing must not re-fire kick on subsequent ticks
  red.x = sim.ball.x - 18;
  const evsHeld = sim.step();
  assert.equal(evsHeld.some((e) => e.type === "kick"), false);
});

test("HaxBall physics: ball stays inside pitch walls while players can run into outer apron", () => {
  const sim = new HaxBallSimulation({ ...createDefaultSettings(), botCount: 0, stadium: "classic" });
  const red = sim.addPlayer({ id: "p_red", userId: 1, username: "RedOne", team: "red" });
  sim.startMatch();
  sim.phase = "playing";

  // Move player upward past inner pitch line (fieldHeight=170) into outer apron (height=200)
  red.x = 0;
  red.y = -sim.stadium.fieldHeight + 5;
  sim.setInput("p_red", { up: true });
  for (let i = 0; i < 45; i++) sim.step();
  assert.ok(
    red.y < -sim.stadium.fieldHeight,
    `Expected player to cross pitch touchline into outer apron, got y=${red.y}`,
  );
  assert.ok(
    red.y >= -sim.stadium.height + red.radius - 0.5,
    `Expected player clamped to outer wall, got y=${red.y}`,
  );

  // Shoot ball upward toward top pitch wall -> bounces back inside fieldHeight
  sim.ball.x = 0;
  sim.ball.y = -sim.stadium.fieldHeight + 20;
  sim.ball.vx = 0;
  sim.ball.vy = -8;
  for (let i = 0; i < 15; i++) sim.step();
  assert.ok(
    sim.ball.y >= -sim.stadium.fieldHeight + sim.ball.radius - 1,
    `Expected ball to stay inside pitch boundary, got y=${sim.ball.y}`,
  );
  assert.ok(sim.ball.vy > 0, `Expected ball to rebound downward, got vy=${sim.ball.vy}`);
});

test("HaxBall rules: goal detection, scorer/assist attribution, score limit win, and tie -> overtime golden goal", () => {
  const sim = new HaxBallSimulation({
    ...createDefaultSettings(),
    botCount: 0,
    scoreLimit: 2,
    timeLimit: 10,
  });
  const r1 = sim.addPlayer({ id: "r1", userId: 1, username: "Asistci", team: "red" });
  const r2 = sim.addPlayer({ id: "r2", userId: 2, username: "Golcu", team: "red" });
  sim.startMatch();
  sim.phase = "playing";

  // Simulate pass from r1 -> r2 -> goal in blue net (+X)
  sim.ball.prevTouchId = r1.id;
  sim.ball.prevTouchTeam = "red";
  sim.ball.lastTouchId = r2.id;
  sim.ball.lastTouchTeam = "red";
  sim.ball.x = sim.stadium.fieldWidth + sim.ball.radius + 2;
  sim.ball.y = 0;
  const evs = sim.step();

  assert.ok(evs.some((e) => e.type === "goal" && e.team === "red"));
  assert.equal(sim.scoreRed, 1);
  assert.equal(sim.phase, "goal_scored");
  assert.equal(sim.goalBanner?.scorerName, "Golcu");
  assert.equal(sim.goalBanner?.assistName, "Asistci");
  assert.equal(r2.goals, 1);
  assert.equal(r1.assists, 1);

  // Let goal celebration finish -> returns to kickoff for blue
  for (let i = 0; i < 300; i++) sim.step();
  assert.equal(sim.phase, "kickoff");
  assert.equal(sim.kickoffTeam, "blue");

  // Tie the game 1-1 and run clock past 10s -> triggers Overtime (Golden Goal)!
  sim.scoreBlue = 1;
  sim.phase = "playing";
  sim.elapsedSec = 9.99;
  const otEvents = sim.step();
  assert.equal(sim.overtime, true);
  assert.ok(otEvents.some((e) => e.type === "overtime"));

  // Next goal in overtime wins match after celebration!
  sim.ball.x = sim.stadium.fieldWidth + sim.ball.radius + 2;
  sim.ball.y = 0;
  sim.step();
  assert.equal(sim.scoreRed, 2);
  for (let i = 0; i < 300; i++) sim.step();
  assert.equal(sim.phase, "match_over");
  assert.equal(sim.winner, "red");
});

test("HaxBall bot AI: bots move actively toward ball and do not stall", () => {
  const sim = new HaxBallSimulation({
    ...createDefaultSettings(),
    botCount: 2,
    botDifficulty: "pro",
  });
  sim.syncBots();
  sim.startMatch();

  const bots = Array.from(sim.players.values()).filter((p) => p.isBot);
  assert.equal(bots.length, 2);
  const startPositions = bots.map((b) => ({ x: b.x, y: b.y }));

  for (let i = 0; i < 120; i++) sim.step();
  const moved = bots.some((b, i) => Math.hypot(b.x - startPositions[i].x, b.y - startPositions[i].y) > 25);
  assert.equal(moved, true, "Expected pro bots to actively move toward kickoff ball");
});

test("HaxBall settings sanitizer clamps physics, validates colors, and rejects invalid stadiums", () => {
  const base = createDefaultSettings();
  const cleaned = sanitizeSettings(
    {
      stadium: "hacked_map" as any,
      scoreLimit: 999,
      timeLimit: -50,
      kickPowerMultiplier: 99,
      playerSpeedMultiplier: 0.01,
      ballBounciness: 5,
      botCount: 100,
      redKit: { angle: 405, textColor: "javascript:alert(1)", colors: ["#FF0000", "bad", "#00FF00"] },
    },
    base,
  );
  assert.equal(cleaned.stadium, "classic");
  assert.equal(cleaned.scoreLimit, 20);
  assert.equal(cleaned.timeLimit, 0);
  assert.equal(cleaned.kickPowerMultiplier, 1.6);
  assert.equal(cleaned.playerSpeedMultiplier, 0.7);
  assert.equal(cleaned.ballBounciness, 0.95);
  assert.equal(cleaned.botCount, 6);
  assert.equal(cleaned.redKit.angle, 45);
  assert.equal(cleaned.redKit.textColor, "#FFFFFF");
  assert.deepEqual(cleaned.redKit.colors, ["#FF0000", "#00FF00"]);
  assert.ok(STADIUMS.hockey.behindGoalPlayable);
});

test("HaxBallServerManager: password rooms, host/emirgan authorization, team lock, slash commands, and host transfer", () => {
  const { io } = createFakeIo();
  const mgr = new HaxBallServerManager(io);

  // Create password-protected room
  const created = mgr.createRoomDirect("sock_host", { id: 10, username: "HostUser" }, {
    name: "Derbi Odası",
    password: "gizli",
    maxPlayers: 6,
    settings: { stadium: "big", scoreLimit: 5, botCount: 0 },
  });
  assert.equal(created.success, true);
  assert.ok(created.room);
  const code = created.room!.roomCode;
  assert.equal(created.room!.hasPassword, true);

  // Wrong password rejected
  const badJoin = mgr.joinRoomDirect("sock_p2", { id: 11, username: "PlayerTwo" }, {
    roomCode: code,
    password: "yanlis",
  });
  assert.equal(badJoin.success, false);

  // Correct password succeeds
  const goodJoin = mgr.joinRoomDirect("sock_p2", { id: 11, username: "PlayerTwo" }, {
    roomCode: code,
    password: "gizli",
  });
  assert.equal(goodJoin.success, true);

  // Non-host cannot update settings or move host
  const illegalSettings = mgr.updateSettingsDirect("sock_p2", "PlayerTwo", { stadium: "hockey" });
  assert.equal(illegalSettings.success, false);
  const illegalMove = mgr.moveTeamDirect("sock_p2", "PlayerTwo", "sock_host", "spectator");
  assert.equal(illegalMove.success, false);

  const illegalRoles = mgr.updateSettingsDirect("sock_p2", "PlayerTwo", { botRoles: {bot_1: "keeper"} });
  assert.equal(illegalRoles.success, false);
  const roles = mgr.updateSettingsDirect("sock_host", "HostUser", { botCount: 2, botRoles: {bot_1: "keeper", bot_2: "attacker"} });
  assert.equal(roles.success, true);
  assert.equal(roles.room?.snapshot.players.find(p => p.id === 'bot_1')?.botRole, 'keeper');
  const changedRoles = mgr.updateSettingsDirect("sock_host", "HostUser", { botRoles: {bot_1: "defender"} });
  assert.equal(changedRoles.room?.snapshot.players.find(p => p.id === 'bot_1')?.botRole, 'defender');

  // Host locks teams -> non-host cannot even move self
  const lockRes = mgr.updateSettingsDirect("sock_host", "HostUser", { teamsLocked: true });
  assert.equal(lockRes.success, true);
  const lockedSelfMove = mgr.moveTeamDirect("sock_p2", "PlayerTwo", "sock_p2", "spectator");
  assert.equal(lockedSelfMove.success, false);

  // Host can move anyone & change avatar via /avatar slash command
  const hostMove = mgr.moveTeamDirect("sock_host", "HostUser", "sock_p2", "blue");
  assert.equal(hostMove.success, true);
  const chatAv = mgr.handleChatDirect("sock_p2", "PlayerTwo", "/avatar 99");
  assert.equal(chatAv.success, true);

  // Host starts and stops match cleanly
  const started = mgr.startMatchDirect("sock_host", "HostUser");
  assert.equal(started.success, true);
  assert.equal(started.room?.snapshot.phase, "kickoff");
  const stopped = mgr.stopMatchDirect("sock_host", "HostUser");
  assert.equal(stopped.success, true);
  assert.equal(stopped.room?.snapshot.phase, "lobby");

  // Host leaves -> ownership transfers cleanly to PlayerTwo; then PlayerTwo leaves -> room cleaned up
  mgr.leaveRoomDirect("sock_host");
  assert.equal(mgr.getRoomSummaries().length, 1);
  assert.equal(mgr.getRoomSummaries()[0].hostUsername, "PlayerTwo");
  mgr.leaveRoomDirect("sock_p2");
  assert.equal(mgr.getRoomSummaries().length, 0);
});
