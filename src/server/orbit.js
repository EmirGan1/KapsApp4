import { randomBytes, randomInt } from "node:crypto";
import {
  gates,
  dist,
  maps,
  move,
  visible,
  terminal,
  route,
  puzzle,
  solve,
} from "../shared/orbit.js";
const pick = (a) => (a.length ? a[randomInt(a.length)] : undefined);
const shuffle = (a) => {
  for (let i = a.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};
export const player = (id, name, bot = false) => ({
  id,
  name,
  bot,
  x: 0,
  y: 0,
  dx: 0,
  dy: 0,
  tasks: [],
  dead: false,
  spy: false,
});
export const room = (p) => ({
  code: randomBytes(4).toString("hex").toUpperCase(),
  host: p.id,
  ps: [p],
  capacity: 15,
  open: 0,
  skill: 1,
  range: 94,
  delay: 25,
  phase: "lobby",
  map: 0,
  speed: 1,
  vision: 415,
  count: 4,
  agents: 1,
  cool: 25,
  meeting: 40,
  crisis: 55,
  alert: 0,
  time: 0,
  logs: [],
  bodies: [],
  chat: [],
  round: 0,
});
const limits = {
  capacity: [4, 15],
  open: [0, 1],
  skill: [0, 2],
  range: [70, 120],
  delay: [10, 60],
  map: [0, 1],
  speed: [0.5, 2.5],
  vision: [220, 650],
  count: [1, 10],
  agents: [1, 3],
  cool: [10, 60],
  meeting: [15, 120],
  crisis: [35, 120],
};
const alive = (r) => r.ps.filter((p) => !p.dead);
const nearby = (r, p, q) => dist(p, q) < 94 && visible(r, p, q);
function spawn(r) {
  const n = maps[r.map].nodes[7];
  r.ps.forEach((p, i) =>
    Object.assign(p, {
      x: n.x + 55 * Math.cos(i * 2.4),
      y: n.y + 54 * Math.sin(i * 2.4),
      dx: 0,
      dy: 0,
      board: null,
      vote: null,
      goal: null,
      path: [],
      wait: 0,
      ready: r.time + r.cool,
    }),
  );
}
export function start(r) {
  if (
    r.ps.length < 4 ||
    r.agents > (r.ps.length < 7 ? 1 : r.ps.length < 11 ? 2 : 3)
  )
    return;
  Object.assign(r, {
    phase: "play",
    round: r.round + 1,
    logs: [],
    bodies: [],
    chat: [],
    alert: 0,
    next: r.time + 14,
    result: "",
    notice: "",
    done: 0,
    total: (r.ps.length - r.agents) * r.count,
  });
  const spies = shuffle([...r.ps]).slice(0, r.agents);
  for (const p of r.ps)
    Object.assign(p, {
      dead: false,
      spy: spies.includes(p),
      tasks: spies.includes(p)
        ? []
        : shuffle([...maps[r.map].nodes.keys()]).slice(0, r.count),
      calls: 1,
      suspect: null,
    });
  spawn(r);
}
function finish(r, result) {
  r.result = result;
  r.phase = "end";
}
function check(r) {
  const a = alive(r),
    s = a.filter((p) => p.spy).length;
  if (!s || r.done >= r.total) finish(r, "Mürettebat kazandı");
  else if (s * 2 >= a.length) finish(r, "Sızmacılar kazandı");
}
function complete(r, p, i) {
  p.tasks = p.tasks.filter((j) => j !== i);
  r.done++;
  p.board = null;
  check(r);
}
function meeting(r, title) {
  Object.assign(r, {
    phase: "vote",
    until: r.time + r.meeting,
    notice: title,
    chat: [],
    bodies: [],
  });
  for (const p of r.ps) {
    p.vote = null;
    p.board = null;
    p.dx = p.dy = 0;
    if (p.bot && !p.dead && p.suspect)
      r.chat.push(
        p.name +
          " • " +
          r.ps.find((q) => q.id === p.suspect)?.name +
          " saldırdı!",
      );
  }
}
export function action(r, p, a, v, w) {
  if (r.phase === "lobby") {
    if (a === "color" && Number.isInteger(v) && v >= 0 && v < 15) p.color = v;
    if (p.id !== r.host) return;
    if (
      a === "set" &&
      typeof v === "string" &&
      Object.hasOwn(limits, v) &&
      Number.isFinite(w) &&
      w >= limits[v][0] &&
      w <= limits[v][1] &&
      (v === "speed" || Number.isInteger(w))
    ) {
      if (v !== "capacity" || w >= r.ps.length) r[v] = w;
    }
    if (a === "bot" && r.ps.length < r.capacity) {
      const id = -1 - r.ps.filter((q) => q.bot).length;
      r.ps.push(
        player(
          id,
          [
            "Ada",
            "Efe",
            "Nil",
            "Bora",
            "Cem",
            "Lale",
            "Alp",
            "Mira",
            "Asya",
            "Berk",
            "Ece",
            "Tan",
            "Sarp",
            "Sena",
          ][-id - 1],
          true,
        ),
      );
    }
    if (a === "remove") {
      const q = r.ps.findLast((q) => q.bot);
      if (q) r.ps.splice(r.ps.indexOf(q), 1);
    }
    if (a === "practice" && r.ps.length === 1) {
      r.count = 2;
      r.agents = 1;
      for (let i = 0; i < 3; i++) action(r, p, "bot");
      start(r);
      if (p.spy) {
        const bot = r.ps[1];
        bot.spy = true;
        p.spy = false;
        p.tasks = bot.tasks;
        bot.tasks = [];
      }
    }
    if (a === "start") start(r);
    return;
  }
  if (r.phase === "end" && a === "reset" && p.id === r.host) {
    r.ps = r.ps.filter((q) => q.id > -100);
    Object.assign(r, {
      phase: "lobby",
      alert: 0,
      bodies: [],
      chat: [],
      notice: "",
      result: "",
    });
    for (const q of r.ps)
      Object.assign(q, {
        x: 0,
        y: 0,
        dx: 0,
        dy: 0,
        spy: false,
        dead: false,
        tasks: [],
        board: null,
      });
    return;
  }
  if (r.phase === "vote" && !p.dead) {
    if (
      a === "chat" &&
      typeof v === "string" &&
      v.trim() &&
      r.time >= (p.chatAt || 0)
    ) {
      r.chat.push(p.name + " • " + v.slice(0, 160));
      r.chat = r.chat.slice(-24);
      p.chatAt = r.time + 1;
    }
    if (
      a === "vote" &&
      p.vote === null &&
      (v === 0 || alive(r).some((q) => q.id === v))
    )
      p.vote = v;
    return;
  }
  if (r.phase !== "play") return;
  const nodes = maps[r.map].nodes,
    n = nodes.find((n) => dist(p, terminal(n)) < 82);
  if (a === "close") p.board = null;
  if (
    a === "unlock" &&
    !p.dead &&
    r.alert === 5 &&
    gates(r).some((g) => dist(g, p) < 100)
  ) {
    r.alert = 0;
    r.next = r.time + 20;
  }
  const repair = (i) => {
    r.repairs = r.repairs.filter((j) => j !== i);
    if (!r.repairs.length) {
      r.alert = 0;
      r.next = r.time + r.delay;
    }
    for (const q of r.ps)
      if (q.board?.repair && q.board.i === i) q.board = null;
  };
  if (a === "use" && n) {
    if (!p.dead && r.alert && r.repairs.includes(n.i)) {
      if (p.bot) repair(n.i);
      else if (!p.board)
        p.board = {
          ...puzzle(n.i + r.map * 15, randomInt(10000)),
          i: n.i,
          repair: true,
        };
    } else if (p.tasks.includes(n.i) && !p.board)
      p.board = { ...puzzle(n.i + r.map * 15, randomInt(10000)), i: n.i };
  }
  if (a === "input" && p.board && n?.i === p.board.i && solve(p.board, v, w)) {
    if (p.board.repair) repair(n.i);
    else complete(r, p, n.i);
  }
  if (p.dead || r.phase !== "play") return;
  if (a === "report" && r.bodies.some((b) => nearby(r, p, b)))
    meeting(r, p.name + " olay bildirdi");
  if (a === "call" && !r.alert && p.calls && dist(p, nodes[7]) < 90) {
    p.calls--;
    meeting(r, p.name + " toplantı çağırdı");
  }
  if (!p.spy || r.phase !== "play") return;
  if (
    a === "jump" &&
    n &&
    [0, 7, 14].includes(n.i) &&
    r.time >= (p.jump || 0)
  ) {
    const t = nodes[(n.i + 7) % 21];
    p.x = t.x;
    p.y = t.y;
    p.jump = r.time + 12;
  }
  if (
    a === "alert" &&
    !r.alert &&
    r.time >= r.next &&
    [1, 2, 3, 4, 5, 6].includes(v) &&
    !(v === 5 && alive(r).some((q) => gates(r).some((g) => dist(q, g) < 72)))
  ) {
    r.alert = v;
    r.repairs = [[], [12], [2, 8], [9], [6, 11], [], [r.map ? 14 : 13]][v];
    r.deadline = r.time + (v === 5 ? 12 : r.crisis);
  }
  if (a === "hit" && r.time >= p.ready) {
    const q = alive(r).find(
      (q) => !q.spy && dist(p, q) < r.range && visible(r, p, q),
    );
    if (!q) return;
    q.dead = true;
    p.ready = r.time + r.cool;
    r.bodies.push({ x: q.x, y: q.y, id: q.id });
    for (const b of alive(r))
      if (b.bot && !b.spy && visible(r, b, p) && visible(r, b, q))
        b.suspect = p.id;
    check(r);
  }
}
function bot(r, p) {
  const ns = maps[r.map].nodes;
  if (!p.dead && !p.spy) {
    const body = r.bodies.find((b) => visible(r, p, b));
    if (body && !nearby(r, p, body)) {
      const d = dist(p, body);
      p.dx = (body.x - p.x) / d;
      p.dy = (body.y - p.y) / d;
      return;
    }
    if (r.bodies.some((b) => nearby(r, p, b))) return action(r, p, "report");
  }
  if (p.spy && !p.dead) {
    if (!r.alert && r.time >= r.next && Math.random() < 0.015)
      action(r, p, "alert", pick([1, 2, 3, 4]));
    const seen = alive(r).filter((q) => !q.spy && visible(r, p, q));
    if (seen.length === 1 && r.time >= p.ready) {
      const q = seen[0],
        d = dist(q, p);
      if (d < r.range) return action(r, p, "hit");
      p.dx = (q.x - p.x) / d;
      p.dy = (q.y - p.y) / d;
      p.goal = null;
      return;
    }
  }
  const target =
    !p.dead && !p.spy && r.alert && r.alert !== 5
      ? r.repairs[0]
      : p.spy
        ? (p.goal ?? randomInt(15))
        : p.tasks[0];
  if (target == null || (p.dead && p.spy)) {
    p.dx = p.dy = 0;
    return;
  }
  if (p.goal !== target || !p.path.length) {
    const near = ns.reduce((a, b) => (dist(a, p) < dist(b, p) ? a : b));
    p.path = route(r.map, near.i, target).map((i) => ns[i]);
    p.path.push({ x: ns[target].x + 41, y: ns[target].y - 35 });
    p.goal = target;
    p.wait = 0;
  }
  const t = p.path[0],
    d = dist(t, p);
  if (d < 10) {
    p.dx = p.dy = 0;
    if (p.path.length > 1) p.path.shift();
    else if (++p.wait > 42 - r.skill * 12) {
      if (!p.spy) {
        if (r.alert && !p.dead && r.repairs.includes(target))
          action(r, p, "use");
        else if (p.tasks.includes(target)) complete(r, p, target);
      }
      p.goal = null;
      p.path = [];
    }
  } else {
    p.dx = (t.x - p.x) / d;
    p.dy = (t.y - p.y) / d;
  }
}
export function step(r) {
  r.time += 0.05;
  if (r.phase === "vote") {
    const a = alive(r);
    if (r.time >= r.until - 6)
      for (const b of a)
        if (b.bot && b.vote === null)
          b.vote =
            a.find((q) => q.id === b.suspect)?.id ??
            (b.spy ? pick(a.filter((q) => !q.spy))?.id : 0) ??
            0;
    if (r.time >= r.until || a.every((q) => q.vote !== null)) {
      const scores = [0, ...a.map((q) => q.id)]
        .map((id) => ({ id, n: a.filter((q) => q.vote === id).length }))
        .sort((x, y) => y.n - x.n);
      const out =
        scores[0].n > scores[1].n && a.find((q) => q.id === scores[0].id);
      if (out) out.dead = true;
      r.notice = out ? out.name + " karantinada" : "Kimse seçilmedi";
      r.phase = "play";
      spawn(r);
      check(r);
    } else if (r.alert) r.deadline += 0.05;
    return;
  }
  if (r.phase === "end") return;
  if (r.alert && r.time >= r.deadline) {
    if ([2, 4].includes(r.alert)) return finish(r, "Kriz • Sızmacılar kazandı");
    r.alert = 0;
    r.next = r.time + r.delay;
    for (const q of r.ps) if (q.board?.repair) q.board = null;
  }
  for (const p of r.ps) {
    if (p.bot && r.phase === "play") bot(r, p);
    if (!["play", "lobby"].includes(r.phase)) break;
    if (!p.bot && r.time > p.last + 0.4) p.dx = p.dy = 0;
    if (!p.board) move(r, p, p.dx, p.dy, 0.05);
  }
}
export function view(r, p) {
  const { ps, logs, ...state } = r;
  const sensors =
    r.phase === "play" &&
    !p.dead &&
    r.alert !== 3 &&
    dist(p, terminal(maps[r.map].nodes[r.map ? 14 : 13])) < 82
      ? maps[r.map].nodes.map((n) =>
          r.alert === 6 && n.i % 2
            ? "?"
            : ps.filter((q) => !q.dead && dist(q, n) < 140).length,
        )
      : null;
  return {
    ...state,
    sensors,
    bodies: r.bodies.filter((b) => visible(r, p, b)),
    id: p.id,
    spy: p.spy,
    dead: p.dead,
    tasks: p.tasks,
    board: p.board,
    ready: p.ready,
    calls: p.calls,
    vote: p.vote,
    ps: ps.map((q, i) => ({
      id: q.id,
      name: q.name,
      i: q.color ?? i,
      dead: r.phase !== "play" || p.dead || q === p ? q.dead : undefined,
      spy: r.phase === "end" || p.spy ? q.spy : undefined,
      ...(q === p || ((!q.dead || p.dead) && visible(r, p, q))
        ? { x: q.x, y: q.y }
        : {}),
    })),
  };
}

export function registerOrbit(io, db, online) {
  const rooms = new Map(),
    members = new Map();
  function leave(id) {
    const r = members.get(id);
    if (!r) return;
    members.delete(id);
    const p = r.ps.find((q) => q.id === id);
    if (r.phase === "lobby" || r.phase === "end")
      r.ps.splice(r.ps.indexOf(p), 1);
    else
      Object.assign(p, {
        id: -100 - id,
        bot: true,
        name: p.name + " (oto)",
        socket: null,
        board: null,
        path: [],
        goal: null,
      });
    const human = r.ps.find((q) => !q.bot);
    if (!human) rooms.delete(r.code);
    else if (r.host === id) r.host = human.id;
  }
  io.on("connection", (socket) => {
    const user = socket.data.user,
      id = Number(user?.id);
    if (!id) return;
    let windowAt = 0,
      events = 0,
      socialAt = 0;
    const error = (m) => socket.emit("orbit:error", m);
    socket.on("orbit", async (a, v, w) => {
      const now = Date.now();
      if (now - windowAt > 1000) {
        events = 0;
        windowAt = now;
      }
      if (++events > 48) return;
      let r = members.get(id),
        p = r?.ps.find((q) => q.id === id);
      if (a === "list") {
        if (now > socialAt) {
          socialAt = now + 1000;
          socket.emit(
            "orbit:list",
            [...rooms.values()]
              .filter(
                (r) =>
                  r.open && r.phase === "lobby" && r.ps.length < r.capacity,
              )
              .slice(0, 40)
              .map((r) => ({
                code: r.code,
                size: r.ps.length,
                max: r.capacity,
                map: r.map,
              })),
          );
        }
        return;
      }
      if (a === "resume") {
        if (p) {
          p.socket = socket;
          p.off = 0;
        } else socket.emit("orbit:menu");
        return;
      }
      if (a === "create" || a === "join") {
        if (r) return error("Önce bulunduğun odadan ayrıl.");
        p = player(id, user.username);
        if (a === "create") {
          r = room(p);
          rooms.set(r.code, r);
        } else {
          r = rooms.get(v);
          if (!r) return error("Oda bulunamadı.");
          if (r.phase !== "lobby" || r.ps.length >= r.capacity)
            return error("Oda dolu veya maç başladı.");
          r.ps.push(p);
        }
        members.set(id, r);
        p.socket = socket;
        return;
      }
      if (!p || p.socket !== socket) return;
      if (a === "pause") {
        p.off = Date.now() + 45000;
        p.socket = null;
        return;
      }
      if (a === "leave") {
        leave(id);
        socket.emit("orbit:menu");
        return;
      }
      if (a === "move" && Number.isFinite(v) && Number.isFinite(w)) {
        p.dx = Math.max(-1, Math.min(1, v));
        p.dy = Math.max(-1, Math.min(1, w));
        p.last = r.time;
        return;
      }
      if (
        (a === "friends" || a === "invite") &&
        r.phase === "lobby" &&
        now > socialAt
      ) {
        socialAt = now + 1200;
        try {
          const { rows } = await db.execute({
            sql: "SELECT u.id,u.username FROM friends f JOIN users u ON u.id=CASE WHEN f.user1=? THEN f.user2 ELSE f.user1 END WHERE (f.user1=? OR f.user2=?) AND f.status=1",
            args: [id, id, id],
          });
          if (members.get(id) !== r || r.phase !== "lobby") return;
          if (a === "friends")
            socket.emit(
              "orbit:friends",
              rows.map((u) => ({
                id: Number(u.id),
                name: u.username,
                online: online.has(Number(u.id)),
              })),
            );
          else if (rows.some((u) => Number(u.id) === v) && online.has(v)) {
            io.to(online.get(v)).emit(
              "orbit:invite",
              p.name,
              r.code,
              now + 60000,
            );
            error("Davet iletildi.");
          }
        } catch {
          error("Arkadaş listesi alınamadı.");
        }
        return;
      }
      if (
        a === "start" &&
        r.host === id &&
        (r.ps.length < 4 ||
          r.agents > (r.ps.length < 7 ? 1 : r.ps.length < 11 ? 2 : 3))
      )
        return error("En az 4 oyuncu gerekli. Sızmacı sayısını kontrol et.");
      action(r, p, a, v, w);
    });
    socket.on("disconnect", () => {
      const p = members.get(id)?.ps.find((q) => q.id === id);
      if (p?.socket === socket) {
        p.socket = null;
        p.off = Date.now() + 45000;
      }
    });
  });
  let tick = 0;
  const timer = setInterval(() => {
    tick++;
    for (const r of rooms.values()) {
      for (const p of [...r.ps])
        if (!p.bot && p.off && Date.now() > p.off) leave(p.id);
      if (!rooms.has(r.code)) continue;
      step(r);
      if (tick % 2 === 0)
        for (const p of r.ps)
          if (p.socket) p.socket.volatile.emit("orbit:state", view(r, p));
    }
  }, 50);
  timer.unref();
  io.engine.once("close", () => clearInterval(timer));
}
