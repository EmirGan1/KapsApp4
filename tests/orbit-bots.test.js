import test from "node:test";
import assert from "node:assert/strict";
import {room,player,start,step,action,view} from "../src/server/orbit.js";
import {maps,dist} from "../src/shared/orbit.js";
function setup(){
  const r=room(player(1,"Can"));
  for(const name of ["Efe","Ada","Mira","Nil","Alp"])r.ps.push(player(r.ps.length+1,name));
  start(r);r.time=30;r.discussion=10;
  r.ps.forEach((p,i)=>Object.assign(p,{spy:i===0,bot:i===2||i===3,x:1080+i*15,y:420}));
  return r;
}
function advance(r,n){for(let i=0;i<n*20;i++)step(r)}
test("two eyewitnesses describe the actual place and victim and vote after discussion",()=>{
  const r=setup(),[killer,victim,b,c,caller]=r.ps;
  action(r,killer,"hit");assert.ok(victim.dead);
  assert.ok(!JSON.stringify(view(r,caller)).includes("clue"));
  action(r,caller,"report");advance(r,6);
  assert.equal(r.chat.length,2);
  for(const line of r.chat)assert.match(line,/Sinyal Kulesi/);
  assert.equal(b.vote,null);advance(r,25);
  assert.equal(b.vote,killer.id);assert.equal(c.vote,killer.id);
});
test("out of sight bots answer questions and skip on a single unsupported accusation",()=>{
  const r=setup(),[killer,,b,c,caller]=r.ps;
  for(const q of [b,c])Object.assign(q,{x:0,y:0});
  action(r,killer,"hit");action(r,caller,"report");
  action(r,caller,"chat","Ada neredeydin? Can katil mi?");
  advance(r,4);assert.match(r.chat.join("\n"),/Ada • .*Gözlem Köprüsü/);
  action(r,caller,"chat","Can katil");
  advance(r,28);assert.equal(b.vote,0);assert.equal(c.vote,0);
});
test("independent accusations affect votes without duplicate votes from repeated messages",()=>{
  const r=setup(),[killer,other,b,,caller]=r.ps;
  action(r,caller,"call");action(r,caller,"chat","Can vurdu");
  advance(r,2);action(r,other,"chat","Can katil");advance(r,31);
  assert.equal(b.vote,killer.id);
});
test("infiltrator takes an isolated kill, moves away, crew patrol after work",()=>{
  const r=setup(),[killer,victim,b]=r.ps;
  killer.bot=true;r.next=100;
  for(const q of r.ps.slice(2))Object.assign(q,{x:0,y:0});
  b.tasks=[];b.goal=1;step(r);assert.ok(victim.dead);
  advance(r,3);assert.ok(dist(killer,victim)>100);
  assert.ok(dist(b,maps[0].nodes[0])>10);
});
test("questions, denials, retractions and duplicate accusations do not convict",()=>{
 for(const msg of ["Can katil mi","Can vurdu mu","Can katil değil","Can vurduğunu görmedim","Can katil olabilir","Can vurmadı"]){
  const r=setup(),[,other,b,,caller]=r.ps;
  action(r,caller,"call");action(r,caller,"chat","Can katil");
  advance(r,2);action(r,caller,"chat","Can vurdu");action(r,other,"chat",msg);
  advance(r,31);assert.equal(b.vote,0,msg);
 }
 const r=setup(),[,other,b,,caller]=r.ps;
 action(r,caller,"call");action(r,caller,"chat","Can katil");action(r,other,"chat","Can vurdu");
 advance(r,2);action(r,other,"chat","Can katil değil");advance(r,31);assert.equal(b.vote,0);
});
test("two bystanders seeing someone near a body cannot turn proximity into eyewitness proof",()=>{
 const r=setup(),[killer,victim,b,c,caller]=r.ps;
 b.x=c.x=0;action(r,killer,"hit");killer.x=0;
 for(const q of [b,c])q.clue={id:caller.id,victim:victim.id,place:"Sinyal Kulesi",time:r.time};
 action(r,caller,"report");advance(r,32);
 assert.equal(b.vote,0);assert.equal(c.vote,0);
});
test("surviving witnesses distinguish an earlier attack from a new meeting",()=>{
 const r=setup(),[killer,,b,,caller]=r.ps;
 action(r,killer,"hit");action(r,caller,"report");
 for(const p of r.ps)if(!p.dead)actionAfterDiscussion(p);
 function actionAfterDiscussion(p){r.time=r.voteAt;action(r,p,"vote",0)}
 step(r);assert.equal(r.phase,"play");
 r.time=r.nextCall+1;action(r,caller,"call");advance(r,4);
 assert.match(r.chat.join("\n"),/Önceki olayda/);
 advance(r,29);assert.equal(b.vote,killer.id);
});
