import { maps, dist, visible } from "../shared/orbit.js";

// Keep observations out of room snapshots, including during reconnect.
const discussions = new WeakMap();
const zone = (r,p) => maps[r.map].nodes.reduce((a,b)=>dist(a,p)<dist(b,p)?a:b);
const find = (r,id) => r.ps.find(q=>q.id===id);
const choose = list => list[Math.floor(Math.random()*list.length)];

export function observe(r,p) {
  if(p.dead || r.time < (p.observeAt || 0)) return;
  p.observeAt=r.time+.45;
  const near=r.ps.filter(q=>q!==p&&!q.dead&&dist(p,q)<340&&visible(r,p,q))
    .sort((a,b)=>dist(p,a)-dist(p,b))[0];
  if(near) p.lastSeenPlayer={id:near.id,place:zone(r,near).name,time:r.time};
  if(p.spy || p.clue?.direct)return;
  const body=r.bodies.find(b=>visible(r,p,b));
  if(body && near && dist(body,near)<155)
    p.clue={id:near.id,place:zone(r,body).name,victim:body.id,time:r.time};
}

export function witness(r,b,killer,victim){
  b.clue={id:killer.id,victim:victim.id,place:zone(r,victim).name,direct:true,time:r.time};
}

export function beginDiscussion(r,caller,body){
  const bots=r.ps.filter(p=>p.bot&&!p.dead);
  const d={claims:[],said:new Set(),queue:[],next:r.time+.65,caller:caller.id,
    place:body&&zone(r,body).name,victim:body&&find(r,body.id)?.name};
  discussions.set(r,d);
  for(const b of bots){
    if(b.clue && (find(r,b.clue.id)?.dead || (!b.clue.direct&&r.time-b.clue.time>12)))b.clue=null;
    b.decideAt=r.voteAt+Math.min(r.meeting-1,7+Math.random()*Math.min(12,r.meeting*.45));
    b.replyAt=0;
    d.queue.push(b);
  }
  const priority=b=>b.clue?.direct?0:b===caller?1:b.clue?2:3;
  d.queue.sort((a,b)=>priority(a)-priority(b));
}

function speak(r,d,b,line){
  r.chat=[...r.chat,b.name+" • "+line].slice(-24);
  d.said.add(line);
  d.next=r.time+1.3+Math.random()*.85;
}

export function listen(r,p,message){
  const d=discussions.get(r);
  if(!d)return;
  const text=message.toLocaleLowerCase("tr");
  const words=new Set(text.split(/[^\p{L}\p{N}_]+/u));
  const has=(...terms)=>terms.some(t=>words.has(t));
  const named=r.ps.filter(q=>q!==p&&!q.dead&&words.has(q.name.toLocaleLowerCase("tr")));
  const uncertain=text.includes("?")||has("kim","mi","mı","mu","mü","acaba","belki","olabilir","galiba","sanki","emin","bilmiyorum","sanırım");
  const denial=has("değil","degil","değildi","vurmadı","öldürmedi","görmedim","sanmıyorum","masum","yanıldım");
  if(named.length===1&&!uncertain){
    const id=named[0].id;
    if(denial)d.claims=d.claims.filter(c=>c.by!==p.id||c.id!==id);
    else if(has("katil","öldürdü","saldırdı","vurdu")){
      d.claims=d.claims.filter(c=>c.by!==p.id);
      d.claims.push({by:p.id,id});
    }
  }
  const asked=named.find(q=>q.bot) || (/nerede|nerde|gören|kim gördü/.test(text)&&d.queue[0]);
  if(asked && !asked.replyAt){
    asked.replyAt=r.time+1;
    d.queue=[asked,...d.queue.filter(b=>b!==asked)];
    d.next=Math.max(d.next,asked.replyAt);
  }
}

function choice(r,d,b){
  const candidates=r.ps.filter(q=>!q.dead&&q!==b&&(!b.spy||!q.spy));
  if(b.clue?.direct && candidates.some(q=>q.id===b.clue.id))return b.clue.id;
  const scores=candidates.map(q=>{
    const claims=d.claims.filter(c=>c.id===q.id&&c.by!==b.id);
    // Two reports of proximity are still only circumstantial evidence.
    const direct=claims.filter(c=>!c.near);
    const support=new Set(direct.map(c=>c.by)).size;
    const nearby=b.clue?.id===q.id || claims.some(c=>c.near);
    return {id:q.id,score:support+Number(nearby)};
  }).sort((a,b)=>b.score-a.score);
  if(scores[0]?.score>=2 && scores[0].score!==scores[1]?.score)return scores[0].id;
  if(b.spy)return candidates.find(q=>d.claims.some(c=>c.by===q.id&&c.id===b.id))?.id ?? choose(candidates)?.id ?? 0;
  return 0;
}

export function discuss(r,alive){
  const d=discussions.get(r);
  if(!d)return;
  if(r.time>=d.next && d.queue.length && d.said.size<8){
    const b=d.queue.shift(), c=b.clue, seen=b.lastSeenPlayer;
    const here=zone(r,b).name, accused=d.claims.find(x=>x.id===b.id);
    let line;
    if(c && !d.claims.some(x=>x.by===b.id)){
      const who=find(r,c.id).name, victim=find(r,c.victim).name;
      line=c.direct && c.previous ? `Önceki olayda ${victim} düşerken ${who} vurdu. Yer ${c.place}. Oyum hâlâ ona.` : c.direct?choose([
        here===c.place ? `Önümde oldu! Vuran ${who}. ${victim} düştüğünde ${c.place} tarafındaydım.` :
          `${c.place} tarafında ${who} vurdu, gözümle gördüm. Oyum ona.`,
        `${victim} düşerken oradaydım. Vuran ${who}, yer ${c.place}.`
      ]):`${c.place} tarafında cesedin yanında ${who} vardı. Vurduğunu görmedim.`;
      if(d.said.has(line))line=c.direct
        ? `Ben de gördüm, ${c.place} tarafında ${victim} düştü. Vuran ${who}.`
        : `Ben de ${who} ile cesedin orada karşılaştım.`;
      if(!d.said.has(line))d.claims.push({by:b.id,id:c.id,near:!c.direct});
    }else if(accused){
      line=choose([`${find(r,accused.by).name}, emin misin? Ben ${here} tarafındaydım.`,`Ben mi? ${here} civarındaydım, başka gören var mı?`]);
    }else if(b.id===d.caller&&d.place){
      line=`${d.victim} yerdeydi, ${d.place} tarafında buldum. Oradan geçen oldu mu?`;
    }else if(seen&&r.until-r.discussion-r.meeting-seen.time<12){
      const q=find(r,seen.id);
      line=q.dead?`${q.name} az önce ${seen.place} yakınındaydı. Sonra ne oldu?`:
        `${seen.place} tarafında ${q.name} ile karşılaştım. Sen kimi gördün?`;
    }else if(b.replyAt || !d.said.size){
      line=`Ben ${here} tarafındaydım. ${r.alert===1?"Işıklar gidince pek bir şey göremedim.":"Saldırıyı görmedim."}`;
    }else if(d.claims.length && !b.spy){
      const id=b.vote??choice(r,d,b);
      line=id?`Duyduklarıma göre ben de ${find(r,id).name} diyorum.`:
        choose(["Başka gören var mı? Tek kişinin sözüyle oy vermeyeyim.","Ben emin olamadım, şimdilik pas."]);
    }else if(!d.place)line=choose(["Toplantıyı niye çağırdık?","Bir şey gören mi var?"]);
    if(line&&!d.said.has(line))speak(r,d,b,line);
  }
  for(const b of alive)if(b.bot&&b.vote===null&&r.time>=r.voteAt&&r.time>=(b.decideAt??r.until-1))
    b.vote=choice(r,d,b);
}
