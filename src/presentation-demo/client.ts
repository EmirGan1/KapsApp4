import { io, type Socket } from 'socket.io-client';

type Person={id:string;name:string};
type Friendship={sender:string;receiver:string;accepted:number};
type Game={id:string;kind:'chess'|'ttt';p1:string;p2:string;turn:string;board:string;status:string;winner:string|null};
type Workspace={user:Person;people:Person[];friends:Friendship[];messages:Array<{id:number;sender:string;recipient:string|null;body:string;name:string}>;materials:Array<{title:string;subject:string;content:string}>;progress:Array<{card:string;attempts:number;correct:number}>;games:Game[];expiresAt:number};
type Card={id:string;de:string;level:string;options:string[]};
const el=<T extends HTMLElement=HTMLElement>(id:string)=>document.getElementById(id) as T;
const input=(id:string)=>el<HTMLInputElement>(id).value;
const select=(id:string)=>el<HTMLSelectElement>(id).value;
const setHidden=(id:string,hidden:boolean)=>{el(id).hidden=hidden;};
const notice=(message:string)=>{el('notice').textContent=message;};
let token='';try{token=sessionStorage.getItem('kaps-presentation-demo-session')??'';}catch{}
let socket:Socket|null=null, data:Workspace|null=null, deck:Card[]=[], cursor=0, selectedGame='', from='', tab='chat', answered=false;
let refreshTimer:ReturnType<typeof setTimeout>|undefined, generation=0, active=false, refreshing=false, refreshAgain=false, instance:string|null=null;
function save(t:string){token=t;try{if(t)sessionStorage.setItem('kaps-presentation-demo-session',t);else sessionStorage.removeItem('kaps-presentation-demo-session');}catch{}}
function clearSession(){
  generation++;socket?.disconnect();socket=null;save('');data=null;deck=[];cursor=0;answered=false;selectedGame='';from='';
  for(const id of ['messages','people','material-list','game-list','game-board','answers','question','feedback','progress'])el(id).replaceChildren();
  for(const id of ['message','title','subject','content','alias'])el<HTMLInputElement>(id).value='';
  el('identity').textContent='';setHidden('logout',true);setHidden('workspace',true);
}
function closed(){active=false;clearSession();setHidden('join',true);setHidden('closed',false);notice('Deneme sona erdi.');}
async function api(path:string, body?:unknown):Promise<any>{
  const epoch=generation;
  const headers=new Headers();if(token)headers.set('Authorization','Bearer '+token);
  if(body!==undefined)headers.set('Content-Type','application/json');
  const res=await fetch(path,{method:body===undefined?'GET':'POST',headers,body:body===undefined?undefined:JSON.stringify(body),credentials:'omit',cache:'no-store',signal:AbortSignal.timeout(8000)});
  if(epoch!==generation)throw new Error('Oturum değişti.');
  if(res.status===410){closed();throw new Error('Deneme sona erdi.');}
  if(res.status===401){clearSession();setHidden('join',!active);throw new Error('Oturum sona erdi. Yeni hesap aç.');}
  const result=await res.json();
  if(!res.ok)throw new Error(result.error||'İşlem başarısız.');
  return result;
}
function node<K extends keyof HTMLElementTagNameMap>(tag:K,text?:string,cls?:string){
  const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;
}
function button(text:string,action:()=>void|Promise<void>){
  const b=node('button',text);b.type='button';b.addEventListener('click',()=>{b.disabled=true;Promise.resolve().then(action).catch(report).finally(()=>{b.disabled=false;});});return b;
}
function report(e:unknown){notice(e instanceof Error?e.message:'İşlem başarısız.');}
function name(id:string){return id===data?.user.id?data.user.name:data?.people.find(p=>p.id===id)?.name??'Katılımcı';}
function isFriend(id:string){return data?.friends.some(f=>f.accepted===1&&[f.sender,f.receiver].includes(id))??false;}
function updateSelect(id:string,items:Array<{id:string;name:string}>,all?:string){
  const s=el<HTMLSelectElement>(id),old=s.value;s.replaceChildren();
  if(all!==undefined){const o=node('option',all);o.value='';s.append(o);}
  for(const p of items){const o=node('option',p.name);o.value=p.id;s.append(o);}
  if([...s.options].some(o=>o.value===old))s.value=old;
}
async function action(path:string,body:unknown){await api(path,body);await refresh();}
function setTab(next:string){tab=next;document.querySelectorAll<HTMLElement>('[data-page]').forEach(x=>{x.hidden=x.id!==tab;});document.querySelectorAll<HTMLElement>('nav [data-tab]').forEach(x=>x.setAttribute('aria-current',String(x.dataset.tab===tab)));if(tab==='german')renderCard();}
function render(){
  if(!data)return;
  el('identity').textContent=data.user.name;setHidden('logout',false);setHidden('join',true);setHidden('closed',true);setHidden('workspace',false);
  const accepted=data.people.filter(p=>isFriend(p.id));
  updateSelect('recipient',accepted,'Genel sohbet');updateSelect('opponent',accepted);
  const msg=el('messages'),wasBottom=msg.scrollHeight-msg.scrollTop-msg.clientHeight<48;
  msg.replaceChildren(...data.messages.map(m=>{const row=node('div',undefined,'message');row.append(node('strong',m.name+(m.recipient?' → '+name(m.recipient):'')+': '),document.createTextNode(m.body));return row;}));
  if(wasBottom)msg.scrollTop=msg.scrollHeight;
  const people=el('people');people.replaceChildren();
  if(!data.people.length)people.append(node('p','Başka bir katılımcı kayıt olduğunda burada görünecek.'));
  for(const p of data.people){
    const item=node('div',p.name,'item'),f=data.friends.find(f=>[f.sender,f.receiver].includes(p.id));
    if(!f)item.append(button('Arkadaş ekle',()=>action('/api/friends',{action:'request',target:p.id})));
    else if(f.accepted)item.append(node('span',' · Arkadaş'),button('Kaldır',()=>action('/api/friends',{action:'remove',target:p.id})));
    else if(f.receiver===data.user.id)item.append(button('Kabul et',()=>action('/api/friends',{action:'accept',target:p.id})),button('Reddet',()=>action('/api/friends',{action:'remove',target:p.id})));
    else item.append(node('span',' · Bekliyor'),button('İptal et',()=>action('/api/friends',{action:'remove',target:p.id})));
    people.append(item);
  }
  el('material-list').replaceChildren(...data.materials.map(m=>{const item=node('article',undefined,'item');item.append(node('h3',m.title),node('small',m.subject),node('p',m.content));return item;}));
  el('progress').textContent='Doğru: '+data.progress.reduce((sum,p)=>sum+p.correct,0)+' / '+data.progress.reduce((sum,p)=>sum+p.attempts,0);
  const list=el('game-list');list.replaceChildren();
  if(!data.games.length)list.append(node('p','Henüz oyun yok.'));
  for(const g of data.games){
    const row=node('div',(g.kind==='chess'?'Satranç':'XOX')+' · '+name(g.p1)+' / '+name(g.p2)+' · '+(g.status==='pending'?'Davet':g.status==='finished'?'Bitti':'Oynanıyor'),'item');
    if(g.status==='pending'&&g.p2===data.user.id)row.append(button('Oyunu kabul et',()=>action('/api/games/'+g.id+'/accept',{})));
    if(g.status!=='pending')row.append(button('Tahtayı aç',()=>{selectedGame=g.id;from='';renderBoard();}));
    list.append(row);
  }
  renderBoard();
}
function renderBoard(){
  const box=el('game-board'),g=data?.games.find(g=>g.id===selectedGame);
  box.replaceChildren();if(!g||!data)return;
  const mine=g.status==='active'&&g.turn===data.user.id;
  box.append(node('h3',g.status==='finished'?(g.winner?'Kazanan: '+name(g.winner):'Berabere'):mine?'Sıra sende':'Rakibin sırası'));
  const grid=node('div',undefined,'board '+g.kind);
  if(g.kind==='ttt'){
    [...g.board].forEach((mark,index)=>{const b=button(mark==='.'?'·':mark,()=>action('/api/games/'+g.id+'/move',{index}));b.className='square';b.disabled=!mine||mark!=='.';b.setAttribute('aria-label','Kare '+(index+1));grid.append(b);});
  }else{
    const pieces:Record<string,string>={K:'♔',Q:'♕',R:'♖',B:'♗',N:'♘',P:'♙',k:'♚',q:'♛',r:'♜',b:'♝',n:'♞', '.':'·'};
    const board=g.board.split(' ')[0].split('/').map(row=>row.replace(/[1-8]/g,n=>'.'.repeat(Number(n))));
    const black=g.p2===data.user.id;
    for(let r=0;r<8;r++)for(let c=0;c<8;c++){
      const rr=black?7-r:r,cc=black?7-c:c,square='abcdefgh'[cc]+(8-rr),piece=board[rr][cc];
      const b=button(pieces[piece],async()=>{
        if(!from){if(piece==='.'||((piece===piece.toUpperCase())===black))return;from=square;renderBoard();return;}
        if(from===square){from='';renderBoard();return;}
        const prior=from;from='';await action('/api/games/'+g.id+'/move',{from:prior,to:square,promotion:'q'});
      });
      b.className='square '+((rr+cc)%2?'dark':'light')+(from===square?' selected':'');b.disabled=!mine;b.setAttribute('aria-label',square);grid.append(b);
    }
  }
  box.append(grid);
}
function renderCard(){
  const level=select('level'),cards=deck.filter(c=>c.level===level),card=cards[cursor%Math.max(1,cards.length)];
  if(!card){el('question').textContent='Alıştırmalar yükleniyor…';return;}
  el('question').textContent=card.de;
  el('answers').replaceChildren(...card.options.map(answer=>{
    const b=button(answer,async()=>{
      if(answered)return;answered=true;
      for(const child of el('answers').querySelectorAll('button'))child.disabled=true;
      try{const r=await api('/api/german/answer',{id:card.id,answer});el('feedback').textContent=(r.correct?'Doğru! ':'Doğru cevap: '+r.answer+'. ')+r.example+' — '+r.translation;await refresh();}
      catch(e){answered=false;renderCard();throw e;}
    });b.disabled=answered;return b;
  }));
}
async function refresh(){
  if(!token)return;
  if(refreshing){refreshAgain=true;return;}
  refreshing=true;
  try{data=await api('/api/workspace');render();}
  finally{refreshing=false;if(refreshAgain){refreshAgain=false;scheduleRefresh();}}
}
function scheduleRefresh(){clearTimeout(refreshTimer);refreshTimer=setTimeout(()=>void refresh().catch(report),300);}
async function connect(){
  await refresh();
  deck=await api('/api/german/cards');renderCard();
  socket?.disconnect();
  socket=io({transports:['websocket'],auth:{token},reconnectionAttempts:8});
  socket.on('changed',scheduleRefresh);socket.on('connect',()=>{notice('Deneme bağlantısı aktif.');scheduleRefresh();});
  socket.on('connect_error',()=>{notice('Canlı bağlantı kesildi. Yeniden deneniyor.');});
  socket.on('disconnect',()=>{void checkStatus();});
}
async function checkStatus(){
  try{
    const s=await api('/api/status');active=Boolean(s.active);
    if(!active){instance=null;closed();return;}
    if(instance && instance!==s.generation)clearSession();
    instance=s.generation;
    setHidden('closed',true);
    if(!token){setHidden('join',false);notice('Deneme açık. Geçici bir hesap oluştur.');}
    else if(!data)await connect();
  }catch(e){clearSession();setHidden('join',true);setHidden('closed',false);report(e);}
}
function bindForm(id:string,fn:()=>Promise<void>){
  el<HTMLFormElement>(id).addEventListener('submit',e=>{e.preventDefault();const b=el(id).querySelector('button')!;if(b.disabled)return;b.disabled=true;fn().catch(report).finally(()=>{b.disabled=false;});});
}
bindForm('register',async()=>{const r=await api('/api/register',{name:input('alias')});instance=r.generation;save(r.token);await connect();});
bindForm('chat-form',async()=>{await action('/api/chat',{body:input('message'),recipient:select('recipient')||null});el<HTMLInputElement>('message').value='';});
bindForm('material-form',async()=>{await action('/api/materials',{title:input('title'),subject:input('subject'),content:el<HTMLTextAreaElement>('content').value});el<HTMLFormElement>('material-form').reset();});
bindForm('game-form',async()=>{await action('/api/games',{target:select('opponent'),kind:select('kind')});});
el('logout').addEventListener('click',()=>{void api('/api/logout',{}).catch(()=>{}).finally(()=>{clearSession();void checkStatus();});});
document.querySelectorAll<HTMLElement>('nav [data-tab]').forEach(b=>b.addEventListener('click',()=>setTab(b.dataset.tab!)));
el('level').addEventListener('change',()=>{cursor=0;answered=false;el('feedback').textContent='';renderCard();});
el('next-card').addEventListener('click',()=>{cursor++;answered=false;el('feedback').textContent='';renderCard();});
setTab('chat');void checkStatus();setInterval(()=>void checkStatus(),5000);
