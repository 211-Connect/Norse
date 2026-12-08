// The `region` slot: an area search (docs/area-search.md) in the /search URL.
import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  applyWriterRules,
  liftQueryString,
  searchIntent,
  serializeSearch,
} from '../src/app/(app)/features/search/intent';
import { toFindResourcesQuery } from '../src/app/(app)/features/search/intent/legacy';
import { toSearchParams } from '../src/app/(app)/shared/lib/search-params';

const envelope = { passThrough: [] };
const write = (values: Parameters<typeof searchIntent>[0]) => {
  const written = applyWriterRules(searchIntent(values), envelope, {
    searchEngine: 'classic',
  });
  return serializeSearch(written.intent, written.envelope);
};

test('a region is written with its location and the miles past it', () => {
  const url = new URLSearchParams(
    write({
      location: 'King County, Washington, United States',
      coords: [-121.83, 47.49],
      region: 'county:53033',
      distance: '25',
    }),
  );
  assert.equal(url.get('region'), 'county:53033');
  assert.equal(url.get('coords'), '-121.83,47.49');
  assert.equal(url.get('distance'), '25');
});

test('a region drops "Area only" and caps the miles at 100', () => {
  const base = {
    location: 'King County, Washington, United States',
    coords: [-121.83, 47.49] as [number, number],
    region: 'county:53033',
  };
  assert.equal(
    new URLSearchParams(write({ ...base, distance: '0' })).has('distance'),
    false,
  );
  assert.equal(new URLSearchParams(write(base)).has('distance'), false);
  assert.equal(
    new URLSearchParams(write({ ...base, distance: '250' })).get('distance'),
    '100',
  );
});

test('a region is not written without a location, or when malformed', () => {
  assert.equal(
    new URLSearchParams(write({ region: 'county:53033' })).has('region'),
    false,
  );
  const url = new URLSearchParams(
    write({ location: 'Seattle', region: 'city:seattle', distance: '10' }),
  );
  assert.equal(url.has('region'), false);
  assert.equal(url.get('distance'), '10');
});

test('a region URL lifts back to the same region', () => {
  const lifted = liftQueryString(
    'query=food&location=Seattle&coords=-122.33%2C47.6&region=place%3A5363000',
  );
  assert.deepEqual(lifted.intent.region, {
    stated: true,
    value: 'place:5363000',
  });
  assert.equal(toFindResourcesQuery(lifted.intent).region, 'place:5363000');
});

test('a malformed region reads as no region', () => {
  const lifted = liftQueryString('location=Seattle&region=everywhere');
  assert.equal(toFindResourcesQuery(lifted.intent).region, undefined);
});

test('an area search sends region, the miles past it and the tenant settings, coords only as the sort origin', () => {
  const params = toSearchParams({
    query: {
      location: 'Seattle',
      coordinates: [-122.33, 47.6],
      region: 'place:5363000',
      radiusMatch: 'serving',
      unlocated: 'none',
      distance: '25',
    },
    locale: 'en',
    searchEngine: 'classic',
  });
  assert.equal(params.region, 'place:5363000');
  assert.equal(params.distance, '25');
  assert.equal(params.radius_match, 'serving');
  assert.equal(params.unlocated, 'none');
  assert.equal(params.coords, '-122.33,47.6');
  assert.equal('area_match' in params, false);
});

test('an area search with "Area only" sends no distance and no radius_match', () => {
  for (const distance of [undefined, '', '0', 'abc']) {
    const params = toSearchParams({
      query: { region: 'county:53033', coordinates: [-122, 47.5], distance },
      locale: 'en',
      searchEngine: 'classic',
    });
    assert.equal('distance' in params, false, String(distance));
    assert.equal('radius_match' in params, false, String(distance));
  }
});

test('an area radius is capped at 100 miles and defaults to located', () => {
  const params = toSearchParams({
    query: { region: 'county:53033', distance: '250' },
    locale: 'en',
    searchEngine: 'classic',
  });
  assert.equal(params.distance, '100');
  assert.equal(params.radius_match, 'located');
});

test('a point search is unchanged', () => {
  const params = toSearchParams({
    query: {
      location: 'Seattle',
      coordinates: [-122.33, 47.6],
      distance: '25',
    },
    locale: 'en',
    searchEngine: 'classic',
  });
  assert.equal(params.distance, '25');
  assert.equal('region' in params, false);
  assert.equal('area_match' in params, false);
});
