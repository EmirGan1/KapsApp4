import {createServer} from 'vite';
import {chromium} from 'playwright';
import assert from 'node:assert/strict';
const vite=await createServer({logLevel:'error',server:{host:'127.0.0.1',port:0},plugins:[{name:'visual-fixture',configureServer(s){s.middlewares.use(async(req,res,next)=>{if(!req.url?.startsWith('/__craft-visuals'))return next();res.setHeader('Content-Type','text/html');res.end(await s.transformIndexHtml(req.url,'<html><body><script type="module" src="/tests/kapscraft.visuals.fixture.ts"></script></body></html>'));});}}]});
await vite.listen();
const browser=await chromium.launch({args:['--enable-unsafe-swiftshader']});
try {
 const page=await browser.newPage({viewport:{width:1280,height:800}}), errors:string[]=[];
 page.on('pageerror',e=>errors.push(e.message));
 const url=`http://127.0.0.1:${(vite.httpServer!.address() as any).port}/__craft-visuals`;
 await page.goto(url+'?gallery');await page.waitForFunction(()=>document.images.length>100);
 await page.evaluate(async()=>{await Promise.all([...document.images].map(img=>img.decode()));});
 await page.screenshot({path:'/tmp/kapscraft-items.png',fullPage:true});
 const checks=await page.evaluate(()=>{
  const v=(window as any).visuals, bundle=v.createProceduralAtlas();
  const distinct=new Set<string>();
  for(const item of v.ALL_ITEMS){
   const sprite=v.getItemSpriteCanvas(item.id,bundle.atlasCanvas), rgba=sprite.getContext('2d').getImageData(0,0,16,16).data;
   if(!rgba.some((n:number,i:number)=>i%4===3&&n>0))throw Error('Empty sprite '+item.name);
   distinct.add(v.getItemIconDataUrl(item.id,bundle.atlasCanvas));
  }
  // Calling before an atlas exists must never poison the later cache with a generic icon.
  const fallback=v.getItemIconDataUrl(1), custom=document.createElement('canvas');custom.width=custom.height=256;
  const ctx=custom.getContext('2d')!;ctx.fillStyle='#ff00ff';ctx.fillRect(0,0,256,256);
  return {unique:distinct.size,total:v.ALL_ITEMS.length,separate: fallback!==v.getItemIconDataUrl(1,custom)};
 });
 assert.ok(checks.unique>checks.total*.95);assert.ok(checks.separate);
 await page.goto(url);await page.waitForFunction(()=>(window as any).engine);
 await page.waitForTimeout(1200);
 const ids=await page.evaluate(()=>(window as any).examples as number[]);
 for(const id of ids){
  await page.evaluate(id=>(window as any).select(id),id);
  await page.waitForTimeout(120);
  const result=await page.evaluate(()=>{const e=(window as any).engine;return {block:e.handItemMesh.visible,tool:e.handToolGroup.visible,map:!!e.handItemMesh.material.map,vertices:e.handToolGroup.children[0]?.geometry.getAttribute('position').count};});
  assert.ok(result.block ? result.map : result.tool && result.vertices>0);
  await page.screenshot({path:`/tmp/kapscraft-held-${id}.png`});
 }
 // Repeated selection must dispose obsolete sprite geometry rather than accumulating meshes.
 const memory=await page.evaluate(async()=>{const w=window as any;for(let i=0;i<80;i++)w.select(w.examples[i%w.examples.length]);await new Promise(r=>setTimeout(r,150));return {children:w.engine.handToolGroup.children.length,geometries:w.engine.renderer.info.memory.geometries};});
 assert.ok(memory.children<=1);
 await page.setViewportSize({width:390,height:844});await page.waitForTimeout(150);
 assert.equal(await page.locator('canvas').evaluate(c=>c.clientWidth),390);
 await page.screenshot({path:'/tmp/kapscraft-mobile.png'});
 await page.evaluate(()=>(window as any).engine.dispose());
 assert.deepEqual(errors,[]);
 console.log('PASS all inventory sprites, atlas-isolated cache, eight held items, repeated selection, mobile resize, cleanup',checks,memory);
}finally{await browser.close();await vite.close();}
