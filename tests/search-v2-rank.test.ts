import assert from 'node:assert/strict';
import { test } from 'node:test';

import { resultRank } from '../src/app/(app)/features/search/utils/result-rank';

test('rank counts from 1 on page 1', () => {
  assert.equal(resultRank(1, 25, 0), 1);
  assert.equal(resultRank(1, 25, 24), 25);
});

test('rank continues across pages by the real page size', () => {
  assert.equal(resultRank(2, 100, 0), 101);
  assert.equal(resultRank(3, 25, 4), 55);
});

test('a missing or zero page counts as page 1', () => {
  assert.equal(resultRank(0, 25, 2), 3);
});
