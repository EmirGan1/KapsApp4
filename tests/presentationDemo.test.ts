import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import express from 'express';
import { io } from 'socket.io-client';
import { createPresentationDemo } from '../src/server/presentationDemo/runtime';
import { registerPresentationDemoControl } from '../src/server/presentationDemo/control';

async function port(){
  const s=createServer();await new Promise<void>(r=>s.listen(0,'127.0.0.1',r));
  const p=(s.address() as {port:number}).port;
  await new Promise<void>(r=>s.close(()=>r()));return p;
}
const checksum=async(p:string)=>createHash('sha256').update(await readFile(p)).digest('hex');

test('isolated demo lifecycle, authorization, live connections, resource limits, and production database integrity',async()=>{
  const dir=await mkdtemp(join(tmpdir(),'kaps-demo-isolation-'));
  const prodPath=join(dir,'production-fixture.db');
  const prod=new DatabaseSync(prodPath);
  prod.exec("CREATE TABLE users(id INTEGER PRIMARY KEY,username TEXT,token TEXT);INSERT INTO users VALUES(1,'emirgan','production-owner-token'),(2,'private-student','private-prod-token');CREATE TABLE private_messages(body TEXT);INSERT INTO private_messages VALUES('PRODUCTION_SECRET_SENTINEL');");
  prod.close();
  const before=await checksum(prodPath);
  const p=await port(),origin='http://127.0.0.1:'+p;
  const demo=createPresentationDemo(origin,{html:'demo',js:'',css:''});
  const admin=express();
  registerPresentationDemoControl(admin,{
    enabled:true,
    authenticate:async req=>req.headers.authorization==='Bearer owner-token'?{username:'emirgan'}:req.headers.authorization==='Bearer other-admin'?{username:'other',is_admin:1}:null,
    control:async action=>action==='start'?demo.start():action==='stop'?demo.stop():demo.status(),
  });
  const adminServer=createServer(admin);
  let sockets:ReturnType<typeof io>[]=[];
  try{
    await new Promise<void>(r=>demo.publicServer.listen(p,'127.0.0.1',r));
    await new Promise<void>(r=>adminServer.listen(0,'127.0.0.1',r));
    const base='http://127.0.0.1:'+(adminServer.address() as {port:number}).port;
    const adminPost=(action:string,token?:string)=>fetch(base+'/api/presentation-demo/'+action,{method:'POST',headers:token?{authorization:'Bearer '+token}:{'X-Username':'emirgan'}});
    async function call(path:string,token?:string,body?:unknown,expect=200){
      const headers:Record<string,string>={origin};
      if(token)headers.authorization='Bearer '+token;
      if(body!==undefined)headers['content-type']='application/json';
      const response=await fetch(origin+path,{method:body===undefined?'GET':'POST',headers,body:body===undefined?undefined:JSON.stringify(body)});
      const json=await response.json();
      assert.equal(response.status,expect,JSON.stringify(json));
      assert.equal(JSON.stringify(json).includes('PRODUCTION_SECRET_SENTINEL'),false);
      assert.equal(JSON.stringify(json).includes('private-student'),false);
      return json;
    }
    assert.equal((await call('/api/status')).active,false);
    await call('/api/register',undefined,{name:'Guest'},410);
    assert.equal((await adminPost('start')).status,401);
    assert.equal((await adminPost('start','other-admin')).status,403);
    assert.equal((await adminPost('start','owner-token')).status,200);
    assert.equal((await call('/api/status')).active,true);
    await call('/api/workspace','private-prod-token',undefined,401);
    await call('/api/register',undefined,{name:'emirgan'},400);
    const a=await call('/api/register',undefined,{name:'Guest_A'},201);
    const b=await call('/api/register',undefined,{name:'Guest_B'},201);
    const c=await call('/api/register',undefined,{name:'Guest_C'},201);
    assert.match(a.token,/^kapsdemo_[a-f0-9]{64}$/);
    assert.notEqual(a.token,b.token);
    await call('/api/register',undefined,{name:'Guest_A'},409);
    assert.equal((await fetch(origin+'/api/register',{method:'POST',headers:{origin:'https://kapsapp.online','content-type':'application/json'},body:'{"name":"Bad"}'})).status,403);
    assert.equal((await call('/api/workspace',a.token)).people.length,2);
    for(const route of ['/api/admin/overview','/api/emirgan/all-users','/api/minecraft/status','/api/kapsapp-ai/chat','/api/german/personal/sync','/uploads/private.pdf','/status','/api/presentation-demo/start']){
      await call(route,a.token,undefined,404);
    }
    const ws=io(origin,{transports:['websocket'],auth:{token:a.token},extraHeaders:{origin},reconnection:false,forceNew:true});
    sockets.push(ws);
    await new Promise<void>((resolve,reject)=>{ws.once('connect',resolve);ws.once('connect_error',reject);});
    const wrong=io(origin,{transports:['websocket'],auth:{token:'private-prod-token'},extraHeaders:{origin},reconnection:false,forceNew:true});
    sockets.push(wrong);
    await new Promise<void>((resolve,reject)=>{wrong.once('connect',()=>reject(Error('production token accepted')));wrong.once('connect_error',()=>resolve());});
    const changed=new Promise<void>(r=>ws.once('changed',r));
    await call('/api/chat',b.token,{body:'demo public',recipient:null});
    await changed;
    await call('/api/chat',a.token,{body:'private',recipient:b.id},403);
    await call('/api/friends',a.token,{action:'request',target:b.id});
    await call('/api/friends',b.token,{action:'accept',target:a.id});
    await call('/api/chat',a.token,{body:'demo DM',recipient:b.id});
    assert.ok((await call('/api/workspace',b.token)).messages.some((m:any)=>m.body==='demo DM'));
    assert.ok(!(await call('/api/workspace',c.token)).messages.some((m:any)=>m.body==='demo DM'));
    await call('/api/materials',a.token,{title:'Demo note',subject:'Math',content:'Synthetic material'},201);
    assert.ok((await call('/api/workspace',b.token)).materials.some((m:any)=>m.title==='Demo note'));
    await call('/api/materials',a.token,{title:'Oversize',subject:'x',content:'a'.repeat(4001)},400);
    const cards=await call('/api/german/cards',a.token);
    assert.ok(cards.length>=3);
    await call('/api/german/answer',a.token,{id:cards[0].id,answer:cards[0].options[0]});
    assert.equal((await call('/api/workspace',a.token)).progress[0].attempts,1);
    const game=await call('/api/games',a.token,{target:b.id,kind:'chess'},201);
    await call('/api/games/'+game.id+'/accept',c.token,{},403);
    await call('/api/games/'+game.id+'/accept',b.token,{});
    await call('/api/games/'+game.id+'/move',b.token,{from:'e7',to:'e5'},409);
    await call('/api/games/'+game.id+'/move',a.token,{from:'e2',to:'e5'},400);
    await call('/api/games/'+game.id+'/move',a.token,{from:'e2',to:'e4'});
    assert.ok((await call('/api/workspace',b.token)).games[0].board.includes('4P3'));
    let limited=false;
    for(let i=0;i<25;i++){
      const response=await fetch(origin+'/api/register',{method:'POST',headers:{origin,'content-type':'application/json'},body:JSON.stringify({name:'Limit_'+i})});
      if(response.status===429){limited=true;break;}
      assert.equal(response.status,201);
    }
    assert.equal(limited,true);
    const disconnected=new Promise<void>(r=>ws.once('disconnect',()=>r()));
    assert.equal((await adminPost('stop','other-admin')).status,403);
    assert.equal((await adminPost('stop','owner-token')).status,200);
    await disconnected;
    await call('/api/workspace',a.token,undefined,410);
    assert.equal((await call('/api/status')).active,false);
    assert.equal((await adminPost('start','owner-token')).status,200);
    await call('/api/workspace',a.token,undefined,401);
    const fresh=await call('/api/register',undefined,{name:'Guest_A'},201);
    const empty=await call('/api/workspace',fresh.token);
    assert.equal(empty.people.length,0);assert.equal(empty.messages.length,0);assert.equal(empty.progress.length,0);assert.equal(empty.games.length,0);
    assert.equal(empty.materials.length,3);
    assert.equal(await checksum(prodPath),before);
    const verify=new DatabaseSync(prodPath,{readOnly:true});
    assert.equal(verify.prepare('SELECT COUNT(*) AS n FROM users').get()!.n,2);
    assert.equal(verify.prepare('SELECT body FROM private_messages').get()!.body,'PRODUCTION_SECRET_SENTINEL');
    verify.close();
    // A fresh service instance has no persistent demo state.
    const restarted=createPresentationDemo(origin,{html:'demo',js:'',css:''});
    assert.equal(restarted.status().active,false);await restarted.close();
  }finally{
    sockets.forEach(s=>s.disconnect());
    await demo.close();
    await new Promise<void>(r=>adminServer.close(()=>r()));
    await rm(dir,{recursive:true,force:true});
  }
});
