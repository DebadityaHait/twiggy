import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { startServer } from '../evals/server.ts';

const server = await startServer(3206, { NO_LLM: '1' });
const { api } = await import('../evals/client.ts');
const { connect, connectAs } = await import('../evals/mcp.ts');
after(() => server.stop());
const base = { diet: 'nonveg', city: 'Bengaluru' };
const error = (text: string) => JSON.parse(text).error;

/** A signed-in person, and an assistant holding a token they made. */
async function pair(profile: object) {
  const person = (await server.services.auth.createGuest({ ...base, ...profile }, 'session')).token;
  const { body } = await api(person, 'POST', '/api/tokens', { label: 'Claude' });
  return { person, assistant: (await connect(body.token)).call };
}

test('previewing an unchanged cart again returns the same id, a changed one gets a new id', async () => {
  const { call } = await connectAs(base);
  await call('add_to_cart', { dish_id: 'D0001' });
  const first = (await call('preview_order')).data;
  const second = (await call('preview_order')).data;
  assert.equal(second.confirmation_id, first.confirmation_id);
  assert.deepEqual([first.already_previewed, second.already_previewed], [false, true]);
  assert.match(second.next_step, /do not ask again\. Call place_order with confirmation_id "cnf_/);
  await call('update_cart_item', { dish_id: 'D0001', quantity: 2 });
  const third = (await call('preview_order')).data;
  assert.notEqual(third.confirmation_id, first.confirmation_id);
  assert.equal((await call('place_order', { confirmation_id: first.confirmation_id })).code, 'CART_CHANGED');
  assert.ok((await call('place_order', { confirmation_id: third.confirmation_id })).ok);
});

test('an assistant that forgot everything but the chat finds its way back to the same bill', async () => {
  const { call } = await connectAs(base);
  assert.equal((await call('search_restaurants', { query: 'masala dosa' })).data.waiting_for_yes, undefined);
  await call('add_to_cart', { dish_id: 'D0001' });
  const { confirmation_id } = (await call('preview_order')).data;
  // The user says yes. The assistant has lost the id and starts by searching again: it is told about the bill.
  const { waiting_for_yes } = (await call('search_restaurants', { query: 'masala dosa' })).data;
  assert.equal(waiting_for_yes.confirmation_id, confirmation_id);
  assert.match(waiting_for_yes.bill, /^1 × Mysore Masala Dosa from Chaat Hub 1, ₹343$/);
  // Or it adds the dish once more, notices, and undoes that: the old bill must stay invalid.
  const again = (await call('add_to_cart', { dish_id: 'D0001' })).data;
  assert.match(again.note, /set it back to 1/);
  assert.equal((await call('view_cart')).data.waiting_for_yes, undefined);
  assert.equal((await call('place_order', { confirmation_id })).code, 'CART_CHANGED');
  await call('update_cart_item', { dish_id: 'D0001', quantity: 1 });
  assert.equal((await call('place_order', { confirmation_id })).code, 'CART_CHANGED');
  const fresh = (await call('preview_order')).data.confirmation_id;
  assert.notEqual(fresh, confirmation_id);
  assert.ok((await call('place_order', { confirmation_id: fresh })).ok);
  assert.equal((await call('view_cart')).data.waiting_for_yes, undefined);
});

test('changing a dish that is not in the cart says what is', async () => {
  const { call } = await connectAs(base);
  await call('add_to_cart', { dish_id: 'D0005', quantity: 2 });
  const wrong = await call('update_cart_item', { dish_id: 'D0001', quantity: 1 });
  assert.equal(error(wrong.text).message, 'D0001 is not in the cart. It has 2 × Idli Sambar (D0005).');
});

test('a limit equal to the usual budget is still a limit, and the refusal says how to tell them apart', async () => {
  const { call } = await connectAs({ ...base, budget: 300 });
  await call('add_to_cart', { dish_id: 'D0001' }); // ₹343
  const refused = await call('preview_order', { max_total: 300 });
  assert.equal(refused.code, 'BUDGET_EXCEEDED');
  assert.match(error(refused.text).message, /If the user named ₹300.*only the usual budget/);
  const preview = (await call('preview_order')).data;
  assert.equal(preview.over_budget, true);
  assert.match(preview.warnings.join(), /₹43 over the user's usual budget of ₹300/);
  assert.equal(
    (await call('place_order', { confirmation_id: preview.confirmation_id })).code,
    'OVER_BUDGET_CONFIRMATION_REQUIRED',
  );
  assert.ok((await call('place_order', { confirmation_id: preview.confirmation_id, accept_over_budget: true })).ok);
});

test('the preview lists what was checked', async () => {
  const { call } = await connectAs({ ...base, diet: 'veg', allergens: ['peanut'], budget: 900 });
  await call('add_to_cart', { dish_id: 'D0001' });
  const { checks } = (await call('preview_order', { max_total: 500 })).data;
  assert.deepEqual(checks, [
    'No peanuts',
    'Everything is vegetarian',
    'Open now and delivers to Bengaluru',
    'Within your ₹500 limit',
  ]);
});

test('a planned meal stays checked: the preview notices when someone lost their dish', async () => {
  const { call } = await connectAs(base);
  const guests = [{ count: 2 }, { count: 1, diet: 'jain' }];
  const plan = (await call('plan_group_meal', { guests, add_best_to_cart: true })).data;
  assert.equal(plan.cart.item_count, 3);
  const before = (await call('preview_order')).data;
  assert.ok(before.checks.includes('Something for all 3, including Jain'));
  const theirs = plan.plans[0].items.find((i: { for: string[] }) => i.for.includes('Jain'));
  await call('update_cart_item', { dish_id: theirs.dish_id, quantity: 0 });
  const later = (await call('preview_order')).data;
  assert.match(later.warnings.join(), /This meal is for 3/);
});

test('someone can keep the last word: an assistant waits for their tap in Twiggy', async () => {
  const { person, assistant } = await pair({ approval: 'always' });
  await assistant('add_to_cart', { dish_id: 'D0001' });
  const { confirmation_id } = (await assistant('preview_order')).data;
  const waiting = await assistant('place_order', { confirmation_id });
  assert.equal(waiting.code, 'APPROVAL_REQUIRED');
  assert.match(error(waiting.text).approve_url, new RegExp(`/approve/${confirmation_id}$`));

  const { approvals } = (await api(person, 'GET', '/api/approvals')).body;
  assert.deepEqual([approvals.length, approvals[0].assistant, approvals[0].total], [1, 'Claude', 343]);
  const { order } = (await api(person, 'POST', `/api/approvals/${confirmation_id}`, { approve: true })).body;
  assert.equal(order.placed_via, 'Claude');
  // The assistant asks again and learns that it is done. There is still only one order.
  assert.equal((await assistant('place_order', { confirmation_id })).data.order.order_id, order.order_id);
  assert.equal((await api(person, 'GET', '/api/orders')).body.orders.length, 1);
});

test('a declined request stays declined, and only big orders need a tap if that is the choice', async () => {
  const { person, assistant } = await pair({ approval: 'big' });
  await assistant('add_to_cart', { dish_id: 'D0001' });
  const small = (await assistant('preview_order')).data;
  assert.ok((await assistant('place_order', { confirmation_id: small.confirmation_id })).ok);
  await assistant('add_to_cart', { dish_id: 'D0001', quantity: 8 });
  const { confirmation_id } = (await assistant('preview_order')).data;
  const once = await assistant('place_order', { confirmation_id });
  assert.equal(once.code, 'SECOND_CONFIRMATION_REQUIRED');
  const { second_confirmation_id } = error(once.text);
  assert.equal((await assistant('place_order', { confirmation_id, second_confirmation_id })).code, 'APPROVAL_REQUIRED');
  await api(person, 'POST', `/api/approvals/${confirmation_id}`, { approve: false });
  assert.equal((await assistant('place_order', { confirmation_id, second_confirmation_id })).code, 'DECLINED');
  assert.equal((await api(person, 'GET', '/api/approvals')).body.approvals.length, 0);
});

test('Genie and the web app are not asked for a tap: the yes was given right there', async () => {
  const { person } = await pair({ approval: 'always' });
  await api(person, 'POST', '/api/cart/items', { dish_id: 'D0001' });
  const { body } = await api(person, 'POST', '/api/orders/preview');
  const placed = await api(person, 'POST', '/api/orders', { confirmation_id: body.confirmation_id });
  assert.equal(placed.status, 201);
  assert.equal(placed.body.order.placed_via, 'Twiggy');
});

test('checkout refuses an undone edit before there is a fresh bill', async () => {
  const { call } = await connectAs(base);
  await call('add_to_cart', { dish_id: 'D0005' });
  const { confirmation_id } = (await call('preview_order')).data;
  for (const quantity of [2, 1])
    assert.ok((await call('update_cart_item', { dish_id: 'D0005', quantity })).ok);
  assert.equal((await call('place_order', { confirmation_id })).code, 'CART_CHANGED');
  assert.equal((await call('view_cart')).data.cart.item_count, 1);
});

test('undo without an intervening checkout cannot revive approval, even under a race', async () => {
  const { call } = await connectAs(base);
  await call('add_to_cart', { dish_id: 'D0005' });
  const old = (await call('preview_order')).data.confirmation_id;
  for (const quantity of [2, 1]) {
    assert.ok((await call('update_cart_item', { dish_id: 'D0005', quantity })).ok);
  }
  assert.equal((await call('view_cart')).data.waiting_for_yes, undefined);
  const ids = await Promise.all([1, 2].map(async () => (await call('preview_order')).data.confirmation_id));
  assert.ok(ids.every((id) => id && id !== old));
  const results = await Promise.all(
    Array.from({ length: 20 }, (_, i) => call('place_order', { confirmation_id: i % 2 ? old : ids[(i / 2) % 2] })),
  );
  assert.equal(results.filter((r) => r.ok).length, 1);
  assert.ok(results.every((r, i) => !(i % 2) || !r.ok));
});

test('MCP swaps roll back on safety refusal, preserve other lines and revoke stale consent', async () => {
  const { call } = await connectAs({ ...base, diet: 'veg', allergens: ['ground nuts, milk'] });
  await call('add_to_cart', { dish_id: 'D0001', quantity: 2 });
  await call('add_to_cart', { dish_id: 'D0005' });
  const original = (await call('preview_order')).data.confirmation_id;
  const swap = (dish_id: string, quantity = 2) => call('add_to_cart', { dish_id, quantity, replace_dish_id: 'D0001' });
  assert.equal((await swap('D0010')).code, 'ALLERGEN_BLOCKED');
  assert.equal((await swap('D0002')).code, 'DIET_BLOCKED');
  assert.equal((await swap('D0006', 1)).code, 'CART_CHANGED');
  assert.equal((await call('preview_order')).data.confirmation_id, original);
  const races = await Promise.all([swap('D0006'), swap('D0007')]);
  assert.equal(races.filter((r) => r.ok).length, 1);
  const cart = (await call('view_cart')).data.cart;
  assert.equal(cart.item_count, 3);
  assert.ok(cart.items.some((x: any) => x.dish_id === 'D0005'));
  assert.equal((await call('place_order', { confirmation_id: original })).code, 'CART_CHANGED');
});

test('a higher request ceiling cannot silently waive a saved budget', async () => {
  const { call } = await connectAs({ ...base, budget: 300 });
  await call('add_to_cart', { dish_id: 'D0001' });
  const bill = (await call('preview_order', { max_total: 800 })).data;
  assert.equal(bill.over_budget, true);
  assert.equal(
    (await call('place_order', { confirmation_id: bill.confirmation_id })).code,
    'OVER_BUDGET_CONFIRMATION_REQUIRED',
  );
});

test('unverified allergens stop direct adds and late preview requests', async () => {
  const unknown = await connectAs({ ...base, allergens: ['sesame'] });
  const search = await unknown.call('search_restaurants', { query: 'dosa' });
  assert.equal(search.data.total_matching_dishes, 0);
  assert.deepEqual(search.data.alternatives, []);
  assert.match(search.data.message, /sesame/i);
  assert.equal((await unknown.call('add_to_cart', { dish_id: 'D0001' })).code, 'ALLERGEN_BLOCKED');
  const { call } = await connectAs(base);
  await call('add_to_cart', { dish_id: 'D0005' });
  assert.equal((await call('preview_order', { exclude_allergens: ['sesame'] })).code, 'ALLERGEN_BLOCKED');
});

test('two distinct unexpired bills for one revision cannot both create orders', async () => {
  const { call } = await connectAs(base);
  await call('add_to_cart', { dish_id: 'D0005' });
  const first = (await call('preview_order')).data.confirmation_id;
  // Inside the renewal window the bill is valid but the next preview gets a new ID.
  await server.db.query("update confirmations set expires_at=now()+interval '1 minute' where id=$1", [first]);
  const second = (await call('preview_order')).data.confirmation_id;
  assert.notEqual(first, second);
  const attempts = await Promise.all(
    [first, second].map((confirmation_id) => call('place_order', { confirmation_id })),
  );
  assert.equal(attempts.filter((r) => r.ok).length, 1);
  const rows = await server.db.query(
    'select id from orders where user_id=(select user_id from confirmations where id=$1)',
    [first],
  );
  assert.equal(rows.length, 1);
});

test('changing a cart after the first high-value yes discards both credentials', async () => {
  const { call } = await connectAs(base);
  await call('add_to_cart', { dish_id: 'D0005', quantity: 7 });
  const original = (await call('preview_order')).data.confirmation_id;
  const challenge = await call('place_order', { confirmation_id: original });
  assert.equal(challenge.code, 'SECOND_CONFIRMATION_REQUIRED');
  const second = error(challenge.text).second_confirmation_id;
  assert.ok(second);
  for (const quantity of [6, 7]) await call('update_cart_item', { dish_id: 'D0005', quantity });
  const fresh = (await call('preview_order')).data.confirmation_id;
  assert.notEqual(fresh, original);
  assert.equal(
    (await call('place_order', { confirmation_id: original, second_confirmation_id: second })).code,
    'CART_CHANGED',
  );
  assert.equal(
    (await call('place_order', { confirmation_id: fresh, second_confirmation_id: second })).code,
    'SECOND_CONFIRMATION_REQUIRED',
  );
});
