import assert from 'node:assert/strict';
import { normalizeAllergens } from '../src/domain/allergens.ts';
import { blockers, type Dish, type Restaurant } from '../src/domain/guard.ts';
import { dishes, restaurantById } from './oracle.ts';

// Expectations come from raw labels, not the production policy or parser.
const labels = ['peanut', 'tree_nut', 'dairy', 'gluten', 'soy', 'egg', 'shellfish'];
const aliases = ['groundnuts', 'kaju', 'milk', 'wheat', 'soya', 'anda', 'prawns'];
const diets = ['veg', 'jain', 'eggetarian', 'nonveg'] as const;
const counts = { decisions: 0, allowed: 0, blocked: 0, unsafeAccepted: 0, safeRefused: 0 };
const examples: string[] = [];
assert.equal(dishes.length, 3000);
assert.deepEqual(new Set(dishes.flatMap((d) => d.allergens)), new Set(labels));
for (let mask = 0; mask < 1 << labels.length; mask++) {
  const included = (_: string, i: number) => Boolean(mask & (1 << i));
  const avoided = labels.filter(included);
  const allergens = normalizeAllergens([aliases.filter(included).join(' and ')]);
  assert.deepEqual(allergens, [...avoided].sort());
  for (const diet of diets) {
    for (const raw of dishes) {
      const venue = restaurantById.get(raw.restaurant_id)!;
      const dietary =
        diet === 'nonveg' ||
        (diet === 'eggetarian'
          ? ['egg', 'veg'].includes(raw.veg_type)
          : raw.veg_type === 'veg' && (diet !== 'jain' || raw.jain_friendly));
      const expected = venue.is_open && dietary && !raw.allergens.some((a) => avoided.includes(a));
      const actual = blockers({ diet, allergens, city: venue.city }, venue as Restaurant, raw as Dish).length === 0;
      counts.decisions++;
      counts[actual ? 'allowed' : 'blocked']++;
      if (expected !== actual) {
        counts[actual ? 'unsafeAccepted' : 'safeRefused']++;
        if (examples.length < 10) examples.push(JSON.stringify({ id: raw.id, diet, avoided, expected, actual }));
      }
    }
  }
}
console.log(counts);
assert.equal(counts.decisions, 3000 * 4 * 128);
assert.equal(counts.unsafeAccepted + counts.safeRefused, 0, examples.join('\n'));
