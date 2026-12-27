import assert from 'node:assert/strict';
import { test } from 'node:test';
import { api, diagnostics } from '../evals/client.ts';

test('only interrupted cart and order reads can retry and only once', async (t) => {
  const reset = () => {
    throw new TypeError('fetch failed', { cause: { code: 'ECONNRESET' } });
  };
  const stub = t.mock.method(globalThis, 'fetch', reset);
  for (const path of ['/api/cart', '/api/orders']) {
    stub.mock.resetCalls();
    await assert.rejects(api('', 'GET', path));
    assert.equal(stub.mock.callCount(), 2);
    stub.mock.resetCalls();
    await assert.rejects(api('', 'POST', path));
    assert.equal(stub.mock.callCount(), 1);
  }
  assert.equal(diagnostics.readRetries, 2);
  stub.mock.resetCalls();
  stub.mock.mockImplementation(async () => Response.json({ error: 'unauthorized' }, { status: 401 }));
  assert.equal((await api('', 'GET', '/api/cart')).status, 401);
  assert.equal(stub.mock.callCount(), 1);
});
