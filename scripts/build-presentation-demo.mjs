import { build } from 'esbuild';
import { mkdir, cp, rm } from 'node:fs/promises';
import { resolve } from 'node:path';
const out = resolve('dist-presentation-demo');
await rm(out, {recursive: true, force: true});
await mkdir(out, {recursive: true});
await build({entryPoints: ['src/server/presentationDemo/service.ts'], outfile: out + '/server.cjs',
  bundle: true, platform: 'node', format: 'cjs', target: 'node22'});
await build({entryPoints: ['server.ts'], outfile: out + '/worker.cjs',
  bundle: true, packages: 'external', platform: 'node', format: 'cjs', target: 'node22'});
// Identical UI/assets to the main site, including every game. No second frontend.
await cp('dist', out + '/dist', {recursive: true});
await cp('package.json', out + '/package.json');
await cp('package-lock.json', out + '/package-lock.json');
console.log('Full KapsApp presentation runtime built');
