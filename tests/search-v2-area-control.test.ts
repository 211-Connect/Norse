import assert from 'node:assert/strict';
import test from 'node:test';

import {
  applyWriterRules,
  searchIntent,
} from '../src/app/(app)/features/search/intent/serialize';
import { locationChanges } from '../src/app/(app)/features/search/v2/landing';
import { buildPinsUrl } from '../src/app/(app)/features/search/v2/v2-pins';
import {
  buildV2Url,
  withLocale,
} from '../src/app/(app)/features/search/v2/v2-request';
import { toSearchParams } from '../src/app/(app)/shared/lib/search-params';
import { searchDistance } from '../src/types/areaSearch';

const TOWN = 'query=food&location=Springfield&coords=-89.6,39.8';

test('area search: list and pins send the region and the miles past it (#1300)', () => {
  for (const build of [buildV2Url, buildPinsUrl]) {
    const sent = (search: string) =>
      new URL(build('http://api', new URLSearchParams(search), 't', {}))
        .searchParams;
    const place = sent(`${TOWN}&region=place:1772000&distance=25`);
    assert.deepEqual(
      [place.get('region'), place.get('distance')],
      ['place:1772000', '25'],
    );
    const state = sent(`${TOWN}&region=state:WA&distance=25`);
    assert.deepEqual(
      [state.get('region'), state.get('distance')],
      ['state:WA', '25'],
    );
    const inside = sent(`${TOWN}&region=place:1772000`);
    assert.equal(inside.get('distance'), null);
  }
});

test('v1 request: the region stays with the miles past it', () => {
  const params = toSearchParams({
    query: {
      region: 'place:1772000',
      coordinates: [-89.6, 39.8],
      distance: '25',
    },
    locale: 'en',
    searchEngine: 'hybrid',
  } as never) as Record<string, unknown>;
  assert.equal(params.region, 'place:1772000');
  assert.equal(params.distance, '25');
});

test('writer: a region keeps its distance, for a town and for a state', () => {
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
  assert.deepEqual(written('state:WA'), { stated: true, value: '25' });
});

test('a newly picked area clears the old distance; an address keeps it', () => {
  assert.equal(
    locationChanges('Springfield', [1, 2], 'place:1772000').distance,
    null,
  );
  assert.equal('distance' in locationChanges('1 Main St', [1, 2], ''), false);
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

test('request and radius label agree: a distance the control cannot show is not sent', () => {
  for (const build of [buildV2Url, buildPinsUrl]) {
    const sent = (search: string) =>
      new URL(build('http://api', new URLSearchParams(search), 't', {}))
        .searchParams;
    const area = sent(`${TOWN}&region=place:1772000&distance=150`);
    assert.equal(area.get('distance'), null);
    assert.equal(
      sent(`${TOWN}&region=place:1772000&distance=100`).get('distance'),
      '100',
    );
    assert.equal(sent(`${TOWN}&distance=99999`).get('distance'), '0');
    assert.equal(sent(`${TOWN}&distance=999`).get('distance'), '999');
    assert.equal(sent(`${TOWN}&distance=10`).get('distance'), '10');
    assert.equal(sent(TOWN).get('distance'), '0');
  }
});

test('a point search sends the tenant default radius; a typed radius, a region and no coords win', () => {
  for (const build of [buildV2Url, buildPinsUrl]) {
    const sent = (search: string, settings: object = { defaultRadius: 10 }) =>
      new URL(build('http://api', new URLSearchParams(search), 't', settings))
        .searchParams;
    assert.equal(sent(TOWN).get('distance'), '10');
    assert.equal(sent(TOWN, { defaultRadius: '25' }).get('distance'), '25');
    assert.equal(sent(TOWN, { defaultRadius: 'abc' }).get('distance'), '0');
    assert.equal(sent(TOWN, { defaultRadius: -5 }).get('distance'), '0');
    assert.equal(sent(TOWN, { defaultRadius: 7.5 }).get('distance'), '7');
    assert.equal(sent(TOWN, { defaultRadius: '7.5' }).get('distance'), '7');
    assert.equal(sent(TOWN, { defaultRadius: 5000 }).get('distance'), '0');
    assert.equal(sent(TOWN, { defaultRadius: 999 }).get('distance'), '999');
    assert.equal(sent(`${TOWN}&distance=50`).get('distance'), '50');
    assert.equal(sent(`${TOWN}&region=place:1772000`).get('distance'), null);
    assert.equal(sent('query=food').get('distance'), null);
  }
});

test('searchDistance is the one rule behind the label and the request', () => {
  assert.equal(searchDistance('150', true), undefined);
  assert.equal(searchDistance('100', true), 100);
  assert.equal(searchDistance('99999', false), undefined);
  assert.equal(searchDistance('999', false), 999);
  assert.equal(searchDistance('0', false), undefined);
  assert.equal(searchDistance('abc', false), undefined);
  assert.equal(searchDistance(undefined, true), undefined);
});
