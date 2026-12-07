import { test } from 'node:test';
import assert from 'node:assert/strict';
import { kapChessRequestHeaders, kapChessApiFetch } from '../src/games/kapchess/api';

test('KapChess sends one bearer credential and preserves caller headers', async () => {
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const originalFetch = globalThis.fetch;
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
    getItem: (key: string) => key === 'lan_token' ? 'kapchess-fixture-token' : null,
  } });
  try {
    const headers = kapChessRequestHeaders({ 'X-Test': 'fixture' });
    const req = new Request('https://example.invalid/api/kapchess/bootstrap', { headers });
    assert.equal(req.headers.get('authorization'), 'Bearer kapchess-fixture-token');
    assert.equal(req.headers.get('x-test'), 'fixture');
    assert.equal(req.headers.get('content-type'), 'application/json');
    globalThis.fetch = async (_input, init) => {
      assert.equal(new Headers(init?.headers).get('authorization'), 'Bearer kapchess-fixture-token');
      return Response.json({ ratings: {} });
    };
    assert.deepEqual(await kapChessApiFetch('/api/kapchess/bootstrap'), { ratings: {} });
    globalThis.fetch = async () => Response.json({ error: 'Authentication required.' }, { status: 401 });
    await assert.rejects(kapChessApiFetch('/api/kapchess/bootstrap'), /session is not authorized/);
    globalThis.fetch = async () => new Response('<html></html>', { headers: { 'Content-Type': 'text/html' } });
    await assert.rejects(kapChessApiFetch('/api/kapchess/bootstrap'), /unexpected response/);
  } finally {
    globalThis.fetch = originalFetch;
    if (descriptor) Object.defineProperty(globalThis, 'localStorage', descriptor);
    else Reflect.deleteProperty(globalThis, 'localStorage');
  }
});
