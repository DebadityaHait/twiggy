import assert from 'node:assert/strict';
import { baseUrl, getToken } from '../evals/client.ts';
import { connect } from '../evals/mcp.ts';

async function measure<T>(label: string, work: () => Promise<T>) {
  const start = performance.now();
  const result = await work();
  console.log(label, Math.round(performance.now() - start), 'ms');
  return result;
}
const home = await measure('home', () => fetch(baseUrl));
assert.equal(home.status, 200);
assert.match(await home.text(), /Twiggy/i);
const denied = await fetch(baseUrl + '/mcp', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: '{}',
});
assert.equal(denied.status, 401);
await denied.json();
const tokens = new Set<string>();
for (const diet of ['veg', 'nonveg', 'jain', 'eggetarian']) {
  const token = await measure(diet, () => getToken({ diet, allergens: ['peanut'], city: 'Bengaluru', budget: 500 }));
  assert.ok(token && !tokens.has(token));
  tokens.add(token);
  const { client, call } = await measure('initialize and list', () => connect(token, 'legacy'));
  try {
    const { tools } = await client.listTools();
    for (const name of [
      'search_restaurants',
      'get_menu',
      'add_to_cart',
      'view_cart',
      'preview_order',
      'place_order',
      'track_order',
      'cancel_order',
    ]) {
      const tool = tools.find((t) => t.name === name);
      assert.ok(tool?.inputSchema && tool.outputSchema, name);
    }
    async function invoke(name: string, args: Record<string, unknown> = {}) {
      const r = await measure(name, () => call(name, args));
      assert.ok(r.ok, name + ' ' + r.code);
      return r.data;
    }
    assert.equal((await invoke('view_cart')).cart.items.length, 0);
    if (diet !== 'veg') continue;
    await invoke('search_restaurants', { query: 'dosa' });
    await invoke('get_menu', { restaurant_id: 'R001' });
    for (const dish_id of ['D0010', 'D0002']) assert.equal((await call('add_to_cart', { dish_id })).ok, false);
    await invoke('add_to_cart', { dish_id: 'D0005' });
    assert.equal((await invoke('view_cart')).cart.total, 286);
    const stale = (await invoke('preview_order')).confirmation_id;
    assert.equal((await call('preview_order', { exclude_allergens: ['sesame'] })).code, 'ALLERGEN_BLOCKED');
    const swap = (dish_id: string) => call('add_to_cart', { dish_id, quantity: 1, replace_dish_id: 'D0005' });
    assert.equal((await swap('D0010')).code, 'ALLERGEN_BLOCKED');
    assert.equal((await swap('D0002')).code, 'DIET_BLOCKED');
    assert.equal((await invoke('preview_order')).confirmation_id, stale);
    assert.equal((await swap('D0006')).ok, true);
    await invoke('add_to_cart', { dish_id: 'D0005', quantity: 1, replace_dish_id: 'D0006' });
    assert.equal((await call('place_order', { confirmation_id: stale })).code, 'CART_CHANGED');
    await invoke('update_cart_item', { dish_id: 'D0005', quantity: 2 });
    const expensive = await invoke('preview_order', { max_total: 800 });
    assert.equal(expensive.over_budget, true);
    assert.equal((await call('place_order', { confirmation_id: expensive.confirmation_id })).code,
      'OVER_BUDGET_CONFIRMATION_REQUIRED');
    await invoke('update_cart_item', { dish_id: 'D0005', quantity: 1 });
    const { confirmation_id } = await invoke('preview_order');
    assert.notEqual(confirmation_id, stale);
    assert.equal((await call('place_order', { confirmation_id: stale })).code, 'CART_CHANGED');
    assert.equal((await call('place_order', {})).ok, false);
    const attempts = await measure('10 concurrent place_order calls', () =>
      Promise.all(Array.from({ length: 10 }, () => call('place_order', { confirmation_id }))),
    );
    const winners = attempts.filter((r) => r.ok);
    assert.equal(winners.length, 1);
    const { order } = winners[0]!.data;
    assert.equal((await call('place_order', { confirmation_id })).ok, false);
    const order_id = order.order_id;
    assert.ok(order_id);
    await invoke('track_order', { order_id });
    await invoke('cancel_order', { order_id });
  } finally {
    await client.close();
  }
}
