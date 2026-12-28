import type { StrikeRoom, StrikeServerPlayer as Player } from './kapsstrikeServer';
import type { InputCommand, MapDefinition, Vec3 } from '../games/kapsstrike/types';
import { PHYSICS as C, WEAPONS } from '../games/kapsstrike/config';
import { MAPS } from '../games/kapsstrike/maps';
import { fits, support, clamp } from '../games/kapsstrike/physics';
import { eye } from '../games/kapsstrike/combat';
import { grenadeLineClear, SMOKE_RADIUS } from '../games/kapsstrike/grenades';
import { type BombMatch, BOMB_RULES, buyBombEquipment, bombInteract, isBombPrimary } from '../games/kapsstrike/bomb';

export const names = ['Kaan','Kılıç','Poyraz','Melih','Gökay','Emirhan','Deniz','Ege','Bora'];
export const skills = {
  Kolay: { delay:.57, error:.052, turn:3.1, pause:.63, range:38 },
  Orta:  { delay:.34, error:.027, turn:4.7, pause:.39, range:52 },
  Zor:   { delay:.29, error:.021, turn:4.3, pause:.31, range:68 },
  Uzman: { delay:.235, error:.016, turn:5.2, pause:.26, range:82 },
};
export type Skill = keyof typeof skills;
const dist = (a:Vec3,b:Vec3)=>Math.hypot(a.x-b.x,a.z-b.z);
const angle = (a:number)=>Math.atan2(Math.sin(a),Math.cos(a));
const bearing = (a:Vec3,b:Vec3)=>Math.atan2(b.x-a.x,b.z-a.z);

// Weighted A* on walkable surfaces. Sample between nodes so thin walls and ramps
// count. Cache only static geometry, never positions or decisions of opponents.
type Node = { p:Vec3; cost:number; rank:number; prev?:Node };
const edges = new WeakMap<MapDefinition, Map<string,Vec3[]>>();
const key = (p:Vec3)=>[p.x,Math.round(p.y*10),p.z].join('/');
function neighbours(map:MapDefinition,p:Vec3){
  let cache=edges.get(map);
  if(!cache) edges.set(map,cache=new Map());
  const id=key(p), found=cache.get(id);
  if(found) return found;
  const list:Vec3[]=[];
  for(let i=-1;i<=1;i++) for(let j=-1;j<=1;j++){
    const x=(Math.round(p.x/.75)+i)*.75,z=(Math.round(p.z/.75)+j)*.75;
    if(Math.max(Math.abs(x),Math.abs(z))>map.bounds || (x===p.x&&z===p.z)) continue;
    let q={...p};
    for(let k=1;k<=4;k++){
      q.x=p.x+(x-p.x)*k/4; q.z=p.z+(z-p.z)*k/4;
      const y=support(map,q,q.y+C.step);
      if(q.y-y>2.6) break;
      q.y=y;
      if(!fits(map,q,C.standing)) break;
      if(k===4) list.push(q);
    }
  }
  if(cache.size<50000 && p.x%.75===0 && p.z%.75===0) cache.set(id,list);
  return list;
}
function* route(map:MapDefinition,start:Vec3,goal:Vec3,avoid?:Vec3):Generator<void,Vec3[]> {
  const open:Node[]=[{p:{...start},rank:0,cost:0}], costs=new Map<string,number>();
  let best=open[0], left=12000;
  while(open.length && left-->0){
    if(left%8===0) yield;
    let index=0;
    for(let i=1;i<open.length;i++) if(open[i].rank<open[index].rank) index=i;
    const node=open[index], last=open.pop()!;
    if(index<open.length) open[index]=last;
    if(node.cost>(costs.get(key(node.p))??Infinity)) continue;
    const remaining=dist(node.p,goal)+Math.abs(node.p.y-goal.y);
    if(remaining<dist(best.p,goal)+Math.abs(best.p.y-goal.y)) best=node;
    if(remaining<1.12) break;
    for(const p of neighbours(map,node.p)){
      const cost=node.cost+dist(node.p,p)+(avoid&&dist(avoid,p)<.45?15:0);
      const id=key(p);
      if(cost>=(costs.get(id)??Infinity)) continue;
      costs.set(id,cost);
      open.push({p,cost,rank:cost+1.6*dist(p,goal),prev:node});
    }
  }
  const path:Vec3[]=[];
  for(let n:Node|undefined=best;n?.prev;n=n.prev) path.push(n.p);
  return path.reverse();
}

// Match-local radio contains only coarse snapshots, never enemy IDs or live poses.
type Report = { area:Vec3; heard:number; expires:number; down:boolean };
type Radio = { round:number; reports:Map<string,Report>; fallen:Set<string> };
const radios=new WeakMap<BombMatch,Radio>();
function radio(b:BombMatch){
  let channel=radios.get(b);
  if(!channel||channel.round!==b.round){
    channel={round:b.round,reports:new Map(),fallen:new Set()};
    radios.set(b,channel);
  }
  return channel;
}
function report(b:BombMatch,team:string,at:Vec3,now:number,down=false){
  const channel=radio(b), old=channel.reports.get(team);
  if(old && !down && now<old.heard+(old.down?3:1.5)) return;
  const area={x:Math.round(at.x/5)*5,y:at.y,z:Math.round(at.z/5)*5};
  channel.reports.set(team,{area,heard:now+.45,expires:now+(down?19:13),down});
}

function clearSmoke(room:StrikeRoom,from:Vec3,to:Vec3){
  // Segment versus the same ellipsoid drawn by the renderer, including slopes.
  for(const g of room.bomb?.grenades??[]){
    if(g.kind!=='smoke'||g.expires===undefined||g.expires<=room.tick*C.dt) continue;
    const x=to.x-from.x,y=(to.y-from.y)/.7,z=to.z-from.z;
    const dx=g.position.x-from.x,dy=(g.position.y+1.3-from.y)/.7,dz=g.position.z-from.z;
    const t=clamp((dx*x+dy*y+dz*z)/(x*x+y*y+z*z||1),0,1);
    if(Math.hypot(x*t-dx,y*t-dy,z*t-dz)<=SMOKE_RADIUS) return false;
  }
  return true;
}
function visible(room:StrikeRoom,from:Vec3,to:Vec3){
  return clearSmoke(room,from,to)&&grenadeLineClear(MAPS[room.map],from,to);
}

export class StrikeBot {
  private round=0;
  private path:Vec3[]=[];
  private search?:Generator<void,Vec3[]>;
  private goal?:Vec3;
  private last?:Vec3;
  private check=0;
  private target?:string;
  private sight?:Vec3;
  private react=0;
  private scan=0;
  private lastSeen=0;
  private wobble=0;
  private vertical=0;
  private sample?:Vec3;
  private order=0;
  private flank=false;
  private entry?:Vec3;
  private assignment?:Vec3;
  private holdUntil=0;
  private rally?:Vec3;
  private release=0;
  private drift=0;
  private patrol=0;
  private post?:{center:Vec3;position:Vec3};
  private guard(map:MapDefinition,center:Vec3){
    if(this.post?.center===center) return this.post.position;
    for(let i=0;i<12;i++){
      const a=this.slot*2.4+i*.52;
      const r=4+(this.slot%3)*1.5;
      const point={x:center.x+Math.sin(a)*r,z:center.z+Math.cos(a)*r,y:center.y};
      point.y=support(map,point,center.y+.32);
      if(Math.abs(point.y-center.y)>1.5||!fits(map,point,C.standing)) continue;
      if(!grenadeLineClear(map,{...point,y:point.y+1.4},{...center,y:center.y+.8})) continue;
      this.post={center,position:point};
      return point;
    }
    this.post={center,position:center};
    return center;
  }
  constructor(readonly skill:Skill,readonly slot:number){}

  private buy(room:StrikeRoom,p:Player,now:number){
    const b=room.bomb!, member=b.players[p.id];
    const buy=(item:string)=>buyBombEquipment(b,p.id,item,now);
    if(!member.weapons.some(isBombPrimary)){
      if(member.money>=2700) buy('rifle');
      else if(member.money>=2200) buy('carbine');
      else if(member.money>=1200 && (this.slot%3!==2 || b.round===b.half)) buy('smg');
    }
    if(member.team==='CT' && this.slot%2===0) buy('kit');
    if(!buy('armor')) buy('halfArmor');
    if(member.team==='CT') buy('kit');
    p.state.armor=member.armor;
    p.state.weapon.inventory=[...member.weapons];
    p.state.weapon.selected=member.weapons.find(isBombPrimary)??'pistol';
  }

  private deploy(room:StrikeRoom,p:Player){
    const b=room.bomb!, map=MAPS[room.map];
    const squad=[...room.players.values()].filter(q=>q.bot&&q.team===p.team);
    this.order=squad.indexOf(p);
    this.flank=false;
    this.entry=this.assignment=this.rally=undefined;
    this.release=0;
    if(p.team!=='red') return;
    const escorts=squad.filter(q=>q.id!==b.carrier);
    const index=escorts.indexOf(p);
    this.flank=squad.length>=3&&index===(b.round-1)%escorts.length;
    // Stagger the main group. Send a support player via a second map entrance.
    this.release=this.flank?0:this.order*.77;
    const site=b.sites![(b.round-1)%b.sites!.length];
    if(index>=0&&!this.flank&&this.order%2===0){
      const routes=map.routes?.filter(r=>r.name.startsWith('T ')&&dist(r.points[r.points.length-1],site)<6);
      if(routes?.length){
        const points=routes[(b.round+this.order/2)%routes.length].points;
        this.entry=points[Math.floor(points.length*.55)];
      }
    }
  }

  private support(room:StrikeRoom,p:Player,now:number){
    const b=room.bomb!, channel=radio(b);
    for(const ally of room.players.values()){
      if(ally.team!==p.team||ally.state.hp>0||ally.isDisconnected||channel.fallen.has(ally.id)) continue;
      channel.fallen.add(ally.id);
      // A death reveals the teammate's last position, never the shooter's.
      report(b,p.team,ally.state.movement.position,now,true);
    }
    const call=channel.reports.get(p.team);
    if(!call||now<call.heard||now>call.expires) return;
    const sites=b.sites!;
    const site=sites.reduce((a,c)=>dist(a,call.area)<dist(c,call.area)?a:c);
    if(dist(site,call.area)<22) return site;
    return call.area;
  }

  // Give way in narrow lanes. Compare only friendly positions and let the
  // front player pass, with a stable tie break if two players are side by side.
  private pace(room:StrikeRoom,p:Player,next:Vec3){
    const pos=p.state.movement.position, dir=bearing(pos,next);
    for(const ally of room.players.values()){
      if(ally===p||ally.team!==p.team||ally.state.hp<=0||ally.isDisconnected) continue;
      const q=ally.state.movement.position, d=dist(q,pos);
      if(d>3.4||Math.abs(q.y-pos.y)>1.4) continue;
      const delta=bearing(pos,q)-dir;
      const ahead=Math.cos(delta)*d;
      if(Math.abs(Math.sin(delta)*d)>1.35||ahead<-.15) continue;
      if(ahead<=.15 && ally.bot && ally.bot.order>this.order) continue;
      const moving=Math.hypot(ally.state.movement.velocity.x,ally.state.movement.velocity.z)>1;
      if(moving && (d<2.45||room.tick%4!==0)) return 0;
    }
    return 1;
  }

  private destination(room:StrikeRoom,p:Player,now:number){
    const map=MAPS[room.map], b=room.bomb, pos=p.state.movement.position;
    if(!b){
      const pool=map.spawns;
      if(!this.patrol) this.patrol=1+this.slot+Math.floor(pool.length/2);
      if(dist(pos,pool[this.patrol%pool.length])<2) this.patrol++;
      return pool[this.patrol%pool.length];
    }
    const sites=b.sites!;
    if(b.position&&b.phase==='planted'){
      if(p.team==='red' && b.deadline-now<7 && !this.target)
        return map.spawns[this.slot%Math.floor(map.spawns.length/2)];
      if(p.team==='blue'){
        // Keep a single defuser, with living teammates taking over if needed.
        const first=b.action?.player??[...room.players.values()].find(q=>q.bot&&q.team==='blue'&&q.state.hp>0)?.id;
        if(first===p.id || (dist(pos,b.position)<1.9&&!b.action)) return b.position;
      }
      return this.guard(map,b.position);
    }
    const elapsed=b.phase==='buy'?0:Math.max(0,BOMB_RULES.round-b.deadline+now);
    const contact=b.phase==='active'?this.support(room,p,now):undefined;
    if(p.team==='red'){
      if(b.position){
        const retriever=[...room.players.values()].filter(q=>q.bot&&q.team==='red'&&q.state.hp>0)
          .sort((a,c)=>dist(a.state.movement.position,b.position!)-dist(c.state.movement.position,b.position!))[0];
        if(retriever===p) return b.position;
      }
      const site=sites[(b.round-1)%sites.length];
      if(b.carrier===p.id) return site;
      if(contact&&dist(contact,site)<22) this.rally=site;
      if(this.flank&&!this.rally&&elapsed<17) return this.guard(map,sites[b.round%sites.length]);
      if(this.entry&&(dist(pos,this.entry)<2||elapsed>16||this.rally)) this.entry=undefined;
      if(this.entry) return this.entry;
      return this.guard(map,site);
    }
    if(contact){
      // A lone survivor always rotates. Larger squads leave one defender on the far site.
      const defenders=[...room.players.values()].filter(q=>q.team==='blue'&&q.bot&&q.state.hp>0);
      if(defenders.length>=4&&defenders[defenders.length-1]===p&&sites.some(site=>site===contact))
        return this.guard(map,sites.find(site=>site!==contact)??contact);
      if(sites.some(site=>site===contact)){
        this.assignment=contact;
        this.holdUntil=now+15;
      }
      return this.guard(map,contact);
    }
    if(now>this.holdUntil) this.assignment=undefined;
    const rotation=Math.floor(elapsed/32);
    return this.guard(map,this.assignment??sites[(this.order+b.round+rotation)%sites.length]);
  }

  private walk(map:MapDefinition,pos:Vec3,goal:Vec3,now:number){
    const stuck=now>=this.check&&this.last&&dist(this.last,pos)<.32;
    if(now>=this.check){this.check=now+.65;this.last={...pos};}
    if(!this.goal||dist(goal,this.goal)>.4||Math.abs(goal.y-this.goal.y)>1||(!this.search&&stuck)){
      this.goal={...goal};
      this.search=route(map,pos,goal,stuck?this.path[0]:undefined);
      this.path=[];
    }
    if(this.search){
      const step=this.search.next();
      if(step.done!==true) return;
      this.path=step.value;
      this.search=undefined;
      this.last=undefined;
    }
    while(this.path.length&&dist(pos,this.path[0])<.31) this.path.shift();
    return this.path[0]??goal;
  }

  command(room:StrikeRoom,p:Player):InputCommand {
    const {tick,bomb:b}=room, now=tick*C.dt, s=p.state, pos=s.movement.position;
    const cmd:InputCommand={tick,sequence:tick,moveX:0,moveZ:0,yaw:s.yaw,pitch:s.pitch,
      jump:false,sprint:false,crouch:false,fire:false,reload:false,ads:false};
    if(s.hp<=0||b?.phase==='result'){this.goal=this.target=this.sight=this.sample=undefined;return cmd;}
    if(b&&this.round!==b.round){
      this.round=b.round;this.goal=this.target=this.sight=this.sample=undefined;
      this.deploy(room,p);
      if(b.phase==='buy') this.buy(room,p,now);
    }
    const blind=(b?.players[p.id]?.flashedUntil??0)>now;
    if(blind){
      this.target=this.sight=this.sample=undefined;
      this.scan=tick+12;
      return cmd;
    }
    const goal=this.destination(room,p,now);
    if(b?.phase==='buy'){
      this.walk(MAPS[room.map],pos,goal,now);
      return cmd;
    }
    const skill=skills[this.skill], from=eye(s), w=s.weapon, gun=WEAPONS[w.selected];
    if(this.sample&&!clearSmoke(room,from,this.sample)){
      this.target=this.sight=this.sample=undefined;
    }
    if(tick>=this.scan){
      this.scan=tick+12+this.slot%4;
      let observed:Vec3|undefined;
      let nearest=Math.min(skill.range,gun.range), id:string|undefined;
      for(const q of room.players.values()){
        if(q===p||q.isDisconnected||q.state.hp<=0||(p.team!=='none'&&p.team===q.team)) continue;
        const to=eye(q.state);to.y-=.31;
        const d=dist(from,to);
        if(d>nearest||Math.abs(angle(bearing(from,to)-s.yaw))>1.17||!visible(room,from,to)) continue;
        nearest=d;id=q.id;observed=to;
      }
      if(id&&observed){
        if(b?.phase==='active') report(b,p.team,{...observed,y:observed.y-1.31},now);
        // One visual sample of tracking lag. Moving targets can beat the aim.
        const acquired=this.target!==id;
        if(acquired) this.react=now+skill.delay*(.9+Math.random()*.3);
        this.sight=acquired?observed:this.sample;
        this.sample=observed;
        this.lastSeen=now;
        if(acquired||tick>=this.drift){
          const error=skill.error+Math.min(.047,.21/Math.max(1,nearest));
          this.wobble=(Math.random()*2-1)*error;
          this.vertical=(Math.random()*2-1)*error*.67;
          this.drift=tick+24+Math.floor(Math.random()*14);
        }
      }else{
        this.sample=undefined;
      }
      this.target=id;
    }
    const near=dist(pos,goal)<1.45&&Math.abs(goal.y-pos.y)<1.9;
    const acting=b?.action?.player===p.id;
    if(b&&(acting||(!this.target||b.deadline-now<11)&&near&&(!this.post||goal!==this.post.position))){
      if(acting||Math.hypot(s.movement.velocity.x,s.movement.velocity.z)<.65)
        bombInteract(b,p.id,true,now);
      if(b.action?.player===p.id) return cmd;
    }
    if(this.target&&this.path.length&&dist(pos,this.path[0])>1.8) this.goal=undefined;
    // Avoid turning on the very frame a new opponent first becomes visible.
    if(this.target&&now<this.react-skill.delay*.45) return cmd;
    const aim=this.sight&&(this.target||now-this.lastSeen<.62)?this.sight:undefined;
    const next=near||aim?undefined:this.walk(MAPS[room.map],pos,goal,now);
    const watch=near&&this.post?.position===goal?bearing(pos,this.post.center)+Math.sin(now*1.6+this.slot)*1.25:undefined;
    const yaw=aim?bearing(from,aim)+this.wobble:next?bearing(pos,next):(watch??s.yaw+C.dt*.55);
    const pitch=aim?Math.atan2(from.y-aim.y,dist(from,aim))+this.vertical:0;
    const limit=skill.turn*C.dt;
    const response=aim ? .095 : 1;
    cmd.yaw=angle(s.yaw+clamp(angle(yaw-s.yaw)*response,-limit,limit));
    cmd.pitch=s.pitch+clamp((pitch-s.pitch)*response,-limit,limit);
    if(next){
      const delta=bearing(pos,next)-cmd.yaw;
      const attacking=b?.phase==='active'&&p.team==='red'&&!b.position;
      const waiting=attacking&&BOMB_RULES.round-b.deadline+now<this.release;
      const speed=waiting?0:attacking?this.pace(room,p,next):1;
      cmd.moveX=Math.sin(delta)*speed;cmd.moveZ=Math.cos(delta)*speed;
    }
    if(this.target&&aim&&now>=this.react){
      const burst=(now-this.react)%(.29+skill.pause)<.29;
      cmd.ads=true;
      cmd.moveX=burst?0:Math.sin(now*4+this.slot)*.55;
      cmd.fire=burst&&tick>=w.nextFire&&!w.reloadUntil&&!w.triggerHeld
        &&Math.abs(angle(yaw-cmd.yaw))<.055&&Math.abs(pitch-cmd.pitch)<.045
        &&visible(room,from,aim)&&!!this.sample&&clearSmoke(room,from,this.sample);
    }
    cmd.reload=!this.target&&w.ammo[w.selected]<gun.capacity*.42;
    return cmd;
  }
}
