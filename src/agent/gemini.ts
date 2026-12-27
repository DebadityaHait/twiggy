/** Retry only an individual provider request, never a completed tool call or a partial stream. */
export function geminiTransport(keys: string[], send: typeof fetch = fetch): typeof fetch {
  const credentials = [...new Set(keys.filter(Boolean))];
  let cursor = 0;
  return async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    if (url.origin !== 'https://generativelanguage.googleapis.com') throw new Error('Unexpected Gemini host');
    const first = cursor++ % credentials.length;
    const lite = url.pathname.includes('/models/gemini-3.5-flash-lite:');
    const attempts = lite ? Math.max(2, credentials.length) : credentials.length;
    for (let i = 0; i < attempts; i++) {
      const headers = new Headers(init?.headers);
      headers.set('x-goog-api-key', credentials[(first + i) % credentials.length]!);
      const last = i === attempts - 1;
      try {
        const response = await send(url.href, {
          ...init,
          headers,
          redirect: 'error',
          signal: AbortSignal.any([AbortSignal.timeout(14000), ...(init?.signal ? [init.signal] : [])]),
        });
        if (last || ![401, 403, 404, 429, 500, 502, 503, 504].includes(response.status)) return response;
        if (response.status === 429 && !lite) return response;
        if (lite && ![401, 403].includes(response.status))
          url.pathname = url.pathname.replace('gemini-3.5-flash-lite:', 'gemini-3.1-flash-lite:');
        await response.body?.cancel();
      } catch (error) {
        if (last || init?.signal?.aborted) throw error;
        if (lite) url.pathname = url.pathname.replace('gemini-3.5-flash-lite:', 'gemini-3.1-flash-lite:');
      }
    }
    throw new Error('Gemini credentials missing');
  };
}
