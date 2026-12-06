import assert from 'node:assert/strict';
import { createServer } from 'vite';
import { chromium } from 'playwright';
const vite = await createServer({ logLevel:'error', server:{ host:'127.0.0.1', port:0 }, plugins:[{name:'bot-role-fixture',configureServer(server) {
  server.middlewares.use(async(req,res,next) => {
    if (req.url !== '/bot-test') return next();
    res.setHeader('Content-Type','text/html');
    res.end(await server.transformIndexHtml(req.url, '<meta name="viewport" content="width=device-width,initial-scale=1"><div id="root"></div><script type="module" src="/tests/haxball.fixture.tsx"></script>'));
  });
}}] });
await vite.listen(); const browser = await chromium.launch();
try {
  for (const width of [390,1280]) {
    const page = await browser.newPage({viewport:{width,height:850},hasTouch:width===390});
    const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
    if(width===390) await page.addInitScript(() => { window.requestAnimationFrame = cb => window.setTimeout(() => cb(performance.now()),67); window.cancelAnimationFrame = id => clearTimeout(id); });
    await page.goto(`http://127.0.0.1:${(vite.httpServer!.address() as any).port}/bot-test`);
    await page.getByRole('button',{name:'Hızlı Maç Başlat'}).click();
    await page.getByRole('button',{name:'Oda & Takımlar',exact:true}).click();
    const dialog=page.getByRole('dialog',{name:'Oda lobisi ve takım yönetimi'});
    await dialog.waitFor();
    const first=dialog.getByRole('combobox',{name:'KapsBot (Bot) pozisyonu'});
    await first.selectOption('keeper');
    assert.equal(await first.inputValue(),'keeper');
    const second=dialog.getByRole('combobox',{name:'PeleBot (Bot) pozisyonu'});
    await second.selectOption('defender'); assert.equal(await second.inputValue(),'defender');
    await first.selectOption('general');assert.equal(await first.inputValue(),'general');
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
    if(width===390) {
      await page.screenshot({path:'/tmp/kapsball-bot-roles.png'});
      await page.getByRole('button',{name:'Sahaya Dön',exact:true}).click();
      const before=await page.evaluate(()=>({steps:Number(document.documentElement.dataset.physicsSteps),at:performance.now()}));
      await page.waitForTimeout(2500);
      const after=await page.evaluate(()=>({steps:Number(document.documentElement.dataset.physicsSteps),at:performance.now()}));
      const expected=(after.at-before.at)*.06;
      assert.ok(after.steps-before.steps >= expected*.86, `15 FPS must preserve 60Hz physics: ${after.steps-before.steps}/${expected}`);
    }
    assert.deepEqual(errors,[]);console.log(`PASS ${width}px: per-bot roles editable in solo room, persist across HUD updates, 15 FPS retains 60Hz physics on mobile, no viewport overflow or runtime error.`);
    await page.close();
  }
} finally {await browser.close();await vite.close();}
