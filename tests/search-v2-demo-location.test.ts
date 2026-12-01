import assert from 'node:assert/strict';
import test from 'node:test';

import { showsRadiusInFilterPanel } from '../src/app/(app)/features/search/utils/radius';
import {
  commitsLocation,
  locationChanges,
} from '../src/app/(app)/features/search/v2/landing';
import { buildV2Url } from '../src/app/(app)/features/search/v2/v2-request';

const sent = (query: string) =>
  new URL(buildV2Url('http://api', new URLSearchParams(query), 't1'))
    .searchParams;

test('a first typed letter of a new place is not a committed place', () => {
  assert.equal(commitsLocation('S', [], ''), false);
  assert.equal(commitsLocation('Seattle', [], ''), false);
});

test('a picked place and Everywhere are committed places', () => {
  assert.equal(commitsLocation('Seattle, WA', [-122.3, 47.6], ''), true);
  assert.equal(commitsLocation('Seattle, WA', [], 'place:5363000'), true);
  assert.equal(commitsLocation('Everywhere', [], ''), true);
});

test('a picked point writes the radius the page shows', () => {
  assert.deepEqual(locationChanges('400 Broad St', [-122.3, 47.6], '', '10'), {
    location: '400 Broad St',
    coords: '-122.3,47.6',
    region: null,
    distance: '10',
  });
});

test('a picked area drops the radius', () => {
  assert.equal(
    locationChanges('Seattle', [-122.3, 47.6], 'place:5363000', '10').distance,
    null,
  );
});

test('a picked point with no radius leaves the radius as it is', () => {
  assert.equal('distance' in locationChanges('x', [1, 2], '', ''), false);
  assert.equal(
    'distance' in locationChanges('x', [1, 2], '', undefined),
    false,
  );
});

test('v2 call from an address with no radius asks for any distance, as v1 does', () => {
  assert.equal(sent('query=food&coords=-122.3,47.6').get('distance'), '0');
});

test('v2 call keeps a radius the page states', () => {
  assert.equal(
    sent('query=food&coords=-122.3,47.6&distance=10').get('distance'),
    '10',
  );
});

test('v2 call adds no radius to an area or to a search with no point', () => {
  assert.equal(
    sent('query=food&coords=-122.3,47.6&region=place:5363000').has('distance'),
    false,
  );
  assert.equal(sent('query=food').has('distance'), false);
});

test('the radius is in one place at a time: the filter panel needs a URL point and no sort-row radius', () => {
  assert.equal(
    showsRadiusInFilterPanel({ hasCoordinates: false, besideSort: false }),
    false,
  );
  assert.equal(
    showsRadiusInFilterPanel({ hasCoordinates: true, besideSort: true }),
    false,
  );
  assert.equal(
    showsRadiusInFilterPanel({ hasCoordinates: true, besideSort: false }),
    true,
  );
});

test('v2 call with no radius uses the tenant default radius when it has one', () => {
  const url = buildV2Url(
    'http://api',
    new URLSearchParams('query=food&coords=-122.3,47.6'),
    't1',
    { defaultRadius: 10 },
  );
  assert.equal(new URL(url).searchParams.get('distance'), '10');
});
