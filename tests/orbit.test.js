import test from "node:test";
import assert from "node:assert/strict";
import {
  room,
  player,
  action,
  start,
  step,
  view,
} from "../src/server/orbit.js";
import {
  maps,
  route,
  terminal,
  move,
  puzzle,
  solve,
} from "../src/shared/orbit.js";
function setup(n = 4) {
  const p = player(1, "Ada"),
    r = room(p);
  for (let i = 2; i <= n; i++) r.ps.push(player(i, "test" + i));
  start(r);
  return r;
}
test("paths connect all stations and prevent wall crossing", () => {
  for (const m of [0, 1])
    for (const n of maps[m].nodes) {
      assert.ok(route(m, 7, n.i).length);
      const p = { ...n };
      for (let i = 0; i < 100; i++)
        move({ map: m, speed: 2, phase: "play" }, p, -1, -1, 0.05);
      assert.ok(Number.isFinite(p.x));
    }
  const p = { x: 0, y: 0 };
  for (let i = 0; i < 100; i++)
    move({ speed: 2, phase: "lobby" }, p, 1, 0, 0.05);
  assert.ok(p.x < 333);
});
test("30 panels solvable", () => {
  for (let k = 0; k < 30; k++) {
    const b = puzzle(k, 92);
    let ok = false;
    if (b.order.length) for (const i of [...b.order]) ok = solve(b, i);
    else
      for (let i = 0; i < b.values.length; i++)
        for (let j = 0; j < 5 && b.values[i] !== b.goal[i]; j++)
          ok = solve(b, i, b.goal[i]);
    assert.ok(ok, "station " + k);
  }
});
test("private roles, kill range and cooldown, report, vote and replay", () => {
  const r = setup(),
    s = r.ps.find((p) => p.spy),
    [a, b, c] = r.ps.filter((p) => !p.spy);
  assert.ok(view(r, a).ps.every((p) => p.spy === undefined));
  action(r, s, "hit");
  assert.equal(r.bodies.length, 0);
  r.time = 33;
  Object.assign(a, { x: s.x, y: s.y });
  action(r, s, "hit");
  action(r, s, "hit");
  assert.equal(r.bodies.length, 1);
  Object.assign(b, { x: s.x, y: s.y });
  action(r, b, "report");
  assert.equal(r.phase, "vote");
  for (const p of [b, c, s]) action(r, p, "vote", s.id);
  step(r);
  assert.equal(r.phase, "end");
  action(r, r.ps[0], "reset");
  action(r, r.ps[0], "start");
  assert.equal(r.round, 2);
});
test("remote task denied, crew cannot sabotage, critical timer ends match", () => {
  const r = setup(),
    s = r.ps.find((p) => p.spy),
    a = r.ps.find((p) => !p.spy);
  a.tasks = [0];
  action(r, a, "use");
  assert.ok(!a.board);
  Object.assign(a, terminal(maps[0].nodes[0]));
  a.x -= 40;
  action(r, a, "use");
  assert.ok(a.board);
  r.time = 22;
  action(r, a, "alert", 2);
  assert.equal(r.alert, 0);
  action(r, s, "alert", 2);
  r.time = 100;
  step(r);
  assert.equal(r.phase, "end");
});
test("15 players complete both maps with bot navigation", () => {
  for (const map of [0, 1]) {
    const r = setup(15);
    r.map = map;
    const s = r.ps.find((p) => p.spy);
    for (const p of r.ps) {
      p.bot = p !== s;
      Object.assign(p, { x: maps[map].nodes[7].x, y: maps[map].nodes[7].y });
    }
    for (let i = 0; i < 6000 && r.phase === "play"; i++) step(r);
    assert.equal(r.done, 56);
  }
});
test("host authority, practice, sensors and doors", () => {
  const p = player(1, "host"),
    r = room(p);
  action(r, player(2, "other"), "set", "speed", 2);
  assert.equal(r.speed, 1);
  action(r, p, "practice");
  assert.equal(r.ps.length, 4);
  assert.equal(p.spy, false);
  const s = r.ps.find((q) => q.spy);
  Object.assign(p, terminal(maps[0].nodes[13]));
  p.x -= 45;
  assert.equal(view(r, p).sensors.length, 15);
  assert.equal(view(r, s).sensors, null);
  r.time = 100;
  action(r, s, "alert", 5);
  assert.equal(r.alert, 5);
  r.time = 113;
  step(r);
  assert.equal(r.alert, 0);
});

import { EventEmitter, once } from "node:events";
import { registerOrbit } from "../src/server/orbit.js";
test("socket adapter supports private rooms, host transfer and reconnection", async () => {
  const io = new EventEmitter();
  io.engine = new EventEmitter();
  registerOrbit(io, {}, new Map());
  function connect(id) {
    const s = new EventEmitter();
    s.data = { user: { id, username: "user" + id } };
    s.volatile = s;
    io.emit("connection", s);
    return s;
  }
  const next = async (s) =>
    (await once(s, "orbit:state", { signal: AbortSignal.timeout(1200) }))[0];
  const timeout = setTimeout(() => {}, 1500);
  try {
    const a = connect(1),
      b = connect(2);
    a.emit("orbit", "create");
    const { code } = await next(a);
    b.emit("orbit", "join", code);
    assert.equal((await next(b)).ps.length, 2);
    b.emit("disconnect");
    const c = connect(2);
    c.emit("orbit", "resume");
    assert.equal((await next(c)).code, code);
    a.emit("orbit", "leave");
    assert.equal((await next(c)).host, 2);
  } finally {
    clearTimeout(timeout);
    io.engine.emit("close");
  }
});
