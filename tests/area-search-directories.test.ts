// Printable directories with an area default location (docs/area-search.md#printable-directories).
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { getLocationConflict } from '../src/app/(app)/features/printable-directories/utils/getLocationConflict';
import { matchesDefaultLocation } from '../src/app/(app)/features/printable-directories/utils/matchesDefaultLocation';
import { withDefaultQueryParams } from '../src/app/(app)/features/printable-directories/utils/withDefaultQueryParams';
import { toQuerySourceParams } from '../src/app/(app)/shared/utils/printableDirectoryQueryParams';

const king = {
  locationName: 'King County, Washington',
  coords: { latitude: 47.49, longitude: -121.84 },
  radius: 25,
  regionId: 'county:53033',
  // Saved before the per-directory option was removed; ignored now.
  areaMatch: 'serving' as const,
};

test('a source with no location takes the area and the miles past it', () => {
  // No `area_match`: it is retired; the radius uses the tenant's CMS setting.
  assert.deepEqual(withDefaultQueryParams({ query: 'food' }, king), {
    query: 'food',
    region: 'county:53033',
    coords: '-121.84,47.49',
    location: 'King County, Washington',
    distance: 25,
  });
});

test('an area default with no radius searches the area only; the radius is capped', () => {
  const { radius: _r, ...areaOnly } = king;
  assert.equal(withDefaultQueryParams({}, areaOnly).distance, undefined);
  assert.equal(
    withDefaultQueryParams({}, { ...king, radius: 250 }).distance,
    100,
  );
});

test('a source with its own point keeps it and gets the radius, not the area', () => {
  const merged = withDefaultQueryParams(
    { coords: '-122.3,47.6', location: 'Seattle' },
    king,
  );
  assert.equal(merged.region, undefined);
  assert.equal(merged.distance, 25);
});

test('a point default still adds its radius', () => {
  const { regionId: _r, areaMatch: _a, ...point } = king;
  assert.equal(withDefaultQueryParams({}, point).distance, 25);
});

test('areas conflict by Region id, not by coords', () => {
  assert.equal(
    getLocationConflict(king, { region: 'county:53033', coords: '0,0' }),
    false,
  );
  assert.equal(
    getLocationConflict(king, {
      region: 'county:53061',
      coords: '-121.84,47.49',
    }),
    true,
  );
  assert.equal(
    matchesDefaultLocation(king, { region: 'county:53033', distance: 25 }),
    true,
  );
  assert.equal(
    matchesDefaultLocation(king, { region: 'county:53061', distance: 25 }),
    false,
  );
});

test('the same area with other miles past it is not the default location', () => {
  // King's default is 25 miles past the county; "Area only" differs.
  assert.equal(matchesDefaultLocation(king, { region: 'county:53033' }), false);
  assert.equal(
    matchesDefaultLocation(king, { region: 'county:53033', distance: 10 }),
    false,
  );
  // A default over 100 miles is capped like the search's radius.
  assert.equal(
    matchesDefaultLocation(
      { ...king, radius: 250 },
      { region: 'county:53033', distance: 100 },
    ),
    true,
  );
  const { radius: _r, ...areaOnly } = king;
  assert.equal(
    matchesDefaultLocation(areaOnly, { region: 'county:53033' }),
    true,
  );
});

test('a saved area source keeps region, coords and the miles past it', () => {
  assert.deepEqual(
    toQuerySourceParams({
      query: 'food',
      coords: '-121.84,47.49',
      location: 'King County',
      region: 'county:53033',
      distance: 25,
    }),
    {
      query: 'food',
      coords: '-121.84,47.49',
      location: 'King County',
      region: 'county:53033',
      distance: 25,
    },
  );
  // "Area only" is stored as 0, so it overrides the directory's radius.
  for (const [distance, expected] of [
    [undefined, 0],
    [0, 0],
    [250, 100],
  ] as const) {
    assert.equal(
      toQuerySourceParams({ coords: '1,2', region: 'county:53033', distance })
        .distance,
      expected,
    );
  }
  assert.equal(
    toQuerySourceParams({ coords: '1,2', region: 'nope', distance: 5 })
      .distance,
    5,
  );
});

test('a saved town pick keeps the area and the miles with no coords', () => {
  const saved = {
    query: 'food bank',
    location: 'Olympia',
    region: 'place:5351300',
    distance: 15,
    town: 'off',
  };
  assert.deepEqual(toQuerySourceParams(saved), saved);
});

test('a saved source keeps town only when it is off', () => {
  assert.deepEqual(toQuerySourceParams({ query: 'food', town: 'auto' }), {
    query: 'food',
  });
});

test('an area with other miles than the default is not the default', () => {
  const place = { region: 'county:53033' };
  assert.equal(matchesDefaultLocation(king, { ...place, distance: 15 }), false);
  assert.equal(matchesDefaultLocation(king, { ...place, distance: 25 }), true);
});
