import assert from 'node:assert/strict';
import { test } from 'node:test';
import { geminiTransport } from '../src/agent/gemini.ts';
import { withoutSecrets } from '../src/log.ts';

const url =
  'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:streamGenerateContent?alt=sse';
test('Gemini rotates credentials and steps down on capacity errors without replaying a successful request', async () => {
  const calls: string[] = [];
  const request = geminiTransport(['first', 'second'], async (input, init) => {
    calls.push(new URL(String(input)).pathname + ' ' + new Headers(init?.headers).get('x-goog-api-key'));
    return new Response(null, { status: calls.length === 1 ? 429 : 200 });
  });
  assert.equal((await request(url)).status, 200);
  await request(url);
  assert.deepEqual(
    calls.map((x) => x.split('/').pop()),
    [
      'gemini-3.5-flash-lite:streamGenerateContent first',
      'gemini-3.1-flash-lite:streamGenerateContent second',
      'gemini-3.5-flash-lite:streamGenerateContent second',
    ],
  );
  await assert.rejects(request('https://example.com'), /Unexpected/);
  assert.equal(calls.length, 3);
});
test('Gemini rejects invalid requests without retrying and redacts credentials', async () => {
  let calls = 0;
  const send = geminiTransport(['a', 'b'], async () => {
    calls++;
    return new Response(null, { status: 400 });
  });
  assert.equal((await send(url)).status, 400);
  assert.equal(calls, 1);
  assert.equal(withoutSecrets('AQ.' + 'x'.repeat(48)), 'google-***');
});
