import assert from 'node:assert/strict';
import test from 'node:test';

import { NEED_TIER1_NAMES } from '../src/app/(app)/features/search/v2/need-tier1-names';
import { helpsWithItems } from '../src/app/(app)/features/search/v2/v2-results';

const CODE = /N-[A-Z]{3}(-\d\d)?/;

test('answered Tier 2 need with no question in the response shows its Tier 1 name, not the code', () => {
  const labels = new Map([...NEED_TIER1_NAMES]);
  const items = helpsWithItems(['N-MON-01', 'N-MON'], ['N-MON-01'], labels);
  assert.deepEqual(items, [{ key: 'N-MON', name: 'Money', highlight: true }]);
  for (const item of items) assert.doesNotMatch(item.name, CODE);
});

test('a need with no known name adds no chip instead of printing its code', () => {
  const items = helpsWithItems(['N-ZZZ-01'], ['N-ZZZ-01'], new Map());
  assert.deepEqual(items, []);
});
