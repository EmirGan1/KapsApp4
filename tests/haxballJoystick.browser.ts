import assert from 'node:assert/strict';
import { createServer } from 'vite';
import { chromium } from 'playwright';
const vite = await createServer({ logLevel: 'error', server: { host: '127.0.0.1', port: 0 }, plugins: [{ name: 'joystick-fixture', configureServer(server) {
  server.middlewares.use(async (req, res, next) => {
    if (req.url !== '/joystick-test') return next();
    res.setHeader('Content-Type', 'text/html');
    res.end(await server.transformIndexHtml(req.url, '<meta name="viewport" content="width=device-width,initial-scale=1"><div id="root"></div><script type="module" src="/tests/haxballReplay.fixture.tsx"></script>'));
  });
} }] });
await vite.listen(); const browser = await chromium.launch();
try {
  const context = await browser.newContext({ viewport: { width: 852, height: 393 }, isMobile: true, hasTouch: true });
  const page = await context.newPage(); const errors: string[] = []; page.on('pageerror', e => errors.push(e.message));
  await page.goto(`http://127.0.0.1:${(vite.httpServer!.address() as any).port}/joystick-test`);
  const joystick = page.getByTestId('haxball-joystick'); await joystick.waitFor();
  const box = (await joystick.boundingBox())!; assert.equal(box.width, 136); assert.equal(box.height, 136);
  const center = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  const cdp = await context.newCDPSession(page);
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd' | 'touchCancel', points: { id: number; x: number; y: number }[]) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points });
  await touch('touchStart', [{ id: 1, x: center.x + 8, y: center.y }]);
  await page.waitForFunction(() => JSON.parse(document.documentElement.dataset.fixtureInput || '{}').right === true);
  await touch('touchMove', [{ id: 1, x: center.x - 8, y: center.y - 8 }]);
  await page.waitForFunction(() => { const i = JSON.parse(document.documentElement.dataset.fixtureInput || '{}'); return i.left && i.up && !i.right; });
  const kickBox = (await page.getByRole('button', { name: 'ŞUT', exact: true }).boundingBox())!;
  const kick = { id: 2, x: kickBox.x + kickBox.width / 2, y: kickBox.y + kickBox.height / 2 };
  await touch('touchStart', [{ id: 1, x: center.x - 8, y: center.y - 8 }, kick]);
  await page.waitForFunction(() => { const i = JSON.parse(document.documentElement.dataset.fixtureInput || '{}'); return i.kick && i.left && i.up; });
  await touch('touchEnd', [{ id: 1, x: center.x - 8, y: center.y - 8 }]);
  await page.waitForFunction(() => { const i = JSON.parse(document.documentElement.dataset.fixtureInput || '{}'); return i.kick && !i.left && !i.up; });
  await touch('touchEnd', []);
  await page.waitForFunction(() => !JSON.parse(document.documentElement.dataset.fixtureInput || '{}').kick);
  await touch('touchStart', [{ id: 3, x: center.x + 10, y: center.y }]);
  await page.waitForFunction(() => JSON.parse(document.documentElement.dataset.fixtureInput || '{}').right);
  await touch('touchCancel', []);
  await page.waitForFunction(() => !JSON.parse(document.documentElement.dataset.fixtureInput || '{}').right);
  assert.deepEqual(errors, []);
  console.log('PASS mobile touch: 136px target, immediate first-touch direction, 8px sensitivity, diagonal reversal, simultaneous kick, independent release and cancellation.');
  await context.close();
} finally { await browser.close(); await vite.close(); }
