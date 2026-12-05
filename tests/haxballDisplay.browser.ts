import assert from 'node:assert/strict';
import { createServer } from 'vite';
import { chromium } from 'playwright';
const vite = await createServer({ logLevel: 'error', server: { host: '127.0.0.1', port: 0 }, plugins: [{ name: 'haxball-mobile-display-test', configureServer(server) {
  server.middlewares.use(async (req, res, next) => {
    if (req.url !== '/display-test') return next();
    res.setHeader('Content-Type', 'text/html');
    res.end(await server.transformIndexHtml(req.url, '<meta name="viewport" content="width=device-width,initial-scale=1"><div id="root"></div><script type="module" src="/tests/haxball.fixture.tsx"></script>'));
  });
} }] });
await vite.listen();
const browser = await chromium.launch();
try {
  const context = await browser.newContext({ viewport: { width: 393, height: 852 }, isMobile: true, hasTouch: true });
  await context.addInitScript(`(() => {
    const calls = []; window.__displayCalls = calls;
    Object.defineProperty(Element.prototype, 'requestFullscreen', { value: async () => { calls.push('fullscreen'); Object.defineProperty(document, 'fullscreenElement', { configurable: true, value: document.documentElement }); } });
    Object.defineProperty(screen.orientation, 'lock', { value: async (value) => { calls.push(value); } });
    Object.defineProperty(screen.orientation, 'unlock', { value: () => { calls.push('unlock'); } });
    Object.defineProperty(document, 'exitFullscreen', { value: async () => { calls.push('exit'); Object.defineProperty(document, 'fullscreenElement', { configurable: true, value: null }); } });
  })();`);
  const page = await context.newPage(), errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(`http://127.0.0.1:${(vite.httpServer!.address() as any).port}/display-test`);
  await page.getByRole('button', { name: 'Hızlı Maç Başlat' }).click();
  await page.getByTestId('haxball-game-shell').waitFor();
  await page.waitForFunction(() => (window as any).__displayCalls.includes('landscape'));
  assert.deepEqual(await page.evaluate(() => (window as any).__displayCalls), ['fullscreen', 'landscape']);
  await page.getByRole('button', { name: 'Yatay ekran', exact: true }).click();
  assert.equal(await page.evaluate(() => (window as any).__displayCalls.at(-1)), 'landscape');
  await page.setViewportSize({ width: 852, height: 393 });
  await page.getByTestId('haxball-canvas').waitFor();
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  assert.equal(await page.getByRole('button', { name: 'Oyuncu davet et' }).count(), 0);
  assert.deepEqual(errors, []);
  console.log('PASS mobile entry: fullscreen before landscape lock, retry button, landscape canvas, no invite overlay, no runtime errors. Orientation API mocked; physical Android rotation not verified.');
  await context.close();
} finally { await browser.close(); await vite.close(); }
