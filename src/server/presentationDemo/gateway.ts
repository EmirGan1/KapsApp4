import { request, type RequestOptions } from 'node:http';
import type { Server } from 'node:http';
import type { Express } from 'express';

export const DEMO_PREFIX = '/presentation-demo';
const socketPath = () => process.env.KAPSAPP_DEMO_PUBLIC_SOCKET || '/run/kapsapp-presentation-demo/public.sock';
function demoPath(url = '/') { return url === DEMO_PREFIX || url.startsWith(DEMO_PREFIX + '/'); }
function headers(source: Record<string, any>) {
  const result = {...source};
  delete result.cookie;
  // A production account must never be forwarded, even on a manual request.
  if (result.authorization && !/^Bearer kapsdemo_[\w-]+$/.test(result.authorization)) delete result.authorization;
  return result;
}
/** Mounted before JSON parsers so streaming bodies and uploads retain backpressure. */
export function registerDemoGateway(app: Express, server?: Server, transport?: RequestOptions) {
  if (server) {
    server.on('upgrade', (req, downstream, head) => {
      if (!demoPath(req.url)) return;
      if (process.env.KAPSAPP_PRESENTATION_DEMO_ENABLED !== '1') { downstream.destroy(); return; }
      const upstream = request({...(transport || {socketPath: socketPath()}), path: req.url!.slice(DEMO_PREFIX.length) || '/',
        headers: headers(req.headers), method: req.method});
      upstream.on('upgrade', (res, socket, upstreamHead) => {
        downstream.write(`HTTP/1.1 101 Switching Protocols\r\n${Object.entries(res.headers).map(([k,v])=>`${k}: ${v}`).join('\r\n')}\r\n\r\n`);
        if (head.length) socket.write(head);
        if (upstreamHead.length) downstream.write(upstreamHead);
        socket.pipe(downstream).pipe(socket);
        downstream.on('error', () => socket.destroy()); downstream.on('close', () => socket.destroy());
        socket.on('error', () => downstream.destroy()); socket.on('close', () => downstream.destroy());
      });
      upstream.on('response', () => downstream.destroy());
      upstream.on('error', () => downstream.destroy());
      downstream.on('close', () => upstream.destroy()); upstream.end();
    });
    return;
  }
  app.use((req, res, next) => {
    if (!demoPath(req.url)) {
      if (/^Bearer kapsdemo_/.test(req.headers.authorization || '') || String(req.query.token || '').startsWith('kapsdemo_'))
        return res.status(401).json({error: 'Deneme oturumu gerçek ortamda kullanılamaz.'});
      return next();
    }
    res.setHeader('Cache-Control', 'no-store');
    if (process.env.KAPSAPP_PRESENTATION_DEMO_ENABLED !== '1') return res.status(503).json({error: 'Deneme kapalı.'});
    if (req.url === DEMO_PREFIX) return res.redirect(307, DEMO_PREFIX + '/');
    // The isolated worker can outlive a production frontend deployment. Serve
    // document routes from the current host build, never its stale HTML snapshot.
    // Only API/media/realtime traffic belongs to the isolated data process.
    const relativePath = req.path.slice(DEMO_PREFIX.length);
    if ((req.method === 'GET' || req.method === 'HEAD') &&
        !/^\/(api|uploads|media|socket\.io)(\/|$)/.test(relativePath)) return next();
    const upstream = request({...(transport || {socketPath: socketPath()}), path: req.url.slice(DEMO_PREFIX.length) || '/',
      method: req.method, headers: headers(req.headers)}, response => {
      const outgoing = {...response.headers}; delete outgoing['set-cookie'];
      // Express/static and other redirects must never send a demo tab to real routes.
      if (outgoing.location) {
        const origin = 'http://' + req.headers.host;
        const target = new URL(outgoing.location, origin + req.originalUrl);
        if (target.origin === origin && !demoPath(target.pathname))
          outgoing.location = DEMO_PREFIX + target.pathname + target.search + target.hash;
      }
      res.writeHead(response.statusCode || 502, outgoing); response.pipe(res);
    });
    upstream.on('error', () => { if (!res.headersSent) res.status(503).json({error:'Deneme hizmeti hazır değil.'}); else res.destroy(); });
    req.on('aborted', () => upstream.destroy());
    res.on('close', () => upstream.destroy()); req.pipe(upstream);
  });
}
