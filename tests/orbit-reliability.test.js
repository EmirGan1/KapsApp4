import test from "node:test";
import assert from "node:assert/strict";
import { EventEmitter, once } from "node:events";
import {registerOrbit,room,player,action,step,view,start} from "../src/server/orbit.js";
import {maps,terminal} from "../src/shared/orbit.js";
import {arcadeBoard,arcadeInput,arcadeTarget,cursor} from "../src/shared/orbitArcade.js";
test("all arcade variants reject wrong input, honor progress, and are solvable",()=>{
 for(const k of [1,3,4,7,11,13,16,21,23,24,25,29])for(const seed of [2,123,888]){
  const b=arcadeBoard(k,seed,0);let t=0;
  if(b.mode!=="intercept"){const wrong=b.mode==="sorter"?(arcadeTarget(b,t)%3+1)%3:(arcadeTarget(b,t)+1)%9;assert.equal(arcadeInput(b,wrong,null,t),false);assert.equal(b.progress,0)}
  let done=false;
  for(let n=0;n<6;n++){
   t+=.18;
   if(b.mode==="intercept"){while(Math.abs(cursor(b,t)-arcadeTarget(b,t))>10)t+=.03}
   const i=b.mode==="intercept"?0:b.mode==="sorter"?arcadeTarget(b,t)%3:arcadeTarget(b,t);
   done=arcadeInput(b,i,null,t);
  }
  assert.equal(done,true,k);
 }
});
test("server validates arcade terminal range, role kill target and vote secrecy",()=>{
 const r=room(player(1,"Host"));for(let i=0;i<3;i++)r.ps.push(player(i+2,"P"+i));start(r);
 const killer=r.ps.find(p=>p.spy),crew=r.ps.find(p=>!p.spy);
 assert.equal(view(r,crew).ps.find(p=>p.id===killer.id).spy,undefined);
 assert.equal(view(r,crew).killTarget,null);
 crew.tasks=[1];crew.stages={};const t=terminal(maps[0].nodes[1]);crew.x=t.x-40;crew.y=t.y;
 action(r,crew,"use");assert.equal(crew.board.type,"arcade");
 crew.x+=1000;action(r,crew,"input",arcadeTarget(crew.board,r.time));assert.equal(crew.board.progress,0);
 crew.x=t.x-40;r.time+=1;action(r,crew,"input",arcadeTarget(crew.board,r.time));assert.equal(crew.board.progress,1);
 action(r,crew,"close");action(r,crew,"use");assert.equal(crew.board.progress,1);
 crew.x=maps[0].nodes[7].x;crew.y=maps[0].nodes[7].y;action(r,crew,"call");
 assert.equal(r.phase,"vote");assert.ok(r.meetingId);r.time=r.voteAt;action(r,crew,"vote",killer.id);
 const state=view(r,killer);assert.equal(state.votes.find(v=>v.id===crew.id).voted,true);assert.equal(state.votes.find(v=>v.id===crew.id).vote,undefined);
});
test("meeting/start/resume uses reliable state even when all motion packets are dropped",async()=>{
 const io=new EventEmitter();io.engine=new EventEmitter();registerOrbit(io,{},new Map());
 const connect=id=>{const s=new EventEmitter();s.data={user:{id,username:"P"+id}};s.volatile={emit(){}};io.emit("connection",s);return s};
 const a=connect(1),keep=setTimeout(()=>{},3000);
 const next=(s,phase)=>new Promise((resolve,reject)=>{const timeout=setTimeout(()=>{s.off("orbit:state",handler);reject(Error("timeout "+phase))},1800);function handler(v){if(!phase||v.phase===phase){clearTimeout(timeout);s.off("orbit:state",handler);resolve(v)}}s.on("orbit:state",handler)});
 try{
  let wait=next(a,"lobby");a.emit("orbit","create");let state=await wait;
  const b=connect(2);wait=next(b,"lobby");b.emit("orbit","join",state.code);await wait;
  a.emit("orbit","bot");a.emit("orbit","bot");
  wait=next(a,"play");a.emit("orbit","start");state=await wait;assert.equal(state.ps.length,4);
  wait=next(b,"vote");a.emit("orbit","call");await wait;
  b.emit("disconnect");const c=connect(2);wait=next(c,"vote");c.emit("orbit","resume");state=await wait;assert.equal(state.id,2);
  // Race: stale connection's disconnect cannot evict the replacement.
  b.emit("disconnect");wait=next(c,"vote");c.emit("orbit","resume");assert.equal((await wait).id,2);
 }finally{clearTimeout(keep);io.engine.emit("close")}
});
