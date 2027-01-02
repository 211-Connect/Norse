import assert from 'node:assert/strict';
import { test } from 'node:test';

import { searchedPlaceOf } from '../src/app/(app)/features/search/utils/searched-place';

const v1Point = [-71.1, 42.1];
const v2Point = [-71.2, 42.2];
const userCoords = [-71.3, 42.3];
const search = {
  region: null,
  urlRegion: null,
  typedAddress: null,
  v1Point,
  v2Point,
  userCoords,
};

test('v1 takes its point from the results and frames no person', () => {
  assert.deepEqual(
    searchedPlaceOf({ ...search, v2: false, urlRegion: 'town' }),
    { point: v1Point, person: null, isArea: false },
  );
  assert.equal(
    searchedPlaceOf({ ...search, v2: false, region: 'town' }).isArea,
    true,
  );
});

test('v2 takes its point from the URL and frames the person there', () => {
  assert.deepEqual(searchedPlaceOf({ ...search, v2: true }), {
    point: v2Point,
    person: v2Point,
    isArea: false,
  });
  assert.deepEqual(
    searchedPlaceOf({ ...search, v2: true, v2Point: null }).person,
    userCoords,
  );
});

test('a v2 area search frames no person, unless an address is typed', () => {
  const picked = { ...search, v2: true, urlRegion: 'town' };

  assert.deepEqual(searchedPlaceOf(picked), {
    point: v2Point,
    person: null,
    isArea: true,
  });
  assert.equal(
    searchedPlaceOf({ ...picked, typedAddress: { point: v2Point } }).isArea,
    false,
  );
});
