import test from "node:test";
import assert from "node:assert/strict";
import {cloneMotion,smoothMotion,snapshotInterval,criticalEvents} from "../src/games/haxball/network.js";
function snapshot(x,phase="playing"){
 return {phase,paused:false,tick:x,ball:{x,y:0,vx:1,vy:0},players:Array.from({length:8},(_,i)=>({id:String(i),x:x+i,y:i,vx:1,vy:0}))};
}
test("large rooms send fewer disposable snapshots without reducing physics rate",()=>{
 assert.equal(snapshotInterval(8),50);assert.equal(snapshotInterval(12),50);
 assert.ok(snapshotInterval(4)<snapshotInterval(8));
 assert.ok(criticalEvents([{type:"goal"}]));assert.ok(criticalEvents([{type:"whistle"}]));assert.equal(criticalEvents([{type:"kick"}]),false);
});
test("eight-player interpolation does not mutate transport snapshots",()=>{
 const a=snapshot(0),b=snapshot(10),copy=JSON.stringify(b);let display=cloneMotion(a);
 for(let i=0;i<12;i++)display=smoothMotion(display,b,1/60,25);
 assert.equal(JSON.stringify(b),copy);assert.equal(a.ball.x,0);
 assert.ok(display.ball.x>9&&display.ball.x<12);
 assert.equal(display.players.length,8);
 const c=snapshot(900,"kickoff");display=smoothMotion(display,c,1/60,25);
 assert.equal(display.ball.x,900);assert.notEqual(display,c);
});
