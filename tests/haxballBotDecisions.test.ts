import test from 'node:test';
import assert from 'node:assert/strict';
import { HaxBallSimulation } from '../src/games/haxball/physics';
import { computeBotInput } from '../src/games/haxball/botAi';
import { createDefaultSettings } from '../src/games/haxball/stadiums';
const make = (dir: number, role: 'general' | 'keeper' = 'general') => {
  const sim=new HaxBallSimulation({...createDefaultSettings(),botCount:0,botDifficulty:'pro'});
  const bot=sim.addPlayer({id:'bot_1',userId:-1,username:'Pro',team:dir===1?'red':'blue',isBot:true});
  sim.startMatch();sim.phase='playing';bot.botRole=role;
  return {sim,bot};
};
test('pro immediately takes a real open-goal shot at an acute angle in both directions', () => {
  for(const dir of [1,-1]) {
    const {sim,bot}=make(dir);
    sim.ball.x=dir*(sim.stadium.fieldWidth-14);sim.ball.y=0;
    bot.x=sim.ball.x-dir*12;bot.y=22;
    const input=computeBotInput(bot,[bot],sim.ball,sim.stadium,'pro',1,false,[]);
    assert.equal(input.kick,true,`open goal ignored for direction ${dir}`);
    const events=sim.step();assert.ok(events.some(e=>e.type==='kick'));
    for(let i=0;i<60&&sim.phase==='playing';i++)sim.step();
    assert.equal(dir===1?sim.scoreRed:sim.scoreBlue,1,'shot must actually score in real physics');
  }
});
test('pro keeper confronts a dribbler instead of retreating from a close threat', () => {
  for(const dir of [1,-1]) {
    const {sim,bot}=make(dir,'keeper');
    const foe=sim.addPlayer({id:'foe',userId:1,username:'Dribbler',team:dir===1?'blue':'red'});
    bot.x=-dir*280;bot.y=0;sim.ball.x=-dir*225;sim.ball.y=0;sim.ball.vx=-dir*1.5;
    foe.x=sim.ball.x+dir*24;foe.y=0;foe.vx=-dir*1.5;
    const input=computeBotInput(bot,[bot],sim.ball,sim.stadium,'pro',1,false,[foe]);
    assert.equal(dir===1?input.right:input.left,true,'keeper must approach the ball carrier');
    assert.equal(dir===1?input.left:input.right,false,'keeper must not back away');
  }
});

test('real-physics open-goal finishes work on every stadium, both teams and kick strengths', async () => {
  const { STADIUMS, getGoalLineX } = await import('../src/games/haxball/stadiums');
  for(const stadium of Object.values(STADIUMS)) for(const dir of [1,-1]) for(const power of [.6,1,1.6]) for(const flank of [-1,0,1]) {
    const sim=new HaxBallSimulation({...createDefaultSettings(),stadium:stadium.id,botCount:0,botDifficulty:'pro',kickPowerMultiplier:power});
    const bot=sim.addPlayer({id:'bot_1',userId:-1,username:'Finisher',team:dir===1?'red':'blue',isBot:true});
    sim.startMatch();sim.phase='playing';
    sim.ball.x=dir*(getGoalLineX(stadium)-14);sim.ball.y=flank*stadium.goalHalfHeight*.3;
    bot.x=sim.ball.x-dir*12;bot.y=sim.ball.y+(flank||1)*22;
    let kicked=false;
    for(let i=0;i<60&&sim.phase==='playing';i++) if(sim.step().some(e=>e.type==='kick'))kicked=true;
    const label=`${stadium.id} dir=${dir} power=${power} flank=${flank}`;
    assert.equal(kicked,true,`must take shot: ${label}`);
    assert.equal(dir===1?sim.scoreRed:sim.scoreBlue,1,`must finish: ${label}`);
  }
});
test('pro keeper clears a walking dribbler in full simulation, with lateral and retreating starts', () => {
  for(const dir of [1,-1]) for(const lane of [-24,0,24]) for(const retreat of [0,1]) {
    const {sim,bot}=make(dir,'keeper');
    const foe=sim.addPlayer({id:'foe',userId:1,username:'Dribbler',team:dir===1?'blue':'red'});
    bot.x=-dir*280;bot.y=0;bot.vx=-dir*retreat;
    sim.ball.x=-dir*225;sim.ball.y=lane;sim.ball.vx=-dir*1.5;
    foe.x=sim.ball.x+dir*25;foe.y=lane;foe.vx=-dir*1.5;
    let cleared=false;
    for(let i=0;i<120&&sim.phase==='playing';i++) {
      sim.setInput(foe.id,{left:dir===1,right:dir===-1});
      if(sim.step().some(e=>e.type==='kick'&&e.team===bot.team))cleared=true;
    }
    assert.equal(dir===1?sim.scoreBlue:sim.scoreRed,0,`walk-in goal dir=${dir} lane=${lane} retreat=${retreat}`);
    assert.equal(cleared,true,`keeper must challenge and clear dir=${dir} lane=${lane} retreat=${retreat}`);
  }
});
test('pro never uses acute-goal exception for an own-goal direction or an opponent kickoff', () => {
  for(const dir of [1,-1]) {
    const {sim,bot}=make(dir);
    sim.ball.x=-dir*(sim.stadium.fieldWidth-14);bot.x=sim.ball.x+dir*12;bot.y=22;
    assert.equal(computeBotInput(bot,[bot],sim.ball,sim.stadium,'pro',0,false,[]).kick,false);
    sim.ball.x=dir*(sim.stadium.fieldWidth-14);bot.x=sim.ball.x-dir*12;
    assert.equal(computeBotInput(bot,[bot],sim.ball,sim.stadium,'pro',0,true,[]).kick,false);
  }
});

test('an unopposed pro repositions to finish instead of stalling or kicking wide from the attacking half', async () => {
  const { STADIUMS, getGoalLineX } = await import('../src/games/haxball/stadiums');
  for(const stadium of Object.values(STADIUMS)) for(const dir of [1,-1]) for(const flank of [-1,0,1]) {
    const sim=new HaxBallSimulation({...createDefaultSettings(),stadium:stadium.id,botCount:0,botDifficulty:'pro'});
    const bot=sim.addPlayer({id:'bot_1',userId:-1,username:'Pro',team:dir===1?'red':'blue',isBot:true});
    sim.startMatch();sim.phase='playing';
    sim.ball.x=dir*(getGoalLineX(stadium)-140);sim.ball.y=flank*stadium.goalHalfHeight*.3;
    bot.x=sim.ball.x-dir*18;bot.y=sim.ball.y+(flank||1)*18;
    for(let i=0;i<300&&sim.phase==='playing';i++)sim.step();
    assert.equal(dir===1?sim.scoreRed:sim.scoreBlue,1,`${stadium.id} ${dir} ${flank}`);
  }
});

test('pro closes the last half-unit into kick reach instead of idling outside it', () => {
  for(const dir of [1,-1]) {
    const {sim,bot}=make(dir);
    sim.ball.x=dir*(sim.stadium.fieldWidth-120);bot.x=sim.ball.x-dir*30;bot.y=0;
    let kicked=false;
    for(let i=0;i<120&&sim.phase==='playing';i++)if(sim.step().some(e=>e.type==='kick'))kicked=true;
    assert.equal(kicked,true);assert.equal(dir===1?sim.scoreRed:sim.scoreBlue,1);
  }
});

test('an advanced pro keeper does not backpedal to its roaming limit during a close duel', () => {
  for(const dir of [1,-1]) {
    const {sim,bot}=make(dir,'keeper');
    const foe=sim.addPlayer({id:'foe',userId:1,username:'Dribbler',team:dir===1?'blue':'red'});
    bot.x=-dir*160;sim.ball.x=-dir*120;sim.ball.vx=-dir*1.2;
    foe.x=sim.ball.x+dir*25;
    const input=computeBotInput(bot,[bot],sim.ball,sim.stadium,'pro',1,false,[foe]);
    assert.equal(dir===1?input.left:input.right,false,'do not surrender the advanced blocking line');
  }
});
