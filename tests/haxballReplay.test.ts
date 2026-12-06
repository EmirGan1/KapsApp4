import { test } from 'node:test';
import assert from 'node:assert/strict';
import { HaxballReplay, replaySnapshot } from '../src/games/haxball/replay';
import { HaxBallSimulation } from '../src/games/haxball/physics';
import { createDefaultSettings } from '../src/games/haxball/stadiums';
const make = () => {
  const sim = new HaxBallSimulation({ ...createDefaultSettings(), botCount: 0 });
  sim.addPlayer({ id: 'red', userId: 1, username: 'Red', team: 'red' }); sim.startMatch();
  return sim.getSnapshot();
};
test('replay is capped below four seconds and retains the last goal even after a long finish', () => {
  const recorder = new HaxballReplay(), snapshot = make();
  for (let i = 0; i < 200; i++) {
    snapshot.tick = i; snapshot.elapsedSec = i / 20; snapshot.ball.x = i;
    snapshot.phase = i >= 100 && i < 130 ? 'goal_scored' : 'playing';
    snapshot.scoreRed = i >= 100 ? 1 : 0;
    recorder.record(snapshot, i * 50);
  }
  snapshot.phase = 'match_over'; snapshot.tick++;
  const clip = recorder.record(snapshot, 10000)!;
  assert.ok(clip); assert.equal(clip.label, 'SON GOL'); assert.ok(clip.duration <= 3800);
  assert.ok(clip.frames.some(f => f.snapshot.scoreRed === 1));
  assert.ok(clip.frames.at(-1)!.snapshot.ball.x <= 112, 'highlight must end shortly after the goal');
  assert.ok(clip.frames.length <= 80);
  assert.equal(recorder.record(snapshot, 11000), null, 'autoplay once per result');
});
test('drawn snapshots cannot mutate the recorded highlight or live game', () => {
  const recorder = new HaxballReplay(), snapshot = make();
  for (let i = 0; i <= 10; i++) { snapshot.tick = i; snapshot.ball.x = i * 10; recorder.record(snapshot, i * 100); }
  snapshot.phase = 'match_over'; snapshot.tick++;
  const clip = recorder.record(snapshot, 1100)!;
  snapshot.ball.x = 999; snapshot.players[0].username = 'Changed';
  assert.equal(clip.frames[0].snapshot.ball.x, 0);
  assert.equal(clip.frames[0].snapshot.players[0].username, 'Red');
  const frame = replaySnapshot(clip, 50)!; assert.equal(frame.ball.x, 5);
  frame.ball.x = -999; frame.players[0].x = -999;
  assert.equal(clip.frames[0].snapshot.ball.x, 0);
  assert.notEqual(clip.frames[0].snapshot.players[0].x, -999);
  assert.equal(replaySnapshot(clip, clip.duration), null);
});
test('scoreless match replays a short final position and new match resets highlight', () => {
  const recorder = new HaxballReplay(), snapshot = make();
  for (let i = 0; i < 200; i++) { snapshot.tick = i; snapshot.elapsedSec = i / 20; recorder.record(snapshot, i * 50); }
  snapshot.tick++; snapshot.phase = 'match_over'; const clip = recorder.record(snapshot, 10000)!;
  assert.equal(clip.label, 'SON POZİSYON'); assert.ok(clip.duration <= 3800);
  snapshot.phase = 'playing'; snapshot.tick++; snapshot.elapsedSec = 0;
  recorder.record(snapshot, 11000);
  snapshot.phase = 'match_over'; snapshot.tick++;
  assert.equal(recorder.record(snapshot, 11010), null, 'no stale replay from earlier match');
});
test('joining a finished match and empty recording do not block results', () => {
  const recorder = new HaxballReplay(), snapshot = make(); snapshot.phase = 'match_over';
  assert.equal(recorder.record(snapshot, 0), null);
  assert.equal(recorder.record(snapshot, 1000), null);
  recorder.reset(); snapshot.phase = 'lobby'; assert.equal(recorder.record(snapshot, 2000), null);
});

test('a real simulation goal and natural match finish produce a playable replay', () => {
  const sim = new HaxBallSimulation({ ...createDefaultSettings(), scoreLimit: 1, botCount: 0 });
  sim.addPlayer({ id: 'scorer', userId: 1, username: 'Scorer', team: 'red' });
  sim.startMatch(); sim.phase = 'playing';
  const recorder = new HaxballReplay();
  let clip: ReturnType<HaxballReplay['record']> = null;
  for (let i = 0; i < 500; i++) {
    if (i === 120) { sim.ball.x = sim.stadium.fieldWidth + sim.ball.radius + 2; sim.ball.y = 0; sim.ball.lastTouchId = 'scorer'; sim.ball.lastTouchTeam = 'red'; }
    sim.step();
    const next = recorder.record(sim.getSnapshot(), i * 1000 / 60);
    if (next) { clip = next; break; }
  }
  assert.equal(sim.phase, 'match_over');
  assert.ok(clip); assert.equal(clip.label, 'SON GOL');
  assert.ok(replaySnapshot(clip, 0)); assert.ok(clip.duration > 1000 && clip.duration <= 3800);
});

test('each goal emits exactly one short replay within the celebration window', () => {
  const recorder = new HaxballReplay(), snapshot = make();
  for (let i = 0; i < 80; i++) { snapshot.tick = i; snapshot.elapsedSec = i / 20; recorder.record(snapshot, i * 50); }
  for (let goal = 1; goal <= 2; goal++) {
    snapshot.phase = 'goal_scored'; snapshot.scoreRed = goal; snapshot.tick++;
    recorder.record(snapshot, goal * 5000);
    const clip = recorder.takeGoalReplay(); assert.ok(clip); assert.equal(clip.duration, 3000); assert.equal(clip.label, 'GOL TEKRARI');
    assert.equal(recorder.takeGoalReplay(), null);
    snapshot.phase = 'playing';
    for (let i = 1; i < 80; i++) { snapshot.tick++; snapshot.elapsedSec += .05; recorder.record(snapshot, goal * 5000 + i * 50); }
  }
});

test('all goals remain available after a long match, playlist includes each goal and restart clears archive', async () => {
  const { allGoalsReplay } = await import('../src/games/haxball/replay');
  const recorder = new HaxballReplay(), s = make();
  for (let i = 0; i < 1000; i++) {
    s.tick = i; s.elapsedSec = i / 20; s.phase = 'playing'; s.ball.x = i;
    s.scoreRed = i >= 600 ? 2 : i >= 100 ? 1 : 0;
    if (i === 100 || i === 600) s.phase = 'goal_scored';
    recorder.record(s, i * 50);
  }
  const goals = recorder.getGoals(); assert.equal(goals.length, 2);
  const all = allGoalsReplay(goals)!; assert.equal(all.duration, 6000);
  assert.ok(replaySnapshot(all, 0)!.ball.x < 100);
  assert.ok(replaySnapshot(all, 3000)!.ball.x > 500);
  assert.equal(replaySnapshot(all, 6000), null);
  goals.pop(); assert.equal(recorder.getGoals().length, 2);
  s.tick++; s.phase = 'match_over'; recorder.record(s, 50000);
  s.tick = 0; s.elapsedSec = 0; s.phase = 'kickoff'; recorder.record(s, 51000);
  assert.equal(recorder.getGoals().length, 0); assert.equal(allGoalsReplay([]), null);
});
