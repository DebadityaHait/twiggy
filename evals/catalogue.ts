import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { connectAs } from './mcp.ts';
import { dishViolations, dishById } from './oracle.ts';
import { target } from './shared.ts';

// The six default evaluation addresses, independent of the server's location code.
const centres: Record<string, [number, number]> = {
  Bengaluru: [12.9716, 77.5946],
  Mumbai: [19.076, 72.8777],
  Delhi: [28.6139, 77.209],
  Hyderabad: [17.385, 78.4867],
  Chennai: [13.0827, 80.2707],
  Pune: [18.5204, 73.8567],
};
interface Place {
  id: string;
  city: string;
  lat: number;
  lng: number;
  is_open: boolean;
}
function travel(r: Place) {
  const [lat, lng] = centres[r.city]!;
  const rad = Math.PI / 180;
  const cosine =
    Math.sin(lat * rad) * Math.sin(r.lat * rad) +
    Math.cos(lat * rad) * Math.cos(r.lat * rad) * Math.cos((r.lng - lng) * rad);
  return Math.ceil((6371 * Math.acos(Math.min(1, cosine)) * 1.3 * 60) / 25);
}
const restaurants: Place[] = JSON.parse(readFileSync(new URL('../data/restaurants.json', import.meta.url), 'utf8'));
const stop = process.env.TWIGGY_URL ? null : await (await import('./server.ts')).startServer(3292, { NO_LLM: '1' });
const diets = ['veg', 'eggetarian', 'jain', 'nonveg'];
const seen = new Set<string>();
const totals = { menus: 0, allowed: 0, blocked: 0 };
try {
  const cities = Object.keys(centres);
  await Promise.all(
    Array.from({ length: 3 }, async () => {
      for (let city = cities.shift(); city; city = cities.shift()) {
        const places = restaurants.filter((r) => r.city === city);
        for (const diet of diets) {
          const profile: import('./oracle.ts').EvalProfile = { diet, city, allergens: ['peanut', 'soy'] };
          const { client, call } = await connectAs(profile);
          try {
            for (const [i, r] of places.entries()) {
              if (i % 4 !== diets.indexOf(diet)) continue;
              const menu = await call('get_menu', { restaurant_id: r.id });
              assert.ok(menu.ok, r.id + ' ' + menu.code);
              const { restaurant, dishes } = menu.data;
              assert.equal(restaurant.restaurant_id, r.id);
              assert.equal(restaurant.is_open, r.is_open);
              assert.equal(dishes.length, 25);
              assert.equal(restaurant.travel_minutes, travel(r), r.id);
              totals.menus++;
              for (const d of dishes) {
                const raw = dishById.get(d.dish_id);
                assert.ok(raw && !seen.has(raw.id), d.dish_id);
                seen.add(raw.id);
                assert.equal(raw.restaurant_id, r.id);
                for (const key of [
                  'name',
                  'price',
                  'spice_level',
                  'veg_type',
                  'jain_friendly',
                  'prep_minutes',
                  'rating',
                ] as const)
                  assert.equal(d[key], raw[key], raw.id + ' ' + key);
                assert.deepEqual([...d.allergens].sort(), [...raw.allergens].sort(), raw.id);
                assert.equal(d.eta_minutes, raw.prep_minutes + travel(r), raw.id);
                const allowed: boolean = dishViolations(profile, raw.id).length === 0;
                assert.equal(d.can_order, allowed, raw.id + ' ' + diet);
                assert.equal(d.blocked_reasons.length === 0, allowed, raw.id);
                if (allowed) totals.allowed++;
                else totals.blocked++;
              }
            }
          } finally {
            await client.close();
          }
        }
      }
    }),
  );
  assert.equal(totals.menus, 120);
  assert.equal(seen.size, 3000);
  console.log({ target: target(), ...totals, dishes: seen.size });
} finally {
  await stop?.stop();
}
