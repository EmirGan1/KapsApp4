// Run with node --import tsx tests/kapchess.browser.mjs after building KapsApp.
import assert from 'node:assert/strict';
import { createClient } from '@libsql/client';
import express from 'express';
import { createServer } from 'node:http';
import { Server } from 'socket.io';
import { KapChessServerManager } from '../src/server/kapchess/serverManager.ts';
import { chromium } from 'playwright';
import { build } from 'esbuild';
import { readdirSync } from 'node:fs';
const bundle = await build({
  stdin: {
    contents: `
import {createRoot} from "react-dom/client"
import {io} from "socket.io-client"
import KapChess from "./src/components/games/kapchess/KapChessApp"
const id=Number(location.search.slice(1));localStorage.setItem("lan_token",String(id))
const socket=io({auth:{id},transports:["websocket"]})
createRoot(document.querySelector("#root")).render(<KapChess currentUser={{id,username:["","Ada","Can","Ece","Bora"][id]}} socket={socket} onExit={()=>{}}/>)`,
    resolveDir: process.cwd(),
    loader: 'tsx',
  },
  jsx: 'automatic',
  write: false,
  bundle: true,
  outdir: 'test',
  define: { 'import.meta.env': '{}' },
});
const db = createClient({ url: 'file::memory:' });
await db.execute('CREATE TABLE users(id INTEGER PRIMARY KEY, username TEXT, avatar TEXT)');
await db.execute("INSERT INTO users VALUES(1,'Ada',NULL),(2,'Can',NULL),(3,'Ece',NULL),(4,'Bora',NULL)");
await db.execute('CREATE TABLE friends(user1 INTEGER,user2 INTEGER,status INTEGER)');
const app = express();
app.use(express.json());
const http = createServer(app),
  io = new Server(http);
const user = (id) => ({ id, username: ['', 'Ada', 'Can', 'Ece', 'Bora'][id] });
const manager = new KapChessServerManager({
  client: db,
  io,
  onlineUsers: new Map(),
  authenticateToken: async (req) => user(Number(req.headers.authorization?.split(' ')[1])),
});
await manager.init();
manager.registerRoutes(app);
io.on('connection', (s) => {
  s.data.user = user(Number(s.handshake.auth.id));
  manager.attachSocket(s);
});
app.get('/', (req, res) =>
  res.send(
    '<meta charset=utf-8><link rel="stylesheet" href="/global.css"><link rel="stylesheet" href="/test.css"><div style="height:100vh" id="root"></div><script src="/test.js"></script>',
  ),
);
app.get('/global.css', (req, res) =>
  res.sendFile(
    process.cwd() + '/dist/assets/' + readdirSync('dist/assets').find((x) => /^index-.*\.css$/.test(x)),
  ),
);
for (const f of bundle.outputFiles) {
  const ext = f.path.split('.').pop();
  app.get('/test.' + ext, (req, res) => res.type(ext).send(f.text));
}
await new Promise((r) => http.listen(0, '127.0.0.1', r));
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
try {
  const errors = [];
  async function open(id) {
    const p = await browser.newPage({
      viewport: id % 2 ? { width: 1366, height: 840 } : { width: 390, height: 844 },
    });
    p.setDefaultTimeout(5000);
    p.on('pageerror', (e) => {
      errors.push(e.message);
      console.log(e.message);
    });
    await p.goto('http://127.0.0.1:' + http.address().port + '/?' + id);
    await p.getByRole('button', { name: 'Çok oyunculu', exact: true }).click();
    await p.locator('.kc-online').waitFor();
    assert.ok(await p.locator('.kc-online').evaluate((e) => e.scrollWidth <= e.clientWidth + 1));
    return p;
  }
  const [a, b] = await Promise.all([open(1), open(2)]);
  const click = (p, name) => p.getByRole('button', { name, exact: true }).click();
  const board = (p) => p.getByRole('button', { name: 'Lobi', exact: true }).waitFor();
  await click(a, 'Rakip ara');
  await click(a, 'Aramayı durdur');
  await a.getByText('Rakip ara', { exact: true }).waitFor();
  await click(a, 'Rakip ara');
  await click(b, 'Rakip ara');
  await Promise.all([board(a), board(b)]);
  console.log('Queue cancellation and match on both boards passed');
  await click(b, 'Lobi');
  await click(b, 'Maça dön');
  await board(b);
  const [c, d] = await Promise.all([open(3), open(4)]);
  await click(c, 'Davet et');
  await c.locator('input[list="kc-friends"]').fill('Bora');
  await click(c, 'Davet gönder');
  await click(d, 'Kabul et');
  await Promise.all([board(c), board(d)]);
  assert.deepEqual(errors, []);
  console.log('Direct invitation and acceptance on both boards passed');
} finally {
  await browser.close();
  manager.dispose();
  await io.close();
  db.close();
}
