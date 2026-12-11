import { createServer } from 'node:http';
import express from 'express';
import path from 'node:path';
import { mkdtempSync, rmSync } from 'node:fs';
import { createFullPresentationDemo } from '../src/server/presentationDemo/fullRuntime';
import { registerDemoGateway } from '../src/server/presentationDemo/gateway';
import { registerPresentationDemoControl } from '../src/server/presentationDemo/control';

export async function fullDemoFixture() {
  process.env.NODE_ENV = 'test';
  process.env.KAPSAPP_PRESENTATION_DEMO_ENABLED = '1';
  const runtime = mkdtempSync('/tmp/kaps-presentation-test-');
  const demo = createFullPresentationDemo({root: path.resolve('dist-presentation-demo'), runtime, testTcp: true});
  await new Promise<void>(resolve => demo.publicServer.listen(0, '127.0.0.1', resolve));
  const transport = {host: '127.0.0.1', port: (demo.publicServer.address() as any).port};
  const app = express(); const server = createServer(app);
  registerDemoGateway(app, undefined, transport); registerDemoGateway(app, server, transport);
  registerPresentationDemoControl(app, {enabled: true,
    authenticate: async req => req.headers.authorization === 'Bearer owner-token' ? {username: 'emirgan'} : {username: 'other'},
    control: action => action === 'start' ? demo.start() : action === 'stop' ? demo.stop() : Promise.resolve(demo.status()),
  });
  const productionRequests: string[] = [];
  app.use('/api', (req, res) => {productionRequests.push(req.url); res.status(401).json({error: 'PRODUCTION_SENTINEL'});});
  app.get('/storage-check', (_req, res) => res.type('html').send('<!doctype html><title>Storage check</title>'));
  app.use(express.static(path.resolve('dist')));
  app.get('*', (_req, res) => res.sendFile(path.resolve('dist/index.html')));
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  const origin = 'http://127.0.0.1:' + (server.address() as any).port;
  return {demo, origin, productionRequests, async close() {
    await demo.close(); server.closeAllConnections();
    await new Promise<void>(resolve => server.close(() => resolve()));
    rmSync(runtime, {recursive: true, force: true});
  }};
}
