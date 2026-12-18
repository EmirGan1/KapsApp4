import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createClient } from '@libsql/client';
import express from 'express';
import { createServer } from 'node:http';
import { Server } from 'socket.io';
import { io as connect, type Socket } from 'socket.io-client';
import { KapChessServerManager } from '../src/server/kapchess/serverManager';

test('KapChess live queue, private invitations, simultaneous acceptance and reconnect', async (t) => {
  const db = createClient({ url: 'file::memory:' });
  await db.execute('CREATE TABLE users(id INTEGER PRIMARY KEY, username TEXT, avatar TEXT)');
  await db.execute("INSERT INTO users VALUES(1,'Ada',NULL),(2,'Can',NULL),(3,'Ece',NULL),(4,'Bora',NULL)");
  await db.execute('CREATE TABLE friends(user1 INTEGER,user2 INTEGER,status INTEGER)');
  await db.execute(
    'CREATE TABLE notifications(user_id INTEGER,type TEXT,content TEXT,read INT,created_at TEXT,sender_id INT,target_id TEXT,metadata TEXT)',
  );
  const app = express();
  app.use(express.json());
  const http = createServer(app),
    io = new Server(http);
  const user = (id: number) => ({ id, username: ['', 'Ada', 'Can', 'Ece', 'Bora'][id] });
  const manager = new KapChessServerManager({
    client: db,
    io,
    onlineUsers: new Map(),
    authenticateToken: async (req) => user(Number(req.headers.player)),
  });
  await manager.init();
  manager.registerRoutes(app);
  io.on('connection', (s) => {
    s.data.user = user(Number(s.handshake.auth.id));
    manager.attachSocket(s);
  });
  await new Promise<void>((r) => http.listen(0, '127.0.0.1', r));
  const base = 'http://127.0.0.1:' + (http.address() as any).port;
  const clients: Socket[] = [];
  t.after(async () => {
    manager.dispose();
    clients.forEach((s) => s.disconnect());
    await io.close();
    db.close();
  });
  const wait = (s: Socket, event: string) =>
    new Promise<any>((resolve, reject) => {
      const timer = setTimeout(() => reject(Error(event + ' timed out')), 3500);
      s.once(event, (x) => {
        clearTimeout(timer);
        resolve(x);
      });
    });
  async function open(id: number) {
    const s = connect(base, { auth: { id }, transports: ['websocket'], forceNew: true });
    clients.push(s);
    await wait(s, 'connect');
    return s;
  }
  async function api(player: number, path: string, body?: object) {
    const r = await fetch(base + '/api/kapchess/' + path, {
      method: body ? 'POST' : 'GET',
      headers: { player: String(player), 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    return { status: r.status, ...(await r.json()) };
  }
  const [a, b, c, d, other] = await Promise.all([1, 2, 3, 4, 1].map(open));
  const preset = { timeControlId: 'blitz_5_0', rated: true, variant: 'standard' };
  let ack = wait(a, 'kapchess:queued');
  a.emit('kapchess:queue_join', preset);
  await ack;
  other.disconnect();
  const match = Promise.all([wait(a, 'kapchess:match_found'), wait(b, 'kapchess:match_found')]);
  b.emit('kapchess:queue_join', preset);
  const [g, h] = await match;
  assert.equal(g.id, h.id);
  const moved = Promise.all([wait(a, 'kapchess:game_state'), wait(b, 'kapchess:game_state')]);
  (g.white.id === 1 ? a : b).emit('kapchess:move', { gameId: g.id, from: 'e2', to: 'e4' });
  const [one, two] = await moved;
  assert.equal(one.moves[0].san, 'e4');
  assert.equal(one.fen, two.fen);
  const reconnect = await open(1),
    sync = wait(reconnect, 'kapchess:game_state');
  reconnect.emit('kapchess:join_game', { gameId: g.id });
  const restored = await sync;
  assert.equal(restored.id, g.id);
  assert.equal(restored.fen, one.fen);
  const invite = wait(d, 'activity:invited');
  const created = await api(3, 'challenges', {
    ...preset,
    targetUsername: 'Bora',
    timeControlId: 'custom',
    customInitialMs: 420000,
    customIncrementMs: 4000,
  });
  assert.equal(created.status, 200);
  assert.equal((await invite).room, created.challengeId);
  const path = 'challenges/' + created.challengeId + '/accept';
  const boot = await api(1, 'bootstrap');
  assert.equal(boot.status, 200, boot.error);
  assert.equal(boot.openChallenges.length, 0);
  assert.equal((await api(4, 'bootstrap')).openChallenges.length, 1);
  assert.equal((await api(1, path, {})).status, 403);
  const both = Promise.all([wait(c, 'kapchess:match_found'), wait(d, 'kapchess:match_found')]);
  const results = await Promise.all([api(4, path, {}), api(4, path, {})]);
  assert.equal(results.filter((x) => x.status === 200).length, 1);
  const [x, y] = await both;
  assert.equal(x.timeControl.initialMs, 420000);
  assert.equal(x.id, y.id);
  assert.equal((await db.execute('SELECT COUNT(*) AS n FROM kapchess_games')).rows[0].n, 2);
});
