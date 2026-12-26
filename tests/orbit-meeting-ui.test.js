import test from "node:test";
import assert from "node:assert/strict";
import {meetingScreen} from "../src/components/orbitMeeting.js";
class Element{
 constructor(tag,parent){this.tag=tag;this.parent=parent;this.children=[];this.style={};this.className="";this.classList={toggle:(name,on)=>{const names=new Set(this.className.split(" "));if(on)names.add(name);else names.delete(name);this.className=[...names].join(" ")}};if(parent)parent.children.push(this)}
 get isConnected(){return this.parent?this.parent.children.includes(this)&&this.parent.isConnected:true}
 replaceChildren(){this.children=[]}
 remove(){this.parent.children=this.parent.children.filter(x=>x!==this)}
 getContext(){return new Proxy({}, {get:()=>()=>{},set:()=>true})}
}
const el=(parent,tag,cls="",text="")=>{const e=new Element(tag,parent);e.className=cls;e.textContent=text;return e};
const button=(parent,label,fn,cls)=>{const e=el(parent,"button",cls,label);e.onclick=fn;return e};
test("15 player meeting retains selection and chat across state updates, and confirms vote",()=>{
 const hud=new Element("div"),sent=[];
 const r={code:"A",round:1,meetingId:1,notice:"Olay bildirildi",time:1,voteAt:0,until:30,meeting:30,discussion:0,dead:false,vote:null,votes:[],chat:[],ps:Array.from({length:15},(_,i)=>({id:i+1,name:"P"+i,i,dead:i===14}))};
 let m=meetingScreen(hud,r,el,button,(...a)=>sent.push(a),null);
 assert.equal(m.cards.size,15);assert.equal(m.cards.get(15).card.disabled,true);
 m.cards.get(2).card.onclick();assert.equal(m.selected,2);m.input.value="Test mesajı";
 const old=m.box;const update={...r,time:1.2,chat:["P1 • test"],votes:[{id:3,voted:true}]};
 m=meetingScreen(hud,update,el,button,(...a)=>sent.push(a),m);
 assert.equal(m.box,old);assert.equal(m.input.value,"Test mesajı");assert.equal(m.selected,2);
 assert.equal(m.cards.get(3).mark.textContent,"✓");
 m.confirm.onclick();assert.deepEqual(sent,[["vote",2]]);
 m=meetingScreen(hud,{...update,vote:2},el,button,(...a)=>sent.push(a),m);
 assert.equal(m.confirm.disabled,true);
});

test("meeting reconnect preserves the draft and selected target while disabling offline votes",()=>{
 const hud=new Element("div"),sent=[];
 const r={code:"B",round:1,meetingId:1,notice:"Toplantı",time:1,voteAt:0,until:30,meeting:30,discussion:0,dead:false,vote:null,votes:[],chat:[],ps:[{id:1,name:"P1",i:0},{id:2,name:"P2",i:1}]};
 const send=(...a)=>sent.push(a);
 let m=meetingScreen(hud,r,el,button,send,null);
 m.cards.get(2).card.onclick();m.input.value="Taslak";
 m=meetingScreen(hud,r,el,button,send,m,false);
 assert.equal(m.input.disabled,true);assert.equal(m.confirm.disabled,true);
 assert.equal(m.selected,2);assert.equal(m.input.value,"Taslak");
 m=meetingScreen(hud,{...r,ps:[r.ps[0],{...r.ps[1],replacement:true}]},el,button,send,m,true);
 assert.equal(m.cards.get(2).status.textContent,"Bot devraldı");
 assert.equal(m.confirm.disabled,false);
 m.confirm.onclick();assert.deepEqual(sent,[["vote",2]]);
});
