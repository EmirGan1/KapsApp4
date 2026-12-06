import test from 'node:test';
import assert from 'node:assert/strict';
import { computeBotInput } from '../src/games/haxball/botAi';
import { HaxBallSimulation } from '../src/games/haxball/physics';
import { createDefaultSettings, sanitizeSettings, STADIUMS } from '../src/games/haxball/stadiums';
import type { BotDifficulty, BotRole } from '../src/games/haxball/types';
const make = () => {
  const sim = new HaxBallSimulation({ ...createDefaultSettings(), botCount: 0 });
  const bot = sim.addPlayer({ id: 'bot_1', userId: -1, username: 'Bot', team: 'red', isBot: true });
  const enemy = sim.addPlayer({ id: 'enemy', userId: 1, username: 'Enemy', team: 'blue' });
  return { sim, bot, enemy };
};
test('difficulty changes sustained pressure and kicking reaction without changing physics', () => {
  const distances = (['easy', 'normal', 'pro'] as BotDifficulty[]).map(level => {
    const { sim, bot, enemy } = make();
    sim.settings.botDifficulty = level; sim.startMatch(); sim.phase = 'playing';
    bot.x = -250; bot.y = 0; enemy.x = 300; enemy.y = 150;
    for (let i = 0; i < 45; i++) sim.step();
    return bot.x;
  });
  assert.ok(distances[0] < distances[1] && distances[1] < distances[2], JSON.stringify(distances));
  const { sim, bot } = make(); bot.x = -25; sim.ball.x = 0;
  const kicks = (['easy', 'normal', 'pro'] as BotDifficulty[]).map(level => Array.from({length:18}, (_, tick) => computeBotInput(bot, [bot], sim.ball, sim.stadium, level, tick, false).kick).filter(Boolean).length);
  assert.deepEqual(kicks, [3, 6, 18]);
});
test('a pro keeper races for a loose ball beyond the former 115-unit radius; retreats when opponent wins the race', () => {
  const { sim, bot, enemy } = make();
  bot.botRole = 'keeper'; bot.x = -260; bot.y = 0;
  sim.ball.x = -110; enemy.x = 180;
  const decide = () => computeBotInput(bot, [bot], sim.ball, sim.stadium, 'pro', 0, false, [enemy]);
  assert.equal(decide().right, true);
  enemy.x = -130;
  assert.equal(decide().right, false); assert.equal(decide().left, true);
});
test('keeper anticipates the shot crossing instead of following current ball position, symmetrically for both teams', () => {
  for (const dir of [1, -1]) {
    const { sim, bot, enemy } = make();
    bot.team = dir === 1 ? 'red' : 'blue'; bot.botRole = 'keeper';
    bot.x = -dir * (sim.stadium.fieldWidth - 26); bot.y = 0;
    sim.ball.x = -dir * 100; sim.ball.y = -30; sim.ball.vx = -dir * 3; sim.ball.vy = 1;
    enemy.team = dir === 1 ? 'blue' : 'red';
    assert.equal(computeBotInput(bot, [bot], sim.ball, sim.stadium, 'pro', 0, false, [enemy]).down, true);
  }
});
test('explicit outfield roles do not become a keeper because of roster ordering; blocked kickoff never kicks', () => {
  const { sim, bot, enemy } = make();
  const mate = sim.addPlayer({ id:'zzz', userId:2, username:'Mate', team:'red' });
  bot.x = -300; sim.ball.x = 0; mate.x = -350;
  for (const role of ['general','defender','attacker'] as BotRole[]) {
    bot.botRole = role;
    assert.equal(computeBotInput(bot, [bot,mate], sim.ball, sim.stadium, 'pro', 0, false, [enemy]).right, true);
    assert.equal(computeBotInput(bot, [bot,mate], sim.ball, sim.stadium, 'pro', 0, true, [enemy]).kick, false);
  }
});
test('role settings validate stable bot IDs, survive roster changes and update snapshots without losing statistics', () => {
  const sim = new HaxBallSimulation(); sim.syncBots();
  const bot = sim.players.get('bot_1')!; bot.goals = 3; bot.x = 123;
  const settings = sanitizeSettings({ botRoles: { bot_1:'keeper', bot_2:'defender', bot_3:'attacker', bot_99:'keeper', bad:'keeper' } }, sim.settings);
  sim.applySettings(settings);
  assert.equal(bot.botRole, 'keeper'); assert.equal(sim.getSnapshot().players.find(p => p.id === bot.id)?.botRole, 'keeper');
  sim.applySettings(sanitizeSettings({ botCount: 3 }, sim.settings)); sim.syncBots();
  assert.equal(sim.players.get('bot_1'), bot); assert.equal(bot.goals, 3); assert.equal(bot.x, 123);
  assert.equal(sim.players.get('bot_3')?.botRole, 'attacker');
  assert.equal(Object.keys(sim.settings.botRoles!).length, 6);
  const malicious = sanitizeSettings({ botRoles: { bot_1:'flying' } } as any, sim.settings);
  assert.equal(malicious.botRoles?.bot_1, 'keeper');
});
test('all stadiums, roles and levels produce finite bounded movement and honor kick consumption', () => {
  for (const stadium of Object.values(STADIUMS)) for (const difficulty of ['easy','normal','pro'] as BotDifficulty[]) for (const role of ['general','keeper','defender','attacker'] as BotRole[]) {
    const { sim, bot, enemy } = make(); bot.botRole = role; bot.x = -25; bot.kickConsumed = true;
    const input = computeBotInput(bot, [bot], sim.ball, stadium, difficulty, 0, false, [enemy]);
    assert.equal(input.kick, false); assert.ok(!input.left || !input.right); assert.ok(!input.up || !input.down);
  }
});

test('keeper spawns in goal and stays back during opponents kickoff', () => {
  const sim = new HaxBallSimulation({ ...createDefaultSettings(), botRoles:{bot_1:'keeper'} });
  sim.syncBots(); sim.startMatch();
  const bot=sim.players.get('bot_1')!;
  const side=bot.team==='red'?-1:1;
  assert.equal(bot.x,side*(sim.stadium.fieldWidth-26));
  const input=computeBotInput(bot,[bot],sim.ball,sim.stadium,'pro',0,true,[]);
  assert.equal(input.left,false);assert.equal(input.right,false);assert.equal(input.kick,false);
});
