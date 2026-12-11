import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright';
import { createPresentationDemo } from '../src/server/presentationDemo/runtime';

test('visitor browser flow: closed, join, chat, German, materials, games, logout on stop',async()=>{
  const reserve=createServer();await new Promise<void>(r=>reserve.listen(0,'127.0.0.1',r));const port=(reserve.address() as {port:number}).port;await new Promise<void>(r=>reserve.close(()=>r()));
  const origin='http://127.0.0.1:'+port;
  const demo=createPresentationDemo(origin,{
    html:await readFile('dist-presentation-demo/index.html','utf8'),
    js:await readFile('dist-presentation-demo/demo.js','utf8'),
    css:await readFile('dist-presentation-demo/demo.css','utf8'),
  });
  await new Promise<void>(r=>demo.publicServer.listen(port,'127.0.0.1',r));
  const browser=await chromium.launch({headless:true,args:['--no-sandbox']});
  try{
    const a=await browser.newPage(),b=await browser.newPage({viewport:{width:390,height:844}});
    for(const page of [a,b]){
      page.on('pageerror',e=>console.error('[demo browser page error]',e.message));
      page.on('console',m=>{if(m.type()==='error'||m.type()==='warning')console.error('[demo browser console]',m.text());});
      page.on('requestfailed',q=>console.error('[demo browser request failed]',q.url(),q.failure()?.errorText));
      page.on('response',res=>{if(res.status()>=400)console.error('[demo browser HTTP]',res.status(),res.url());});
    }
    await a.goto(origin);
    try{await a.getByRole('heading',{name:'Deneme modu kapalı'}).waitFor({timeout:8000});}
    catch(e){console.error('[initial browser body]',await a.locator('body').innerText());throw e;}
    demo.start();
    for(const [page,alias] of [[a,'Visitor_A'],[b,'Visitor_B']] as const){
      await page.goto(origin);
      await page.getByLabel('Takma ad').fill(alias);
      await page.getByRole('button',{name:'Geçici hesap oluştur'}).click();
      await page.getByRole('button',{name:'Sohbet',exact:true}).waitFor();
    }
    await a.getByLabel('Mesaj').fill('Live demo message');
    await a.getByRole('button',{name:'Gönder',exact:true}).click();
    await b.getByText('Live demo message',{exact:false}).waitFor();
    await a.getByRole('button',{name:'Arkadaşlar',exact:true}).click();
    await a.getByRole('button',{name:'Arkadaş ekle'}).click();
    await b.getByRole('button',{name:'Arkadaşlar',exact:true}).click();
    await b.getByRole('button',{name:'Kabul et',exact:true}).click();
    await a.getByRole('button',{name:'KapsGerman',exact:true}).click();
    await a.locator('#answers button').first().click();await a.locator('#feedback').filter({hasText:/Doğru/}).waitFor();
    await a.getByRole('button',{name:'Ders Materyalleri',exact:true}).click();
    await a.getByRole('heading',{name:'Doğrusal fonksiyonlar'}).waitFor();
    await a.getByRole('button',{name:'Oyunlar',exact:true}).click();
    await a.locator('#opponent option').first().waitFor({state:'attached'});
    await a.locator('#kind').selectOption('ttt');
    await a.getByRole('button',{name:'Davet et'}).click();
    await b.getByRole('button',{name:'Oyunlar',exact:true}).click();
    await b.getByRole('button',{name:'Oyunu kabul et'}).click();
    await a.getByRole('button',{name:'Tahtayı aç'}).click();
    await a.getByRole('button',{name:'Kare 1',exact:true}).click();
    await b.getByRole('button',{name:'Tahtayı aç'}).click();
    await b.getByRole('button',{name:'Kare 1',exact:true}).filter({hasText:'X'}).waitFor();
    demo.stop();
    await a.getByRole('heading',{name:'Deneme modu kapalı'}).waitFor();
    await b.getByRole('heading',{name:'Deneme modu kapalı'}).waitFor();
    assert.equal(await a.evaluate(()=>sessionStorage.getItem('kaps-presentation-demo-session')),null);
    assert.equal(await b.evaluate(()=>sessionStorage.getItem('kaps-presentation-demo-session')),null);
  }finally{await browser.close();await demo.close();}
});
