import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import {
  CLEAR_LOCATION_CHANGES,
  locationChanges,
  placeChanges,
} from '../src/app/(app)/features/search/v2/landing';
import { pickTownChanges } from '../src/app/(app)/features/search/v2/v2-typed-town';

test('a picked county is written without the radius of an address', () => {
  assert.equal(
    placeChanges('King County', [-121.8, 47.5], 'county:53033')?.distance,
    null,
  );
});

test('a picked place is written the same way by every control', () => {
  assert.deepEqual(
    placeChanges('Seattle', [-122.3, 47.6], ''),
    locationChanges('Seattle', [-122.3, 47.6], ''),
  );
  assert.deepEqual(placeChanges('Everywhere', [], ''), CLEAR_LOCATION_CHANGES);
  assert.equal(placeChanges('typed words', [], ''), null);
});

test('the typed town starts at its area only', () => {
  const county = { id: 'county:53033', name: 'King County' };
  assert.deepEqual(pickTownChanges(county), {
    ...locationChanges(county.name, null, county.id),
    town: 'off',
  });
  assert.equal(pickTownChanges(county).distance, null);
});

test('the landing Change control and the need form write a place through the one writer', () => {
  for (const file of [
    'features/search/components/landing-location.tsx',
    'shared/components/search/search-need-form.tsx',
  ]) {
    const source = readFileSync(`src/app/(app)/${file}`, 'utf8');
    assert.match(source, /placeChanges\(/, file);
    assert.doesNotMatch(source, /locationChanges\(/, file);
  }
});
