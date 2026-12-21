import { test } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { registerAmong, room, player, start, tick } from '../src/server/among';
test('bot matches finish without humans controlling the round', () => {
  const outcomes = new Set<string>();
  for (let j = 0; j < 120; j++) {
    const r = room('test', player(-1, 'bot', 0));
    const count = 4 + (j % 9);
    for (let i = 1; i < count; i++) r.people.push(player(-i - 1, 'bot' + i, i));
    r.settings.speed = 1 + (j % 3);
    r.settings.agents = count >= 6 && j % 2 ? 2 : 1;
    start(r, 100000);
    for (let i = 1; i < 2400 && r.phase !== 'end'; i++) tick(r, 100000 + i * 250);
    assert.equal(r.phase, 'end');
    assert.ok(r.done <= r.total);
    outcomes.add(r.winner);
  }
  console.log([...outcomes]);
});
test('auth, lobby leadership, private roles, sabotage, meeting and vote', async () => {
  const app = express();
  app.use(express.json());
  registerAmong(app, async (req) =>
    req.headers.user ? { id: Number(req.headers.user), username: 'P' + req.headers.user } : null,
  );
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((r) => server.once('listening', r));
  const api = async (id: number, a = 'sync', n?: number, value?: any) => {
    const resp = await fetch('http://127.0.0.1:' + (server.address() as any).port + '/api/among', {
      method: 'POST',
      headers: { user: String(id), 'Content-Type': 'application/json' },
      body: JSON.stringify({ a, n, value }),
    });
    return resp.json() as Promise<any>;
  };
  try {
    const r = await api(1, 'create');
    assert.equal((await api(2)).rooms.length, 0);
    await api(1, 'public');
    assert.equal((await api(2)).rooms.length, 1);
    const ids = [2, 3, 4, 5];
    for (const id of ids) await api(id, 'join', 0, r.code);
    assert.equal((await api(2, 'start')).phase, 'lobby');
    await api(1, 'leave');
    assert.equal((await api(2)).host, 2);
    await api(2, 'setting', 3, 'speed');
    await api(2, 'start');
    const games = await Promise.all(ids.map((id) => api(id)));
    const spy = games.find((x) => x.me.agent).me.id;
    const crew = games.filter((x) => !x.me.agent);
    assert.equal(crew.length, 3);
    assert.ok(crew.every((x) => x.people.every((p: any) => !p.agent)));
    assert.equal(
      (await api(spy, 'kill', crew[0].me.id)).people.some((p: any) => p.dead),
      false,
    );
    assert.equal((await api(crew[0].me.id, 'sabotage', 2)).issue, -1);
    assert.equal((await api(crew[0].me.id, 'call')).phase, 'vote');
    for (const id of ids) await api(id, 'vote', spy);
    await new Promise((done) => setTimeout(done, 400));
    assert.match((await api(2)).winner, /Ekip/);
    assert.equal((await api(2, 'again')).phase, 'lobby');
  } finally {
    server.close();
  }
});
