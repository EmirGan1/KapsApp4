import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHaxballDisplay } from '../src/utils/haxballDisplay';
function fixture() {
  const calls: string[] = [];
  const doc: any = { fullscreenElement: null, documentElement: {}, exitFullscreen: async () => { calls.push('exit'); doc.fullscreenElement = null; } };
  doc.documentElement.requestFullscreen = async () => { calls.push('fullscreen'); doc.fullscreenElement = doc.documentElement; };
  const orientation = { lock: async (value: string) => { assert.equal(doc.fullscreenElement, doc.documentElement); calls.push(value); }, unlock: () => { calls.push('unlock'); } };
  return { calls, doc, orientation };
}
test('Android entry requests fullscreen during tap, then locks landscape; leaving restores display', async () => {
  const f = fixture(), session = createHaxballDisplay(f.doc, f.orientation);
  const pending = session.enter(); assert.deepEqual(f.calls, ['fullscreen']);
  assert.equal(await pending, ''); assert.deepEqual(f.calls, ['fullscreen', 'landscape']);
  session.release(); assert.deepEqual(f.calls, ['fullscreen', 'landscape', 'unlock', 'exit']);
});
test('unsupported orientation returns actionable feedback without breaking the game', async () => {
  const f = fixture(); const session = createHaxballDisplay(f.doc, {});
  assert.match(await session.enter(), /desteklenmiyor/); session.release();
});
test('rejected lock can be retried by the visible landscape button', async () => {
  const f = fixture(); let attempt = 0;
  f.orientation.lock = async () => { if (++attempt === 1) throw new Error('Denied'); };
  const session = createHaxballDisplay(f.doc, f.orientation);
  assert.match(await session.enter(), /uygulanamadı/); assert.equal(await session.enter(), ''); session.release();
});
test('leaving while fullscreen is pending does not leave the device locked', async () => {
  const f = fixture(); let complete: () => void;
  f.doc.documentElement.requestFullscreen = () => new Promise<void>(resolve => { complete = () => { f.doc.fullscreenElement = f.doc.documentElement; resolve(); }; });
  const session = createHaxballDisplay(f.doc, f.orientation), pending = session.enter();
  session.release(); complete!(); await pending;
  assert.equal(f.doc.fullscreenElement, null); assert.ok(!f.calls.includes('landscape'));
});
