import assert from 'node:assert/strict';
import { createServer } from 'vite';
import { Server } from 'socket.io';
import { chromium } from 'playwright';
import { mkdir } from 'node:fs/promises';
import { CallReconnectGrace } from '../src/server/callReconnectGrace';
const vite = await createServer({ logLevel: 'error', server: { host: '127.0.0.1', port: 0 }, plugins: [{ name: 'call-fixture', configureServer(server) {
  server.middlewares.use(async (req,res,next) => {
    if (!req.url?.startsWith('/__calls')) return next();
    res.setHeader('Content-Type','text/html');res.end(await server.transformIndexHtml(req.url, '<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><div id="root"></div><script type="module" src="/tests/calls.fixture.tsx"></script>'));
  });
} }] });
await vite.listen();
const io = new Server(vite.httpServer!);
const clients = new Map<number,string>();
const grace = new CallReconnectGrace(1800);
let active = false;
io.on('connection', socket => {
  const me = Number(socket.handshake.auth.id);clients.set(me,socket.id);grace.cancel(me);
  const peer = () => clients.get(me === 1 ? 2 : 1)!;
  socket.on('direct_call_start', (_, cb) => { active=true;cb({callId:'test-call',receiverId:2,receiverUsername:'user2'});io.to(peer()).emit('direct_call_incoming',{callId:'test-call',callerId:1,callerUsername:'user1'}); });
  socket.on('direct_call_accept',(_,cb) => { cb({success:true}); for(const client of clients.values())io.to(client).emit('direct_call_accepted',{callId:'test-call'}); });
  for(const event of ['direct_call_signal_offer','direct_call_signal_answer','direct_call_signal_ice','direct_call_camera_state'])socket.on(event,data=>io.to(peer()).emit(event,data));
  socket.on('direct_call_resume', data => { if(!active)socket.emit('direct_call_ended',data);else if(data.restart)io.to(clients.get(1)!).emit('direct_call_restart',data); });
  socket.on('direct_call_end', data => { active=false;io.to(peer()).emit('direct_call_ended',data); });
  socket.on('disconnect',()=>grace.schedule(me,()=>{active=false;io.to(peer()).emit('direct_call_ended',{callId:'test-call'});}));
});
const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined, args:['--allow-loopback-in-peer-connection','--force-webrtc-ip-handling-policy=default','--disable-features=WebRtcHideLocalIpsWithMdns','--use-fake-ui-for-media-stream','--use-fake-device-for-media-stream','--autoplay-policy=no-user-gesture-required','--no-sandbox'] });
const url = `http://127.0.0.1:${(vite.httpServer!.address() as any).port}/__calls`;
const errors:string[]=[];
await mkdir('/tmp/kapsapp-calls',{recursive:true});
try {
  for(const [width,height] of (process.env.CALL_TRANSPORT_ONLY ? [] : [[320,568],[390,844],[844,390],[768,1024],[1440,900]])) {
    const page = await browser.newPage({ viewport:{width,height},hasTouch:width<1024 });page.on('pageerror',e=>errors.push(e.message));
    for(const video of [0,1]) {
      await page.goto(`${url}?layout=1&video=${video}`);await page.getByRole('dialog').waitFor();
      if(video)await page.locator('.call-remote video').waitFor();
      await page.getByRole('button',{name:'Kamerayı aç',exact:true}).click();await page.locator('.call-self video').waitFor();
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'horizontal overflow');
      for(const button of await page.locator('.call-controls button, .call-header button').all()) {
        const box=await button.boundingBox();assert.ok(box&&box.height>=44&&box.x>=0&&box.y>=0&&box.x+box.width<=width+1&&box.y+box.height<=height+1,`Unreachable control at ${width}x${height}: ${JSON.stringify(box)}`);
      }
      const fit=await page.locator('.call-self video').evaluate(el=>getComputedStyle(el).objectFit);assert.equal(fit,'contain');
      if(!video){const self=await page.locator('.call-self').boundingBox();assert.ok(self&&self.width>width*.65,'sole camera should use the stage');}
      if(video){assert.equal(await page.locator('.call-remote video').evaluate(el=>getComputedStyle(el).objectFit),'contain');await page.getByRole('button',{name:'Görüntüyü doldur',exact:true}).click();assert.equal(await page.locator('.call-remote video').evaluate(el=>getComputedStyle(el).objectFit),'cover');}
      await page.keyboard.press('Tab');assert.ok(await page.getByRole('dialog').evaluate(el=>el.contains(document.activeElement)));
      await page.screenshot({path:`/tmp/kapsapp-calls/${width}x${height}-${video}.png`});
      await page.keyboard.press('Escape');await page.locator('.call-mini').waitFor();await page.getByRole('button',{name:'Arama ekranını aç'}).click();await page.getByRole('dialog').waitFor();
    }
    await page.close();console.log(`PASS layout ${width}x${height}: voice, video, fit, controls, minimize and focus`);
  }
  const ca=await browser.newContext({permissions:['microphone','camera'],viewport:{width:390,height:844}}),cb=await browser.newContext({permissions:['microphone','camera'],viewport:{width:1280,height:800}});
  const a=await ca.newPage(),b=await cb.newPage();for(const p of [a,b]) { p.setDefaultTimeout(15000); p.on('pageerror',e=>errors.push(e.message)); p.on('console',msg=>{if(msg.type()==='error'||msg.type()==='warning')console.log('BROWSER',msg.text());}); }
  await Promise.all([a.goto(`${url}?user=1`),b.goto(`${url}?user=2`)]);
  await Promise.all([a.waitForFunction(()=>(window as any).socket.connected),b.waitForFunction(()=>(window as any).socket.connected)]);
  console.log('Transport pages loaded');
  await a.getByRole('button',{name:'Ara',exact:true}).click();await b.getByTestId('incoming-call-accept').click();
  console.log('Call accepted');
  for(const p of [a,b]) { try { await p.waitForFunction(()=>(window as any).call.callState==='connected'); } catch(error) { for(const page of [a,b])console.log('RTC STATE',await page.evaluate(()=>({call:(window as any).call.callState,pcs:(window as any).peers.map((pc:RTCPeerConnection)=>({connection:pc.connectionState,ice:pc.iceConnectionState,signaling:pc.signalingState,local:pc.localDescription?.type,remote:pc.remoteDescription?.type}))})));throw error;} }
  console.log('Both peers connected');
  await a.getByRole('button',{name:'Kamerayı aç',exact:true}).click();await b.locator('.call-remote video').waitFor();
  await b.waitForFunction(()=>{const v=document.querySelector('.call-remote video') as HTMLVideoElement;return v?.videoWidth>0;});
  await b.getByRole('button',{name:'Kamerayı aç',exact:true}).click();
  await a.locator('.call-remote video').waitFor();
  await a.waitForFunction(()=>{const v=document.querySelector('.call-remote video') as HTMLVideoElement;return v?.videoWidth>0;});
  await a.getByRole('button',{name:'Kamerayı çevir',exact:true}).click();
  await a.waitForFunction(()=>(window as any).call.cameraFacingMode==='environment');
  assert.equal(await a.locator('.call-self video').evaluate(el=>getComputedStyle(el).transform),'none','back camera must not be mirrored');
  await a.getByRole('button',{name:'Mikrofonu kapat',exact:true}).click();assert.equal(await a.evaluate(()=>(window as any).call.localStream.getAudioTracks()[0].enabled),false);
  await a.evaluate(()=>{(window as any).socket.disconnect();setTimeout(()=>(window as any).socket.connect(),250);});
  await a.waitForFunction(()=>(window as any).socket.connected);assert.equal(await b.evaluate(()=>(window as any).call.callState),'connected');
  const microphoneId = await a.evaluate(() => (window as any).call.localStream.getAudioTracks()[0].id);
  const iceBefore = await a.evaluate(() => (window as any).peers[0].localDescription.sdp.match(/a=ice-ufrag:(.+)/)?.[1]);
  await a.evaluate(() => (window as any).socket.emit('direct_call_resume', { callId: 'test-call', restart: true }));
  await a.waitForFunction(previous => { const pc=(window as any).peers[0] as RTCPeerConnection;return pc.localDescription?.sdp.match(/a=ice-ufrag:(.+)/)?.[1] !== previous && pc.signalingState === 'stable' && ['connected','completed'].includes(pc.iceConnectionState); }, iceBefore);
  assert.equal(await a.evaluate(() => (window as any).call.localStream.getAudioTracks()[0].id), microphoneId, 'ICE restart must reuse microphone');
  await a.getByRole('button',{name:'Kamerayı kapat',exact:true}).click();await b.waitForFunction(()=>!document.querySelector('.call-remote'));
  await a.getByRole('button',{name:'Aramayı küçült'}).click();assert.equal(await a.evaluate(()=>(window as any).call.localStream.getAudioTracks()[0].readyState),'live');
  await a.getByRole('button',{name:'Aramayı bitir',exact:true}).click();await b.waitForFunction(()=>(window as any).call.callState==='idle');
  assert.equal(await a.evaluate(()=>(window as any).call.localStream),null);assert.deepEqual(errors,[]);
  console.log('PASS two-peer WebRTC: bidirectional cameras, camera on/off, rear camera, mute, socket reconnect, ICE restart reuses microphone, minimize preserves media, hangup releases tracks');
  await ca.close();await cb.close();
} finally { await browser.close();io.disconnectSockets(true);await new Promise<void>(resolve=>io.close(()=>resolve()));await vite.close(); }
