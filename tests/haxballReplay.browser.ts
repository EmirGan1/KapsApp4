import assert from 'node:assert/strict';
import { createServer } from 'vite';
import { chromium } from 'playwright';
const vite = await createServer({ logLevel: 'error', server: { host: '127.0.0.1', port: 0 }, plugins: [{ name: 'hax-replay-fixture', configureServer(server) {
  server.middlewares.use(async (req, res, next) => {
    if (!req.url?.startsWith('/replay-test')) return next();
    res.setHeader('Content-Type', 'text/html');
    res.end(await server.transformIndexHtml(req.url, '<meta name="viewport" content="width=device-width,initial-scale=1"><div id="root"></div><script type="module" src="/tests/haxballReplay.fixture.tsx"></script>'));
  });
} }] });
await vite.listen(); const browser = await chromium.launch();
try {
  for (const width of [390, 1280, 768]) {
    const page = await browser.newPage({ viewport: { width, height: 800 }, hasTouch: width === 390, reducedMotion: width === 768 ? 'reduce' : 'no-preference' });
    page.setDefaultTimeout(6000);
    const errors: string[] = []; page.on('pageerror', e => errors.push(e.message));
    await page.goto(`http://127.0.0.1:${(vite.httpServer!.address() as any).port}/replay-test`);
    await page.getByTestId('haxball-canvas').waitFor();
    await page.getByRole('button', { name: 'Oda & Takımlar', exact: true }).click();
    await page.getByRole('dialog', { name: 'Oda lobisi ve takım yönetimi' }).waitFor();
    await page.evaluate(() => document.dispatchEvent(new Event('fixture-start')));
    await page.getByRole('dialog', { name: 'Oda lobisi ve takım yönetimi' }).waitFor({ state: 'hidden' });
    await page.waitForTimeout(800);
    await page.evaluate(() => document.dispatchEvent(new Event('fixture-goal')));
    if (width !== 768) {
      await page.getByTestId('haxball-goal-announcement').waitFor();
      assert.equal(await page.getByTestId('haxball-instant-replay').count(), 0);
      await page.waitForFunction(() => Boolean(document.querySelector('[data-testid="haxball-replay-transition"]')), undefined, { polling: 'raf' });
      await page.getByTestId('haxball-instant-replay').waitFor();
      await page.getByText('TEKRAR · REPLAY', { exact: true }).waitFor();
      await page.getByText('GOL TEKRARI', { exact: false }).waitFor();
      await page.getByRole('button', { name: 'Tekrarı geç →', exact: true }).click();
      await page.evaluate(() => document.dispatchEvent(new Event('fixture-resume')));
      await page.waitForTimeout(800);
      await page.evaluate(() => document.dispatchEvent(new Event('fixture-blue-goal')));
      await page.getByText('MAVİ GOL ATTI!', { exact: true }).waitFor();
      await page.getByTestId('haxball-instant-replay').waitFor();
      await page.evaluate(() => document.dispatchEvent(new Event('fixture-kickoff')));
      await page.getByTestId('haxball-instant-replay').waitFor({ state: 'hidden' });
      await page.evaluate(() => document.dispatchEvent(new Event('fixture-resume')));
      await page.waitForTimeout(800);
      await page.evaluate(() => document.dispatchEvent(new Event('fixture-goal')));
      await page.getByTestId('haxball-instant-replay').waitFor();
      await page.getByRole('button', { name: 'Tekrarı geç →', exact: true }).click();
    }
    await page.waitForTimeout(650);
    await page.evaluate(() => document.dispatchEvent(new Event('fixture-end')));
    await page.getByRole('heading', { name: 'Kırmızı Takım Kazandı!' }).waitFor();
    assert.equal(await page.getByTestId('haxball-instant-replay').count(), 0);
    await page.getByRole('button', { name: 'Son tekrarı izle' }).click();
    await page.getByTestId('haxball-instant-replay').waitFor();
    assert.equal(await page.getByRole('dialog').count(), 0, 'results wait until replay completes');
    await page.getByRole('button', { name: 'Tekrarı geç →', exact: true }).click();
    await page.getByRole('heading', { name: 'Kırmızı Takım Kazandı!' }).waitFor();
    await page.getByRole('button', { name: 'Son tekrarı izle' }).click();
    await page.getByTestId('haxball-instant-replay').waitFor();
    await page.getByRole('button', { name: 'Tekrarı geç →', exact: true }).click();
    await page.getByRole('region', { name: 'Maç raporu' }).waitFor();
    await page.getByText('🏆 MVP', { exact: true }).waitFor();
    assert.equal(await page.getByTestId('haxball-instant-replay').count(), 0);
    const goalCount = width === 768 ? 1 : 3;
    await page.getByRole('button', { name: `Tüm golleri izle (${goalCount})`, exact: true }).click();
    await page.getByTestId('haxball-instant-replay').waitFor();
    await page.getByText(`TÜM GOLLER · ${goalCount} gol`, { exact: false }).waitFor();
    await page.getByRole('button', { name: 'Tekrarı geç →', exact: true }).click();
    await page.getByRole('button', { name: /^1\. gol/ }).click();
    await page.getByTestId('haxball-instant-replay').waitFor();
    await page.getByRole('button', { name: 'Tekrarı geç →', exact: true }).click();
    // A new match can play a new replay; no stale highlight and no repeat loop.
    await page.evaluate(() => document.dispatchEvent(new Event('fixture-restart')));
    await page.waitForTimeout(800);
    await page.evaluate(() => document.dispatchEvent(new Event('fixture-end')));
    if (width === 768) {
      await page.getByRole('heading', { name: 'Kırmızı Takım Kazandı!' }).waitFor();
      assert.equal(await page.getByTestId('haxball-instant-replay').count(), 0);
      await page.getByRole('button', { name: 'Son tekrarı izle' }).click();
    }
    await page.getByTestId('haxball-instant-replay').waitFor();
    await page.getByRole('heading', { name: 'Kırmızı Takım Kazandı!' }).waitFor({ timeout: 4500 });
    assert.equal(await page.getByTestId('haxball-instant-replay').count(), 0);
    assert.deepEqual(errors, []);
    console.log(`PASS ${width}px: all-goal playlist and individual goal playback, multiplayer result autoplay, reachable skip, automatic completion, result modal, rematch reset, no runtime errors`);
    await page.close();
  }
} finally { await browser.close(); await vite.close(); }
