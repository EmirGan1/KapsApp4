import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { gzipSync, deflateSync } from 'node:zlib';
import JSZip from 'jszip';
import express from 'express';
import { MinecraftService } from '../src/server/minecraft/service';
import { registerMinecraft } from '../src/server/minecraft/controller';
const level=gzipSync(Buffer.from([10,0,0,10,0,4,68,97,116,97,0,0]));
function crc(data:Buffer){let n=0xffffffff;for(const b of data){n^=b;for(let i=0;i<8;i++)n=(n>>>1)^((n&1)?0xedb88320:0);}return(n^0xffffffff)>>>0;}
const chunk=(type:string,bytes:Buffer)=>{const b=Buffer.alloc(bytes.length+12);b.writeUInt32BE(bytes.length);b.write(type,4);bytes.copy(b,8);b.writeUInt32BE(crc(b.subarray(4,-4)),b.length-4);return b;};
function png(size=64){const header=Buffer.alloc(13);header.writeUInt32BE(size);header.writeUInt32BE(size,4);header[8]=8;header[9]=6;return Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),chunk('IHDR',header),chunk('IDAT',deflateSync(Buffer.alloc(size*(size*4+1)))),chunk('IEND',Buffer.alloc(0))]);}
async function fixture(){
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'mc-features-')),root=path.join(dir,'mc');await fs.mkdir(root);
 await fs.writeFile(path.join(root,'server.properties'),'level-name=world\nmax-players=10\nwhite-list=true\nrcon.password=SECRET_DO_NOT_LEAK\nenable-rcon=true\nmotd=KapsMC test\n');
 for(const name of ['world','world_nether','world_the_end']){await fs.mkdir(path.join(root,name));await fs.writeFile(path.join(root,name,'level.dat'),level);await fs.writeFile(path.join(root,name,'marker.txt'),'old-'+name);}
 const service=new MinecraftService(root,path.join(dir,'panel'));let state='inactive',stops=0;
 service.system=async()=>({LoadState:'loaded',ActiveState:state,MemoryCurrent:'123456'});
 service.command=async()=> 'There are 1 of a max of 10 players online: Emirgan';
 service.stopForWorldImport=async()=>{stops++;state='inactive';};
 return {dir,root,service,setState:(v:string)=>{state=v;},stops:()=>stops,clean:()=>fs.rm(dir,{recursive:true,force:true})};
}
async function zipFile(dir:string,entries:Record<string,Buffer|string>){const zip=new JSZip();for(const[name,data]of Object.entries(entries))zip.file(name,data);const file=path.join(dir,'incoming.zip');await fs.writeFile(file,await zip.generateAsync({type:'nodebuffer'}));return file;}
test('server list icon validates complete PNG, keeps the previous image and rejects symlinks',async()=>{
 const f=await fixture();try{
 await f.service.saveServerIcon(png());assert.ok((await f.service.serverIcon())!.equals(png()));
 await f.service.saveServerIcon(png());assert.equal((await fs.readdir(path.join(f.service.storage,'icons'))).length,1);
 await assert.rejects(f.service.saveServerIcon(png(32)),/64/);
 const broken=png();broken[40]^=1;await assert.rejects(f.service.saveServerIcon(broken));
 await fs.unlink(path.join(f.root,'server-icon.png'));await fs.symlink(path.join(f.root,'server.properties'),path.join(f.root,'server-icon.png'));
 await assert.rejects(f.service.saveServerIcon(png()),/bağlant/);
 }finally{await f.clean();}
});
test('world import validates before stop, creates full backup, replaces dimensions and preserves settings',async()=>{
 const f=await fixture();try{
 f.setState('active');await fs.chmod(path.join(f.root,'world'),0o775);const file=await zipFile(f.dir,{'MySave/level.dat':level,'MySave/region/r.0.0.mca':'NEW','MySave/DIM-1/region/r.0.0.mca':'NEW_NETHER'});
 const before=await fs.readFile(path.join(f.root,'server.properties'));
 const result=await f.service.importWorld(file);assert.equal(f.stops(),1);assert.equal(f.service.busy,null);
 assert.equal((await fs.stat(path.join(f.root,'world'))).mode&0o777,0o775);assert.equal((await fs.stat(path.join(f.root,'world/region/r.0.0.mca'))).mode&0o777,0o664);
 assert.match(result.message,/kapalı/);assert.equal(await fs.readFile(path.join(f.root,'world/region/r.0.0.mca'),'utf8'),'NEW');
 assert.equal(await fs.readFile(path.join(f.root,'world/DIM-1/region/r.0.0.mca'),'utf8'),'NEW_NETHER');
 await assert.rejects(fs.access(path.join(f.root,'world_nether')));await assert.rejects(fs.access(path.join(f.root,'world_the_end')));
 assert.ok((await fs.readFile(path.join(f.root,'server.properties'))).equals(before));
 assert.ok((await f.service.backups()).some((b:any)=>b.name===result.backup));
 const previous=(await fs.readdir(f.root)).find(n=>n.startsWith('.panel-world-previous-'))!;
 assert.equal(await fs.readFile(path.join(f.root,previous,'world/marker.txt'),'utf8'),'old-world');
 assert.equal((await fs.readdir(f.root)).filter(n=>n.startsWith('.panel-world-stage-')).length,0);
 }finally{await f.clean();}
});
test('Paper-style three-world archive maps to current names, and a failed swap rolls every old world back',async()=>{
 const f=await fixture();try{
 const file=await zipFile(f.dir,{'bundle/save/level.dat':level,'bundle/save/new.txt':'new','bundle/save_nether/level.dat':level,'bundle/save_nether/DIM-1/new.txt':'new_nether','bundle/save_the_end/level.dat':level,'bundle/save_the_end/DIM1/new.txt':'new_end'});
 const rename=fs.rename;let failed=false;
 fs.rename=(async(from:any,to:any)=>{if(!failed&&String(from).includes('.panel-world-stage-')&&String(to)===path.join(f.root,'world_nether')){failed=true;throw Object.assign(new Error('injected disk failure'),{code:'EIO'});}return rename(from,to);}) as any;
 try{await assert.rejects(f.service.importWorld(file));}finally{fs.rename=rename;}
 assert.equal(failed,true);
 for(const name of ['world','world_nether','world_the_end'])assert.equal(await fs.readFile(path.join(f.root,name,'marker.txt'),'utf8'),'old-'+name);
 const ok=await f.service.importWorld(file);assert.ok(ok.backup);
 assert.equal(await fs.readFile(path.join(f.root,'world_nether/DIM-1/new.txt'),'utf8'),'new_nether');
 assert.equal(await fs.readFile(path.join(f.root,'world_the_end/DIM1/new.txt'),'utf8'),'new_end');
 }finally{await f.clean();}
});
test('unsafe, corrupt and ambiguous ZIPs leave the running server and original worlds untouched',async()=>{
 const f=await fixture();try{
 f.setState('active');
 for(const entries of ([{'save/level.dat':level,'../escape':'evil'},{'level.dat':Buffer.from('Bedrock data')},{'a/level.dat':level,'b/level.dat':level},{'save/level.dat':level,'server.properties':'malicious config'}] as Record<string,Buffer|string>[])){
  const archive=await zipFile(f.dir,entries);await assert.rejects(f.service.importWorld(archive));assert.equal(f.stops(),0);assert.equal(await fs.readFile(path.join(f.root,'world/marker.txt'),'utf8'),'old-world');
 }
 assert.equal((await fs.readdir(f.root)).filter(n=>n.startsWith('.panel-world-stage-')).length,0);
 }finally{await f.clean();}
});
test('member status exposes only safe data; normal users cannot mutate/icon/import/upload or read admin internals',async()=>{
 const f=await fixture();const app=express();app.use(express.json());f.setState('active');
 const owner=(req:any,res:any,next:any)=>{if(req.headers.authorization!=='owner')return res.sendStatus(req.headers.authorization?403:401);req.adminUser={id:1,username:'emirgan'};next();};
 const member=(req:any,res:any,next:any)=>req.headers.authorization?next():res.sendStatus(401);
 const stop=registerMinecraft(app,owner,f.service,member),server=app.listen(0,'127.0.0.1');await new Promise<void>(r=>server.once('listening',r));const url=`http://127.0.0.1:${(server.address() as any).port}`;
 try{
 assert.equal((await fetch(url+'/api/minecraft/status')).status,401);
 const response=await fetch(url+'/api/minecraft/status',{headers:{authorization:'member'}});assert.equal(response.status,200);const status=await response.json();assert.deepEqual(status.players,['Emirgan']);assert.equal(status.maxPlayers,10);
 for(const secret of ['SECRET_DO_NOT_LEAK','rcon','MemoryCurrent','service','storage','checks'])assert.ok(!JSON.stringify(status).includes(secret));
 for(const [route,method]of [['/icon','POST'],['/worlds/import','POST'],['/staged-world','POST'],['/file?name=server.properties','GET'],['/power','POST']])assert.equal((await fetch(url+'/api/admin/minecraft'+route,{method,headers:{authorization:'member'}})).status,403);
 assert.equal((await fetch(url+'/api/admin/minecraft/worlds/import',{method:'POST',headers:{authorization:'owner'}})).status,400);
 }finally{stop();server.closeAllConnections();await new Promise<void>(r=>server.close(()=>r()));await f.clean();}
});

test('owner can finalize a private staged world ZIP; background import completes and removes the temporary archive',async()=>{
 const f=await fixture(),app=express();app.use(express.json());
 const owner=(req:any,res:any,next:any)=>{if(req.headers.authorization!=='owner')return res.sendStatus(403);req.adminUser={id:1,username:'emirgan'};next();};
 const stop=registerMinecraft(app,owner,f.service),server=app.listen(0,'127.0.0.1');await new Promise<void>(r=>server.once('listening',r));const base=`http://127.0.0.1:${(server.address() as any).port}/api/admin/minecraft`;
 const headers={authorization:'owner','Content-Type':'application/json'};
 try{
 const archive=await zipFile(f.dir,{'level.dat':level,'new.txt':'HTTP IMPORT'}),bytes=await fs.readFile(archive);
 const started=await fetch(base+'/staged-world',{method:'POST',headers,body:JSON.stringify({filename:'save.zip',mimetype:'application/zip',size:bytes.length})});assert.equal(started.status,201);const {id}=await started.json();
 const part=await fetch(base+'/staged-world/'+id+'?offset=0',{method:'PUT',headers:{authorization:'owner','Content-Type':'application/octet-stream'},body:bytes});assert.equal(part.status,204);
 const finalized=await fetch(base+'/worlds/import',{method:'POST',headers,body:JSON.stringify({stagedUploadId:id,fields:{confirm:'DÜNYAYI DEĞİŞTİR'}})});assert.equal(finalized.status,202);
 let job:any;
 for(let i=0;i<100;i++){const status=await fetch(base+'/status',{headers});job=(await status.json()).job;if(job.state!=='running')break;await new Promise(r=>setTimeout(r,50));}
 assert.equal(job.state,'success',job.message);assert.equal(await fs.readFile(path.join(f.root,'world/new.txt'),'utf8'),'HTTP IMPORT');assert.deepEqual(await fs.readdir(path.join(f.service.storage,'imports')),[]);
 }finally{stop();server.closeAllConnections();await new Promise<void>(r=>server.close(()=>r()));await f.clean();}
});

test('backup failure prevents all world replacement after stopping',async()=>{
 const f=await fixture();try{
 f.setState('active');const archive=await zipFile(f.dir,{'level.dat':level,'marker.txt':'NEW'});
 f.service.makeBackup=async()=>{throw new Error('disk full');};
 await assert.rejects(f.service.importWorld(archive),/disk full/);
 for(const name of ['world','world_nether','world_the_end'])assert.equal(await fs.readFile(path.join(f.root,name,'marker.txt'),'utf8'),'old-'+name);
 assert.equal(f.service.busy,null);assert.equal((await fs.readdir(f.root)).filter(n=>n.startsWith('.panel-world-stage-')).length,0);
 }finally{await f.clean();}
});
