import test from "node:test";
import assert from "node:assert/strict";
import { MAPS } from "../src/games/kapsstrike/maps";
import { grenadeEffect } from "../src/games/kapsstrike/grenades";
import { getNumberKeyHotbar } from "../src/games/kapsstrike/hudEquipment";
import { DEFAULT_BINDINGS } from "../src/games/kapsstrike/controls";
import { StrikeController } from "../src/games/kapsstrike/controller";
import { KapsStrikeServerManager } from "../src/server/kapsstrikeServer";
import { BOMB_RULES } from "../src/games/kapsstrike/bomb";
import { PHYSICS as C } from "../src/games/kapsstrike/config";

function createMockIo() {
  return {
    to: () => ({ emit() {} }),
    emit() {},
  } as any;
}

test("flashbang blind duration is concise in mid-air and ground while still blinding when visible", () => {
  const openMap = { ...MAPS.dust, solids: [] };
  const eye = { x: 0, y: 1.62, z: 0 };
  const forward = { x: 0, y: 0, z: 1 };

  const directClose = grenadeEffect("flash", openMap, { x: 0, y: 3.5, z: 4 }, eye, forward);
  assert.ok(directClose > 1.2 && directClose <= 1.86, `expected concise direct flash <=1.86s, got ${directClose}`);

  const directFarAir = grenadeEffect("flash", openMap, { x: 0, y: 12, z: 32 }, eye, forward);
  assert.ok(directFarAir > 0.8 && directFarAir < directClose, `expected mid-air flash to blind briefly, got ${directFarAir}`);

  const turnedAwayClose = grenadeEffect("flash", openMap, { x: 0, y: 1.6, z: -2.5 }, eye, forward);
  assert.ok(turnedAwayClose > 0 && turnedAwayClose <= 0.32);

  const turnedAwayFar = grenadeEffect("flash", openMap, { x: 0, y: 1.6, z: -8 }, eye, forward);
  assert.equal(turnedAwayFar, 0);
});

test("unified 1-9/0 hotbar maps ALL owned weapons (including carbine/lmg/railgun), grenades, and C4", () => {
  const bombSlots = getNumberKeyHotbar({
    weapons: ["pistol", "knife", "railgun"],
    utilityInventory: { flash: 2, frag: 1, smoke: 1 },
    isBombCarrier: true,
    isBombMode: true,
    activeWeapon: "railgun",
  });
  assert.deepEqual(
    bombSlots.map((s) => `${s.keyLabel}:${s.kind}:${s.id}`),
    [
      "1:weapon:railgun",
      "2:weapon:pistol",
      "3:weapon:knife",
      "4:grenade:flash",
      "5:grenade:frag",
      "6:grenade:smoke",
      "7:bomb:c4",
    ],
  );
  assert.equal(bombSlots[0].active, true);

  const trainingSlots = getNumberKeyHotbar({
    weapons: ["rifle", "smg", "sniper", "shotgun", "pistol", "knife", "lmg"],
    utilityInventory: { flash: 2, frag: 2, smoke: 2 },
    isBombCarrier: false,
    isBombMode: false,
    activeWeapon: "rifle",
    activeUtility: "flash",
  });
  assert.deepEqual(
    trainingSlots.map((s) => `${s.keyLabel}:${s.kind}:${s.id}`),
    [
      "1:weapon:rifle",
      "2:weapon:smg",
      "3:weapon:sniper",
      "4:weapon:shotgun",
      "5:weapon:pistol",
      "6:weapon:knife",
      "7:weapon:lmg",
      "8:grenade:flash",
      "9:grenade:frag",
      "0:grenade:smoke",
    ],
  );
  assert.equal(trainingSlots[7].active, true);
  assert.equal(trainingSlots[0].active, false);
});

test("StrikeController number keys 1-7 switch weapons (carbine/pistol/knife), grenades, and C4", () => {
  const controller = Object.create(StrikeController.prototype);
  const utility = { flash: 1, frag: 1, smoke: 1 };
  Object.assign(controller, {
    active: true,
    isMultiplayer: true,
    bindings: { ...DEFAULT_BINDINGS },
    keys: new Set<string>(),
    socket: { id: "p1", emit() {} },
    pushHUD() {},
    settings: {},
    state: {
      player: { hp: 100, id: "p1", weapon: { selected: "carbine", inventory: ["carbine", "pistol", "knife"] } },
      bomb: {
        phase: "active",
        carrier: "p1",
        players: { p1: { weapons: ["carbine", "pistol", "knife"], utility } },
      },
    },
  });

  const press = (code: string) => {
    controller.keys = new Set([code]);
    controller.handleActions(false);
  };

  press("Digit2");
  assert.equal(controller.pendingWeapon, "pistol");
  press("Digit3");
  assert.equal(controller.pendingWeapon, "knife");
  press("Digit1");
  assert.equal(controller.pendingWeapon, "carbine");
  press("Digit4");
  assert.equal(controller.utilityEquipped, "flash");
  press("Digit5");
  assert.equal(controller.utilityEquipped, "frag");
  press("Digit6");
  assert.equal(controller.utilityEquipped, "smoke");
  press("Digit7");
  assert.equal(controller.bombEquipped, true);
  assert.equal(controller.utilityEquipped, undefined);
  press("Digit1");
  assert.equal(controller.bombEquipped, false);
  assert.equal(controller.pendingWeapon || controller.state.player.weapon.selected, "carbine");
});

test("emirgan can move players in lobby and mid-match; moved bomb player spawns on new team next round; non-emirgan rejected", async () => {
  const server = new KapsStrikeServerManager(createMockIo());
  const room = server.createRoom({ id: 10, username: "emirgan", avatar: null }, "sock-emirgan", { mode: "bomb" });
  server.joinRoom(room.roomCode, { id: 11, username: "oyuncu1", avatar: null }, "sock-p1");
  server.joinRoom(room.roomCode, { id: 12, username: "oyuncu2", avatar: null }, "sock-p2");

  // Non-emirgan rejected by direct method and real socket handler
  const denied = server.adminMovePlayerTeam("sock-p1", 12, "red");
  assert.equal(denied.success, false);

  const p1Handlers = new Map<string, Function>();
  const p1Socket: any = {
    id: "sock-p1",
    join() {},
    on(event: string, fn: Function) { p1Handlers.set(event, fn); return this; },
    emit() {},
    once() { return this; },
  };
  server.register(p1Socket, { id: 11, username: "oyuncu1" });
  let sockDenied: any;
  await p1Handlers.get("strike:admin_move_team")!({ targetUserId: 12, team: "red" }, (res: any) => { sockDenied = res; });
  assert.equal(sockDenied.success, false);

  // Lobby move by emirgan applies immediately
  const lobbyRes = server.adminMovePlayerTeam("sock-emirgan", 12, "blue");
  assert.equal(lobbyRes.success, true);
  assert.equal(lobbyRes.queued, false);
  assert.equal(room.players.get("sock-p2")!.team, "blue");

  // Ensure both teams have at least 1 player and ready up
  server.adminMovePlayerTeam("sock-emirgan", 10, "red");
  server.adminMovePlayerTeam("sock-emirgan", 11, "red");
  server.setReady("sock-p1", true);
  server.setReady("sock-p2", true);
  assert.equal(server.startGame("sock-emirgan").success, true);
  server.stopRoomSimulationLoop(room);
  server.tickSimulation(room);

  // Mid-match move by emirgan queues pendingTeam for next round
  assert.equal(room.players.get("sock-p1")!.team, "red");
  const midRes = server.adminMovePlayerTeam("sock-emirgan", 11, "blue");
  assert.equal(midRes.success, true);
  assert.equal(midRes.queued, true);
  assert.equal(room.players.get("sock-p1")!.team, "red", "player stays on current team during current round");
  assert.equal(room.players.get("sock-p1")!.pendingTeam, "blue");

  // Simulate round ending when last CT player dies (verify no duplicate dropped weapon + clean transition)
  const p2 = room.players.get("sock-p2")!;
  room.bomb!.phase = "active";
  room.bomb!.players["sock-p2"].weapons.push("rifle");
  p2.state.weapon.inventory = ["pistol", "knife", "rifle"];
  p2.state.weapon.selected = "rifle";
  p2.state.hp = 0;
  (server as any).handlePlayerKill(room, room.players.get("sock-emirgan")!, p2, "rifle", false, false);

  const droppedCount = room.world.pickups.filter((pk) => pk.kind === "dropped").length;
  assert.equal(droppedCount, 1, "killing a Bomb player must drop only one ground weapon (never duplicate dropInventory)");

  server.tickSimulation(room);
  assert.equal(room.bomb!.phase, "result", "last CT death transitions cleanly to round result");

  // Advance past transition deadline into round 2
  room.tick = Math.ceil((room.bomb!.deadline + 0.1) / C.dt);
  server.tickSimulation(room);

  assert.equal(room.bomb!.round, 2);
  assert.equal(room.players.get("sock-p1")!.team, "blue", "queued player switches to blue/CT when next round starts");
  assert.equal(room.bomb!.players["sock-p1"].team, "CT");
  assert.equal(room.players.get("sock-p1")!.pendingTeam, undefined);
  assert.equal(room.players.get("sock-p1")!.state.hp, 100);
  // Carrier must still belong to T side
  assert.equal(room.bomb!.players[room.bomb!.carrier!]?.team, "T");
});

test("emirgan mid-match TDM move applies on respawn when alive or immediately when dead", () => {
  const server = new KapsStrikeServerManager(createMockIo());
  const room = server.createRoom({ id: 20, username: "emirgan", avatar: null }, "sock-e", { mode: "tdm" });
  server.joinRoom(room.roomCode, { id: 21, username: "ali", avatar: null }, "sock-a");
  server.adminMovePlayerTeam("sock-e", 21, "red");
  assert.equal(server.startGame("sock-e").success, true);
  server.stopRoomSimulationLoop(room);

  const ali = room.players.get("sock-a")!;
  assert.equal(ali.team, "red");
  const res = server.adminMovePlayerTeam("sock-e", 21, "blue");
  assert.equal(res.success, true);
  assert.equal(res.queued, true);
  assert.equal(ali.team, "red");
  assert.equal(ali.pendingTeam, "blue");

  // Kill and trigger respawn tick
  ali.state.hp = 0;
  ali.state.deadUntil = room.tick + 1;
  server.tickSimulation(room);
  assert.equal(ali.team, "blue");
  assert.equal(ali.pendingTeam, undefined);
  assert.equal(ali.state.hp, 100);

  // Move while already dead -> applies immediately
  ali.state.hp = 0;
  ali.state.deadUntil = room.tick + 500;
  const deadRes = server.adminMovePlayerTeam("sock-e", 21, "red");
  assert.equal(deadRes.success, true);
  assert.equal(deadRes.queued, false);
  assert.equal(ali.team, "red");
});
