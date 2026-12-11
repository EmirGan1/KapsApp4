import { chmodSync } from 'node:fs';
import { createFullPresentationDemo } from './fullRuntime';
const root = '/opt/kapsapp-presentation-demo';
const sockets = '/run/kapsapp-presentation-demo';
const app = createFullPresentationDemo({root, runtime: sockets});
app.publicServer.listen(sockets + '/public.sock', () => chmodSync(sockets + '/public.sock', 0o666));
app.controlServer.listen(sockets + '/control.sock', () => chmodSync(sockets + '/control.sock', 0o600));
for (const signal of ['SIGTERM','SIGINT']) process.on(signal, () => void app.close().then(() => process.exit()));
