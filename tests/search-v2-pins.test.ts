import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  isPinsBody,
  buildPinsUrl,
  pinsCallString,
  toSearchPins,
  usablePins,
} from '../src/app/(app)/features/search/v2/v2-pins';
import { V2_PASSTHROUGH_KEYS } from '../src/app/(app)/features/search/v2/v2-contract';

const page = new URLSearchParams(
  'query=food&needs=N-FOD&passed_needs=N-HOU&urgency=U-2&crisis=declined&clarify=never&page=3&region=r1&radius_match=within&unlocated=include&coords=-76.1,43.0&distance=10&filters[language][0]=es&asked=a&refine=1',
);

test('pinsCallString: keeps every result-changing param, drops paging and answer-only params', () => {
  const call = new URLSearchParams(pinsCallString(page));
  assert.equal(call.get('query'), 'food');
  assert.equal(call.get('needs'), 'N-FOD');
  assert.equal(call.get('region'), 'r1');
  assert.equal(call.get('radius_match'), 'within');
  assert.equal(call.get('unlocated'), 'include');
  assert.equal(call.get('coords'), '-76.1,43.0');
  assert.equal(call.get('distance'), '10');
  assert.equal(call.get('filters[language][0]'), 'es');
  assert.equal(call.get('passed_needs'), 'N-HOU');
  assert.equal(call.get('urgency'), 'U-2');
  assert.equal(call.get('clarify'), 'never');
  for (const k of ['page', 'asked', 'refine']) {
    assert.equal(call.has(k), false, k);
  }
});

test('pinsCallString: forwards every pass-through filter the v2 list sends', () => {
  const params = new URLSearchParams(
    V2_PASSTHROUGH_KEYS.map((key) => [key, `v-${key}`]),
  );
  const call = new URLSearchParams(pinsCallString(params));
  for (const key of V2_PASSTHROUGH_KEYS) {
    assert.equal(call.get(key), `v-${key}`, key);
  }
});

test('pinsCallString: drops the page-only `other` text, which the API answers with a 400', () => {
  const call = pinsCallString(new URLSearchParams('query=food&other=diapers'));
  assert.equal(call, 'query=food');
});

test('pinsCallString: a filter name that the v2 list drops is dropped here too', () => {
  const call = pinsCallString(
    new URLSearchParams('query=food&filters=abc&filters[language][0]=es'),
  );
  assert.equal(call, 'filters%5Blanguage%5D%5B0%5D=es&query=food');
});

test('pinsCallString: order does not matter (stable cache key)', () => {
  const a = pinsCallString(new URLSearchParams('query=a&needs=N-FOD'));
  const b = pinsCallString(new URLSearchParams('needs=N-FOD&query=a'));
  assert.equal(a, b);
});

test('buildPinsUrl: path /v2/search/pins, tenant_id and locale in the URL', () => {
  const url = new URL(buildPinsUrl('http://api', page, 'T-1'));
  assert.equal(url.pathname, '/v2/search/pins');
  assert.equal(url.searchParams.get('tenant_id'), 'T-1');
  assert.equal(url.searchParams.get('locale'), 'en');
  const es = new URL(
    buildPinsUrl('http://api', new URLSearchParams('query=x&locale=es'), 'T-1'),
  );
  assert.equal(es.searchParams.get('locale'), 'es');
});

test('usablePins: drops pins without an id or a lon,lat pair; tolerates a bad body', () => {
  const ok = {
    id: 'a',
    service_at_location_id: 's',
    name: 'n',
    physical_address: null,
    coordinates: [-76, 43],
  };
  const pins = usablePins({
    pins: [
      ok,
      { ...ok, id: 'b', coordinates: [NaN, 1] },
      { ...ok, id: 'c', coordinates: [1] },
      { ...ok, id: undefined },
    ] as never,
  });
  assert.deepEqual(
    pins.map((p) => p.id),
    ['a'],
  );
  assert.deepEqual(usablePins(null), []);
  assert.deepEqual(usablePins({} as never), []);
});

test('toSearchPins: a v2 pin becomes the v1 map pin the one map code draws', () => {
  const [pin, ...rest] = toSearchPins({
    pins: [
      {
        id: 'hit-1',
        service_at_location_id: 'sal-1',
        name: 'Food Bank',
        physical_address: {
          address_1: '1 Main St',
          city: 'Seattle',
          state_province: 'WA',
          postal_code: '98101',
        },
        coordinates: [-122.3, 47.6],
      },
      { id: 'no-coords', coordinates: null } as never,
    ],
  });
  assert.equal(rest.length, 0);
  assert.equal(pin.id, 'hit-1');
  assert.equal(pin.resourceId, 'sal-1');
  assert.equal(pin.name, 'Food Bank');
  assert.deepEqual(pin.coordinates, [-122.3, 47.6]);
  assert.match(pin.address, /1 Main St/);
});

test('isPinsBody: only a body with a pins array counts as a pins answer', () => {
  assert.equal(isPinsBody({ pins: [] }), true);
  assert.equal(isPinsBody({ pins: [{ id: 'a' }] }), true);
  for (const body of [{}, null, undefined, 'x', { pins: {} }, { pins: null }]) {
    assert.equal(isPinsBody(body), false, JSON.stringify(body));
  }
});

test('buildPinsUrl asks for pins grouped by service, so each pin carries its group_key', () => {
  const url = new URL(buildPinsUrl('http://api', page, 'T-1'));
  assert.equal(url.searchParams.get('group_by'), 'service');
  const flat = new URL(
    buildPinsUrl('http://api', page, 'T-1', {
      groupV2ByService: false,
    } as never),
  );
  assert.equal(flat.searchParams.get('group_by'), 'location');
});

test('toSearchPins keeps the group_key of a pin as groupKey', () => {
  const [pin] = toSearchPins({
    pins: [
      {
        id: 'p1',
        service_at_location_id: 's1',
        name: 'n',
        physical_address: null,
        coordinates: [-122.3, 47.6],
        group_key: 'svc-9',
      },
    ],
  } as never);
  assert.equal(pin.groupKey, 'svc-9');
});

test('buildPinsUrl: sends every param the list request sends, except paging', async () => {
  const { buildV2Url, V2_FORWARD } =
    await import('../src/app/(app)/features/search/v2/v2-request');
  const incoming = new URLSearchParams(
    'query=homless&needs=N-HOU&not_needed=N-FOD&unanswered=N-MON&passed_needs=N-FOD&urgency=U-2&crisis=declined&clarify=never&location=Seattle&coords=-122.3,47.6&distance=10&town=off&autocorrect=off&taxonomy=BD-1800&page=2&sort=distance&limit=50&include_pins=true&tabs=need&need_tab=N-HOU&relevance_cutoff=loose&filters[language][0]=es&locale=en',
  );
  for (const key of V2_FORWARD) assert.ok(incoming.has(key), `fixture ${key}`);
  const list = new URL(buildV2Url('http://api', incoming, 'T-1')).searchParams;
  const pins = new URL(buildPinsUrl('http://api', incoming, 'T-1'))
    .searchParams;
  const paging = ['page', 'sort', 'limit', 'include_pins', 'tabs'];
  const missing: string[] = [];
  for (const [key, value] of list.entries()) {
    if (paging.includes(key)) continue;
    if (pins.get(key) !== value) missing.push(key);
  }
  assert.deepEqual(missing, []);
  for (const key of paging) assert.equal(pins.has(key), false, key);
});

test('buildPinsUrl: drops a value the list request drops, so a bad link still gets pins', () => {
  const incoming = new URLSearchParams(
    'query=food&urgency=U-9&clarify=maybe&distance=ten&coords=-76.1,43.0',
  );
  const pins = new URL(buildPinsUrl('http://api', incoming, 'T-1'))
    .searchParams;
  assert.equal(pins.has('urgency'), false);
  assert.equal(pins.has('clarify'), false);
  assert.equal(pins.get('distance'), '0');
  assert.equal(pins.get('query'), 'food');
  assert.equal(pins.get('lat'), '43.0');
  assert.equal(pins.get('lng'), '-76.1');
});

test('mirror (api change 14): pins with lat/lng, taken from the API switch-day fixture, are read; the old coordinates shape still is', async () => {
  const { readFileSync } = await import('node:fs');
  const fixture = JSON.parse(
    readFileSync(
      'tests/fixtures/api-switch-day/switch-day-answer.default.json',
      'utf8',
    ),
  ) as { results: { id: string; lat: number; lng: number }[] };
  const body = {
    total: fixture.results.length,
    truncated: false,
    pins: fixture.results.map(({ id, lat, lng }) => ({
      id,
      service_at_location_id: null,
      name: null,
      physical_address: null,
      lat,
      lng,
    })),
  };
  const pins = toSearchPins(body);
  assert.equal(pins.length, fixture.results.length);
  assert.ok(pins.length > 0);
  assert.deepEqual(pins[0].coordinates, [
    fixture.results[0].lng,
    fixture.results[0].lat,
  ]);

  const old = toSearchPins({
    total: 1,
    truncated: false,
    pins: [
      {
        id: 'a',
        service_at_location_id: null,
        name: null,
        physical_address: null,
        coordinates: [-88.1, 41.8],
      },
    ],
  });
  assert.deepEqual(old[0].coordinates, [-88.1, 41.8]);
  assert.equal(usablePins({ pins: [{ id: 'x', lat: 1 } as never] }).length, 0);
});
