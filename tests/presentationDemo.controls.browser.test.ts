import { existsSync } from 'node:fs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import express from 'express';
import { build } from 'esbuild';
import { chromium } from 'playwright';
import { registerPresentationDemoControl } from '../src/server/presentationDemo/control';

test('actual React login banner and Emirgan-only controls follow the server state',async()=>{
  let active=false;
  const app=express();
  const compiled=await build({stdin:{contents:
    "import React from 'react';import{createRoot}from'react-dom/client';import Controls,{PresentationDemoBanner}from'./src/components/PresentationDemoControls';const p=new URLSearchParams(location.search);const root=createRoot(document.getElementById('root')!);root.render(p.has('login')?<PresentationDemoBanner/>:<Controls currentUsername={p.get('user')||''}/>);",
    resolveDir:process.cwd(),loader:'tsx'},bundle:true,platform:'browser',format:'esm',target:'es2022',write:false,define:{'process.env.NODE_ENV':'"production"'}});
  app.get('/',(_req,res)=>res.set('Content-Type','text/html').send('<!doctype html><div id="root"></div><script type="module" src="/fixture.js"></script>'));
  app.get('/fixture.js',(_req,res)=>res.set('Content-Type','application/javascript').send(compiled.outputFiles[0].text));
  registerPresentationDemoControl(app,{
    enabled:true,
    authenticate:async req=>req.headers.authorization==='Bearer owner-token'?{username:'emirgan'}:req.headers.authorization==='Bearer nonowner-token'?{username:'other'}:null,
    control:async action=>{if(action==='start')active=true;if(action==='stop')active=false;return {active,expiresAt:active?Date.now()+600000:null};},
  });
  const server=createServer(app);await new Promise<void>(r=>server.listen(0,'127.0.0.1',r));
  const origin='http://127.0.0.1:'+(server.address() as {port:number}).port;
  const browser=await chromium.launch({headless:true,...(existsSync('/usr/lib/chromium/chromium')?{executablePath:'/usr/bin/chromium'}:{}),args:['--no-sandbox']});
  try{
    const owner=await browser.newPage(),other=await browser.newPage(),visitor=await browser.newPage();
    await owner.addInitScript(()=>localStorage.setItem('lan_token','owner-token'));
    await other.addInitScript(()=>localStorage.setItem('lan_token','nonowner-token'));
    await owner.goto(origin+'/?user=emirgan');
    await other.goto(origin+'/?user=other');
    await visitor.goto(origin+'/?login');
    await owner.getByRole('button',{name:'Denemeyi Başlat'}).waitFor();
    assert.equal(await other.getByRole('button',{name:'Denemeyi Başlat'}).count(),0);
    assert.equal(await visitor.getByRole('heading',{name:'DENEME MODU'}).count(),0);
    await owner.getByRole('button',{name:'Denemeyi Başlat'}).click();
    await visitor.getByRole('heading',{name:'DENEME MODU'}).waitFor();
    assert.equal(await visitor.getByRole('link',{name:'Denemeye Katıl'}).getAttribute('href'),'/presentation-demo/');
    owner.on('dialog',dialog=>dialog.accept());
    await owner.getByRole('button',{name:'Denemeyi Bitir'}).click();
    await visitor.getByRole('heading',{name:'DENEME MODU'}).waitFor({state:'hidden'});
    assert.equal(active,false);
  }finally{await browser.close();await new Promise<void>(r=>server.close(()=>r()));}
});
