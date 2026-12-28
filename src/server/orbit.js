import { observe, witness, beginDiscussion, listen, discuss } from "./orbitBots.js";
import { arcadeBoard, arcadeInput } from "../shared/orbitArcade.js";
import { options, configure, presets } from "../shared/orbitOptions.js";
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
  ...options,
  preset: 0,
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

  agents: [1, 3],
  cool: [10, 60],
  meeting: [15, 120],
  crisis: [35, 120],
};
const alive = (r) => r.ps.filter((p) => !p.dead);
const nearby = (r, p, q) => dist(p, q) < 94 && visible(r, p, q);
// Preserve the participant identity when a bot takes over: votes, bodies and
// witness references all use the same ID until the round is over.
export function standIn(p) {
  if (p.board) delete p.board.since;
  Object.assign(p, {
    bot: true, replacement: true, socket: null, board: null,
    dx: 0, dy: 0, path: [], goal: null, wait: 0,
  });
}
function closeBoard(p) {
  if (p.board) delete p.board.since;
  p.board = null;
  p.dx = p.dy = 0;
}
// At high speed a full 50ms step can overshoot a waypoint indefinitely.
function steer(r, p, t, d = dist(p,t)) {
  const scale = Math.max(d, 170 * r.speed * .05);
  p.dx = (t.x - p.x) / scale;
  p.dy = (t.y - p.y) / scale;
}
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
      ready: r.time + (r.time === r.started ? r.initial : r.cool),
      jump: 0,
      transit: null,
    }),
  );
}
function assign(r, p) {
  const easy = r.map ? [0, 1, 2, 6, 10, 14] : [1, 3, 4, 6, 11, 13];
  const hard = maps[r.map].nodes
    .map((n) => n.i)
    .filter((i) => !easy.includes(i));
  const tasks = [
    ...shuffle(easy).slice(0, r.short),
    ...shuffle(hard).slice(0, r.medium),
  ];
  const rest = shuffle(
    maps[r.map].nodes.map((n) => n.i).filter((i) => !tasks.includes(i)),
  ).slice(0, r.multi);
  p.stages = Object.fromEntries(rest.map((i) => [i, 1]));
  return [...tasks, ...rest];
}
export function start(r) {
  if (
    r.ps.length < 4 ||
    r.agents > (r.ps.length < 7 ? 1 : r.ps.length < 11 ? 2 : 3)
  )
    return;
  Object.assign(r, {
    phase: "play",
    map: r.randomMap ? randomInt(2) : r.map,
    started: r.time,
    nextCall: r.time,
    published: 0,
    refresh: r.time + r.interval,
    storm: false,
    ballot: "",
    ejection: null,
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
      tasks: assign(r, p),
      saved: {},
      calls: r.callsMax,
      clue: null, lastSeenPlayer: null, observeAt: 0, escapeUntil: 0,
    });
  spawn(r);
}
function finish(r, result) {
  r.wonSpy = result.includes("Sızmacılar");
  r.result = r.language
    ? r.wonSpy
      ? "Infiltrators win"
      : "Crew wins"
    : result;
  r.phase = "end";
  r.ended = r.time;
}
function check(r) {
  const a = alive(r),
    s = a.filter((p) => p.spy).length;
  if (!s || r.done >= r.total) finish(r, "Mürettebat kazandı");
  else if (s * 2 >= a.length) finish(r, "Sızmacılar kazandı");
}
function complete(r, p, i) {
  if (!p.tasks.includes(i)) return;
  delete p.saved[i];
  p.board = null;
  if (p.stages[i] === 1) {
    p.stages[i] = 2;
    return;
  }
  delete p.stages[i];
  p.tasks = p.tasks.filter((j) => j !== i);
  if (!p.spy) r.done++;
  p.board = null;
  check(r);
}
function meeting(r, caller, title, body) {
  Object.assign(r, {
    phase: "vote",
    meetingId: (r.meetingId || 0) + 1,
    ejection: null,
    voteAt: r.time + r.discussion,
    until: r.time + r.discussion + r.meeting,
    notice: title,
    chat: [],
    bodies: [],
  });
  for (const p of r.ps) {
    p.vote = null;
    closeBoard(p);
    p.dx = p.dy = 0;
  }
  beginDiscussion(r,caller,body);
}

export function action(r, p, a, v, w) {
  if (r.phase === "lobby") {
    if (a === "emote") p.wave = r.time + 2;
    if (a === "outfit" && Number.isInteger(v) && v >= 0 && v < 8) p.outfit = v;
    if (
      a === "chat" &&
      typeof v === "string" &&
      v.trim() &&
      r.time >= (p.chatAt || 0)
    ) {
      r.chat = [...r.chat, p.name + " • " + v.trim().slice(0, 160)].slice(-20);
      p.chatAt = r.time + 1;
    }
    if (a === "look" && Number.isInteger(v) && v >= 0 && v < 6) p.look = v;
    if (a === "color" && Number.isInteger(v) && v >= 0 && v < 16) p.color = v;
    if (p.id !== r.host) return;
    if (a === "preset" && Number.isInteger(v) && v >= 0 && v < presets.length) {
      Object.assign(
        r,
        options,
        {
          cool: 25,
          speed: 1,
          meeting: 40,
          crisis: 55,
          skill: 1,
          range: 94,
          delay: 25,
        },
        presets[v][1],
        { preset: v },
      );
      r.count = r.short + r.medium + r.multi;
      return;
    }
    if (a === "set" && configure(r, v, w)) return;
    if (
      a === "set" &&
      typeof v === "string" &&
      Object.hasOwn(limits, v) &&
      Number.isFinite(w) &&
      w >= limits[v][0] &&
      w <= limits[v][1] &&
      (v === "speed" || Number.isInteger(w))
    ) {
      if (v !== "capacity" || w >= r.ps.length) {
        r[v] = w;
        r.preset = 4;
      }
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
    if (a === "bot" && r.ps.at(-1).bot) {
      const q = r.ps.at(-1);
      q.x = 180 * Math.cos(r.ps.length * 2.4);
      q.y = 115 * Math.sin(r.ps.length * 2.4);
    }
    if (a === "remove") {
      const q = r.ps.findLast((q) => q.bot);
      if (q) r.ps.splice(r.ps.indexOf(q), 1);
    }
    if (a === "practice" && r.ps.length === 1) {
      r.count = 2;
      r.short = 1;
      r.medium = 1;
      r.multi = 0;
      r.agents = 1;
      for (let i = 0; i < 3; i++) action(r, p, "bot");
      start(r);
      if (p.spy) {
        const bot = r.ps[1];
        bot.spy = true;
        p.spy = false;
        p.tasks = bot.tasks;
        bot.tasks = assign(r, bot);
      }
    }
    if (a === "start") start(r);
    return;
  }
  if (r.phase === "end" && a === "reset" && p.id === r.host) {
    r.ps = r.ps.filter((q) => !q.replacement);
    Object.assign(r, {
      phase: "lobby",
      ejection: null,
      storm: false,
      ballot: "",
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
        stages: {},
        saved: {},
        transit: null,
        wait: 0,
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
      listen(r,p,v.slice(0,160));
      r.chat = r.chat.slice(-24);
      p.chatAt = r.time + 1;
    }
    if (
      a === "vote" &&
      r.time >= r.voteAt &&
      p.vote === null &&
      (v === 0 || alive(r).some((q) => q.id === v))
    )
      p.vote = v;
    return;
  }
  if (r.phase !== "play" || (r.ejection && r.time - r.ejection.at < 2.6))
    return;
  const nodes = maps[r.map].nodes,
    n = nodes.find((n) => dist(p, terminal(n)) < 82);
  if (a === "close") closeBoard(p);
  if (p.transit) return;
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
          ...puzzle(n.i + r.map * 15, randomInt(10000), r.time),
          i: n.i,
          repair: true,
        };
    } else if (p.tasks.includes(n.i) && !p.board) {
      const task =
        p.stages[n.i] === 2 ? (n.i + 15 * r.map + 13) % 30 : n.i + 15 * r.map;
      const seed=randomInt(10000);
      p.board = p.saved[n.i] ??= {
        ...(arcadeBoard(task,seed,r.time)||puzzle(task,seed,r.time)),
        task,
        i: n.i,
      };
      delete p.board.since;
    }
  }
  if(a==="use"&&p.board)p.dx=p.dy=0;
  if (
    a === "input" &&
    p.board &&
    n?.i === p.board.i &&
    (p.board.type==="arcade"?arcadeInput(p.board,v,w,r.time):solve(p.board,v,w,r.time))
  ) {
    if (p.board.repair) repair(n.i);
    else complete(r, p, n.i);
  }
  if (p.dead || r.phase !== "play") return;
  if (a === "report" && r.bodies.some((b) => nearby(r, p, b)))
    meeting(
      r, p,
      p.name + (r.language ? " reported an incident" : " olay bildirdi"),
      r.bodies.find(b=>nearby(r,p,b)),
    );
  if (
    a === "call" &&
    !r.alert &&
    r.time >= r.nextCall &&
    p.calls &&
    dist(p, nodes[7]) < 90
  ) {
    p.calls--;
    meeting(
      r, p,
      p.name + (r.language ? " called a meeting" : " toplantı çağırdı"),
    );
  }
  if (!p.spy || r.phase !== "play") return;
  if (
    a === "jump" &&
    r.tunnel > 0 &&
    !p.board &&
    n &&
    [0, 7, 14].includes(n.i) &&
    r.time >= (p.jump || 0)
  ) {
    const t = nodes[(n.i + 7) % 21];
    p.transit = { x: t.x, y: t.y, at: r.time };
    p.jump = r.time + r.tunnel;
  }
  if (
    a === "alert" &&
    !r.alert &&
    (r.monitor || v !== 6) &&
    (!r.regional || v !== (r.map ? 2 : 4)) &&
    r.time >= r.next &&
    [1, 2, 3, 4, 5, 6].includes(v) &&
    !(v === 5 && alive(r).some((q) => gates(r).some((g) => dist(q, g) < 72)))
  ) {
    r.alert = v;
    r.repairs = [[], [12], [2, 8], [9], [6, 11], [], [r.map ? 14 : 13]][v];
    r.deadline = r.time + (v === 5 ? r.lock : r.crisis);
  }
  if (a === "hit" && r.time >= p.ready) {
    const q = alive(r).filter(q => !q.spy && dist(p,q)<r.range && visible(r,p,q)).sort((a,b)=>dist(p,a)-dist(p,b))[0];
    if (!q) return;
    q.dead = true;
    closeBoard(q);
    q.transit = null;
    q.dx = q.dy = 0;
    p.ready = r.time + r.cool;
    r.bodies.push({
      x: q.x,
      y: q.y,
      id: q.id,
      at: r.time,
      i: q.color ?? r.ps.indexOf(q),
      style: randomInt(3),
    });
    for (const b of alive(r))
      if (b.bot && !b.spy && visible(r, b, p) && visible(r, b, q))
        witness(r,b,p,q);
    if(p.bot){
      p.escapeUntil=r.time+4;
      const origin=nodes.reduce((a,b)=>dist(a,p)<dist(b,p)?a:b);
      p.goal=pick(nodes.filter(n=>n.i!==origin.i)).i;
      p.path=[];p.wait=0;
    }
    check(r);
  }
}
function bot(r, p) {
  observe(r,p);
  const ns = maps[r.map].nodes;
  if (!p.dead && !p.spy) {
    const body = r.bodies.find((b) => visible(r, p, b));
    if (body && !nearby(r, p, body)) {
      steer(r,p,body);
      return;
    }
    if (r.bodies.some((b) => nearby(r, p, b))) return action(r, p, "report");
  }
  if (p.spy && !p.dead) {
    if (!r.alert && r.time >= r.next && Math.random() < 0.015)
      action(r, p, "alert", pick([1, 2, 3, 4, 5]));
    const seen = alive(r).filter((q) => !q.spy && visible(r, p, q));
    if (seen.length === 1 && r.time >= p.ready && r.time>=p.escapeUntil) {
      const q = seen[0],
        d = dist(q, p);
      if (d < r.range) return action(r, p, "hit");
      steer(r,p,q,d);
      p.goal = null;
      return;
    }
  }
  const target =
    !p.dead && !p.spy && r.alert && r.alert !== 5
      ? r.repairs[0]
      : p.spy
        ? (p.goal ?? randomInt(15))
        : p.tasks[0] ?? (p.dead ? null : (p.goal ?? randomInt(15)));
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
      p.wait = 0;
    }
  } else {
    steer(r,p,t,d);
  }
}
export function step(r) {
  r.time += 0.05;
  if (r.phase === "play" && r.ejection && r.time - r.ejection.at < 2.6) {
    if (r.alert) r.deadline += 0.05;
    return;
  }
  if (r.phase === "vote") {
    const a = alive(r);
    discuss(r,a);
    if (r.time >= r.until || a.every((q) => q.vote !== null)) {
      const scores = [0, ...a.map((q) => q.id)]
        .map((id) => ({ id, n: a.filter((q) => q.vote === id).length }))
        .sort((x, y) => y.n - x.n);
      const out =
        scores[0].n > scores[1].n && a.find((q) => q.id === scores[0].id);
      if (out) out.dead = true;
      r.ejection = {
        at: r.time,
        name: out?.name || "",
        color: out ? (out.color ?? r.ps.indexOf(out)) : 0,
      };
      r.notice = out
        ? out.name +
          (r.language ? " quarantined" : " karantinada") +
          (r.reveal ? (out.spy ? " • Sızmacı" : " • Ekip") : "")
        : r.language
          ? "Vote tied or skipped"
          : "Kimse seçilmedi";
      r.ballot = r.anonymous
        ? scores
            .filter((x) => x.n)
            .map(
              (x) =>
                (a.find((q) => q.id === x.id)?.name ?? "Pas") + " × " + x.n,
            )
            .join(" · ")
        : a
            .map(
              (q) =>
                q.name +
                " → " +
                (a.find((u) => u.id === q.vote)?.name ?? "Pas"),
            )
            .join(" · ");
      r.nextCall = r.time + r.callDelay;
      r.phase = "play";
      for(const q of r.ps){q.lastSeenPlayer=null;if(!q.clue?.direct||q.clue.id===out?.id)q.clue=null;else q.clue.previous=true;}
      spawn(r);
      check(r);
    } else if (r.alert) r.deadline += 0.05;
    return;
  }
  if (r.phase === "end") return;
  if (r.phase === "play") {
    r.storm = !!(r.map && r.dust && (r.time - r.started) % 60 > 48);
    if (r.time >= r.refresh) {
      r.published = r.done;
      r.refresh = r.time + r.interval;
    }
  }
  if (r.alert && r.time >= r.deadline) {
    if ([2, 4].includes(r.alert)) return finish(r, "Kriz • Sızmacılar kazandı");
    r.alert = 0;
    r.next = r.time + r.delay;
    for (const q of r.ps) if (q.board?.repair) q.board = null;
  }
  for (const p of r.ps) {
    if (p.bot && r.phase === "lobby") {
      if (!p.roam || r.time > p.roam.until)
        p.roam = {
          x: randomInt(520) - 260,
          y: randomInt(250) - 125,
          until: r.time + 3 + randomInt(5),
        };
      const d = dist(p, p.roam);
      p.dx = d < 8 ? 0 : (0.5 * (p.roam.x - p.x)) / d;
      p.dy = d < 8 ? 0 : (0.5 * (p.roam.y - p.y)) / d;
    }
    if (p.bot && r.phase === "play") bot(r, p);
    if (!["play", "lobby"].includes(r.phase)) break;
    if (!p.bot && r.time > p.last + 0.4) p.dx = p.dy = 0;
    if (p.board?.hideUntil <= r.time) {
      delete p.board.hideUntil;
      delete p.board.first;
      delete p.board.second;
    }
    if (p.transit) {
      if (r.time - p.transit.at >= 0.4) {
        p.x = p.transit.x;
        p.y = p.transit.y;
      }
      if (r.time - p.transit.at >= 0.85) p.transit = null;
      continue;
    }
    if (!p.board) move(r, p, p.dx, p.dy, 0.05);
  }
}
export function view(r, p) {
  const { ps, logs, ...state } = r;
  const sensors =
    r.phase === "play" &&
    r.monitor &&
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
    done: r.progress ? r.published : null,
    stages: p.stages,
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
    killTarget: p.spy && !p.dead && r.phase === "play" ? alive(r).filter(q => !q.spy && dist(p,q)<r.range && visible(r,p,q)).sort((a,b)=>dist(p,a)-dist(p,b))[0]?.id ?? null : null,
    votes: r.phase === "vote" ? ps.filter(q=>!q.dead).map(q=>({id:q.id, voted:q.vote!=null})) : [],

    ps: ps.map((q, i) => ({
      id: q.id,
      name: q.name,
      online: q.bot || !!q.socket,
      replacement: !!q.replacement,
      i: q.color ?? i,
      look: q.look ?? i % 6,
      outfit: q.outfit ?? i % 8,
      wave: q.wave,
      dead: r.phase !== "play" || p.dead || q === p ? q.dead : undefined,
      spy: r.phase === "end" || p.spy ? q.spy : undefined,
      ...(q === p || ((!q.dead || p.dead) && visible(r, p, q))
        ? {
            x: q.x,
            y: q.y,
            work: q.board?.repair
              ? "repair"
              : q.board || q.wait > 0
                ? "work"
                : "",
            travel: q.transit?.at,
          }
        : {}),
    })),
  };
}

export function registerOrbit(io, db, online) {
  const rooms = new Map(),
    members = new Map();
  const invites = new Map();
  const connectionGrace = 180000;
  const sendState = (r,p,force=false) => {
    if (!p.socket) return;
    const key = [r.code,r.round,r.phase,r.meetingId,r.ejection?.at,p.dead,p.spy,p.vote,p.board?.i,p.board?.task,r.alert,r.ps.map(q=>q.id+":"+Number(q.bot)+":"+Number(q.bot||!!q.socket)).join(",")].join("|");
    if(force || p.lastStateKey !== key) {
      p.lastStateKey = key;
      p.socket.emit("orbit:state",view(r,p));
    } else p.socket.volatile.emit("orbit:state",view(r,p));
  };
  const attach = (r,p,socket,immediate=true) => {
    if (p.socket !== socket) {
      if (p.board) delete p.board.since;
      p.socket?.emit("orbit:replaced");
    }
    p.socket=socket;p.off=0;p.dx=p.dy=0;p.lastSeen=Date.now();p.lastStateKey=null;
    if(immediate)sendState(r,p,true);
  };

  function status(entry, value) {
    entry.status = value;
    const sender = members.get(entry.from);
    if (sender?.code === entry.code)
      sender.ps
        .find((p) => p.id === entry.from)
        ?.socket?.emit("orbit:status", entry.to, value);
  }
  function invalidate(entry) {
    const r = rooms.get(entry.code);
    if (Date.now() >= entry.expires || !r || members.get(entry.from) !== r)
      return "Süresi doldu";
    if (r.phase !== "lobby") return "Maç başladı";
    if (r.ps.length >= r.capacity) return "Oda dolu";
    if (members.has(entry.to))
      return members.get(entry.to) === r ? "Kabul edildi" : "Başka odada";
  }
  function leave(id) {
    const r = members.get(id);
    if (!r) return;
    members.delete(id);
    const p = r.ps.find((q) => q.id === id);
    if (r.phase === "lobby" || r.phase === "end")
      r.ps.splice(r.ps.indexOf(p), 1);
    else standIn(p);
    const human = r.ps.find((q) => !q.bot && q.socket) || r.ps.find((q) => !q.bot);
    if (!human) rooms.delete(r.code);
    else if (r.host === id) r.host = human.id;
  }
  io.on("connection", (socket) => {
    const user = socket.data.user,
      id = Number(user?.id);
    if (!Number.isSafeInteger(id) || id <= 0) return;
    let inviteAt = 0,
      windowAt = 0,
      events = 0,
      socialAt = 0;
    const error = (m) => socket.emit("orbit:error", m);
    socket.on("orbit", async (a, v, w) => {
      const now = Date.now();
      if (now - windowAt > 1000) {
        events = 0;
        windowAt = now;
      }
      if (++events > 48 && !["resume","heartbeat","leave"].includes(a)) return;
      let r = members.get(id),
        p = r?.ps.find((q) => q.id === id);
      if (a === "reply") {
        const entry = invites.get(v);
        const fail = (reason) => socket.emit("orbit:reply", false, reason);
        if (!entry || entry.to !== id || entry.status !== "Bekliyor")
          return fail("Davet artık geçerli değil.");
        if (!w) {
          status(entry, "Reddedildi");
          return;
        }
        let issue = invalidate(entry);
        if (issue) {
          status(entry, issue);
          return fail(issue);
        }
        try {
          const check = await db.execute({
            sql: "SELECT id FROM friends WHERE status=1 AND ((user1=? AND user2=?) OR (user1=? AND user2=?))",
            args: [entry.from, id, id, entry.from],
          });
          if (!check.rows.length) {
            status(entry, "İptal edildi");
            return fail("Arkadaşlık bulunamadı.");
          }
        } catch {
          return fail("Arkadaşlık doğrulanamadı.");
        }
        if (entry.status !== "Bekliyor" || socket.disconnected)
          return fail("Davet kapandı.");
        issue = invalidate(entry);
        if (issue) {
          status(entry, issue);
          return fail(issue);
        }
        r = rooms.get(entry.code);
        p = player(id, user.username);
        r.ps.push(p);
        members.set(id, r);
        attach(r,p,socket,false);
        status(entry, "Kabul edildi");
        socket.emit("orbit:reply", true, r.code);
        return;
      }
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
        if (p) {p.viewToken=typeof v==="string"?v.slice(0,64):null;attach(r,p,socket);}
        else socket.emit("orbit:menu");
        return;
      }
      if (a === "heartbeat") {
        if (p && p.socket===socket) {p.lastSeen=now;p.off=0; if(v!==r.code || w!==r.phase) sendState(r,p,true);}
        else if(p && !p.socket) attach(r,p,socket);
        return;
      }
      if (a === "quick" && !r) {
        const available = [...rooms.values()].find(
          (q) => q.open && q.phase === "lobby" && q.ps.length < q.capacity,
        );
        a = available ? "join" : "create";
        v = available?.code;
        if (!available) w = "public";
      }
      if (a === "create" || a === "join") {
        if (r) {
          if(a==="create" || v===r.code) { attach(r,p,socket); return; }
          const destination=rooms.get(v);
          if(!destination || destination.phase!=="lobby" || destination.ps.length>=destination.capacity)
            return error("Oda bulunamadı, dolu veya maç başladı.");
          if(r.phase!=="lobby"&&r.phase!=="end")return error("Aktif maçtan önce ayrıl.");
          leave(id);
        }
        p = player(id, user.username);
        if (a === "create") {
          r = room(p);
          rooms.set(r.code, r);
          if (w === "public") r.open = 1;
          if (w === "practice") action(r, p, "practice");
        } else {
          r = rooms.get(v);
          if (!r) return error("Oda bulunamadı.");
          if (r.phase !== "lobby" || r.ps.length >= r.capacity)
            return error("Oda dolu veya maç başladı.");
          p.x = ((r.ps.length % 5) - 2) * 55;
          p.y = 55 * Math.floor(r.ps.length / 5);
          r.ps.push(p);
        }
        members.set(id, r);
        attach(r,p,socket,false);
        // Next tick delivers a reliable initial state; repeated resume returns it immediately.
        return;
      }
      if (!p || p.socket !== socket) return;
      p.lastSeen=now;
      if (a === "pause") {
        if(p.viewToken&&v!==p.viewToken)return;
        p.dx = p.dy = 0;
        p.off = Date.now() + connectionGrace;
        if (p.board) delete p.board.since;
        p.socket = null;
        return;
      }
      if (a === "leave") {
        leave(id);
        socket.emit("orbit:menu");
        return;
      }
      if (a === "move" && Number.isFinite(v) && Number.isFinite(w)) {
        if (p.board || p.transit || !["play","lobby"].includes(r.phase)) {
          p.dx = p.dy = 0;
          return;
        }
        p.dx = Math.max(-1, Math.min(1, v));
        p.dy = Math.max(-1, Math.min(1, w));
        p.last = r.time;
        return;
      }
      if (
        (a === "friends" || a === "invite") &&
        r.phase === "lobby" &&
        (a === "friends" ? now > socialAt : now > inviteAt)
      ) {
        if (a === "friends") socialAt = now + 900;
        else inviteAt = now + 400;
        try {
          const { rows } = await db.execute({
            sql: "SELECT u.id,u.username,u.avatar,u.avatar_url FROM friends f JOIN users u ON u.id=CASE WHEN f.user1=? THEN f.user2 ELSE f.user1 END WHERE (f.user1=? OR f.user2=?) AND f.status=1",
            args: [id, id, id],
          });
          if (members.get(id) !== r || r.phase !== "lobby") return;
          if (a === "friends")
            socket.emit(
              "orbit:friends",
              rows.map((u) => ({
                id: Number(u.id),
                name: u.username,
                avatar: u.avatar_url || u.avatar,
                game: members.get(Number(u.id))?.phase,
                status: [...invites.values()].findLast(
                  (e) =>
                    e.from === id && e.to === Number(u.id) && e.code === r.code,
                )?.status,
                online: online.has(Number(u.id)),
              })),
            );
          else if (rows.some((u) => Number(u.id) === v) && online.has(v)) {
            if (members.has(v)) return error("Oyuncu zaten bir odada.");
            if (
              [...invites.values()].some(
                (e) => e.from === id && e.to === v && e.status === "Bekliyor",
              )
            )
              return error("Davet zaten iletildi.");
            const token = randomBytes(12).toString("hex"),
              entry = { from: id, to: v, code: r.code, expires: now + 60000 };
            invites.set(token, entry);
            status(entry, "Bekliyor");
            io.to(online.get(v)).emit(
              "orbit:invite",
              p.name,
              token,
              entry.expires,
            );
          } else error("Arkadaş çevrimdışı veya davet izni yok.");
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
        p.dx=p.dy=0;
        if (p.board) delete p.board.since;
        p.off = Date.now() + connectionGrace;
      }
    });
  });
  let tick = 0;
  const timer = setInterval(() => {
    tick++;
    if (tick % 10 === 0)
      for (const [token, e] of invites) {
        if (e.status === "Bekliyor") {
          const reason = invalidate(e);
          if (reason) status(e, reason);
        }
        if (Date.now() > e.expires + 60000) invites.delete(token);
      }
    for (const r of rooms.values()) {
      for (const p of [...r.ps])
        if (!p.bot && p.off && Date.now() > p.off) leave(p.id);
      if (!rooms.has(r.code)) continue;
      try {
        step(r);
        if (tick % 2 === 0)
          for (const p of r.ps) {
            if(p.socket && p.lastSeen && Date.now()-p.lastSeen>connectionGrace) {
              p.dx=p.dy=0;p.socket=null;p.off=Date.now()+connectionGrace;
              if (p.board) delete p.board.since;
            }
            sendState(r,p,tick%40===0);
          }
      } catch(err) {
        // A malformed room must not stop all other matches.
        if(!r.lastErrorAt || Date.now()-r.lastErrorAt>10000){
          r.lastErrorAt=Date.now();console.error("[orbit] room simulation",r.code,err);
        }
      }
    }
  }, 50);
  timer.unref();
  io.engine.once("close", () => clearInterval(timer));
}
