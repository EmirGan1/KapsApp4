import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { tmpdir } from 'node:os';
import { once } from 'node:events';
import { createHash } from 'node:crypto';
import { request as httpRequest } from 'node:http';
import { compressImage } from '../src/utils/imageCompressor';
import { mediaDownloadUrl } from '../src/utils/mediaDownload';
import { createMediaStream } from '../src/server/mediaStream';
import { registerStagedUploads } from '../src/server/stagedUploads';

test('Emirgan images preserve exact original file, bytes, name, MIME and metadata without a canvas', async () => {
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: () => 'Emirgan' } });
  try {
    const original = new File([Buffer.from('original PNG with transparency and EXIF bytes')], 'Original.png', { type: 'image/png', lastModified: 1234 });
    const result = await compressImage(original, { quality: 0.01, maxWidth: 1, maxHeight: 1 });
    assert.equal(result.file, original);
    assert.equal(result.file.name, 'Original.png'); assert.equal(result.file.type, 'image/png'); assert.equal(result.file.lastModified, 1234);
    assert.deepEqual(Buffer.from(await result.file.arrayBuffer()), Buffer.from(await original.arrayBuffer()));
    if(result.previewUrl) URL.revokeObjectURL(result.previewUrl);
  } finally { if(previous) Object.defineProperty(globalThis, 'localStorage', previous); else delete (globalThis as any).localStorage; }
});

test('another user downloads identical original bytes and can resume a 20 GiB file using bounded ranges', async () => {
  const dir = await fs.mkdtemp(path.join(tmpdir(),'kaps-download-integrity-'));
  const original = Buffer.alloc(2 * 1024 * 1024 + 17, 137);
  await fs.writeFile(path.join(dir,'original.bin'), original);
  const largeSize = 20 * 1024 ** 3;
  const handle = await fs.open(path.join(dir,'large.bin'),'w'); await handle.truncate(largeSize); await handle.close();
  const app = express();
  app.get('/uploads/:filename', createMediaStream(dir, async()=>false, ()=> 'application/octet-stream'));
  const server = app.listen(0,'127.0.0.1');await once(server,'listening');
  const root = `http://127.0.0.1:${(server.address() as any).port}`;
  try {
    const response = await fetch(root + mediaDownloadUrl('/uploads/original.bin', 'Özgün Dosya.bin'), { headers: { authorization:'Bearer other-user' } });
    assert.equal(response.status,200);assert.match(response.headers.get('content-disposition')!,/^attachment;/);
    assert.match(response.headers.get('cache-control')!,/no-transform/);
    const downloaded = Buffer.from(await response.arrayBuffer());
    assert.equal(createHash('sha256').update(downloaded).digest('hex'),createHash('sha256').update(original).digest('hex'));
    const url = root + mediaDownloadUrl('/uploads/large.bin','20GB backup.bin');
    const head = await fetch(url,{method:'HEAD'});assert.equal(head.headers.get('content-length'),String(largeSize));
    const end = await fetch(url,{headers:{range:'bytes=-64'}});
    assert.equal(end.status,206);assert.equal(end.headers.get('content-range'),`bytes ${largeSize-64}-${largeSize-1}/${largeSize}`);
    assert.equal((await end.arrayBuffer()).byteLength,64);
  } finally { await new Promise<void>(resolve=>server.close(()=>resolve()));await fs.rm(dir,{recursive:true,force:true}); }
});

test('disk reservations reject oversubscription and keep 512 MiB free for the server', async () => {
  const dir = await fs.mkdtemp(path.join(tmpdir(),'kaps-upload-capacity-'));
  const app = express();app.use(express.json());
  registerStagedUploads(app,path.join(dir,'uploads'),async req=>({ id:req.headers.authorization, username:'emirgan' }),undefined,{freeBytes:async()=>3*1024**3});
  const server = app.listen(0,'127.0.0.1');await once(server,'listening');
  const root = `http://127.0.0.1:${(server.address() as any).port}/api/upload/staged`;
  const start=(owner:string,size:number)=>fetch(root,{method:'POST',headers:{authorization:owner,'content-type':'application/json'},body:JSON.stringify({filename:'original.zip',mimetype:'application/zip',size})});
  try {
    const first=await start('one',2*1024**3);assert.equal(first.status,201);const {id}=await first.json();
    assert.equal((await start('two',1024**3)).status,507,'simultaneous reservations must leave space for system operations');
    await fetch(`${root}/${id}`,{method:'DELETE',headers:{authorization:'one'}});
    const second=await start('two',1024**3);assert.equal(second.status,201,'cancellation releases reserved capacity');
    await fetch(`${root}/${(await second.json()).id}`,{method:'DELETE',headers:{authorization:'two'}});
  } finally {await new Promise<void>(resolve=>server.close(()=>resolve()));await fs.rm(dir,{recursive:true,force:true});}
});

test('at most eight chunk request bodies are buffered while health requests remain responsive', async () => {
  const dir=await fs.mkdtemp(path.join(tmpdir(),'kaps-chunk-pressure-'));
  const app=express();app.use(express.json());app.get('/health',(_req,res)=>res.sendStatus(200));
  registerStagedUploads(app,path.join(dir,'uploads'),async()=>({id:1,username:'emirgan'}));
  app.use((_error:unknown,_req:express.Request,res:express.Response,_next:express.NextFunction)=>{if(!res.headersSent)res.sendStatus(400);});
  const server=app.listen(0,'127.0.0.1');await once(server,'listening');const port=(server.address() as any).port;
  const pending:ReturnType<typeof httpRequest>[]=[];
  try {
    for(let i=0;i<8;i++) {
      const request=httpRequest({hostname:'127.0.0.1',port,path:'/api/upload/staged/pending?offset=0',method:'PUT',headers:{'content-type':'application/octet-stream','content-length':786432}});
      request.on('error',()=>{});pending.push(request);request.write(Buffer.alloc(1));
      await once(request,'socket');
    }
    await new Promise(resolve=>setTimeout(resolve,50));
    const busy=await fetch(`http://127.0.0.1:${port}/api/upload/staged/pending?offset=0`,{method:'PUT',headers:{'content-type':'application/octet-stream'},body:Buffer.alloc(1)});
    assert.equal(busy.status,429);
    assert.equal((await fetch(`http://127.0.0.1:${port}/health`)).status,200);
  } finally {pending.forEach(request=>request.destroy());server.closeAllConnections();await new Promise<void>(resolve=>server.close(()=>resolve()));await fs.rm(dir,{recursive:true,force:true});}
});
