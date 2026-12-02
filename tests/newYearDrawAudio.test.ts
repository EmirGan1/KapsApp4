import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DrawAudioTimeline,
  getScoreMoodAt,
  type DrawAudioFrame,
} from '../src/utils/newYearDrawAudio';
import { FilmCueScheduler } from '../src/shared/newYearDraw';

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

test('FilmCueScheduler reconnects cleanly in Archive (00:54), Stadium (02:08), and Boxes (03:19) with zero SFX catch-up burst', () => {
  // Archive reconnect at 54_000 ms
  const archiveSched = new FilmCueScheduler();
  assert.deepEqual(archiveSched.advance('official:220', 'drawing', 54_000, true), []);
  // Advancing past 59_500 fires ONLY the upcoming storm cue
  const stormDue = archiveSched.advance('official:220', 'drawing', 59_600, true);
  assert.deepEqual(stormDue.map((c) => c.sfx), []); // >1.5s jump skips cleanly!
  // Normal 200ms step across 62_600 fires folder_align_click once
  assert.deepEqual(archiveSched.advance('official:220', 'drawing', 62_500, true), []);
  const alignDue = archiveSched.advance('official:220', 'drawing', 62_700, true);
  assert.deepEqual(alignDue.map((c) => c.sfx), ['folder_align_click']);
  assert.deepEqual(archiveSched.advance('official:220', 'drawing', 62_800, true), []);

  // Stadium reconnect at 128_000 ms
  const stadiumSched = new FilmCueScheduler();
  assert.deepEqual(stadiumSched.advance('official:220', 'drawing', 128_000, true), []);
  assert.equal(getScoreMoodAt('drawing', 128_000), 'stadium_energy');

  // Boxes reconnect at 199_000 ms
  const boxesSched = new FilmCueScheduler();
  assert.deepEqual(boxesSched.advance('official:220', 'drawing', 199_000, true), []);
  assert.equal(getScoreMoodAt('drawing', 199_000), 'box_rise');

  // Deliberate silence beats return 'silence'
  assert.equal(getScoreMoodAt('drawing', 4_500), 'silence');
  assert.equal(getScoreMoodAt('drawing', 29_500), 'silence');
  assert.equal(getScoreMoodAt('drawing', 56_500), 'silence');
  assert.equal(getScoreMoodAt('drawing', 141_000), 'silence');
  assert.equal(getScoreMoodAt('drawing', 161_000), 'silence');
});

