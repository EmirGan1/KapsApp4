import { createServer } from 'vite';
import { Server } from 'socket.io';
import { chromium } from 'playwright';
import assert from 'node:assert/strict';
const server = await createServer({ logLevel:'error', plugins:[{ name:'rtc-test',configureServer(s) {
  s.middlewares.use('/__rtc',async(req,res)=>{res.setHeader('Content-Type','text/html');res.end(await s.transformIndexHtml('/__rtc','<div id="root"></div><script type="module" src="/tests/rtc.fixture.tsx"></script>'));});
}}],server:{host:'127.0.0.1',port:0} });
await server.listen();
const io = new Server(server.httpServer!);
io.on('connection', socket => { for(const event of ['voice_offer','voice_answer','voice_ice_candidate']) socket.on(event,data=>io.to(data.targetSocketId).emit(event,{...data,senderSocketId:socket.id,senderUserId:Number(socket.handshake.auth.id)})); });
const browser = await chromium.launch({ executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined, args:['--allow-loopback-in-peer-connection','--force-webrtc-ip-handling-policy=default','--disable-features=WebRtcHideLocalIpsWithMdns','--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream','--autoplay-policy=no-user-gesture-required'] });
const context = await browser.newContext({ permissions:['camera','microphone'] });
const pages = await Promise.all([context.newPage(),context.newPage(),context.newPage()]);
try {
  for(const [index,page] of pages.entries()) {
    page.setDefaultTimeout(15000);
    page.on('pageerror',e=>console.log('PAGE ERROR',e.message));
    page.on('console',msg=>{if(msg.type()==='warning'||msg.type()==='error')console.log('RTC',index,msg.text());});
    await page.goto(`http://127.0.0.1:${(server.httpServer!.address() as any).port}/__rtc?user=${index+1}`);
    await page.waitForFunction(()=>(window as any).sock.connected && !!(window as any).rtc);
    await page.evaluate(()=>(window as any).rtc.setupLocalMedia(false));
  }
  const ids = await Promise.all(pages.map(page=>page.evaluate(()=>(window as any).sock.id)));
  for(let i=0;i<3;i++)for(let j=i+1;j<3;j++) {
    await pages[i].evaluate(id=>(window as any).rtc.initiateOfferToPeer(id),ids[j]);
    try { await pages[i].waitForFunction(()=>(window as any).peers.every((pc:RTCPeerConnection)=>pc.connectionState==='connected')); } catch(error) { for(const page of pages)console.log('STATE',await page.evaluate(()=>(window as any).peers.map((pc:RTCPeerConnection)=>({state:pc.connectionState,ice:pc.iceConnectionState,signaling:pc.signalingState,remote:pc.remoteDescription?.type,local:pc.localDescription?.type}))));throw error; }
  }
  await Promise.all(pages.map(page=>page.evaluate(()=>(window as any).rtc.toggleVideo())));
  for(const [i,page] of pages.entries())for(let j=0;j<3;j++)if(i!==j) {
    try { await page.waitForFunction(id=>{const track=(window as any).rtc.remoteStreams.get(id)?.getVideoTracks()[0];return track && !track.muted && track.readyState==='live';},ids[j]); } catch(error) { for(const p of pages)console.log('CAMERA STATE',JSON.stringify(await p.evaluate(()=>({off:(window as any).rtc.isVideoOff,streams:[...(window as any).rtc.remoteStreams].map(([id,s]:[string,MediaStream])=>[id,s.getTracks().map(t=>({kind:t.kind,id:t.id,muted:t.muted,state:t.readyState}))]),pcs:(window as any).peers.map((pc:RTCPeerConnection)=>pc.getTransceivers().map(t=>({mid:t.mid,direction:t.currentDirection,sender:t.sender.track?.kind,receiver:t.receiver.track.kind,muted:t.receiver.track.muted})))}))));throw error; }
  }
  console.log('PASS 3 peers: all six camera directions receive live video after simultaneous camera enable');
  await Promise.all(pages.slice(0,2).map(page=>page.evaluate(()=>(window as any).rtc.startScreenShare(false))));
  for(const i of [0,1,2])for(const j of [0,1])if(i!==j) {
    await pages[i].waitForFunction(id=>{const streams=(window as any).rtc.remoteStreams;const camera=streams.get(id)?.getVideoTracks()[0];const screen=streams.get(id+'-screen')?.getVideoTracks()[0];return camera && screen && camera.id!==screen.id && !camera.muted && !screen.muted;},ids[j]);
  }
  console.log('PASS simultaneous screen shares: every peer receives distinct camera and display tracks');
  await pages[0].evaluate(()=>{Object.defineProperty(document,'visibilityState',{configurable:true,value:'hidden'});document.dispatchEvent(new Event('visibilitychange'));});
  assert.equal(await pages[0].evaluate(()=>(window as any).rtc.isScreenSharing),true);
  assert.equal(await pages[0].evaluate(()=>(window as any).displayStream.getVideoTracks()[0].readyState),'live');
  await pages[0].evaluate(()=>{Object.defineProperty(document,'visibilityState',{configurable:true,value:'visible'});document.dispatchEvent(new Event('visibilitychange'));});
  await pages[0].evaluate(()=>{(window as any).displayStream.getVideoTracks()[0].dispatchEvent(new Event('mute'));});
  await pages[0].waitForFunction(()=>(window as any).rtc.isScreenSharePaused===true);
  assert.equal(await pages[0].evaluate(()=>(window as any).rtc.isScreenSharing),true,'mute must not end capture');
  await pages[0].evaluate(()=>{(window as any).displayStream.getVideoTracks()[0].dispatchEvent(new Event('unmute'));});
  await pages[0].waitForFunction(()=>(window as any).rtc.isScreenSharePaused===false);
  await pages[0].evaluate(()=>(window as any).rtc.stopScreenShare());
  await pages[0].evaluate(()=>(window as any).rtc.startScreenShare(false));
  await pages[2].waitForFunction(id=>!(window as any).rtc.remoteStreams.get(id+'-screen')?.getVideoTracks()[0]?.muted,ids[0]);
  await pages[0].evaluate(()=>{const track=(window as any).displayStream.getVideoTracks()[0];track.stop();track.dispatchEvent(new Event('ended'));});
  await pages[0].waitForFunction(()=>(window as any).rtc.screenShareNotice && !(window as any).rtc.isScreenSharing);
  for(const page of pages)assert.equal(await page.evaluate(()=>(window as any).rtc.localStream.getAudioTracks()[0].readyState),'live');
  console.log('PASS capture lifecycle: background retains live track, mute/unmute resumes, ended track requires restart while voice stays live');
} finally { for(const page of pages)await page.evaluate(()=>(window as any).rtc?.cleanupWebRTC()).catch(()=>{});await browser.close();io.disconnectSockets(true);await new Promise<void>(resolve=>io.close(()=>resolve()));await server.close(); }
