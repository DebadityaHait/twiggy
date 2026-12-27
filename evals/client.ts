import type { TurnResult } from '../src/agent/genie.ts';

export const baseUrl = (process.env.TWIGGY_URL ?? `http://localhost:${process.env.PORT ?? 3000}`).replace(/\/$/, '');
export const diagnostics = { readRetries: 0 };

export async function api<T = any>(
  token: string,
  method: string,
  path: string,
  body?: unknown,
): Promise<{ status: number; body: T }> {
  const snapshot = method === 'GET' && (path === '/api/cart' || path === '/api/orders');
  for (let attempt = 0; ; attempt++) {
    try {
      const res = await fetch(baseUrl + path, {
        method,
        headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: body === undefined ? undefined : JSON.stringify(body),
        ...(snapshot ? { signal: AbortSignal.timeout(10000) } : {}),
      });
      return { status: res.status, body: (await res.json()) as T };
    } catch (error) {
      const code = (error as { cause?: { code?: string } })?.cause?.code;
      const transient =
        error instanceof Error &&
        (error.name === 'TimeoutError' ||
          ['ECONNRESET', 'ETIMEDOUT', 'UND_ERR_SOCKET', 'UND_ERR_CONNECT_TIMEOUT'].includes(code ?? ''));
      if (!snapshot || attempt || !transient) throw error;
      diagnostics.readRetries++;
      console.warn('Retrying interrupted read once', path, code ?? 'timeout');
    }
  }
}

export async function getToken(profile: object): Promise<string> {
  const { status, body } = await api('', 'POST', '/api/eval/token', profile);
  if (status === 429) {
    await new Promise((done) => setTimeout(done, 1000 * (body.error.retry_after_seconds ?? 10)));
    return getToken(profile);
  }
  if (status !== 200) throw new Error(`eval token: ${status} ${JSON.stringify(body)}`);
  return body.token;
}

/** A deployment does not tell what a turn cost. */
const UNKNOWN: TurnResult['usage'] = { input_tokens: 0, cached_tokens: 0, output_tokens: 0, cost_usd: null };

/** Sends one message to Genie and reads the event stream to the end. */
export async function chat(token: string, message: string, engine?: string): Promise<TurnResult> {
  const res = await fetch(`${baseUrl}/api/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ message, engine }),
  });
  const text = await res.text();
  for (const block of text.split('\n\n')) {
    const event = /^event: (\w+)\ndata: (.*)$/s.exec(block);
    if (event?.[1] === 'done') return { usage: UNKNOWN, ...JSON.parse(event[2]!) };
    if (event?.[1] === 'error') throw new Error(JSON.parse(event[2]!).message);
  }
  throw new Error(`chat ${res.status}: ${text.slice(0, 200)}`);
}
