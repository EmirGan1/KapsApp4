import { test } from 'node:test';
import assert from 'node:assert/strict';
import { io, type Socket } from 'socket.io-client';
import { fullDemoFixture } from './presentationDemo.fixture';
import { resolveDatabaseConfig } from '../src/server/dbConfig';
import { demoRequestUrl } from '../src/utils/presentationDemoSession';

test('demo database ignores production URL, auth token and all file paths', () => {
  const config = resolveDatabaseConfig({env: {NODE_ENV: 'production', KAPSAPP_PRESENTATION_WORKER: '1',
    TURSO_DATABASE_URL: 'libsql://private.example', TURSO_AUTH_TOKEN: 'PRIVATE', DATABASE_PATH: '/var/lib/kapsapp/real.db'}});
  assert.equal(config.kind, 'memory'); assert.equal(config.filePath, null); assert.equal(config.authToken, undefined);
  assert.equal(demoRequestUrl('/api/login', 'https://kapsapp.online'), 'https://kapsapp.online/presentation-demo/api/login');
  assert.equal(demoRequestUrl('/presentation-demo/api/login', 'https://kapsapp.online'), 'https://kapsapp.online/presentation-demo/api/login');
  assert.equal(demoRequestUrl('https://kapsapp.online/uploads/x.png', 'http://localhost:3000'), 'http://localhost:3000/presentation-demo/uploads/x.png');
});
test('full server: owner controls, shared chat, friends, Kapsball matchmaking, reset and no production requests', {timeout: 90000}, async () => {
  const fixture = await fullDemoFixture({workerFrontendHtml: '<!doctype html><div id="root"></div><script type="module" src="/assets/stale-deployment.js"></script>'}); const sockets: Socket[] = [];
  const api = async (route: string, body?: any, token?: string) => {
    const response = await fetch(fixture.origin + '/presentation-demo' + route, {
      method: body === undefined ? 'GET' : 'POST', headers: {'Content-Type': 'application/json', ...(token ? {Authorization: 'Bearer ' + token} : {})},
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return {status: response.status, data: await response.json()};
  };
  const control = (action: string, token = 'owner-token') => fetch(fixture.origin + '/api/presentation-demo/' + action, {
    method: 'POST', headers: {Authorization: 'Bearer ' + token},
  });
  const connect = async (token: string, transport = 'websocket') => {
    const socket = io(fixture.origin, {path: '/presentation-demo/socket.io', transports: [transport],
      auth: {token}, reconnection: false, forceNew: true}); sockets.push(socket);
    await new Promise<void>((resolve, reject) => {socket.once('connect', resolve); socket.once('connect_error', reject);});
    return socket;
  };
  const ack = (socket: Socket, event: string, ...args: any[]) => socket.timeout(7000).emitWithAck(event, ...args);
  try {
    assert.equal((await api('/api/presentation-demo/session')).status, 503);
    assert.equal((await control('start', 'other-admin')).status, 403);
    assert.equal((await control('start')).status, 200);
    for (const route of ['/genel-sohbet', '/oyunlar', '/dersler']) {
      const page = await fetch(fixture.origin + '/presentation-demo' + route, {redirect: 'manual'});
      assert.equal(page.status, 200, route + ' must not redirect to production');
      const html = await page.text();
      assert.match(html, /id="root"/);
      assert.ok(!html.includes('stale-deployment.js'), 'document must use the current host build');
      const asset = html.match(/src="(\/assets\/[^" ]+\.js)"/);
      assert.ok(asset);
      const script = await fetch(fixture.origin + asset[1]);
      assert.equal(script.status, 200);
      assert.match(script.headers.get('content-type') || '', /javascript/);
    }
    const workerOrigin = 'http://127.0.0.1:' + (fixture.demo.publicServer.address() as any).port;
    const removedChunk = await fetch(workerOrigin + '/assets/removed-from-previous-build.js');
    assert.equal(removedChunk.status, 404);
    assert.equal(removedChunk.headers.get('cache-control'), 'no-store');
    const generation = (await api('/api/presentation-demo/session')).data.generation;
    await api('/api/register', {username: 'emirgan', password: 'pass12345', termsAccepted: true}).then(r => assert.equal(r.status, 400));
    for (const username of ['Demo_A', 'Demo_B']) {
      const registered = await api('/api/register', {username, password: 'pass12345', termsAccepted: true});
      assert.equal(registered.status, 200); assert.equal(registered.data.message, 'DEMO_ACCOUNT_READY');
    }
    const a = (await api('/api/login', {username: 'Demo_A', password: 'pass12345'})).data;
    const b = (await api('/api/login', {username: 'Demo_B', password: 'pass12345'})).data;
    assert.match(a.token, /^kapsdemo_/); assert.equal(a.isAdmin, false);
    const form = new FormData();
    form.append('file', new Blob(['demo-only-upload'], {type: 'text/plain'}), 'demo-note.txt');
    const uploaded = await fetch(fixture.origin + '/presentation-demo/api/upload', {
      method: 'POST', headers: {Authorization: 'Bearer ' + a.token}, body: form,
    });
    assert.equal(uploaded.status, 200);
    const uploadedUrl = (await uploaded.json()).url;
    assert.equal(await (await fetch(fixture.origin + '/presentation-demo' + uploadedUrl)).text(), 'demo-only-upload');
    const wsA = await connect(a.token), wsB = await connect(b.token, 'polling');
    await assert.rejects(connect('owner-token'));
    const received = new Promise<any>(resolve => wsB.once('new_global_message', resolve));
    await ack(wsA, 'send_global_message', {type: 'text', content: 'Shared demo message'});
    assert.equal((await received).content, 'Shared demo message');
    await ack(wsA, 'add_friend', b.id); await ack(wsB, 'accept_friend', a.id);
    assert.ok((await ack(wsA, 'get_friends')).some((friend: any) => friend.id === b.id));
    const dm = await ack(wsA, 'send_message', {receiver: b.id, type: 'text', content: 'Private demo message'});
    assert.equal(dm.message.content, 'Private demo message');
    const room = await ack(wsA, 'haxball:create_room', {name: 'Together'});
    assert.equal(room.success, true);
    const joined = await ack(wsB, 'haxball:join_room', {roomCode: room.room.roomCode});
    assert.equal(joined.success, true); assert.equal(joined.room.snapshot.players.filter((p: any) => !p.isBot).length, 2);
    await ack(wsA, 'haxball:move_team', {playerId: wsA.id, team: 'red'});
    await ack(wsA, 'haxball:move_team', {playerId: wsB.id, team: 'blue'});
    const match = await ack(wsA, 'haxball:start_match');
    assert.equal(match.success, true);
    assert.notEqual(match.room.snapshot.phase, 'lobby');
    assert.equal((await api('/api/admin/overview', undefined, a.token)).status, 403);
    assert.equal((await api('/api/minecraft/status', undefined, a.token)).status, 403);
    assert.equal((await api('/api/chips/refill', {}, 'owner-token')).status, 401);
    const prod = await fetch(fixture.origin + '/api/feed', {headers: {Authorization: 'Bearer ' + a.token}});
    assert.equal(prod.status, 401); assert.equal(fixture.productionRequests.length, 0);
    assert.equal((await control('stop')).status, 200);
    assert.equal((await api('/api/presentation-demo/session')).status, 503);
    await control('start');
    assert.notEqual((await api('/api/presentation-demo/session')).data.generation, generation);
    assert.equal((await fetch(fixture.origin + '/presentation-demo' + uploadedUrl)).status, 404);
    assert.equal((await api('/api/login', {username: 'Demo_A', password: 'pass12345'})).status, 401);
    await assert.rejects(connect(a.token));
    assert.equal(fixture.productionRequests.length, 0);
  } finally {sockets.forEach(socket => socket.disconnect()); await fixture.close();}
});
