import assert from 'node:assert/strict';
import { test } from 'node:test';
import { understand } from '../src/agent/language.ts';

const approvals = [
  'yes',
  'okay',
  'go ahead',
  'place it',
  'sure',
  'haan',
  'theek hai',
  'confirm',
  'yes please',
  'proceed',
  'yep',
  'do it',
];
const exceptions = [
  '?',
  '？',
  '؟',
  '👎',
  '🙅',
  '🛑',
  '❌',
  '😬',
  'but wait',
  'only if it is cheaper',
  'make it two',
  'do not order',
  'if there are no nuts',
  'actually cancel',
];

test('consent distinguishes 12 approvals from 168 qualified, contradictory or questioning replies', () => {
  for (const answer of approvals) {
    assert.equal(understand(answer).plainYes, true, answer);
    for (const caveat of exceptions) {
      const message = answer + ' ' + caveat;
      assert.equal(understand(message).plainYes, false, message);
    }
  }
});
