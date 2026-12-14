import assert from 'node:assert/strict';
import { test } from 'node:test';
import { setTimeout as wait } from 'node:timers/promises';
import { CallReconnectGrace } from '../src/server/callReconnectGrace';

test('a reconnect cancels teardown without affecting the other participant', async () => {
  const grace = new CallReconnectGrace(25);
  const ended: number[] = [];
  grace.schedule(1, () => ended.push(1));
  grace.schedule(2, () => ended.push(2));
  grace.cancel(1);
  await wait(55);
  assert.deepEqual(ended, [2]);
});
test('repeated disconnects replace stale deadlines and media reception extends the call', async () => {
  const grace = new CallReconnectGrace(55);
  const ended: string[] = [];
  grace.schedule(1, () => ended.push('stale'));
  await wait(25);
  grace.schedule(1, () => ended.push('current'));
  await wait(35);
  grace.refresh(1);
  await wait(35);
  assert.deepEqual(ended, []);
  await wait(40);
  assert.deepEqual(ended, ['current']);
});
