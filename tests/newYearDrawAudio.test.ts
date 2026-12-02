import test from 'node:test';
import assert from 'node:assert/strict';
import {DrawAudioTimeline,type DrawAudioFrame} from '../src/utils/newYearDrawAudio';
const frame=(patch:Partial<DrawAudioFrame>={}):DrawAudioFrame=>({ceremony:'official:1',status:'drawing',countdown:3,placed:0,elapsedMs:0,...patch});
test('one countdown tick per second, no repeated frames',()=>{
 const t=new DrawAudioTimeline();
 assert.deepEqual(t.advance(frame(),true),['countdown']);
 assert.deepEqual(t.advance(frame({elapsedMs:100}),true),[]);
 assert.deepEqual(t.advance(frame({countdown:2,elapsedMs:1000}),true),['countdown']);
 assert.deepEqual(t.advance(frame({countdown:1,elapsedMs:2000}),true),['countdown']);
});
test('one cue per sealed box and one completion flourish',()=>{
 const t=new DrawAudioTimeline();t.advance(frame({countdown:1,elapsedMs:2000}),true);
 for(let placed=1;placed<=24;placed++) {
  const f=frame({countdown:0,placed,elapsedMs:3000+(placed-1)*360});
  assert.deepEqual(t.advance(f,true),['seal']);
  assert.deepEqual(t.advance({...f,elapsedMs:f.elapsedMs+16},true),[]);
 }
 const finished=frame({countdown:0,placed:24,status:'completed',elapsedMs:12540});
 assert.deepEqual(t.advance(finished,true),['complete']);
 assert.deepEqual(t.advance(finished,true),[]);
});
test('completed reload and late join do not replay the ceremony',()=>{
 const t=new DrawAudioTimeline();assert.deepEqual(t.advance(frame({status:'completed',countdown:0,placed:24,elapsedMs:18000}),true),[]);
 const joined=new DrawAudioTimeline();assert.deepEqual(joined.advance(frame({countdown:0,placed:10,elapsedMs:6400}),true),[]);
});
test('mute consumes transitions without a catch-up burst',()=>{
 const t=new DrawAudioTimeline();t.advance(frame(),false);
 t.advance(frame({countdown:1,elapsedMs:2000}),false);
 const current=frame({countdown:0,placed:8,elapsedMs:5600});
 assert.deepEqual(t.advance(current,false),[]);assert.deepEqual(t.advance(current,true),[]);
 assert.deepEqual(t.advance(frame({countdown:0,placed:9,elapsedMs:5900}),true),['seal']);
});
test('returning from a hidden or stalled tab skips stale events',()=>{
 const t=new DrawAudioTimeline();t.advance(frame(),true);
 assert.deepEqual(t.advance(frame({countdown:0,placed:24,status:'completed',elapsedMs:25000}),true),[]);
 const jumped=new DrawAudioTimeline();jumped.advance(frame(),true);
 assert.deepEqual(jumped.advance(frame({countdown:0,placed:12,elapsedMs:7000}),true),[]);
});
test('new demo gets a new timeline; waiting and muted states stay silent',()=>{
 const t=new DrawAudioTimeline();t.advance(frame({ceremony:'demo:1'}),true);
 assert.deepEqual(t.advance(frame({ceremony:'demo:2'}),true),['countdown']);
 assert.deepEqual(t.advance(frame({status:'waiting',ceremony:null}),true),[]);
 assert.deepEqual(t.advance(frame({ceremony:'demo:3'}),false),[]);
});
