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
function runPanel(b) {
  let ok = false;
  const tap = (i, w, t = 0) => {
    if (!ok) ok = solve(b, i, w, t);
  };
  const v = b.values;
  switch (b.type) {
    case "wave":
      tap(0, b.goal[0]);
      tap(1, b.goal[1]);
      break;
    case "gears":
      for (let i = 0; i < 3; i++) for (let z = 0; z < 4 && v[i]; z++) tap(i);
      break;
    case "sort":
      for (let i = 0; i < 6; i++)
        if (v[i] !== i + 1) {
          tap(i);
          tap(v.indexOf(i + 1));
        }
      break;
    case "balance":
      for (let i = 0; i < 6; i++) tap(0);
      break;
    case "wire":
      for (let i = 0; i < 4; i++) {
        tap(i);
        tap(4 + b.right.indexOf(v[i]));
      }
      break;
    case "memory":
      for (let i = 0; i < 3; i++) {
        tap(v.indexOf(i));
        tap(v.lastIndexOf(i));
      }
      break;
    case "grid":
    case "slide":
    case "path":
    case "pour": {
      const queue = [[structuredClone(b), []]],
        seen = new Set();
      for (const [q, path] of queue) {
        const key = JSON.stringify([q.values, q.pos]);
        if (seen.has(key)) continue;
        seen.add(key);
        for (let i = 0; i < 9; i++) {
          const next = structuredClone(q);
          if (solve(next, i)) {
            for (const j of [...path, i]) tap(j);
            return ok;
          }
          queue.push([next, [...path, i]]);
        }
      }
      break;
    }
    case "sum":
      tap(0);
      tap(1);
      tap(2);
      break;
    case "bits":
      for (let i = 0; i < 5; i++) if (b.goal[0] & (1 << i)) tap(i);
      break;
    case "pump": {
      const n = Math.ceil(b.goal[0] / 14);
      for (let i = 0; i < n; i++) tap(0);
      tap(1, 0, (14 * n - b.goal[0]) / 5);
      break;
    }
    case "solar":
      tap(0, 0, Math.acos(1 - b.goal[0] / 50) / 2);
      break;
    case "charge":
      tap(0);
      tap(1, 0, b.goal[0]);
      break;
    default:
      if (b.order.length) for (const i of [...b.order]) tap(i);
      else
        for (let i = 0; i < v.length; i++)
          for (let z = 0; z < 5 && v[i] !== b.goal[i]; z++) tap(i, b.goal[i]);
  }
  return ok;
}
test("every station is solvable and at least 20 interactions are distinct", () => {
  const types = new Set();
  for (let k = 0; k < 30; k++)
    for (const seed of [0, 1, 2, 3, 4, 92, 537, 9999]) {
      const b = puzzle(k, seed);
      types.add(b.type);
      assert.equal(solve(b, -1), false);
      assert.ok(runPanel(b), k + " " + seed + " " + b.type);
    }
  assert.ok(types.size >= 20);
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

test("Host settings, preset selection, discussion and voting boundaries", () => {
  const host = player(1, "K"),
    r = room(host);
  for (let i = 0; i < 3; i++) action(r, host, "bot");
  action(r, r.ps[1], "preset", 2);
  assert.equal(r.preset, 0);
  action(r, host, "preset", 2);
  assert.equal(r.count, 6);
  action(r, host, "set", "crewView", 8);
  assert.equal(r.crewView, 0.75);
  action(r, host, "set", "tunnel", 0);
  action(r, host, "set", "anonymous", 0);
  action(r, host, "start");
  assert.ok(
    r.ps.every(
      (p) => p.tasks.length === 6 && Object.keys(p.stages).length === 2,
    ),
  );
  action(r, host, "call");
  assert.equal(r.phase, "vote");
  action(r, host, "vote", 0);
  assert.equal(host.vote, null);
  r.time = r.voteAt;
  action(r, host, "vote", 0);
  assert.equal(host.vote, 0);
  r.time = r.until;
  step(r);
  assert.match(r.ballot, /→/);
});
test("partial panel persists, input needs proximity, cover work never grants crew credit", () => {
  const r = setup(),
    p = r.ps.find((q) => !q.spy),
    s = r.ps.find((q) => q.spy);
  const n = terminal(maps[0].nodes[5]);
  for (const q of [p, s]) {
    Object.assign(q, n);
    q.x -= 45;
    q.tasks = [5];
    q.stages = { 5: 1 };
    action(r, q, "use");
    action(r, q, "input", 0);
    action(r, q, "close");
    action(r, q, "use");
    assert.equal(q.board.selected, 0);
    q.x += 400;
    action(r, q, "input", 1);
    assert.equal(q.board.selected, 0);
    q.x -= 400;
    action(r, q, "input", 0);
    for (let i = 0; i < 6 && q.board; i++) {
      const j = q.board.values.indexOf(i + 1);
      if (i !== j) {
        action(r, q, "input", i);
        action(r, q, "input", j);
      }
    }
    assert.equal(q.stages[5], 2);
    assert.equal(r.done, q.spy ? 1 : 0);
    action(r, q, "use");
    const path = q.board.values[1] === -1 ? [3, 6, 7, 8] : [1, 2, 5, 8];
    for (const i of path) action(r, q, "input", i);
    assert.equal(r.done, 1);
  }
});
test("invitation status, recipient binding, decline, accept, room capacity, expired token", async () => {
  const io = new EventEmitter(),
    online = new Map(),
    sockets = new Map();
  io.engine = new EventEmitter();
  io.to = (id) => sockets.get(id);
  registerOrbit(
    io,
    { execute: async () => ({ rows: [{ id: 2, username: "A" }] }) },
    online,
  );
  function connect(id) {
    const s = new EventEmitter();
    s.data = { user: { id, username: "u" + id } };
    s.volatile = s;
    online.set(id, id);
    sockets.set(id, s);
    io.emit("connection", s);
    return s;
  }
  const a = connect(1),
    b = connect(2),
    c = connect(3),
    states = [];
  a.on("orbit:status", (_, v) => states.push(v));
  a.emit("orbit", "create");
  let token;
  b.on("orbit:invite", (_, v) => (token = v));
  const send = async (s, ...args) => s.listeners("orbit")[0](...args);
  const now = Date.now;
  let time = now();
  try {
    Date.now = () => time;
    await send(a, "invite", 2);
    assert.equal(states.at(-1), "Bekliyor");
    await send(c, "reply", token, true);
    assert.equal(states.at(-1), "Bekliyor");
    await send(b, "reply", token, false);
    assert.equal(states.at(-1), "Reddedildi");
    time += 1000;
    await send(a, "invite", 2);
    time += 61000;
    await send(b, "reply", token, true);
    assert.equal(states.at(-1), "Süresi doldu");
    await send(a, "set", "capacity", 4);
    await send(a, "invite", 2);
    for (let j = 0; j < 3; j++) await send(a, "bot");
    await send(b, "reply", token, true);
    assert.equal(states.at(-1), "Oda dolu");
    await send(a, "remove");
    time += 1000;
    await send(a, "invite", 2);
    await send(b, "reply", token, true);
    assert.equal(states.at(-1), "Kabul edildi");
  } finally {
    Date.now = now;
    io.engine.emit("close");
  }
});
