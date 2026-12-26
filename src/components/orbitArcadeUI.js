import {arcadeInfo,arcadeTarget,cursor} from "../shared/orbitArcade.js";
const icons=["◆","●","▲"];
export function arcadePanel(q,panel,el,button,send,close){
  const [,title,hint]=arcadeInfo(q.k);
  const b=panel(title,"arcade-panel");el(b,"p","",hint);
  const progress=el(b,"div","arcade-progress");
  for(let i=0;i<q.order.length;i++)el(progress,"div",i<q.progress?"done":"",i<q.progress?"✓":String(i+1));
  if(q.mistakes)el(b,"small","arcade-miss","Tekrar dene · "+q.mistakes+" hata");
  if(q.mode==="pulse"||q.mode==="sweep"){
    const field=el(b,"div","arcade-grid");
    const target=arcadeTarget(q,q.at);
    for(let i=0;i<9;i++){
      const done=q.mode==="sweep"&&q.order.slice(0,q.progress).includes(i),hot=i===target;
      const bt=button(field,done?"✓":hot?(q.mode==="pulse"?"⚡":"✺"):"·",()=>send("input",i),"arcade-cell "+(hot?"hot":done?"done":""));
      bt.disabled=done;bt.dataset.cell=i;
    }
  }else if(q.mode==="intercept"){
    const track=el(b,"div","arcade-track"),target=el(track,"div","arcade-target");
    target.style.left=arcadeTarget(q,q.at)+"%";el(track,"div","arcade-cursor");
    button(b,"⚡  KİLİTLE",()=>send("input",0),"arcade-fire primary");
  }else{
    const current=arcadeTarget(q,q.at)%3;
    const cargo=el(b,"div","arcade-cargo cargo-"+current,icons[current]);
    const field=el(b,"div","arcade-bins");
    for(let i=0;i<3;i++){const bt=button(field,icons[i],()=>send("input",i),"cargo-"+i);bt.dataset.bin=i}
    cargo.onpointerdown=e=>{cargo.setPointerCapture(e.pointerId);cargo.dataset.drag="1";cargo.style.transition="none";cargo.dataset.x=e.clientX;cargo.dataset.y=e.clientY;};
    cargo.onpointermove=e=>{if(cargo.dataset.drag)cargo.style.transform="translate("+ (e.clientX-Number(cargo.dataset.x))+"px,"+(e.clientY-Number(cargo.dataset.y))+"px)"};
    cargo.onpointerup=e=>{delete cargo.dataset.drag;cargo.style.transform="";const hit=[...field.children].find(x=>{const r=x.getBoundingClientRect();return e.clientX>=r.left&&e.clientX<=r.right&&e.clientY>=r.top&&e.clientY<=r.bottom});if(hit)send("input",Number(hit.dataset.bin))};
    cargo.onpointercancel=()=>{delete cargo.dataset.drag;cargo.style.transform=""};
  }
  close(b);
}
export function arcadeMeters(hud,r){
  if(r.board?.mode==="pulse"){
    const target=arcadeTarget(r.board,r.time);
    for(const bt of hud.querySelectorAll(".arcade-cell")){const hot=+bt.dataset.cell===target;bt.classList.toggle("hot",hot);bt.textContent=hot?"⚡":"·"}
  }
  const c=hud.querySelector(".arcade-cursor");if(c&&r.board?.type==="arcade")c.style.left=cursor(r.board,r.time)+"%";
}
