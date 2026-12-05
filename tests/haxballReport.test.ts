import { test } from 'node:test';
import assert from 'node:assert/strict';
import { HaxBallSimulation } from '../src/games/haxball/physics';
import { createDefaultSettings } from '../src/games/haxball/stadiums';
import { matchReport } from '../src/games/haxball/report';
test('server measures goal-directed kicks, projected target and chance creator; restart clears metrics', () => {
  const sim = new HaxBallSimulation({ ...createDefaultSettings(), botCount: 0 });
  const shooter = sim.addPlayer({ id: 's', userId: 1, username: 'Shooter', team: 'red' });
  const passer = sim.addPlayer({ id: 'p', userId: 2, username: 'Passer', team: 'red' });
  sim.startMatch(); sim.phase = 'playing';
  shooter.x = -20; shooter.y = 0; passer.x = -200;
  sim.ball.x = 0; sim.ball.y = 0; sim.ball.lastTouchId = passer.id; sim.ball.lastTouchTeam = 'red';
  sim.setInput(shooter.id, { kick: true }); sim.step();
  const report = matchReport(sim.getSnapshot());
  assert.equal(report.players.find(p => p.id === 's')!.shots, 1);
  assert.equal(report.players.find(p => p.id === 's')!.shotsOnTarget, 1);
  assert.equal(report.players.find(p => p.id === 'p')!.chancesCreated, 1);
  sim.startMatch(); assert.equal(sim.getSnapshot().players[0].shots, 0); assert.equal(sim.getSnapshot().players[1].chancesCreated, 0);
});
test('shared report ranks contribution, handles tied leaders and excludes spectators', () => {
  const sim = new HaxBallSimulation(createDefaultSettings());
  for (let i = 0; i < 3; i++) sim.addPlayer({ id: String(i), userId: i, username: String(i), team: i === 2 ? 'spectator' : 'red' });
  const snapshot = sim.getSnapshot(); snapshot.players.forEach(p => { p.goals = 2; p.assists = 1; });
  let report = matchReport(snapshot); assert.equal(report.scorers.length, 2); assert.equal(report.mvps.length, 2); assert.equal(report.players.length, 2);
  snapshot.players[1].shotsOnTarget = 3; snapshot.players[1].chancesCreated = 2;
  report = matchReport(snapshot); assert.equal(report.mvps[0].id, '1'); assert.equal(report.mvps.length, 1);
});
