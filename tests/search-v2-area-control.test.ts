import assert from 'node:assert/strict';
import test from 'node:test';

import {
  applyWriterRules,
  searchIntent,
} from '../src/app/(app)/features/search/intent/serialize';
import {
  areaChanges,
  areaControl,
  searchedRegion,
} from '../src/app/(app)/features/search/utils/radius';
import { locationChanges } from '../src/app/(app)/features/search/v2/landing';
import { buildPinsUrl } from '../src/app/(app)/features/search/v2/v2-pins';
import {
  buildV2Url,
  withLocale,
} from '../src/app/(app)/features/search/v2/v2-request';
import { toSearchParams } from '../src/app/(app)/shared/lib/search-params';

const radiusOptions = [{ value: 25 }, { value: 50 }];
const TOWN = 'query=food&location=Springfield&coords=-89.6,39.8';
const control = (search: string, locationUsed?: never) =>
  areaControl({
    params: new URLSearchParams(search),
    locationUsed,
    radiusOptions,
  });

test('town or ZIP search: In is the default, then the tenant radius values', () => {
  for (const region of ['place:1772000', 'zip:62701']) {
    const out = control(`${TOWN}&region=${region}`);
    assert.deepEqual(out?.options, ['in', '25', '50']);
    assert.equal(out?.value, 'in');
    assert.equal(out?.region, region);
  }
  assert.equal(
    control(`${TOWN}&region=place:1772000&distance=25`)?.value,
    '25',
  );
});

test('county or state: In only, and a distance changes nothing', () => {
  for (const region of ['county:53033', 'state:WA']) {
    const out = control(`${TOWN}&region=${region}&distance=25`);
    assert.deepEqual([out?.options, out?.value], [['in'], 'in']);
  }
});

test('address search: Any and the radius values, never In', () => {
  const out = control(`${TOWN}&distance=50`);
  assert.deepEqual(out?.options, ['0', '25', '50']);
  assert.equal(out?.value, '50');
  assert.equal(out?.region, null);
});

test('no place: no control', () => {
  assert.equal(control('query=food'), null);
});

test('one area per request: radius drops the region, In drops the distance', () => {
  const on = { typedTownV2: true, areaMatch: 'located' };
  for (const build of [buildV2Url, buildPinsUrl]) {
    const sent = (search: string) =>
      new URL(build('http://api', new URLSearchParams(search), 't', on))
        .searchParams;
    const radius = sent(`${TOWN}&region=place:1772000&distance=25`);
    assert.deepEqual(
      ['region', 'area_match', 'distance', 'town'].map((k) => radius.get(k)),
      [null, null, '25', 'off'],
    );
    const inside = sent(`${TOWN}&region=place:1772000`);
    assert.equal(inside.get('region'), 'place:1772000');
    assert.equal(inside.get('distance'), null);
    const state = sent(`${TOWN}&region=state:WA&distance=25`);
    assert.equal(state.get('region'), 'state:WA');
    assert.equal(state.get('distance'), null);
  }
});

test('v1 request follows the same rule', () => {
  const params = toSearchParams({
    query: {
      region: 'place:1772000',
      coordinates: [-89.6, 39.8],
      distance: '25',
    },
    locale: 'en',
    searchEngine: 'hybrid',
  } as never) as Record<string, unknown>;
  assert.equal(params.region, undefined);
  assert.equal(params.distance, '25');
});

test('searched region: the outline follows what the API searched', () => {
  assert.equal(searchedRegion('place:1772000', '25', true), undefined);
  assert.equal(searchedRegion('place:1772000', '0', true), 'place:1772000');
  assert.equal(searchedRegion('place:1772000', '25', false), 'place:1772000');
});

test('writer: a region keeps a radius distance, drops it for county and state', () => {
  const written = (region: string) =>
    applyWriterRules(
      searchIntent({
        location: 'Springfield',
        coords: [-89.6, 39.8],
        region,
        distance: '25',
      }),
      { passThrough: [] },
      { searchEngine: 'hybrid' },
    ).intent.distance;
  assert.deepEqual(written('place:1772000'), { stated: true, value: '25' });
  assert.deepEqual(written('state:WA'), { stated: false });
});

test('a newly picked area starts at In; an address keeps the radius', () => {
  assert.equal(
    locationChanges('Springfield', [1, 2], 'place:1772000').distance,
    null,
  );
  assert.equal('distance' in locationChanges('1 Main St', [1, 2], ''), false);
});

const spokane = {
  id: 'place:5367000',
  type: 'place',
  name: 'Spokane',
  state: 'WA',
  centroid: { lat: 47.65, lng: -117.42 },
};
const fromWords = {
  source: 'query',
  region: spokane,
  matched_text: 'spokane',
} as never;

test('typed town (Norse-API #394 response): In by default, a radius pick writes the town', () => {
  const out = control('query=food+bank+spokane', fromWords);
  assert.deepEqual([out?.value, out?.region], ['in', 'place:5367000']);
  assert.equal(out?.place, 'Spokane, WA');
  assert.deepEqual(areaChanges(out!, '25'), {
    location: 'Spokane',
    region: 'place:5367000',
    town: 'off',
    coords: '-117.42,47.65',
    distance: '25',
  });
});

test('picked town: a radius pick keeps the URL point; In clears the distance', () => {
  const out = control(`${TOWN}&region=place:1772000`)!;
  assert.deepEqual(areaChanges(out, '25'), { distance: '25', town: 'off' });
  assert.deepEqual(areaChanges(out, 'in'), { distance: null });
  const address = control(TOWN)!;
  assert.deepEqual(areaChanges(address, '25'), { distance: '25' });
});

test('server render: the search call keeps region and filters', () => {
  const page = new URLSearchParams(
    `${TOWN}&region=place:1772000&filters[age]=adult`,
  );
  const url = new URL(
    buildV2Url('http://api', withLocale(page, 'es'), 't', {}),
  );
  assert.equal(url.searchParams.get('region'), 'place:1772000');
  assert.equal(url.searchParams.get('filters[age]'), 'adult');
  assert.equal(url.searchParams.get('locale'), 'es');
});
