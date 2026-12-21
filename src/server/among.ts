import type { Express, Request } from 'express';
import { randomInt, randomBytes } from 'node:crypto';
import { nodes, neighbors, limits, patterns } from '../shared/among';
const pick = <T>(a: T[]) => a[randomInt(a.length)];
const shuffled = <T>(a: T[]) => {
  let b = a.slice();
  for (let i = b.length - 1; i > 0; i--) {
    let j = randomInt(i + 1);
    [b[i], b[j]] = [b[j], b[i]];
  }
  return b;
};
export function player(id: number, name: string, skin: number) {
  return {
    id,
    name,
    skin,
    seen: Date.now(),
    at: 4,
    to: -1,
    start: 0,
    end: 0,
    dead: false,
    body: -1,
    agent: false,
    tasks: [] as number[],
    calls: 1,
    vote: null as number | null,
    suspect: 0,
    next: 0,
    kill: 0,
    memory: {} as Record<number, { at: number; t: number }>,
    taskAt: 0,
    puzzle: [] as number[],
    jump: 0,
  };
}
type P = ReturnType<typeof player>;
export function room(code: string, host: P) {
  return {
    code,
    host: host.id,
    people: [host],
    settings: Object.fromEntries(Object.entries(limits).map(([k, v]) => [k, v[2]])),
    public: false,
    phase: 'lobby',
    until: 0,
    issue: -1,
    lock: -1,
    unlock: 0,
    sabotage: 0,
    message: '',
    chat: [] as string[],
    winner: '',
    total: 0,
    done: 0,
    bot: -1,
    last: 0,
  };
}
type R = ReturnType<typeof room>;
const alive = (r: R) => r.people.filter((p) => !p.dead);
const here = (a: P, b: P) => a.to < 0 && b.to < 0 && a.at === b.at;
function finish(r: R, w: string) {
  r.winner = w;
  r.phase = 'end';
  r.until = 0;
}
function check(r: R) {
  const a = alive(r),
    n = a.filter((p) => p.agent).length;
  if (!n || r.done >= r.total)
    finish(r, 'Ekip kazandı · ' + (!n ? 'Tüm sızmacılar bulundu' : 'Görevler tamamlandı'));
  else if (n * 2 >= a.length) finish(r, 'Sızmacılar kazandı · Sayı üstünlüğü');
}
function reset(p: P) {
  p.at = 4;
  p.to = -1;
  p.body = -1;
  p.vote = null;
  p.suspect = 0;
  p.memory = {};
  p.puzzle = [];
  p.taskAt = 0;
}
export function start(r: R, t: number) {
  if (r.people.length < r.settings.agents * 2 + 2)
    throw Error('Her sızmacı için iki oyuncu ve ayrıca iki ekip üyesi gerekli.');
  const order = shuffled(r.people);
  order.forEach((p, i) => {
    reset(p);
    p.dead = false;
    p.agent = i < r.settings.agents;
    p.calls = r.settings.calls;
    p.next = t + 1500 + randomInt(2200);
    p.kill = t + r.settings.cooldown * 1000;
    p.jump = 0;
    p.tasks = p.agent ? [] : shuffled([0, 1, 2, 3, 5, 6, 7, 8]).slice(0, r.settings.tasks);
  });
  Object.assign(r, {
    phase: 'play',
    issue: -1,
    lock: -1,
    until: 0,
    sabotage: t + 12000,
    winner: '',
    chat: [],
    message: '',
    done: 0,
    total: (order.length - r.settings.agents) * r.settings.tasks,
  });
}
function meet(r: R, p: P, t: number, body?: P) {
  r.phase = 'vote';
  r.until = t + r.settings.meeting * 1000;
  r.issue = r.lock = -1;
  r.message = body
    ? p.name + ' sinyal kaybını bildirdi · ' + body.name + ' / ' + nodes[p.at][2]
    : p.name + ' acil toplantı çağırdı';
  r.chat = [];
  for (const x of r.people) {
    x.vote = null;
    x.to = -1;
    x.puzzle = [];
    x.taskAt = 0;
    x.next = t + 4000 + randomInt(8500);
    if (!x.dead && x.id < 0 && x.suspect)
      r.chat.push(x.name + ' · ' + r.people.find((y) => y.id === x.suspect)?.name + ' saldırırken gördüm.');
  }
}
function vote(r: R, t: number) {
  const a = alive(r),
    votes = [0, ...a.map((x) => x.id)]
      .map((id) => ({ id, n: a.filter((p) => p.vote === id).length }))
      .sort((x, y) => y.n - x.n);
  const out = votes[0].n > votes[1]?.n ? a.find((x) => x.id === votes[0].id) : null;
  if (out) out.dead = true;
  r.message =
    (out ? out.name + ' ayrıldı · ' + (out.agent ? 'Sızmacı' : 'Ekip') : 'Kimse elenmedi') +
    ' · ' +
    votes
      .filter((v) => v.n)
      .map((v) => (r.people.find((p) => p.id === v.id)?.name || 'Pas') + ' ' + v.n)
      .join(' / ');
  for (const p of r.people) {
    reset(p);
    p.kill = t + r.settings.cooldown * 1000;
    p.next = t + 5500 + randomInt(2000);
  }
  r.phase = 'result';
  r.until = t + 4500;
  r.sabotage = t + 17000;
  check(r);
}
function attack(r: R, p: P, x: P, t: number) {
  x.dead = true;
  x.body = x.at;
  x.taskAt = 0;
  x.puzzle = [];
  p.kill = t + r.settings.cooldown * 1000;
  for (const w of alive(r))
    if (w.id < 0 && !w.agent && r.issue !== 2 && here(w, p)) {
      w.suspect = p.id;
      w.next = t + 900;
    }
  check(r);
}
function walk(r: R, p: P, n: number, t: number) {
  p.to = n;
  p.start = t;
  p.end = t + 2400 / r.settings.speed;
  p.puzzle = [];
  p.taskAt = 0;
}
function sabotage(r: R, n: number, t: number) {
  r.sabotage = t + 35000;
  if (n === -2) {
    r.lock = 4;
    r.unlock = t + 6500;
  } else {
    r.issue = n;
    r.until = n === 7 ? t + r.settings.crisis * 1000 : 0;
  }
}
function task(r: R, p: P) {
  p.tasks = p.tasks.filter((x) => x !== p.at);
  p.taskAt = 0;
  p.puzzle = [];
  r.done++;
  check(r);
}
function bot(r: R, p: P, t: number) {
  p.next = t + 800 + randomInt(1300);
  if (r.phase === 'vote') {
    if (p.dead || p.vote !== null) return;
    const others = alive(r).filter((x) => x !== p && (!p.agent || !x.agent));
    const tips = alive(r)
      .filter((x) => x.id < 0 && x.suspect)
      .map((x) => x.suspect);
    p.vote =
      others.find((x) => x.id === p.suspect)?.id ||
      others.find((x) => tips.includes(x.id))?.id ||
      (others.length && (p.agent || randomInt(5) === 0) ? pick(others).id : 0);
    return;
  }
  if (p.to >= 0 || (p.dead && (p.agent || !p.tasks.length))) return;
  const local = alive(r).filter((x) => x !== p && here(p, x));
  const body = r.people.find((x) => x.body === p.at);
  if (!p.dead && body && (!p.agent || !randomInt(5))) {
    meet(r, p, t, body);
    for (const w of alive(r).filter((x) => x.id < 0 && !x.agent && !x.suspect)) {
      const recent = alive(r).filter((x) => w.memory[x.id]?.at === body.body && t - w.memory[x.id].t < 8500);
      if (recent.length === 1) {
        w.suspect = recent[0].id;
        r.chat.push(
          w.name + ' · ' + nodes[body.body][2] + ' yakınında ' + recent[0].name + ' vardı. Emin değilim.',
        );
      }
    }
    return;
  }
  if (!p.dead && !p.agent && r.issue !== 2) {
    for (const other of local) p.memory[other.id] = { at: p.at, t };
  }
  if (p.agent) {
    const victim = local.find((x) => !x.agent);
    if (victim && t >= p.kill && local.filter((x) => !x.agent).length === 1) return attack(r, p, victim, t);
    if (r.issue < 0 && t >= r.sabotage) sabotage(r, pick([2, 5, 7, -2]), t);
  } else {
    if (!p.dead && r.issue === p.at) {
      r.issue = -1;
      r.until = 0;
      return;
    }
    if (p.tasks.includes(p.at) && r.issue !== 5 && (p.dead || r.issue < 0)) {
      if (!p.taskAt) {
        p.taskAt = t;
        p.next = t + 4000 + randomInt(4000);
        return;
      }
      if (t - p.taskAt >= 4000) return task(r, p);
      return;
    }
  }
  if (p.agent && local.length === 1 && !local[0].agent && p.kill - t < 3200) return;
  const goals =
    !p.dead && !p.agent && r.issue >= 0
      ? [r.issue]
      : !p.agent && p.tasks.length
        ? p.tasks
        : [pick([0, 1, 2, 3, 4, 5, 6, 7, 8])];
  const queue = [[p.at]],
    visited = new Set([p.at]);
  for (const path of queue) {
    const at = path[path.length - 1];
    if (path.length > 1 && goals.includes(at)) return walk(r, p, path[1], t);
    for (const n of shuffled(neighbors(at)))
      if (!visited.has(n) && (p.dead || n !== r.lock)) {
        visited.add(n);
        queue.push([...path, n]);
      }
  }
}
function remove(r: R, p: P) {
  r.people = r.people.filter((x) => x !== p);
  if (p.id === r.host) r.host = r.people.find((x) => x.id > 0)?.id || 0;
  if (['play', 'vote', 'result'].includes(r.phase)) {
    r.total -= p.tasks.length;
    check(r);
  }
}
export function tick(r: R, t: number) {
  for (const p of r.people) if (p.id > 0 && t - p.seen > 60000) remove(r, p);
  if (r.lock >= 0 && t >= r.unlock) r.lock = -1;
  if (r.phase === 'result' && t >= r.until) {
    r.phase = 'play';
    r.until = 0;
  }
  if (r.phase === 'play' && r.issue === 7 && t >= r.until)
    return finish(r, 'Sızmacılar kazandı · Çekirdek durdu');
  for (const p of r.people) {
    if (r.phase !== 'play' && r.phase !== 'vote') return;
    if (p.to >= 0 && t >= p.end) {
      p.at = p.to;
      p.to = -1;
    }
    if (p.id < 0 && t >= p.next) bot(r, p, t);
  }
  if (r.phase === 'vote' && (t >= r.until || alive(r).every((p) => p.vote !== null))) vote(r, t);
}
function view(r: R, p: P, t: number) {
  const play = r.phase === 'play',
    reveal = r.phase === 'end',
    near = neighbors(p.at);
  return {
    code: r.code,
    host: r.host,
    settings: r.settings,
    public: r.public,
    phase: r.phase,
    until: r.until,
    issue: r.issue,
    lock: r.lock,
    message: r.message,
    chat: r.chat,
    winner: r.winner,
    total: r.total,
    done: r.done,
    t,
    me: {
      id: p.id,
      agent: p.agent,
      dead: p.dead,
      at: p.at,
      to: p.to,
      calls: p.calls,
      tasks: p.tasks,
      vote: p.vote,
      kill: p.kill,
      jump: p.jump,
      sabotage: r.sabotage,
      puzzle: p.puzzle,
    },
    people: r.people.map((x) => {
      const corpse =
        play &&
        x !== p &&
        x.body >= 0 &&
        (p.dead || x.body === p.at || (r.settings.vision === 2 && r.issue !== 2 && near.includes(x.body)));
      const visible =
        !play ||
        p.dead ||
        x === p ||
        x.at === p.at ||
        ((p.agent || r.issue !== 2) && (x.to === p.at || (r.settings.vision === 2 && near.includes(x.at))));
      const show =
        visible &&
        (!play || !x.dead || x === p) &&
        !(play && r.issue === 2 && !p.agent && !p.dead && x !== p);
      return {
        id: x.id,
        name: x.name,
        skin: x.skin,
        agent: (reveal || p.agent) && x.agent,
        dead: (!play || show || corpse) && x.dead,
        body: corpse,
        at: corpse ? x.body : show ? x.at : -1,
        to: show ? x.to : -1,
        progress: show && x.to >= 0 ? (t - x.start) / (x.end - x.start) : 0,
        voted: x.vote !== null,
      };
    }),
  };
}
export function registerAmong(app: Express, auth: (req: Request) => Promise<any>) {
  const rooms = new Map<string, R>(),
    members = new Map<number, R>();
  setInterval(() => {
    for (const r of rooms.values()) {
      tick(r, Date.now());
      if (!r.host) rooms.delete(r.code);
    }
    for (const [id, r] of members) if (!r.people.some((p) => p.id === id)) members.delete(id);
  }, 250).unref();
  app.post('/api/among', async (req, res) => {
    try {
      const user = await auth(req);
      if (!user) return res.sendStatus(401);
      const id = Number(user.id),
        name = String(user.username || 'Oyuncu').slice(0, 22),
        { a, n, value } = req.body || {},
        t = Date.now();
      let r = members.get(id);
      const lobby = () =>
        res.json({
          rooms: [...rooms.values()]
            .filter((x) => x.public && x.phase === 'lobby' && x.people.length < 12)
            .map((x) => ({
              code: x.code,
              name: x.people.find((y) => y.id === x.host)?.name,
              count: x.people.length,
            })),
        });
      if (!r) {
        if (a === 'create' || a === 'solo') {
          let code;
          do {
            code = randomBytes(3).toString('hex').toUpperCase();
          } while (rooms.has(code));
          r = room(code, player(id, name, 0));
          rooms.set(code, r);
          if (a === 'solo') for (let i = 1; i <= 5; i++) r.people.push(player(r.bot--, 'Bot ' + i, i));
        } else if (a === 'join') {
          r = rooms.get(String(value).toUpperCase().trim());
          if (!r || r.phase !== 'lobby' || r.people.length >= 12)
            throw Error('Oda yok, dolu veya maç başladı.');
          r.people.push(player(id, name, r.people.length));
        } else return lobby();
        members.set(id, r);
      }
      const p = r.people.find((x) => x.id === id)!;
      p.seen = t;
      if (r.phase === 'play' && r.issue === 7 && t >= r.until)
        finish(r, 'Sızmacılar kazandı · Çekirdek durdu');
      if (r.phase === 'vote' && t >= r.until) vote(r, t);
      const host = id === r.host,
        target = r.people.find((x) => x.id === n);
      if (a === 'leave') {
        remove(r, p);
        members.delete(id);
        if (!r.host) rooms.delete(r.code);
        return lobby();
      }
      if (r.phase === 'lobby') {
        if (a === 'skin' && Number.isInteger(n) && n >= 0 && n < 12) p.skin = n;
        if (host) {
          if (a === 'start') start(r, t);
          if (a === 'public') r.public = !r.public;
          if (
            a === 'setting' &&
            typeof value === 'string' &&
            Object.hasOwn(limits, value) &&
            Number.isInteger(n)
          ) {
            const [lo, hi] = limits[value as keyof typeof limits];
            r.settings[value] = Math.max(lo, Math.min(hi, n));
          }
          if (a === 'add' && r.people.length < 12)
            r.people.push(player(r.bot--, 'Bot ' + (-r.bot - 1), randomInt(12)));
          if (a === 'kick' && target && target !== p) {
            remove(r, target);
            members.delete(target.id);
          }
          if (a === 'host' && target && target.id > 0) r.host = target.id;
        }
      } else if (r.phase === 'end' && host && a === 'again') {
        r.phase = 'lobby';
        r.chat = [];
        r.winner = '';
        r.message = '';
        for (const x of r.people) {
          reset(x);
          x.dead = x.agent = false;
        }
      } else if (r.phase === 'play' && p.to < 0) {
        if (a === 'walk' && neighbors(p.at).includes(n) && (p.dead || r.lock !== n)) walk(r, p, n, t);
        else if (!p.agent && p.tasks.includes(p.at) && a === 'task' && r.issue !== 5 && !p.puzzle.length) {
          p.puzzle = shuffled([1, 2, 3, 4, 5, 6]);
          p.taskAt = t;
        } else if (
          a === 'solve' &&
          r.issue !== 5 &&
          p.puzzle.length &&
          t - p.taskAt >= 750 &&
          Array.isArray(value) &&
          value.join(',') === patterns[p.at].join(',')
        )
          task(r, p);
        else if (!p.dead) {
          const body = r.people.find((x) => x.body === p.at);
          if (a === 'report' && body) meet(r, p, t, body);
          if (a === 'call' && p.at === 4 && p.calls > 0 && r.issue < 0) {
            p.calls--;
            meet(r, p, t);
          }
          if (a === 'fix' && r.issue === p.at) {
            r.issue = -1;
            r.until = 0;
          }
          if (p.agent) {
            if (a === 'kill' && target && !target.dead && !target.agent && here(p, target) && t >= p.kill)
              attack(r, p, target, t);
            if (a === 'sabotage' && r.issue < 0 && t >= r.sabotage && [2, 5, 7, -2].includes(n))
              sabotage(r, n, t);
            if (
              a === 'jump' &&
              [0, 2, 6, 8].includes(p.at) &&
              [0, 2, 6, 8].includes(n) &&
              n !== p.at &&
              t >= p.jump
            ) {
              p.at = n;
              p.jump = t + 18000;
            }
          }
        }
      } else if (
        r.phase === 'vote' &&
        !p.dead &&
        p.vote === null &&
        a === 'vote' &&
        (n === 0 || (target && !target.dead))
      )
        p.vote = n;
      if (
        a === 'chat' &&
        (r.phase === 'lobby' || (r.phase === 'vote' && !p.dead)) &&
        typeof value === 'string' &&
        value.trim() &&
        t - r.last > 400
      ) {
        r.last = t;
        r.chat = [...r.chat, name + ' · ' + value.trim().slice(0, 150)].slice(-30);
      }
      return res.json(view(r, p, t));
    } catch (e) {
      res.status(400).json({ error: e instanceof Error ? e.message : 'İşlem başarısız' });
    }
  });
}
