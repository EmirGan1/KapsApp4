import { createServer } from 'node:http';
import express from 'express';
import path from 'node:path';
import { mkdtempSync, rmSync, mkdirSync, symlinkSync, writeFileSync } from 'node:fs';
import { createFullPresentationDemo } from '../src/server/presentationDemo/fullRuntime';
import { registerDemoGateway } from '../src/server/presentationDemo/gateway';
import { registerPresentationDemoControl } from '../src/server/presentationDemo/control';

export async function fullDemoFixture(options: {workerFrontendHtml?: string} = {}) {
  process.env.NODE_ENV = 'test';
  process.env.KAPSAPP_PRESENTATION_DEMO_ENABLED = '1';
  const runtime = mkdtempSync('/tmp/kaps-presentation-test-');
  let workerRoot = path.resolve('dist-presentation-demo');
  if (options.workerFrontendHtml) {
    workerRoot = path.join(runtime, 'old-worker-build');
    mkdirSync(path.join(workerRoot, 'dist'), {recursive: true});
    symlinkSync(path.resolve('dist-presentation-demo/worker.cjs'), path.join(workerRoot, 'worker.cjs'));
    writeFileSync(path.join(workerRoot, 'dist/index.html'), options.workerFrontendHtml);
  }
  const demo = createFullPresentationDemo({root: workerRoot, runtime, testTcp: true});
  await new Promise<void>(resolve => demo.publicServer.listen(0, '127.0.0.1', resolve));
  const transport = {host: '127.0.0.1', port: (demo.publicServer.address() as any).port};
  const app = express(); const server = createServer(app);
  const connections = new Set<import('node:net').Socket>();
  server.on('connection', socket => {connections.add(socket); socket.once('close', () => connections.delete(socket));});
  registerDemoGateway(app, undefined, transport); registerDemoGateway(app, server, transport);
  registerPresentationDemoControl(app, {enabled: true,
    authenticate: async req => req.headers.authorization === 'Bearer owner-token' ? {username: 'emirgan'} : {username: 'other'},
    control: action => action === 'start' ? demo.start() : action === 'stop' ? demo.stop() : Promise.resolve(demo.status()),
  });
  const productionRequests: string[] = [];
  app.use('/api', (req, res) => {productionRequests.push(req.url); res.status(401).json({error: 'PRODUCTION_SENTINEL'});});
  app.get('/storage-check', (_req, res) => res.type('html').send('<!doctype html><title>Storage check</title>'));
  app.use(express.static(path.resolve('dist')));
  app.use('/assets', (_req, res) => res.status(404).set('Cache-Control', 'no-store').end());
  app.get('*', (_req, res) => res.sendFile(path.resolve('dist/index.html')));
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  const origin = 'http://127.0.0.1:' + (server.address() as any).port;
  return {demo, origin, productionRequests, async close() {
    await demo.close();
    for (const socket of connections) socket.destroy();
    server.closeAllConnections();
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Fixture HTTP shutdown timed out')), 5000);
      server.close(() => {clearTimeout(timer); resolve();});
    });
    rmSync(runtime, {recursive: true, force: true});
  }};
}
