// Mutate disposable source copies only. Require a named assertion failure, never
// a crash, timeout, missing fixture, or unavailable database, as evidence.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const cases = [
  [
    'cart revision',
    'checkout',
    'checkout refuses an undone edit',
    'src/services/checkout.ts',
    'cart.version !== confirmation!.cart_version || ',
    '',
  ],
  [
    'budget',
    'checkout',
    'a higher request ceiling',
    'src/services/checkout.ts',
    'const overBudget = view.over_budget;',
    'const overBudget = false;',
  ],
  [
    'second answer',
    'checkout',
    'changing a cart after the first high-value',
    'src/services/checkout.ts',
    'if (big && (!conf.second_id',
    'if (false && (!conf.second_id',
  ],
  [
    'unknown allergen',
    'checkout',
    'unverified allergens stop',
    'src/services/search.ts',
    'unknown.length || allergenHits',
    'allergenHits',
  ],
  ['mixed approval', 'consent', 'consent distinguishes', 'src/agent/language.ts', 'unqualified &&', 'true &&'],
];
const root = mkdtempSync(join(process.cwd(), '.policy-test-'));
function run(file, name) {
  const result = spawnSync(
    process.execPath,
    ['--import', 'tsx', '--test', '--test-reporter=tap', '--test-name-pattern', name, 'tests/' + file + '.test.ts'],
    {
      cwd: root,
      encoding: 'utf8',
      timeout: 30000,
      env: { ...process.env, DATABASE_URL: '', TWIGGY_URL: '', NO_LLM: '1' },
    },
  );
  if (result.error) throw result.error;
  return result;
}
try {
  for (const path of ['src', 'tests', 'data', 'evals', 'package.json', 'tsconfig.json'])
    cpSync(path, join(root, path), { recursive: true, filter: (p) => !p.endsWith('results') });
  for (const file of new Set(cases.map((c) => c[1]))) {
    const baseline = run(file, '.');
    assert.equal(baseline.status, 0, 'Clean baseline failed for ' + file);
  }
  for (const [label, file, name, path, from, to] of cases) {
    const copy = join(root, path);
    const source = readFileSync(copy, 'utf8');
    assert.ok(source.includes(from), 'Update test mutation for ' + label);
    writeFileSync(copy, source.replace(from, to));
    const result = run(file, name);
    writeFileSync(copy, source);
    assert.ok(
      result.status === 1 &&
        result.stdout.includes('ERR_ASSERTION') &&
        result.stdout.split('\n').some((line) => /^not ok /.test(line) && line.includes(name)),
      'Expected a targeted assertion failure for ' + label,
    );
    console.log('Detected regression in', label);
  }
} finally {
  rmSync(root, { recursive: true, force: true });
}
