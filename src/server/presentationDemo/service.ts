import { readFileSync, chmodSync } from 'node:fs';
import { join } from 'node:path';
import { createPresentationDemo, DEMO_ORIGIN } from './runtime';

// Fixed installation paths, never inherited DATABASE_URL, secrets or production cwd.
const root='/opt/kapsapp-presentation-demo';
const sockets='/run/kapsapp-presentation-demo';
const app=createPresentationDemo(DEMO_ORIGIN,{
  html:readFileSync(join(root,'index.html'),'utf8'),
  js:readFileSync(join(root,'demo.js'),'utf8'),
  css:readFileSync(join(root,'demo.css'),'utf8'),
});
app.publicServer.listen(join(sockets,'public.sock'),()=>chmodSync(join(sockets,'public.sock'),0o666));
app.controlServer.listen(join(sockets,'control.sock'),()=>chmodSync(join(sockets,'control.sock'),0o600));
for (const event of ['SIGTERM','SIGINT'] as const) process.on(event,()=>{void app.close().finally(()=>process.exit(0));});
