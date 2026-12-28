import test from 'node:test';
import assert from 'node:assert/strict';
import { KapsStrikeServerManager } from '../src/server/kapsstrikeServer';
import { BOMB_MAPS } from '../src/games/kapsstrike/maps';
import { PHYSICS as C } from '../src/games/kapsstrike/config';
import type { MapId } from '../src/games/kapsstrike/types';

function setup(map:MapId='district',mode:'bomb'|'ffa'|'tdm'='bomb'){
  const server=new KapsStrikeServerManager({to:()=>({emit(){}}),emit(){}} as any);
  const room=server.createRoom({id:1,username:'Host',avatar:null},'h',{mode,map,maxPlayers:8});
  const start=()=>{
    assert.ok(server.startGame('h').success);
    server.stopRoomSimulationLoop(room);
    server.tickSimulation(room);
  };
  return {room,server,start};
}

test('Two friends can join one side. Only the host can edit bots before play',()=>{
  const {room,server,start}=setup();
  assert.ok(server.joinRoom(room.roomCode,{id:2,username:'Friend',avatar:null},'f').success);
  assert.ok(server.switchTeam('f','red'));
  server.setReady('f',true);
  assert.equal(server.changeBot('f','blue','Zor').success,false);
  assert.equal(server.changeBot('h','blue','Orta','f').success,false);
  for(const skill of ['Kolay','Orta','Zor','Uzman','Zor'] as const)
    assert.ok(server.changeBot('h','blue',skill).success);
  assert.equal(server.changeBot('h','blue','Kolay').success,false);
  const bots=[...room.players.values()].filter(p=>p.bot);
  assert.equal(new Set(bots.map(p=>p.userId)).size,5);
  assert.ok(server.changeBot('h','blue','Orta',bots[0].id).success);
  start();
  assert.equal(server.changeBot('h','blue','Orta').success,false);
  const b=room.bomb!, p=bots[1];
  assert.equal(b.players[p.id].money,150);
  assert.equal(p.state.armor,50);
  b.phase='active'; b.deadline=0;
  server.tickSimulation(room);
  room.tick=Math.ceil(b.deadline/C.dt);
  server.tickSimulation(room);
  assert.equal(b.round,2);
  assert.equal(room.getSnapshotForPlayer('f').players.find(q=>q.id===p.id)?.selectedWeapon,'rifle');
  assert.equal(b.players[p.id].money,300);
});

for(const map of BOMB_MAPS) for(const side of ['red','blue'] as const) for(const i of [0,1]){
  test(map.id+' '+side+' navigates to '+(i?'B':'A')+' and completes objective',()=>{
    const {room,server}=setup(map.id);
    server.switchTeam('h',side==='red'?'blue':'red');
    assert.ok(server.changeBot('h',side,'Zor').success);
    // Keep an opposing slot alive but out of combat to isolate navigation.
    room.players.get('h')!.isDisconnected=true;
    assert.ok(server.startGame('h').success);
    server.stopRoomSimulationLoop(room);
    const b=room.bomb!, bot=[...room.players.values()][1], site=b.sites![i];
    b.round=i+1;
    for(let n=0;n<6000;n++){
      server.tickSimulation(room);
      if(n===1799&&side==='blue'){
        b.phase='planted';b.position={...site};b.site=site.id;b.deadline=45;delete b.carrier;
      }
      if(b.phase==='result'||(side==='red'&&b.phase==='planted')) break;
    }
    assert.equal(b.site,site.id);
    assert.equal(side==='red'?b.players[bot.id].plants:b.players[bot.id].defuses,1);
  });
}

test('Solo bot respects flash, smoke, reaction time and magazine cost',()=>{
  const {server,room}=setup();
  assert.ok(server.startGame('h',{fillBot:true,skill:'Uzman'}).success);
  server.stopRoomSimulationLoop(room);
  server.tickSimulation(room);
  const [host,bot]=[...room.players.values()],b=room.bomb!;
  room.tick=1800;b.phase='active';b.deadline=120;
  const site=b.sites![0];
  const pose=()=>{
    bot.state.movement.position={...site,z:site.z-1};
    host.state.movement.position={...site,z:site.z+1};
    bot.state.yaw=0;
  };
  b.players[bot.id].flashedUntil=16;
  b.grenades=[{kind:'smoke',id:'s',actor:'h',team:'T',position:{...site},velocity:{x:0,y:0,z:0},detonate:15,expires:17}];
  const ammo=bot.state.weapon.ammo.pistol;
  for(let i=0;i<250;i++){pose();server.tickSimulation(room);}
  assert.equal(bot.state.weapon.shotIndex,0);
  for(let i=0;i<120;i++){pose();server.tickSimulation(room);}
  assert.ok(bot.state.weapon.shotIndex>0);
  assert.ok(host.state.hp<100);
  assert.ok(bot.state.weapon.ammo.pistol<ammo);
});

for(const mode of ['tdm','ffa'] as const) test(mode+' bot moves using standard inputs',()=>{
  const {room,server,start}=setup('warehouse',mode);
  assert.ok(server.changeBot('h',mode==='ffa'?'none':'blue','Orta').success);
  start();
  const bot=[...room.players.values()][1];
  const initial={...bot.state.movement.position};
  room.players.get('h')!.isDisconnected=true;
  for(let i=0;i<720;i++) server.tickSimulation(room);
  assert.notDeepEqual(bot.state.movement.position,initial);
});

const distance=(a:{x:number;z:number},b:{x:number;z:number})=>Math.hypot(a.x-b.x,a.z-b.z);

for(const map of BOMB_MAPS){
  test(map.id+' five attackers separate on approach and still plant',()=>{
    const {room,server,start}=setup(map.id);
    server.switchTeam('h','blue');
    for(let i=0;i<5;i++) assert.ok(server.changeBot('h','red','Uzman').success);
    start();
    const [host,...bots]=[...room.players.values()];
    host.isDisconnected=true;
    const b=room.bomb!;
    let collisions=0,samples=0;
    while(room.tick<5500&&b.phase!=='planted'){
      server.tickSimulation(room);
      if(room.tick>2100&&room.tick<3000&&room.tick%12===0){
        const points=bots.map(p=>p.state.movement.position);
        for(let i=1;i<points.length;i++) for(let j=0;j<i;j++){
          samples++;
          if(distance(points[i],points[j])<1.6) collisions++;
        }
      }
    }
    assert.ok(samples>0&&collisions/samples<.05);
    assert.equal(b.phase,'planted');
  });

  test(map.id+' defender leaves B after losing A even without seeing the attacker',()=>{
    const {room,server,start}=setup(map.id);
    for(let i=0;i<2;i++) server.changeBot('h','blue','Uzman');
    start();
    const [host,backup,fallen]=[...room.players.values()];
    host.isDisconnected=true;
    const a=room.bomb!.sites![0];
    while(room.tick<4200) server.tickSimulation(room);
    assert.ok(distance(backup.state.movement.position,a)>40);
    fallen.state.movement.position={...a};
    fallen.state.hp=0;
    for(let i=0;i<3600;i++) server.tickSimulation(room);
    assert.ok(distance(backup.state.movement.position,a)<10);
    assert.equal(backup.state.weapon.shotIndex,0);
  });
}

for(const obstruction of ['none','flash','smoke','behind'] as const){
  test('Radio shares only a visible sighting, never a live target: '+obstruction,()=>{
    const {room,server,start}=setup();
    for(let i=0;i<2;i++) server.changeBot('h','blue','Uzman');
    start();
    const [host,backup,scout]=[...room.players.values()];
    const b=room.bomb!, [a,other]=b.sites!;
    host.isDisconnected=true;
    while(room.tick<4200) server.tickSimulation(room);
    host.isDisconnected=false;
    scout.state.movement.position={...a,z:a.z-1};
    scout.state.yaw=obstruction==='behind'?Math.PI:0;
    host.state.movement.position={...a,z:a.z+1};
    if(obstruction==='flash') b.players[scout.id].flashedUntil=40;
    if(obstruction==='smoke') b.grenades=[{kind:'smoke',id:'cloud',actor:'h',team:'T',
      position:{...a},velocity:{x:0,y:0,z:0},detonate:34,expires:40}];
    for(let i=0;i<16;i++) server.tickSimulation(room);
    // Moving the unseen player afterwards must not update the report.
    host.isDisconnected=true;
    host.state.movement.position={...other};
    for(let i=0;i<1260;i++) server.tickSimulation(room);
    const traveled=distance(backup.state.movement.position,other);
    assert.ok(obstruction==='none'?traveled>15:traveled<10, String(traveled));
    assert.equal(backup.state.weapon.shotIndex,0);
  });
}

test('Expert cannot snap on acquisition or track through flash or a new smoke cloud',()=>{
  const {room,server,start}=setup();
  server.changeBot('h','blue','Uzman');
  start();
  const [host,bot]=[...room.players.values()], b=room.bomb!,site=b.sites![0];
  b.phase='active';room.tick=1800;b.deadline=120;
  bot.state.movement.position={...site,z:site.z-1};
  host.state.movement.position={...site,x:site.x+1,z:site.z+1};
  bot.state.yaw=0;
  for(let i=0;i<12;i++){
    const input=bot.bot!.command(room,bot);
    assert.equal(input.yaw,0);
    assert.equal(input.fire,false);
    room.tick++;
  }
  for(let i=0;i<50;i++){
    const input=bot.bot!.command(room,bot);
    assert.ok(Math.abs(input.yaw-bot.state.yaw)<=5.2*C.dt+1e-6);
    bot.state.yaw=input.yaw;bot.state.pitch=input.pitch;room.tick++;
  }
  assert.ok(bot.state.yaw>.2);
  b.grenades=[{kind:'smoke',id:'s',actor:'h',team:'T',position:{...site},velocity:{x:0,y:0,z:0},detonate:15,expires:19}];
  for(let i=0;i<80;i++){
    const input=bot.bot!.command(room,bot);
    assert.ok(!input.ads&&!input.fire);
    room.tick++;
  }
  b.grenades=[];
  b.players[bot.id].flashedUntil=20;
  for(let i=0;i<100;i++){
    const input=bot.bot!.command(room,bot);
    assert.ok(!input.ads&&!input.fire);
    assert.equal(input.yaw,bot.state.yaw);
    room.tick++;
  }
});
