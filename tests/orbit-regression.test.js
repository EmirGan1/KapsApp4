import test from "node:test";
import assert from "node:assert/strict";
import { EventEmitter, once } from "node:events";
import { room, player, start, step, action, view, standIn, registerOrbit } from "../src/server/orbit.js";
import { maps, terminal, floor } from "../src/shared/orbit.js";
import { arcadeBoard, arcadeInput, arcadeTarget, cursor } from "../src/shared/orbitArcade.js";

function setup(count=4, map=0, speed=1){
  const r=room(player(1,"Host"));
  Object.assign(r,{map,speed});
  for(let i=2;i<=count;i++)r.ps.push(player(i,"P"+i));
  start(r);
  return r;
}

test("all bot crews finish on both maps at minimum, normal and maximum movement speeds",()=>{
  for(const map of [0,1])for(const speed of [.5,1,2.5])for(const count of [4,8,15]){
    const r=setup(count,map,speed);
    // A stationary human infiltrator leaves the navigation under test.
    for(const p of r.ps)p.bot=!p.spy;
    for(let i=0;i<18000&&r.phase!=="end";i++)step(r);
    assert.equal(r.phase,"end",`map=${map} speed=${speed} size=${count}`);
    assert.equal(r.done,r.total);
    for(const p of r.ps)assert.ok(floor(r,p,13));
  }
});

test("a replacement preserves existing votes, role and completed-task credit, then leaves after reset",()=>{
  const r=setup(),spy=r.ps.find(p=>p.spy), crew=r.ps.filter(p=>!p.spy);
  const host=r.ps[0], other=host===spy?crew[0]:spy;
  action(r,host,"call");
  assert.equal(r.phase,"vote");
  action(r,host,"vote",other.id);
  const id=other.id,name=other.name,role=other.spy;
  standIn(other);
  assert.equal(other.id,id);
  assert.equal(other.name,name);
  assert.equal(other.spy,role);
  assert.equal(view(r,host).ps.find(p=>p.id===id).replacement,true);
  for(const p of r.ps.filter(p=>p!==host))action(r,p,"vote",id);
  step(r);
  assert.equal(other.dead,true);
  assert.ok(r.ballot.includes(name));
  // If a crew player was ejected, force a later legitimate result.
  if(r.phase!=="end"){r.time+=3;r.done=r.total-1;const survivor=crew.find(p=>!p.dead);survivor.bot=true;survivor.tasks=[0];survivor.stages={};Object.assign(survivor,{x:maps[0].nodes[0].x+41,y:maps[0].nodes[0].y-35,goal:0,path:[{x:maps[0].nodes[0].x+41,y:maps[0].nodes[0].y-35}],wait:100});step(r)}
  assert.equal(r.phase,"end");
  action(r,host,"reset");
  assert.ok(!r.ps.some(p=>p.replacement));
  assert.equal(r.ps.length,3);
});

test("charge hold is cancelled during a meeting without discarding other task progress",()=>{
  const r=setup(4,1),p=r.ps.find(q=>!q.spy);
  p.tasks=[11];p.stages={};
  const n=terminal(maps[1].nodes[11]);Object.assign(p,{x:n.x-40,y:n.y});
  action(r,p,"use");
  assert.equal(p.board.type,"charge");
  action(r,p,"input",0);
  assert.equal(p.board.since,r.time);
  const saved=p.saved[11];
  Object.assign(p,maps[1].nodes[7]);
  action(r,p,"call");
  assert.equal(r.phase,"vote");
  assert.equal(p.board,null);
  assert.equal(saved.since,undefined);
  assert.equal(p.saved[11],saved);
});

test("timing-based arcade tasks tolerate 200ms stale snapshots but reject unrelated inputs",()=>{
  const pulse=arcadeBoard(7,123,0);
  const old=arcadeTarget(pulse,.8);
  assert.notEqual(arcadeTarget(pulse,.95),old);
  assert.equal(arcadeInput(pulse,old,null,.95),false);
  assert.equal(pulse.progress,1);
  const bad=(arcadeTarget(pulse,2)+4)%9;
  arcadeInput(pulse,bad,null,2);
  assert.equal(pulse.progress,1);
  const fire=arcadeBoard(4,123,0);
  let t=.2;
  while(Math.abs(cursor(fire,t-.15)-arcadeTarget(fire,t))>8||Math.abs(cursor(fire,t)-arcadeTarget(fire,t))<=14)t+=.01;
  arcadeInput(fire,0,null,t);
  assert.equal(fire.progress,1);
});

test("meeting leave sends reliable replacement roster even when volatile updates are dropped",async()=>{
  const io=new EventEmitter();io.engine=new EventEmitter();
  registerOrbit(io,{},new Map());
  const connect=id=>{const s=new EventEmitter();s.data={user:{id,username:"P"+id}};s.volatile={emit(){}};io.emit("connection",s);return s};
  const a=connect(1),b=connect(2),keep=setTimeout(()=>{},4000);
  const next=(s)=>once(s,"orbit:state",{signal:AbortSignal.timeout(1500)}).then(([v])=>v);
  try{
    let wait=next(a);a.emit("orbit","create");const {code}=await wait;
    wait=next(b);b.emit("orbit","join",code);await wait;
    a.emit("orbit","bot");a.emit("orbit","bot");
    wait=next(a);a.emit("orbit","start");assert.equal((await wait).phase,"play");
    wait=next(a);a.emit("orbit","call");assert.equal((await wait).phase,"vote");
    wait=next(a);b.emit("orbit","leave");const state=await wait;
    assert.equal(state.phase,"vote");
    assert.equal(state.ps.length,4);
    assert.equal(state.ps.find(p=>p.id===2).replacement,true);
    assert.ok(state.votes.some(p=>p.id===2));
    const menu=once(b,"orbit:menu");b.emit("orbit","resume");await menu;
  }finally{clearTimeout(keep);io.engine.emit("close")}
});

test("a new tab takes ownership atomically and stale movement/leave cannot evict it",async()=>{
  const io=new EventEmitter();io.engine=new EventEmitter();
  registerOrbit(io,{},new Map());
  const connect=id=>{const s=new EventEmitter();s.data={user:{id,username:"P"+id}};s.volatile={emit(){}};io.emit("connection",s);return s};
  const a=connect(1),b=connect(1),keep=setTimeout(()=>{},4000);
  const next=s=>once(s,"orbit:state",{signal:AbortSignal.timeout(1500)}).then(([v])=>v);
  try{
    let wait=next(a);a.emit("orbit","create");const {code}=await wait;
    const replaced=once(a,"orbit:replaced");wait=next(b);b.emit("orbit","resume","new");
    assert.equal((await wait).code,code);await replaced;
    a.emit("orbit","heartbeat",code,"lobby");
    a.emit("orbit","leave");a.emit("disconnect");
    wait=next(b);b.emit("orbit","resume","new");assert.equal((await wait).code,code);
  }finally{clearTimeout(keep);io.engine.emit("close")}
});
