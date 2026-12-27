import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { test } from 'node:test';
import { parseEnv } from 'node:util';

test('the environment template declares every runtime and test setting with an empty value', () => {
  const template = readFileSync('.env.example', 'utf8');
  const entries = template.split(/\r?\n/).filter((line) => line && !line.startsWith('#'));
  assert.ok(entries.every((line) => /^[A-Z][A-Z_0-9]*=$/.test(line)));
  const keys = new Set(Object.keys(parseEnv(template)));
  assert.equal(keys.size, entries.length);
  const paths = [
    'playwright.config.ts',
    ...['src', 'scripts', 'tests', 'evals', 'web/src'].flatMap((dir) =>
      readdirSync(dir, { recursive: true, encoding: 'utf8' })
        .filter((f) => /\.(tsx?|mjs)$/.test(f))
        .map((f) => dir + '/' + f),
    ),
  ];
  const required = new Set(['DATABASE_URL', 'POSTGRES_URL']);
  for (const file of paths) {
    const source = readFileSync(file, 'utf8');
    for (const match of source.matchAll(/(?:\benv\.|\bnum\(['"])([A-Z][A-Z_0-9]*)/g)) required.add(match[1]!);
  }
  assert.deepEqual(
    [...required].filter((k) => !keys.has(k)),
    [],
  );
});
