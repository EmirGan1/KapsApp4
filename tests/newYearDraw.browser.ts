import assert from 'node:assert/strict';
import express from 'express';
import {createClient} from '@libsql/client';
import {Server} from 'socket.io';
import {createServer} from 'vite';
import {chromium} from 'playwright';
import {initNewYearDrawTables,registerNewYearDrawRoutes} from '../src/server/newYearDraw';

// All operations target an isolated, ephemeral DB, never a production draw.
const db=createClient({url:':memory:'});
await db.execute("CREATE TABLE users(id INTEGER PRIMARY KEY,username TEXT,token TEXT,avatar TEXT,color TEXT,roles TEXT,is_admin INTEGER,isBanned INTEGER DEFAULT 0,is_banned INTEGER DEFAULT 0,status TEXT DEFAULT 'approved')");
await db.execute('CREATE TABLE user_sessions(user_id INTEGER,token TEXT,expires_at TEXT)');
await db.execute('CREATE TABLE notifications(id INTEGER PRIMARY KEY AUTOINCREMENT,user_id INTEGER,type TEXT,content TEXT,read INTEGER,created_at TEXT)');
for(let id=1;id<=26;id++)await db.execute({sql:'INSERT INTO users(id,username,token) VALUES(?,?,?)',args:[id,id===1?'emirgan':id===2?'ugur':`student${id}`,`test-token-${id}`]});
await initNewYearDrawTables(db);
const seeded=(await db.execute('SELECT id FROM new_year_draw_participants ORDER BY display_order,id')).rows;
for(let i=0;i<seeded.length;i++)await db.execute({sql:'UPDATE new_year_draw_participants SET included=?,user_id=? WHERE id=?',args:[i<3?1:0,i<3?i+1:null,seeded[i].id]});
const app=express();app.use(express.json());
const vite=await createServer({logLevel:'error',server:{host:'127.0.0.1',port:0},plugins:[{name:'draw-fixture',configureServer(server){
 server.middlewares.use('/api',(req,res,next)=>{req.url='/api'+req.url;app(req as any,res as any,next);});
 server.middlewares.use(async(req,res,next)=>{if(!req.url?.startsWith('/__draw'))return next();res.setHeader('Content-Type','text/html');res.end(await server.transformIndexHtml(req.url,'<meta name="viewport" content="width=device-width,initial-scale=1"><div id="root"></div><script type="module" src="/tests/newYearDraw.fixture.tsx"></script>'));});
}}]});
const io=new Server(vite.httpServer!);
io.on('connection',socket=>{const id=Number(String(socket.handshake.auth.token).replace('test-token-',''));if(id>=1&&id<=26)socket.join(`dm-user:${id}`);});
registerNewYearDrawRoutes(app,db,io);
await vite.listen();
const base=`http://127.0.0.1:${(vite.httpServer!.address() as any).port}`;
const browser=await chromium.launch();
const errors:string[]=[];
async function open(id:number,mobile:boolean,home=false){
 const context=await browser.newContext({viewport:mobile?{width:390,height:844}:{width:1365,height:900},isMobile:mobile,hasTouch:mobile});
 await context.addInitScript((id)=>{localStorage.setItem('lan_token',`test-token-${id}`);localStorage.setItem('kapsapp_token','wrong-legacy-token');},id);
 await context.addInitScript(()=>{
   (window as any).drawAudioStarts=[];
   const start=AudioBufferSourceNode.prototype.start;
   AudioBufferSourceNode.prototype.start=function(when=0,offset=0,duration?:number){
     (window as any).drawAudioStarts.push({duration:this.buffer?.duration});
     if(duration===undefined)start.call(this,when,offset);else start.call(this,when,offset,duration);
   };
 });
 const page=await context.newPage();page.setDefaultTimeout(120000);page.on('pageerror',e=>errors.push(e.message));
 await page.goto(`${base}/__draw?user=${id}${home?'&home=1':''}`);return page;
}
const api=async(path:string,id:number,body?:unknown)=>{const r=await fetch(base+path,{method:body===undefined?'GET':'POST',headers:{Authorization:`Bearer test-token-${id}`,'Content-Type':'application/json'},...(body===undefined?{}:{body:JSON.stringify(body)})});return{status:r.status,data:await r.json()};};
try{
 const root=await open(1,true,true);
 await root.getByText('3 Katılımcı',{exact:true}).waitFor();
 await root.getByRole('button',{name:'Çekiliş Sahnesine Git'}).click();
 await root.getByRole('button',{name:'Sesi Aç',exact:true}).click();
 await root.getByRole('button',{name:'Sesi Kapat',exact:true}).waitFor();
 const soundLevel=root.getByRole('slider',{name:'Çekiliş ses seviyesi'});
 await soundLevel.focus();await soundLevel.press('Home');assert.equal(await soundLevel.inputValue(),'0');
 await soundLevel.press('End');assert.equal(await soundLevel.inputValue(),'100');
 await root.getByRole('button',{name:/Katılımcı Yönetimi/}).click();
 const management=root.getByRole('region',{name:'Katılımcı Hesap Yönetimi'});
 await management.getByLabel('Çekilişe eklenecek hesap').selectOption('4');
 await management.getByRole('button',{name:'Çekilişe Ekle',exact:true}).click();
 await root.getByText('4 Katılımcı',{exact:true}).waitFor();
 const added=(await api('/api/new-year-draw/state',1)).data.participants.find((p:any)=>p.assignedUserId===4);
 const addedRow=management.locator(`[data-managed-participant-id="${added.id}"]`);
 await addedRow.getByRole('button',{name:'Çekilişten Çıkar',exact:true}).click();
 await root.getByText('3 Katılımcı',{exact:true}).waitFor();
 await addedRow.getByRole('button',{name:'Çekilişe Dahil Et',exact:true}).click();
 await root.getByText('4 Katılımcı',{exact:true}).waitFor();
 await addedRow.getByRole('button',{name:'Çekilişten Çıkar',exact:true}).click();
 await root.getByText('3 Katılımcı',{exact:true}).waitFor();
 const ownId=Number(seeded[0].id);
 const ownRow=management.locator(`[data-managed-participant-id="${ownId}"]`);
 await ownRow.getByRole('button',{name:/atamasını kaldır/}).click();
 await root.waitForFunction(()=>Array.from(document.querySelectorAll('button')).some(b=>b.textContent?.includes('Resmi Çekilişi Başlat')&&b.disabled));
 await ownRow.getByRole('button',{name:'Hesap Seç',exact:false}).click();
 await ownRow.getByPlaceholder('Kullanıcı adı ara (@username)...').fill('emirgan');
 await ownRow.getByRole('button').filter({hasText:'@emirgan'}).click();
 await root.getByRole('button',{name:'Paneli Kapat'}).click();
 await root.getByRole('button',{name:'Resmi Çekilişi Başlat',exact:true}).click();
 await root.getByRole('button',{name:'Vazgeç',exact:true}).click();
 assert.equal((await api('/api/new-year-draw/state',1)).data.status,'waiting');
 await root.getByTitle('Sunum Modu (Tam Ekran)').click();
 await root.getByTitle('Tam Ekrandan Çık').first().click();
 await root.getByTitle('Sunum Modu (Tam Ekran)').waitFor();
 console.log('PASS mobile: home summary, add/remove/reinclude, assign/unassign, disabled start and confirmation cancellation');
 await root.evaluate(()=>(window as any).drawAudioStarts=[]);
 await root.getByRole('button',{name:'Deneme Çekilişi',exact:true}).click();
 await root.getByRole('button',{name:'Deneme Eşini Gör',exact:true}).first().click();
 await root.getByRole('dialog',{name:'Yılbaşı Çekilişindeki Eşin!'}).waitFor();
 await root.waitForFunction(()=>(window as any).drawAudioStarts.length>=8);
 await root.getByRole('button',{name:'Gizle ve Kapat'}).click();
 await root.getByRole('button',{name:'Sesi Kapat',exact:true}).click();
 const startsBeforeMutedRestart=await root.evaluate(()=>(window as any).drawAudioStarts.length);
 await root.getByRole('button',{name:'Demoyu Yeniden Başlat'}).click();
 await root.getByRole('button',{name:'Resmi Sahneye Dön'}).click();
 assert.equal(await root.evaluate(()=>(window as any).drawAudioStarts.length),startsBeforeMutedRestart);
 await root.getByRole('button',{name:'Sesi Aç',exact:true}).click();
 await root.getByRole('button',{name:'Sesi Kapat',exact:true}).waitFor();
 await root.evaluate(()=>(window as any).drawAudioStarts=[]);
 assert.equal((await api('/api/new-year-draw/state',1)).data.status,'waiting');
 assert.equal(Number((await db.execute('SELECT COUNT(*) c FROM new_year_draw_recipients')).rows[0].c),0);
 console.log('PASS demo: preview, private modal, restart and reset leave official results untouched');
 // Restore the full 24-person roster for the real-day dress rehearsal.
 for(let index=3;index<24;index++) {
   const participantId=Number(seeded[index].id);
   assert.equal((await api('/api/new-year-draw/assign',1,{participantId,userId:index+2})).status,200);
   const include=await fetch(`${base}/api/new-year-draw/participants/${participantId}`,{
     method:'PATCH',headers:{Authorization:'Bearer test-token-1','Content-Type':'application/json'},body:JSON.stringify({included:true})});
   assert.equal(include.status,200);
 }
 assert.equal((await api('/api/new-year-draw/state',1)).data.participantCount,24);
 const ugur=await open(2,false),member=await open(3,true),outsider=await open(26,false);
 // Missing audio must never break the draw. The user can retry loading it.
 await member.route('**/audio/new-year-draw/**',route=>route.abort());
 await member.getByRole('button',{name:'Sesi Aç',exact:true}).click();
 await member.getByRole('status').filter({hasText:'Ses yüklenemedi'}).waitFor();
 await member.unroute('**/audio/new-year-draw/**');
 await member.getByRole('button',{name:'Sesi Aç',exact:true}).click();
 await member.getByRole('button',{name:'Sesi Kapat',exact:true}).waitFor();
 await member.evaluate(()=>(window as any).drawAudioStarts=[]);
 await ugur.getByRole('button',{name:'Resmi Çekilişi Başlat',exact:true}).waitFor();
 for(const page of [member,outsider]){
  await page.locator('[data-draw-participant-id]').first().waitFor();
  assert.equal(await page.getByRole('button',{name:/Katılımcı Yönetimi|Resmi Çekilişi Başlat|Deneme Çekilişi/}).count(),0);
 }
 await ugur.getByRole('button',{name:'Resmi Çekilişi Başlat',exact:true}).click();
 await ugur.getByRole('button',{name:'Evet, Resmi Çekilişi Başlat'}).click();
 // Wait for the real countdown, server timer, completion events and notifications.
 await Promise.all([ugur,root,member].map(p=>p.getByRole('button',{name:'Eşini Gör',exact:true}).waitFor()));
 for(const [page,id] of [[root,1],[ugur,2],[member,3]] as const){
  await page.waitForFunction(()=>((window as any).drawTestNotifications?.length||0)===1);
  assert.equal(await page.evaluate(()=>(window as any).drawTestNotifications[0].user_id),id);
  assert.equal(await page.getByRole('button',{name:'Eşini Gör',exact:true}).count(),1);
 }
 assert.equal(await outsider.getByRole('button',{name:'Eşini Gör',exact:true}).count(),0);
 await root.getByRole('button',{name:/Katılımcı Yönetimi/}).click();
 const lockedManagement=root.getByRole('region',{name:'Katılımcı Hesap Yönetimi'});
 assert.equal(await lockedManagement.getByRole('button',{name:/Çekilişe Ekle|Çekilişten Çıkar|Çekilişe Dahil Et|Hesap Seç|Değiştir/}).count(),0);
 await root.getByRole('button',{name:'Paneli Kapat'}).click();
 const hidden=member.locator('[data-draw-participant-id] span[aria-hidden="true"]').filter({hasText:'İSİM SOYİSİM'});
 assert.equal(await hidden.count(),24);
 const masks=await hidden.evaluateAll(nodes=>nodes.map(n=>({text:n.textContent,width:n.getBoundingClientRect().width,blur:getComputedStyle(n).filter,kind:n.parentElement?.tagName})));
 assert.equal(new Set(masks.map(m=>m.text)).size,1);
 for (const kind of new Set(masks.map(m=>m.kind))) { const widths=masks.filter(m=>m.kind===kind).map(m=>m.width); assert.ok(Math.max(...widths)-Math.min(...widths)<1, JSON.stringify({kind,widths})); }
 assert.ok(masks.every(m=>m.blur.includes('blur(')));
 assert.equal(Number((await db.execute('SELECT COUNT(*) c FROM notifications')).rows[0].c),24);
 await root.waitForFunction(()=>(window as any).drawAudioStarts.length>=28);
 await member.waitForFunction(()=>(window as any).drawAudioStarts.length>=28);
 console.log('PASS recorded audio: decoded bundled MP3s, gesture unlock, volume/mute, demo and 24-box timeline, failed-load retry');
 assert.equal(await outsider.evaluate(()=>(window as any).drawTestNotifications.length),0);
 const memberId=Number(seeded[2].id);
 const officialSnapshot=JSON.stringify((await db.execute('SELECT * FROM new_year_draw_recipients ORDER BY giver_id')).rows);
 await member.getByRole('button',{name:'Eşini Gör',exact:true}).click();
 const expected=(await api('/api/new-year-draw/reveal',3,{participantId:memberId})).data.partnerFullName;
 await member.getByRole('dialog').getByText(expected,{exact:true}).waitFor();
 await member.getByRole('button',{name:'Gizle ve Kapat'}).click();
 assert.equal((await api('/api/new-year-draw/reveal',3,{participantId:ownId})).status,403);
 await ugur.reload();await ugur.getByRole('button',{name:'Eşini Gör',exact:true}).waitFor();
 assert.equal(await ugur.getByRole('button',{name:'Resmi Çekilişi Başlat',exact:true}).count(),0);
 assert.equal((await api('/api/new-year-draw/start',2,{})).status,409);
 assert.equal(JSON.stringify((await db.execute('SELECT * FROM new_year_draw_recipients ORDER BY giver_id')).rows),officialSnapshot);
 await member.evaluate(()=>(window as any).drawTestSocket.disconnect());
 await member.getByText(/Canlı bağlantı geçici/).waitFor();
 await member.evaluate(()=>(window as any).drawTestSocket.connect());
 await member.getByRole('button',{name:'Eşini Gör',exact:true}).waitFor();
 await member.setViewportSize({width:844,height:390});
 assert.ok(await member.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 assert.deepEqual(errors,[]);
 console.log('PASS official: Ugur starts once, full 24-person timer completion, 24 private notifications, own-only reveal, fixed masks, reload, reconnect and landscape');
}finally{await browser.close();await new Promise<void>(r=>io.close(()=>r()));await vite.close();db.close();}
