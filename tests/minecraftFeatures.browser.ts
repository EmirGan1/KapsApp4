import assert from 'node:assert/strict';
import { createServer } from 'vite';
import { chromium } from 'playwright';
import { settingsSchema } from '../src/server/minecraft/service';
const vite=await createServer({logLevel:'error',server:{host:'127.0.0.1',port:0},plugins:[{name:'mc-features',configureServer(server){server.middlewares.use(async(req,res,next)=>{
 if(!['/mc-member','/mc-owner'].includes(req.url||''))return next();res.setHeader('Content-Type','text/html');res.end(await server.transformIndexHtml(req.url!,`<meta name="viewport" content="width=device-width,initial-scale=1"><div id="root"></div><script type="module" src="/tests/${req.url==='/mc-member'?'minecraftStatus':'minecraft'}.fixture.tsx"></script>`));
});}}]});
await vite.listen();const browser=await chromium.launch();
try {
 for(const width of [390,1280]) {
 const page=await browser.newPage({viewport:{width,height:900}});page.setDefaultTimeout(10000);const errors:string[]=[],calls:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 await page.route('**/api/**',async route=>{
  const req=route.request(),url=new URL(req.url()),suffix=url.pathname.split('/minecraft')[1],method=req.method();calls.push(method+' '+url.pathname);
  const json=(data:any,status=200)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(data)});
  if(url.pathname==='/api/minecraft/status')return json({state:'active',players:['Emirgan','Dido'],maxPlayers:10,address:'mc.example.test:25565',description:'KapsMC topluluk sunucusu',edition:'Java + Bedrock Edition',bedrockAddress:'82.153.241.189',whitelist:true,time:new Date().toISOString()});
  if(suffix==='/status')return json({state:'inactive',name:'KapsCraft',online:null,maxPlayers:10,checks:{service:true,directory:true},rcon:{configured:true},time:new Date().toISOString()});
  if(suffix==='/worlds')return json({worlds:[],current:'world',levelType:'minecraft:normal'});
  if(suffix==='/settings')return json({schema:settingsSchema,values:{},revision:'test'});
  if(suffix==='/icon'&&method==='GET')return json({dataUrl:null});
  if(suffix==='/icon'&&method==='POST'){
   const body=req.postDataBuffer()!,at=body.indexOf(Buffer.from('89504e470d0a1a0a','hex'));assert.ok(at>0);assert.equal(body.readUInt32BE(at+16),64);assert.equal(body.readUInt32BE(at+20),64);return json({message:'Sunucu görseli kaydedildi.'});
  }
  if(suffix==='/staged-world'&&method==='POST')return json({id:'private-world'},201);
  if(suffix==='/staged-world/private-world'&&method==='PUT')return route.fulfill({status:204});
  if(suffix==='/worlds/import'){
    const body=req.postDataJSON();assert.equal(body.stagedUploadId,'private-world');assert.equal(body.fields.confirm,'DÜNYAYI DEĞİŞTİR');return json({message:'Dünya değişimi başlatıldı.'},202);
  }
  return json({});
 });
 const base=`http://127.0.0.1:${(vite.httpServer!.address() as any).port}`;
 await page.goto(base+'/mc-member');await page.getByText('Emirgan',{exact:true}).waitFor();await page.getByText('Dido',{exact:true}).waitFor();await page.getByText('mc.example.test:25565',{exact:true}).waitFor();await page.getByText('82.153.241.189',{exact:true}).waitFor();await page.getByText('Port: 19132',{exact:true}).waitFor();await page.getByRole('button',{name:'Java Edition adresini kopyala'}).waitFor();await page.getByRole('button',{name:'Bedrock Edition adresini kopyala'}).waitFor();
 assert.equal(calls.filter(c=>c!=='GET /api/minecraft/status').length,0);assert.equal(await page.getByRole('button',{name:/Başlat|Durdur|Kaydet/}).count(),0);assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
 await page.goto(base+'/mc-owner');const nav=page.getByRole('navigation',{name:'Minecraft yönetim bölümleri'});await nav.getByRole('button',{name:'Ayarlar',exact:true}).click();
 await page.getByLabel('Sunucu görseli seç').setInputFiles({name:'art.svg',mimeType:'image/svg+xml',buffer:Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="128" height="64"><rect width="128" height="64" fill="green"/></svg>')});
 await page.getByAltText('Sunucu listesi görsel önizlemesi').waitFor();await page.getByRole('button',{name:'Görseli kaydet',exact:true}).click();await page.getByText('Sunucu görseli kaydedildi.',{exact:true}).waitFor();
 await nav.getByRole('button',{name:'Dünyalar',exact:true}).click();await page.getByLabel('Dünya ZIP dosyası').setInputFiles({name:'save.zip',mimeType:'application/zip',buffer:Buffer.alloc(900*1024,71)});
 await page.getByRole('button',{name:'Yedekle ve dünyayı değiştir',exact:true}).click();const dialog=page.getByRole('dialog');await dialog.waitFor();assert.equal(await dialog.getByRole('button',{name:'Onayla',exact:true}).isDisabled(),true);
 await dialog.getByLabel('Onay için DÜNYAYI DEĞİŞTİR yaz').fill('DÜNYAYI DEĞİŞTİR');await dialog.getByRole('button',{name:'Onayla',exact:true}).click();await page.getByText('Dünya değişimi başlatıldı.',{exact:true}).waitFor();
 assert.ok(calls.includes('POST /api/admin/minecraft/worlds/import'));assert.equal(calls.filter(c=>c==='PUT /api/admin/minecraft/staged-world/private-world').length,2);assert.ok(!calls.some(c=>c.includes('/api/upload')));assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));assert.deepEqual(errors,[]);
 await page.screenshot({path:`/tmp/mc-features-${width}.png`,fullPage:true});console.log(`PASS ${width}px: member read-only status/players, client crop to valid 64px PNG, confirmed world upload through private chunk endpoint, no overflow/errors.`);await page.close();
 }
}finally{await browser.close();await vite.close();}
