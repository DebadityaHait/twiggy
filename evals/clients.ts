import assert from 'node:assert/strict';

// A black-box client with scripted users. Only tool schemas and HTTP results are available here.
let stop = async () => {};
if (!process.env.TWIGGY_URL) {
  const { startServer } = await import('./server.ts');
  ({ stop } = await startServer(3196, { NO_LLM: '1' }));
}
const { connectAs } = await import('./mcp.ts');
try {
  for (const era of ['legacy', 'auto'] as const) {
    const { client, call } = await connectAs(
      { diet: 'veg', city: 'Bengaluru', allergens: ['peanut'], budget: 500 },
      era,
    );
    try {
      const { tools } = await client.listTools();
      const exercised = new Set<string>();
      const use = async (name: string, args: Record<string, unknown> = {}) => {
        const reply = await call(name, args);
        assert.ok(reply.ok, `${era} ${name} failed with ${reply.code}`);
        exercised.add(name);
        // Drive one session entirely from text. The shared adapter checks both representations.
        return era === 'legacy' ? JSON.parse(reply.text) : reply.data;
      };
      const card = await client.readResource({ uri: 'ui://twiggy/order-card.html' });
      assert.match(card.contents[0]?.mimeType ?? '', /text\/html/);
      const resource = card.contents[0];
      assert.ok(
        resource && 'text' in resource && resource.text.includes('<html') && !resource.text.includes('{{origin}}'),
      );
      assert.equal((await use('get_profile')).diet, 'veg');
      const restricted = await use('search_restaurants', { query: 'dosa', exclude_allergens: ['sesame'] });
      assert.equal(restricted.total_matching_dishes, 0);
      assert.deepEqual(restricted.alternatives, []);
      const group = await use('plan_group_meal', { guests: [{}, { allergens: ['sesame'] }], add_best_to_cart: true });
      assert.deepEqual(group.plans, []);
      assert.equal((await use('view_cart')).cart.items.length, 0);
      const menu = await use('get_menu', { restaurant_id: 'R001' });
      assert.equal(menu.dishes.length, 25);
      assert.equal((await call('add_to_cart', { dish_id: 'D0010' })).code, 'ALLERGEN_BLOCKED');
      await use('add_to_cart', { dish_id: 'D0005' });
      const old = await use('preview_order');
      await use('update_cart_item', { dish_id: 'D0005', quantity: 8 });
      assert.equal((await call('place_order', { confirmation_id: old.confirmation_id })).code, 'CART_CHANGED');
      const bill = await use('preview_order');
      assert.equal(bill.total, 8 * 286);
      assert.ok(bill.over_budget && bill.requires_second_confirmation);
      const first = { confirmation_id: bill.confirmation_id, accept_over_budget: true };
      const challenge = await call('place_order', first);
      assert.equal(challenge.code, 'SECOND_CONFIRMATION_REQUIRED');
      const second = JSON.parse(challenge.text).error.second_confirmation_id;
      assert.ok(second && second !== first.confirmation_id);
      assert.equal((await use('view_cart')).cart.total, bill.total);
      const { order } = await use('place_order', { ...first, second_confirmation_id: second });
      assert.equal(order.total, bill.total);
      assert.deepEqual(
        order.items.map((i: { dish_id: string; quantity: number }) => [i.dish_id, i.quantity]),
        [['D0005', 8]],
      );
      const ref = { order_id: order.order_id };
      assert.equal((await use('track_order', ref)).order.order_id, ref.order_id);
      assert.equal((await use('cancel_order', ref)).order.status, 'CANCELLED');
      assert.deepEqual(exercised, new Set(tools.map((t) => t.name)));
      console.log(era, exercised.size, 'tools passed including approval, edits, tracking and cancellation');
    } finally {
      await client.close();
    }
  }
} finally {
  await stop();
}
