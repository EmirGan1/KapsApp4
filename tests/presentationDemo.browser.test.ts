import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { chromium } from 'playwright';
import { fullDemoFixture } from './presentationDemo.fixture';

test('real complete UI: tab isolation, immediate signup, shared chat, all game menu, stop and reload', {timeout: 120000}, async () => {
  const fixture = await fullDemoFixture({workerFrontendHtml: '<!doctype html><div id="root"></div><script type="module" src="/assets/stale-deployment.js"></script>'});
  const browser = await chromium.launch({headless: true, ...(existsSync('/usr/lib/chromium/chromium') ? {executablePath: '/usr/bin/chromium'} : {}), args: ['--no-sandbox']});
  try {
    await fixture.demo.start();
    const context = await browser.newContext({viewport: {width: 1440, height: 1000}});
    const a = await context.newPage(), b = await context.newPage();
    await b.setViewportSize({width: 390, height: 844});
    const errors: string[] = [];
    for (const page of [a,b]) {
      page.on('pageerror', error => errors.push(error.message));
      page.on('requestfailed', request => {if (request.url().includes('/presentation-demo/api/')) console.error('Demo request failed', request.url(), request.failure()?.errorText);});
      page.on('response', response => {if (response.status() >= 400) console.error('HTTP', response.status(), response.url());});
      page.on('websocket', socket => {
        console.log('Socket opened', socket.url());
        socket.on('framereceived', frame => {if (typeof frame.payload === 'string' && /Wrong environment|Invalid token|No token/.test(frame.payload)) console.error('Socket rejected', frame.payload);});
      });
      page.on('console', message => {if (message.type() === 'error') console.error('BROWSER', message.text().slice(0,250));});
    }
    // Same browser context, same origin: production credentials must survive both demo tabs.
    await a.goto(fixture.origin + '/storage-check');
    await a.evaluate(() => {localStorage.setItem('lan_token', 'owner-token'); localStorage.setItem('production-preference', 'unchanged');});
    for (const [page, name] of [[a, 'Browser_A'], [b, 'Browser_B']] as const) {
      await page.goto(fixture.origin + '/presentation-demo/');
      await page.getByRole('button', {name: 'Kayıt Ol', exact: true}).click();
      await page.getByLabel('Kullanıcı Adı', {exact: true}).fill(name);
      await page.locator('#auth-password').fill('browserpass123');
      await page.locator('input[type="checkbox"]').first().check();
      await page.getByRole('button', {name: 'Kayıt Ol ve Başla'}).click();
      await page.waitForFunction(() => localStorage.getItem('lan_token')?.startsWith('kapsdemo_'));
      assert.equal(await page.evaluate(() => localStorage.getItem('production-preference')), null);
      await page.goto(fixture.origin + '/presentation-demo/genel-sohbet');
      await page.getByPlaceholder('Mesaj yaz...').waitFor({timeout: 20000});
      assert.match(new URL(page.url()).pathname, /^\/presentation-demo\//);
      assert.ok((await page.evaluate(() => localStorage.getItem('lan_token')))?.startsWith('kapsdemo_'));
    }
    console.log('Both users signed in; opening chat composer');
    await a.getByPlaceholder('Mesaj yaz...').fill('Browser shared demo message');
    await a.getByPlaceholder('Mesaj yaz...').press('Enter');
    await b.getByText('Browser shared demo message', {exact: true}).first().waitFor({timeout: 15000});
    assert.notEqual(await a.evaluate(() => localStorage.getItem('lan_token')), await b.evaluate(() => localStorage.getItem('lan_token')));
    await a.goto(fixture.origin + '/presentation-demo/oyunlar');
    await a.getByText('KapsBall (HaxBall)', {exact: true}).first().waitFor();
    await a.getByText('KapsStrike 3D FPS', {exact: true}).first().waitFor();
    await a.getByText('KapsCraft 3D', {exact: true}).first().waitFor();
    await a.reload();
    await a.getByText('KapsBall (HaxBall)', {exact: true}).first().waitFor();
    assert.ok((await a.evaluate(() => localStorage.getItem('lan_token')))?.startsWith('kapsdemo_'));
    const productionTab = await context.newPage(); await productionTab.goto(fixture.origin + '/storage-check');
    assert.equal(await productionTab.evaluate(() => localStorage.getItem('lan_token')), 'owner-token');
    assert.equal(await productionTab.evaluate(() => localStorage.getItem('production-preference')), 'unchanged');
    // Ignore this explicitly opened real tab when checking whether demo requests escaped.
    const before = fixture.productionRequests.length;
    assert.equal(before, 0, 'No demo tab may call production APIs');
    await fixture.demo.stop();
    await b.getByText('Deneme sona erdi. Geçici hesaplar ve içerikler silindi.', {exact: true}).waitFor({timeout: 10000});
    assert.equal(fixture.productionRequests.length, before);
    assert.deepEqual(errors, []);
    await fixture.demo.start();
    await b.goto(fixture.origin + '/presentation-demo/');
    await b.getByRole('button', {name: 'Kayıt Ol', exact: true}).waitFor();
    assert.equal(await b.evaluate(() => localStorage.getItem('lan_token')), null);
  } catch (error) {
    console.error('Full demo browser failure:', error);
    throw error;
  } finally {await browser.close(); await fixture.close();}
});

test('missing entry module shows a retry action instead of an empty screen', {timeout: 30000}, async () => {
  const fixture = await fullDemoFixture();
  const browser = await chromium.launch({headless: true, ...(existsSync('/usr/lib/chromium/chromium') ? {executablePath: '/usr/bin/chromium'} : {}), args: ['--no-sandbox']});
  try {
    const page = await browser.newPage();
    await page.clock.install();
    await page.route('**/assets/index-*.js', route => route.fulfill({status: 404, contentType: 'application/javascript', body: ''}));
    await page.goto(fixture.origin + '/presentation-demo/');
    await page.getByText('KapsApp açılıyor…', {exact: true}).waitFor();
    await page.clock.fastForward(15001);
    await page.getByRole('button', {name: 'Yeniden dene', exact: true}).waitFor();
    assert.match(await page.locator('#root').innerText(), /Yükleme tamamlanamadı/);
    assert.equal(fixture.productionRequests.length, 0);
  } finally {await browser.close(); await fixture.close();}
});
