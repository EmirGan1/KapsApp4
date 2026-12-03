import { createServer } from 'vite';
import { chromium } from 'playwright';
import assert from 'node:assert/strict';
// Isolated audio-only fixture: never calls the official draw API.
const vite = await createServer({ logLevel:'error', server:{host:'127.0.0.1',port:0}, plugins:[{name:'audio-fixture',configureServer(s){s.middlewares.use('/__recordings',(_q,r)=>{r.setHeader('content-type','text/html');r.end('<button id="enable">Enable</button>');});}}] });
await vite.listen();
const browser=await chromium.launch({args:['--autoplay-policy=no-user-gesture-required']});
try {
 const page=await browser.newPage();
 await page.goto(`http://127.0.0.1:${(vite.httpServer!.address() as any).port}/__recordings`);
 const result=await page.evaluate(async()=>{
  const {NewYearDrawAudio,DRAW_RECORDINGS}=await import('/src/utils/newYearDrawAudio.ts' as string);
  const audio=new NewYearDrawAudio();
  if(!await audio.enable())throw Error('Could not decode audio assets');
  const durations:Record<string,number>={};
  for(const cue of Object.keys(DRAW_RECORDINGS)) {
   const buffer=(audio as any).buffers.get(cue);if(!buffer)throw Error('Missing recording '+cue);
   durations[cue]=buffer.duration;
   if(!audio.playFx(cue,.55))throw Error('Playback failed '+cue);
  }
  if((audio as any).voices.size!==Object.keys(DRAW_RECORDINGS).length)throw Error('Expected one source per recorded cue');
  audio.stop();if((audio as any).voices.size!==0)throw Error('Mute did not stop sources');
  audio.dispose();
  return durations;
 });
 assert.ok(result.stadium_ambience>=35.9);assert.ok(result.crowd_goal_roar>5);assert.ok(result.referee_whistle>3);
 await page.route('**/audio/new-year-draw/stadium.mp3',r=>r.fulfill({status:404,body:''}));
 assert.equal(await page.evaluate(async()=>{const {NewYearDrawAudio}=await import('/src/utils/newYearDrawAudio.ts' as string);const a=new NewYearDrawAudio();const ready=await a.enable();const core=a.play('seal',.5);a.dispose();return ready&&core;}),true);
 console.log('PASS real recordings decoded and played; mute/dispose and missing optional ambience preserve core audio',result);
}finally{await browser.close();await vite.close();}
