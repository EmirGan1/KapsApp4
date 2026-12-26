// Physics is still fixed at 60 Hz; network snapshots are independent.
export function snapshotInterval(playerCount){return playerCount>=8?50:1000/30}
export function criticalEvents(events){return events.some(e=>["goal","match_over","overtime","whistle"].includes(e.type))}
export function cloneMotion(snapshot){
  return {...snapshot,ball:{...snapshot.ball},players:snapshot.players.map(p=>({...p}))};
}
// Target snapshots are immutable; only the display copy is interpolated.
export function smoothMotion(current,target,dt,ageMs){
  if(!current||target.phase==="lobby"||current.phase!==target.phase||Math.hypot(target.ball.x-current.ball.x,target.ball.y-current.ball.y)>120)
    return cloneMotion(target);
  const alpha=1-Math.exp(-Math.min(.1,Math.max(.001,dt))*27);
  // Velocity is measured per fixed physics step. Extrapolate briefly between snapshots.
  const ahead=target.paused||target.phase!=="playing"?0:Math.min(1.5,Math.max(0,ageMs-16)/1000*60);
  const prevs=new Map(current.players.map(p=>[p.id,p]));
  const lerp=(a,b)=>a+(b-a)*alpha;
  const b=current.ball,t=target.ball;
  const x=lerp(b.x,t.x+t.vx*ahead),y=lerp(b.y,t.y+t.vy*ahead);
  Object.assign(current,target,{ball:b,players:target.players.map(p=>{
    const old=prevs.get(p.id);
    if(!old||Math.hypot(p.x-old.x,p.y-old.y)>120)return {...p};
    const x=lerp(old.x,p.x+p.vx*ahead),y=lerp(old.y,p.y+p.vy*ahead);return Object.assign(old,p,{x,y});
  })});
  Object.assign(b,t,{x,y});
  return current;
}
