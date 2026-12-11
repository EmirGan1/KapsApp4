import { createServer, request } from 'node:http';
import { fork, type ChildProcess } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdirSync, mkdtempSync, rmSync, symlinkSync } from 'node:fs';
import path from 'node:path';
import type { Socket } from 'node:net';

const TTL = 2 * 60 * 60 * 1000;
export function createFullPresentationDemo(options: {root: string; runtime: string; testTcp?: boolean}) {
  if (options.testTcp && process.env.NODE_ENV !== 'test') throw new Error('TCP transport is test-only');
  mkdirSync(options.runtime, {recursive: true, mode: 0o700});
  let child: ChildProcess | null = null;
  let generation: string | null = null;
  let expiresAt: number | null = null;
  let workspace: string | null = null;
  let workerSocket: string | null = null;
  let workerPort: number | null = null;
  const target = () => workerPort ? {host: '127.0.0.1', port: workerPort} : {socketPath: workerSocket!};
  let starting: Promise<ReturnType<typeof status>> | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  const connections = new Set<Socket>();
  const status = () => ({active: !!child && !!expiresAt && expiresAt > Date.now(), expiresAt, generation});
  async function stop() {
    if (timer) clearTimeout(timer); timer = null;
    expiresAt = null; generation = null; workerSocket = null; workerPort = null;
    for (const socket of connections) socket.destroy(); connections.clear();
    const process = child; child = null;
    if (process && process.exitCode === null && process.signalCode === null) {
      await new Promise<void>(resolve => {
        const kill = setTimeout(() => {process.kill('SIGKILL'); resolve();}, 7000);
        process.once('exit', () => { clearTimeout(kill); resolve(); });
        process.kill('SIGTERM');
      });
    }
    if (workspace) rmSync(workspace, {recursive: true, force: true});
    workspace = null;
    return status();
  }
  async function launch() {
    if (status().active) return status();
    await stop();
    generation = randomUUID();
    workspace = mkdtempSync(path.join(options.runtime, 'session-'));
    workerSocket = path.join(workspace, 'worker.sock');
    symlinkSync(path.join(options.root, 'dist'), path.join(workspace, 'dist'), 'dir');
    // Explicit allowlist: no inherited DB paths, cloud credentials, NODE_OPTIONS or .env.
    const worker = fork(path.join(options.root, 'worker.cjs'), [], {
      cwd: workspace,
      env: {NODE_ENV: 'production', PATH: '/usr/bin:/bin', TZ: 'Europe/Istanbul',
        KAPSAPP_PRESENTATION_WORKER: '1', KAPSAPP_PRESENTATION_GENERATION: generation,
        KAPSAPP_PRESENTATION_SOCKET: workerSocket,
        KAPSAPP_PRESENTATION_EXPIRES: String(Date.now() + TTL),
        KAPS_GERMAN_DISABLE_SYNC_WORKER: '1',
        ...(options.testTcp ? {KAPSAPP_PRESENTATION_TEST_TCP: '1'} : {}),
        SUBJECT_RESOURCES_DIR: path.join(workspace, 'subject-resources-data')},
      execArgv: ['--max-old-space-size=384'], stdio: ['ignore', 'inherit', 'inherit', 'ipc'],
    });
    child = worker;
    try {
      await new Promise<void>((resolve, reject) => {
        const timeout = setTimeout(() => reject(new Error('Demo startup timed out')), 45000);
        const fail = () => {clearTimeout(timeout); reject(new Error('Demo worker exited before ready'));};
        worker.once('error', fail); worker.once('exit', fail);
        worker.on('message', message => {
          if ((message as any)?.type !== 'presentation-ready') return;
          workerPort = options.testTcp ? Number((message as any).port) : null;
          clearTimeout(timeout); worker.off('error', fail); worker.off('exit', fail); resolve();
        });
      });
      expiresAt = Date.now() + TTL;
      timer = setTimeout(() => void stop(), TTL); timer.unref();
      worker.once('exit', () => { if (child === worker) void stop(); });
      return status();
    } catch (error) {await stop(); throw error;}
  }
  const start = () => starting ||= launch().finally(() => { starting = null; });
  const publicServer = createServer((req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!status().active || !workerSocket) {
      res.writeHead(503, {'Content-Type': 'application/json'});
      res.end(JSON.stringify({active: false, error: 'Deneme kapalı veya sona erdi.'})); return;
    }
    const upstream = request({...target(), path: req.url, method: req.method, headers: req.headers}, response => {
      res.writeHead(response.statusCode || 502, response.headers); response.pipe(res);
    });
    upstream.on('error', () => {if (!res.headersSent) res.writeHead(503); res.end();});
    req.on('aborted', () => upstream.destroy()); res.on('close', () => upstream.destroy()); req.pipe(upstream);
  });
  publicServer.on('connection', socket => {connections.add(socket); socket.once('close', () => connections.delete(socket));});
  publicServer.on('upgrade', (req, downstream, head) => {
    if (!status().active || !workerSocket || !req.url?.startsWith('/socket.io/')) {downstream.destroy(); return;}
    const upstream = request({...target(), path: req.url, method: req.method, headers: req.headers});
    upstream.on('upgrade', (res, socket, upstreamHead) => {
      downstream.write(`HTTP/1.1 101 Switching Protocols\r\n${Object.entries(res.headers).map(([k,v])=>`${k}: ${v}`).join('\r\n')}\r\n\r\n`);
      if (head.length) socket.write(head);
      if (upstreamHead.length) downstream.write(upstreamHead);
      socket.pipe(downstream).pipe(socket);
      downstream.on('close', () => socket.destroy()); downstream.on('error', () => socket.destroy());
      socket.on('close', () => downstream.destroy()); socket.on('error', () => downstream.destroy());
    });
    upstream.on('error', () => downstream.destroy()); upstream.on('response', () => downstream.destroy()); upstream.end();
  });
  const controlServer = createServer(async (req, res) => {
    if (!((req.method === 'GET' && req.url === '/status') || (req.method === 'POST' && ['/start','/stop'].includes(req.url || '')))) {
      res.writeHead(404); res.end(); return;
    }
    try {
      if (req.url === '/stop' && starting) await starting.catch(() => {});
      const state = req.url === '/start' ? await start() : req.url === '/stop' ? await stop() : status();
      res.writeHead(200, {'Content-Type': 'application/json'}); res.end(JSON.stringify(state));
    } catch {
      res.writeHead(503, {'Content-Type': 'application/json'}); res.end(JSON.stringify({active: false, error: 'Deneme başlatılamadı.'}));
    }
  });
  return {publicServer, controlServer, start, stop, status, async close() {
    if (starting) await starting.catch(() => {});
    await stop();
    await Promise.all([publicServer, controlServer].map(server => new Promise<void>(resolve => {
      server.closeAllConnections(); server.close(() => resolve());
    })));
  }};
}
