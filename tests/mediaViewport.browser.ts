import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createServer } from 'vite';
import { chromium } from 'playwright';
const videoBytes=execFileSync('ffmpeg',['-loglevel','error','-f','lavfi','-i','color=c=blue:s=320x180:r=15','-t','2','-c:v','libvpx-vp9','-an','-f','webm','pipe:1']);
const vite=await createServer({logLevel:'error',server:{host:'127.0.0.1',port:0},plugins:[{name:'media-viewport-fixture',configureServer(server){server.middlewares.use(async(req,res,next)=>{
 if(req.url?.startsWith('/media-fixture.webm')) {res.setHeader('Content-Type','video/webm');res.end(videoBytes);return;}
 if(req.url!=='/media-viewport')return next();
 res.setHeader('Content-Type','text/html');res.end(await server.transformIndexHtml(req.url,'<meta name="viewport" content="width=device-width,initial-scale=1"><div id="root"></div><script type="module" src="/tests/mediaViewport.fixture.tsx"></script>'));
});}}]});
await vite.listen();const browser=await chromium.launch();
try{
 for(const width of [390,1280]) {
  const page=await browser.newPage({viewport:{width,height:800},hasTouch:width===390});const errors:string[]=[],loaded=new Set<string>();
  page.on('pageerror',e=>errors.push(e.message));page.on('request',r=>{if(r.url().includes('media-fixture.webm'))loaded.add(new URL(r.url()).searchParams.get('item')!);});
  await page.goto(`http://127.0.0.1:${(vite.httpServer!.address() as any).port}/media-viewport`);
  await page.waitForFunction(()=>{const v=document.querySelector('#video-0') as HTMLVideoElement;return v?.readyState>=2&&v.currentTime>.1;});
  assert.ok(loaded.size<=3,`offscreen videos loaded: ${loaded.size}`);
  assert.equal(await page.locator('#video-19').getAttribute('src'),null);
  await page.locator('#video-19').scrollIntoViewIfNeeded();
  await page.waitForFunction(()=>{const v=document.querySelector('#video-19') as HTMLVideoElement;return v?.readyState>=2&&v.currentTime>.1;});
  await page.waitForFunction(()=>!document.querySelector('#video-0')?.hasAttribute('src'));
  assert.equal(await page.locator('#video-19').getAttribute('src'),'/media-fixture.webm?item=19');
  assert.deepEqual(errors,[]);console.log(`PASS ${width}px: visible original video autoplays, offscreen videos make no request, scroll activates original source and releases old decoder.`);await page.close();
 }
}finally{await browser.close();await vite.close();}
