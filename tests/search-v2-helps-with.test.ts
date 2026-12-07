import assert from 'node:assert/strict';
import test from 'node:test';

import { helpsWithItems } from '../src/app/(app)/features/search/v2/v2-results';

const labels = new Map([
  ['N-FOD', 'Food'],
  ['N-HOU', 'Housing'],
]);

test('each matched need is named, and a picked one is highlighted', () => {
  assert.deepEqual(helpsWithItems(['N-FOD', 'N-HOU'], ['N-HOU'], labels), [
    { key: 'N-FOD', name: 'Food', highlight: false },
    { key: 'N-HOU', name: 'Housing', highlight: true },
  ]);
});

test('no matched need gives no items', () => {
  assert.deepEqual(helpsWithItems([], ['N-HOU'], labels), []);
  assert.deepEqual(helpsWithItems(undefined, ['N-HOU'], labels), []);
});

test('a code with no name is left out, never shown raw', () => {
  assert.deepEqual(helpsWithItems(['N-XYZ'], ['N-XYZ'], labels), []);
});
