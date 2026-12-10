// The radius past an area's outline (docs/area-search.md#radius).
import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  isFilteringKey,
  isRefinementKey,
} from '../src/app/(app)/features/landing-pages/lib/search';
import { startingDistance } from '../src/app/(app)/shared/lib/search-distance-preference';
import { areaDistance } from '../src/types/areaSearch';

test('areaDistance keeps whole miles from 1 to 100, else none', () => {
  assert.equal(areaDistance('25'), 25);
  assert.equal(areaDistance(7.9), 7);
  assert.equal(areaDistance('250'), 100);
  for (const value of [undefined, null, '', '0', 0, '-5', 'abc', 0.5]) {
    assert.equal(areaDistance(value), undefined, String(value));
  }
});

test('an area starts at "Area only"; an address at the tenant default', () => {
  assert.equal(startingDistance('county:53033', 10), '0');
  assert.equal(startingDistance('', 10), '10');
  assert.equal(startingDistance(''), '0');
});

test('a landing page radius is a refinement: the page is noindex, not redirected', () => {
  assert.equal(isRefinementKey('distance'), true);
  assert.equal(isFilteringKey('distance'), true);
});
