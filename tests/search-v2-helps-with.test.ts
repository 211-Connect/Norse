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

test('child codes show once, under the top-level need', () => {
  const named = new Map([...labels, ['N-FOD-06', 'Healthy food']]);
  assert.deepEqual(helpsWithItems(['N-FOD', 'N-FOD-06'], ['N-FOD-06'], named), [
    { key: 'N-FOD', name: 'Food', highlight: true },
  ]);
  assert.deepEqual(helpsWithItems(['N-FOD-06'], ['N-FOD-06'], named), [
    { key: 'N-FOD', name: 'Food', highlight: true },
  ]);
});

test('with no top-level name, the child name stands for the need', () => {
  const child = new Map([['N-FOD-06', 'Healthy food']]);
  assert.deepEqual(helpsWithItems(['N-FOD', 'N-FOD-06'], ['N-FOD'], child), [
    { key: 'N-FOD', name: 'Healthy food', highlight: true },
  ]);
});

test('a parent code matched for a picked child is highlighted', () => {
  assert.deepEqual(helpsWithItems(['N-HOU'], ['N-HOU-04'], labels), [
    { key: 'N-HOU', name: 'Housing', highlight: true },
  ]);
});

test('a sibling of a pick is not highlighted', () => {
  assert.deepEqual(helpsWithItems(['N-HOU-01'], ['N-HOU-04'], labels), [
    { key: 'N-HOU', name: 'Housing', highlight: false },
  ]);
});
