import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import multer from 'multer';
import { Readable } from 'node:stream';
import { once } from 'node:events';
import { promises as fs } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { createClient } from '@libsql/client';
import { resolveDatabaseConfig, configureSqliteRuntime } from '../src/server/dbConfig';
import { MediaStorage, persistUploadedFile } from '../src/server/mediaStorage';
import { createMediaStream } from '../src/server/mediaStream';
const schema='CREATE TABLE uploaded_files(id INTEGER PRIMARY KEY,filename TEXT UNIQUE,original_name TEXT,mimetype TEXT,size INTEGER,data TEXT,created_at TEXT)';
const hash=(b:Buffer)=>createHash('sha256').update(b).digest('hex');
async function setup() {
 const dir=await fs.mkdtemp(path.join(tmpdir(),'kaps-media-')), uploads=path.join(dir,'uploads');await fs.mkdir(uploads);
 const config=resolveDatabaseConfig({env:{DATABASE_PATH:path.join(dir,'main.db')},cwd:dir});
 const db=createClient({url:config.url});await configureSqliteRuntime(db,config);await db.execute(schema);
 const storage=new MediaStorage(config,uploads);
 return {dir,uploads,db,storage,close:async()=>{await storage.close();db.close();await fs.rm(dir,{recursive:true,force:true});}};
}
test('queued concurrent media backups preserve every byte without inserting payloads into application rows',async()=>{
 const s=await setup();try {
 const inputs=Array.from({length:8},(_,i)=>({filename:`file-${i}.mp4`,originalname:`Original ${i}.mp4`,mimetype:'video/mp4',size:2*1024*1024+i}));
 for(const f of inputs)await fs.writeFile(path.join(s.uploads,f.filename),Buffer.alloc(f.size,31+f.size%100));
 await Promise.all(inputs.map(file=>persistUploadedFile(s.db,s.storage,file)));
 const rows=await s.db.execute('SELECT filename,size,data FROM uploaded_files');assert.equal(rows.rows.length,8);assert.ok(rows.rows.every(row=>row.data===null));
 const parts=await s.db.execute('SELECT max(length(data)) AS n FROM media_backup_chunks');assert.ok(Number(parts.rows[0].n)<=512*1024);
 for(const f of inputs) {
   const before=hash(await fs.readFile(path.join(s.uploads,f.filename)));await fs.unlink(path.join(s.uploads,f.filename));
   assert.equal(await s.storage.restore(f.filename),true);assert.equal(hash(await fs.readFile(path.join(s.uploads,f.filename))),before);
 }
 }finally{await s.close();}
});
test('legacy database-only media restores in bounded slices; cold concurrent requests share one restore; deletes remove new backups',async()=>{
 const s=await setup();try{
 const original=Buffer.alloc(3*1024*1024+7,137);
 await s.db.execute({sql:'INSERT INTO uploaded_files(filename,size,data) VALUES(?,?,?)',args:['legacy.mp4',original.length,original.toString('base64')]});
 const first=s.storage.restore('legacy.mp4'),second=s.storage.restore('legacy.mp4');assert.equal(first,second);assert.equal(await first,true);
 assert.equal(hash(await fs.readFile(path.join(s.uploads,'legacy.mp4'))),hash(original));
 await s.storage.backup('legacy.mp4');await s.storage.delete('legacy.mp4');await s.db.execute("DELETE FROM uploaded_files WHERE filename='legacy.mp4'");
 await fs.rm(path.join(s.uploads,'legacy.mp4'),{force:true});assert.equal(await s.storage.restore('legacy.mp4'),false);
 assert.deepEqual((await fs.readdir(s.uploads)).filter(f=>f.endsWith('.part')),[]);
 await assert.rejects(s.storage.restore('../escape.mp4'));
 }finally{await s.close();}
});
test('streaming implements prefix, suffix, open ranges, HEAD, 416 and conditional caching without full-file responses',async()=>{
 const s=await setup();const original=Buffer.alloc(1024*1024,65);await fs.writeFile(path.join(s.uploads,'video.mp4'),original);
 let restored=0;const app=express();app.get('/uploads/:filename',createMediaStream(s.uploads,async()=>{restored++;return false;},()=> 'video/mp4'));
 const server=app.listen(0,'127.0.0.1');await once(server,'listening');const url=`http://127.0.0.1:${(server.address() as any).port}/uploads/video.mp4`;
 try {
 for(const [range,start,end] of [['bytes=0-99',0,99],['bytes=-100',original.length-100,original.length-1],['bytes=1048500-',1048500,original.length-1]] as const) {
   const r=await fetch(url,{headers:{Range:range}});assert.equal(r.status,206);assert.equal(r.headers.get('content-range'),`bytes ${start}-${end}/${original.length}`);assert.equal((await r.arrayBuffer()).byteLength,end-start+1);
 }
 const head=await fetch(url,{method:'HEAD'});assert.equal(head.status,200);assert.equal((await head.arrayBuffer()).byteLength,0);assert.equal(head.headers.get('content-length'),String(original.length));
 const invalid=await fetch(url,{headers:{Range:'bytes=9999999-'}});assert.equal(invalid.status,416);assert.equal(invalid.headers.get('content-range'),`bytes */${original.length}`);
 const cache=await fetch(url,{headers:{'If-Modified-Since':head.headers.get('last-modified')!,'Cache-Control':'max-age=0'}});assert.equal(cache.status,304);
 const notModifiedRange=await fetch(url,{headers:{Range:'bytes=0-9','If-Range':'Wed, 01 Jan 1997 00:00:00 GMT'}});assert.equal(notModifiedRange.status,200);await notModifiedRange.arrayBuffer();
 assert.equal(restored,0,'hot playback must not query database');
 }finally{server.closeAllConnections();await new Promise<void>(r=>server.close(()=>r()));await s.close();}
});
test('messages and health remain responsive during concurrent uploads; no full-file work runs on HTTP thread',async()=>{
 const s=await setup();await s.db.execute('CREATE TABLE messages(id INTEGER PRIMARY KEY,content TEXT)');
 const size=20*1024*1024;
 const app=express();
 const multipart=multer({dest:s.uploads,limits:{fileSize:300*1024*1024}});
 app.post('/upload',multipart.single('file'),async(req,res)=>{await persistUploadedFile(s.db,s.storage,req.file!);res.json({filename:req.file!.filename,size:req.file!.size});});
 app.get('/health',(_req,res)=>res.json({ok:true}));
 app.post('/message',async(_req,res)=>{await s.db.execute("INSERT INTO messages(content) VALUES('alive')");res.json({ok:true});});
 const server=app.listen(0,'127.0.0.1');await once(server,'listening');const url=`http://127.0.0.1:${(server.address() as any).port}`;
 try {
 let done=false;
 const boundary='performance-test-boundary';
 const prefix=Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="load.mp4"\r\nContent-Type: video/mp4\r\n\r\n`),suffix=Buffer.from(`\r\n--${boundary}--\r\n`);
 const body=Readable.from((async function*(){yield prefix;const chunk=Buffer.alloc(256*1024,117);for(let sent=0;sent<size;sent+=chunk.length)yield chunk;yield suffix;})());
 const backup=fetch(url+'/upload',{method:'POST',headers:{'Content-Type':`multipart/form-data; boundary=${boundary}`,'Content-Length':String(prefix.length+size+suffix.length)},body:body as any,duplex:'half'} as any).then(async r=>{assert.equal(r.status,200);const uploaded=await r.json();assert.equal(uploaded.size,size);done=true;});
 let samples=0,maxLatency=0;
 while(!done) {
   const at=performance.now();const r=await fetch(url+'/message',{method:'POST'});assert.equal(r.status,200);await r.json();
   assert.equal((await fetch(url+'/health')).status,200);maxLatency=Math.max(maxLatency,performance.now()-at);samples++;
   await new Promise(r=>setTimeout(r,10));
 }
 await backup;assert.ok(samples>=3);assert.ok(maxLatency<1500,`latency spike ${maxLatency}ms`);assert.equal(Number((await s.db.execute('SELECT count(*) AS n FROM messages')).rows[0].n),samples);
 assert.equal((await s.db.execute('PRAGMA quick_check')).rows[0].quick_check,'ok');
 console.log(`Media stress: ${samples} message writes during streamed 20MiB multipart upload + backup; max combined message/health latency ${Math.round(maxLatency)}ms`);
 }finally{server.closeAllConnections();await new Promise<void>(r=>server.close(()=>r()));await s.close();}
});
