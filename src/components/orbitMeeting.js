import { colors } from "./orbitScene.js";
export function portrait(el, parent, player, size=64) {
  const c=el(parent,"canvas","orbit-portrait");c.width=c.height=size*2;
  const g=c.getContext("2d");g.scale(size*2/80,size*2/80);
  const color=colors[player.i]||"#6ae0d9";
  g.fillStyle="#14273e";g.fillRect(0,0,80,80);
  const rr=(x,y,w,h,r,fill)=>{g.fillStyle=fill;g.beginPath();g.roundRect(x,y,w,h,r);g.fill()};
  rr(14,50,52,38,12,color);rr(24,53,32,25,7,"#293a50");
  rr(26,20,28,33,10,["#efb187","#ab6447","#ffcfaa","#77483e"][(player.look||0)%4]);
  rr(21,13,38,18,8,["#302635","#713f37","#182335"][(player.look||0)%3]);
  rr(18,29,7,15,3,color);rr(22,37,5,4,2,"#c4eaf1");
  rr(33,33,3,4,1,"#292034");rr(46,33,3,4,1,"#292034");rr(38,44,7,2,1,"#8c4d44");
  if(player.outfit===2||player.outfit===6){g.strokeStyle="#b4eeff";g.lineWidth=3;g.beginPath();g.arc(40,34,23,0,Math.PI*2);g.stroke()}
  if(player.dead){g.fillStyle="#03091499";g.fillRect(0,0,80,80);g.strokeStyle="#ff6276";g.lineWidth=7;g.beginPath();g.moveTo(20,20);g.lineTo(60,60);g.moveTo(60,20);g.lineTo(20,60);g.stroke()}
  return c;
}
export function meetingScreen(hud, r, el, button, send, previous, connected=true, leave=null) {
  const key=[r.code,r.round,r.meetingId].join(":");
  if(!previous || previous.key!==key || !previous.box.isConnected){
    hud.replaceChildren();
    const box=el(hud,"section","orbit-meeting");
    const heading=el(box,"header","meeting-heading");
    el(heading,"div","meeting-symbol","!");
    const h=el(heading,"div");el(h,"h2","","ACİL TOPLANTI");el(h,"p","meeting-reason",r.notice);
    const clock=el(heading,"strong","meeting-clock");
    if(leave)button(heading,"Çık",leave,"meeting-exit");
    const progress=el(box,"div","meeting-progress");const bar=el(progress,"div");
    const roster=el(box,"div","meeting-roster");
    const detail=el(box,"div","meeting-detail");
    const footer=el(box,"footer","meeting-footer");
    const label=el(footer,"p","meeting-status");
    const controls=el(footer,"div","meeting-buttons");
    const confirm=button(controls,"✓ Oy ver",()=>{if(previous.selected!=null){send("vote",previous.selected);previous.pending=Date.now();update(previous,previous.latest)} },"primary");
    const cancel=button(controls,"✕ İptal",()=>{previous.selected=null;update(previous,previous.latest)});
    const skip=button(controls,"Pas geç",()=>{previous.selected=0;update(previous,previous.latest)});
    const chatBox=el(detail,"div","meeting-chat");
    el(chatBox,"h3","","TARTIŞMA");const chat=el(chatBox,"div","meeting-messages");
    const row=el(chatBox,"div","meeting-compose");
    const input=el(row,"input");input.placeholder="Gördüklerini paylaş…";input.maxLength=160;
    const post=()=>{if(input.value.trim()){send("chat",input.value.trim());input.value=""}};
    input.onkeydown=e=>{if(e.key==="Enter")post()};const sendButton=button(row,"Gönder",post);
    previous={key,box,clock,bar,roster,label,confirm,cancel,skip,chat,input,sendButton,selected:null,pending:0,cards:new Map(),lastChat:""};
  }
  previous.connected=connected;update(previous,r);return previous;
  function update(m,state){
    m.latest=state;
    const discussion=state.time<state.voteAt, canVote=m.connected&&!state.dead&&!discussion&&state.vote==null;
    if(!m.connected)m.pending=0;
    const pending=!!m.pending&&Date.now()-m.pending<1600&&state.vote==null;
    const marks=new Map((state.votes||[]).map(v=>[v.id,v.voted]));
    const eligible=new Set(state.ps.filter(p=>!p.dead).map(p=>p.id));
    if(m.selected!==null&&m.selected!==0&&!eligible.has(m.selected))m.selected=null;
    m.clock.textContent=Math.max(0,Math.ceil((discussion?state.voteAt:state.until)-state.time))+" sn";
    m.bar.style.width=100*Math.max(0,Math.min(1,(state.until-state.time)/(state.meeting+state.discussion||1)))+"%";
    for(const [id,entry] of m.cards)if(!state.ps.some(p=>p.id===id)){entry.card.remove();m.cards.delete(id)}
    for(const player of state.ps){
      let entry=m.cards.get(player.id);
      if(!entry || entry.dead!==!!player.dead){
        entry?.card.remove();
        const card=el(m.roster,"button","meeting-player");card.type="button";
        portrait(el,card,player,60);
        const body=el(card,"div");el(body,"strong","",player.name);const status=el(body,"small");
        const mark=el(card,"span","vote-mark");
        card.onclick=()=>{m.selected=player.id;update(m,m.latest)};
        entry={card,status,mark,dead:!!player.dead};m.cards.set(player.id,entry);
      }
      entry.card.disabled=!canVote||pending||player.dead;
      entry.card.classList.toggle("selected",m.selected===player.id||state.vote===player.id);
      entry.card.classList.toggle("eliminated",!!player.dead);
      entry.status.textContent=player.dead?"Elendi":marks.get(player.id)?"Oy verdi":player.replacement?"Bot devraldı":player.online===false?"Bağlantı bekleniyor":"Bekliyor";
      entry.mark.textContent=player.dead?"✕":marks.get(player.id)?"✓":"○";
      entry.mark.className="vote-mark "+(player.dead?"removed":marks.get(player.id)?"voted":"");
    }
    m.label.textContent=!m.connected?"Bağlantı yeniden kuruluyor · seçimin korunuyor":state.dead?"İzleyici · oylama yapamazsın":discussion?"Tartışma sürüyor":state.vote!=null?"✓ Oyun kaydedildi":pending?"Oy gönderiliyor…":m.selected===0?"Pas geçmek için onayla":m.selected!=null?"Seçimini onayla":"Bir oyuncu seç veya pas geç";
    m.confirm.disabled=!canVote||m.selected==null||pending;
    m.cancel.disabled=!canVote||m.selected==null||pending;
    m.skip.disabled=!canVote||pending;
    m.skip.classList.toggle("selected",m.selected===0||state.vote===0);
    m.input.disabled=!m.connected||state.dead;m.sendButton.disabled=!m.connected||state.dead;
    const messages=state.chat.join("\n");
    if(m.lastChat!==messages){const atBottom=m.chat.scrollHeight-m.chat.scrollTop-m.chat.clientHeight<50;m.chat.replaceChildren();for(const text of state.chat)el(m.chat,"p","",text);if(atBottom)m.chat.scrollTop=m.chat.scrollHeight;m.lastChat=messages}
  }
}
