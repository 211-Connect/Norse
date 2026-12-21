import assert from 'node:assert/strict';
import { test } from 'node:test';

import { pointSearchState } from '../src/app/(app)/shared/lib/point-search-state';

const tapped = { address: '1 Main St', coordinates: [-122, 47] } as never;
const state = (searchCoordinates: number[], searchDistance: string) => ({
  searchRegion: '',
  searchCoordinates,
  searchDistance,
});

test('a tapped place with no earlier place starts at the default radius', () => {
  assert.equal(
    pointSearchState(state([], '0'), tapped, 10).searchDistance,
    '10',
  );
});

test('a tapped place keeps the radius chosen for the earlier point', () => {
  assert.equal(
    pointSearchState(state([-122, 47], '25'), tapped, 10).searchDistance,
    '25',
  );
});
