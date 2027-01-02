import assert from 'node:assert/strict';
import test from 'node:test';

import { nextV2Params } from '../src/app/(app)/features/search/v2/v2-contract';
import { buildPinsUrl } from '../src/app/(app)/features/search/v2/v2-pins';
import { buildV2Url } from '../src/app/(app)/features/search/v2/v2-request';
import { v2CallString } from '../src/app/(app)/features/search/v2/v2-seed';
import { legacyBlocksOf } from '../src/app/(app)/features/search/v2/v2-answer-blocks';
import {
  addressDistanceChanges,
  appliedPlaceLine,
  pickTownChanges,
  townCorrectionOf,
  typedAddressOf,
  typedTownLine,
  undoTownChanges,
} from '../src/app/(app)/features/search/v2/v2-typed-town';

const get = (url: string, key: string) => new URL(url).searchParams.get(key);
const spokane = { id: 'place:1', name: 'Spokane', state: 'WA' };

test('a replaced town is a way back to it, not a question about it', () => {
  const place = {
    name: 'Spokane, WA',
    id: 'place:1',
    type: 'place',
    lat: 47,
    lng: -117,
  };
  const blocks = legacyBlocksOf({
    location: {
      typed: [],
      selected: [{ ...place, used: true }],
      replaced: { ...place, used: false },
    },
  });
  assert.deepEqual(typedTownLine(blocks), {
    kind: 'replaced',
    place: 'Spokane',
  });
});

test('typed town is always on: no town param, except the undo town=off from the URL; junk values are dropped', () => {
  for (const query of [
    'query=food',
    'query=food&town=../x',
    'query=food&town=auto',
  ]) {
    const page = new URLSearchParams(query);
    assert.equal(get(buildV2Url('http://api', page, 't'), 'town'), null);
    assert.equal(get(buildPinsUrl('http://api', page, 't'), 'town'), null);
  }
  const undone = new URLSearchParams('query=food&town=off');
  assert.equal(get(buildV2Url('http://api', undone, 't'), 'town'), 'off');
  assert.equal(get(buildPinsUrl('http://api', undone, 't'), 'town'), 'off');
});

test('the call string (cache key) carries town', () => {
  assert.match(
    v2CallString(new URLSearchParams('query=a&town=off') as never),
    /town=off/,
  );
});

test('line: applied from location_used, offer from location_note, none otherwise', () => {
  assert.deepEqual(
    typedTownLine({ location_used: { source: 'query', region: spokane } }),
    { kind: 'applied', place: 'Spokane', state: 'WA' },
  );
  const offer = typedTownLine({
    location_note: {
      type: 'offer',
      reason: 'several_places',
      options: [1, 2, 3, 4].map((n) => ({
        region: { ...spokane, id: `p${n}` },
        matched_text: 'x',
      })),
    },
  });
  assert.equal(offer?.kind, 'offer');
  assert.equal(offer?.kind === 'offer' && offer.places.length, 3);
  assert.equal(typedTownLine({ location_used: { source: 'request' } }), null);
  assert.equal(
    typedTownLine({
      location_used: {
        source: 'query',
        region: spokane,
        town_lookup_failed: true,
      },
    }),
    null,
  );
  assert.equal(typedTownLine({}), null);
  assert.equal(typedTownLine(undefined), null);
});

test('undo adds town=off and keeps the saved place; a new query drops it', () => {
  const url = new URLSearchParams(
    'query=food+bank+spokane&location=Seattle&coords=-122.3,47.6',
  );
  const undone = nextV2Params(url, undoTownChanges());
  assert.equal(undone.get('town'), 'off');
  assert.equal(undone.get('location'), 'Seattle');
  assert.equal(undone.get('coords'), '-122.3,47.6');
  const next = nextV2Params(undone, { query: 'pantry' });
  assert.equal(next.get('town'), null);
});

test('pick sends the place id as region, drops the old point, and sets town=off', () => {
  const url = new URLSearchParams(
    'query=port+angeles&location=Seattle&coords=-122.3,47.6',
  );
  const county = { id: 'place:9', name: 'Spokane County', state: 'WA' };
  const next = nextV2Params(
    url,
    pickTownChanges({ ...county, centroid: { lat: 48.1, lng: -123.4 } }),
  );
  assert.equal(next.get('location'), 'Spokane County');
  assert.equal(next.get('region'), 'place:9');
  assert.equal(next.get('coords'), null);
  assert.equal(next.get('town'), 'off');
  assert.equal(get(buildV2Url('http://api', next, 't'), 'region'), 'place:9');
});

test('a town offer that the corrected words name carries them to the box', () => {
  const yakima = { id: 'place:5380010', name: 'Yakima', state: 'WA' };
  const line = { kind: 'offer' as const, places: [yakima] };
  assert.equal(townCorrectionOf(line, 'food yakima'), 'food yakima');
  assert.equal(townCorrectionOf(line, 'food pantry'), undefined);
  assert.equal(townCorrectionOf(line, undefined), undefined);
  assert.equal(pickTownChanges(yakima, 'food yakima').query, 'food yakima');
  assert.equal('query' in pickTownChanges(yakima), false);
});

const address = {
  id: '',
  type: 'address',
  name: '402 South 4th Avenue, Yakima',
  state: 'WA',
  centroid: { lat: 46.59, lng: -120.51 },
};
const addressAnswer = {
  location_used: { source: 'query' as const, region: address },
};

test('a typed address in the answer: its point, its state and the town it stands beside', () => {
  const place = (over: object) => ({
    name: 'Yakima, WA',
    id: 'place:5380010',
    type: 'place',
    lat: 46.6,
    lng: -120.5,
    used: true,
    ...over,
  });
  const typed = {
    name: '402 South 4th Avenue, Yakima, WA',
    id: '',
    type: 'address',
    lat: 46.59,
    lng: -120.51,
  };
  const sure = legacyBlocksOf({
    location: { typed: [{ ...typed, used: true }], selected: [] },
  });
  assert.deepEqual(sure.location_used?.region, address);
  const unsure = legacyBlocksOf({
    location: { typed: [place({}), { ...typed, used: false }], selected: [] },
  });
  assert.equal(unsure.location_used?.region?.name, 'Yakima');
  assert.deepEqual(typedTownLine(unsure), { kind: 'offer', places: [address] });
  assert.deepEqual(appliedPlaceLine(unsure), {
    kind: 'applied',
    place: 'Yakima',
    state: 'WA',
  });
});

test('a typed address is searched around its point, at the starting distance', () => {
  assert.deepEqual(typedAddressOf(addressAnswer, 25), {
    place: address,
    point: [-120.51, 46.59],
    miles: 25,
  });
  assert.equal(typedAddressOf(addressAnswer, 0)?.miles, 0);
  assert.equal(
    typedAddressOf({ location_used: { source: 'query', region: spokane } }, 10),
    null,
  );
  assert.equal(typedAddressOf(undefined, 10), null);
});

test('the list and the pins send the starting distance of a typed address', () => {
  const page = new URLSearchParams('query=food&region=place:1&distance=5');
  for (const build of [buildV2Url, buildPinsUrl]) {
    const url = build('http://api', page, 't', { defaultRadius: 25 });
    assert.equal(get(url, 'address_distance'), '25');
    assert.equal(get(url, 'distance'), '5');
    const picked = new URLSearchParams('query=food&town=off');
    assert.equal(
      get(build('http://api', picked, 't'), 'address_distance'),
      null,
    );
  }
});

test('picking an address, or another distance around it, makes it the picked place', () => {
  const url = new URLSearchParams(
    'query=food+402+S+4th+Ave&location=Yakima&region=place:5380010&distance=5',
  );
  const picked = nextV2Params(url, pickTownChanges(address));
  assert.equal(picked.get('location'), '402 South 4th Avenue, Yakima, WA');
  assert.equal(picked.get('coords'), '-120.51,46.59');
  assert.equal(picked.get('region'), null);
  assert.equal(picked.get('distance'), null);
  assert.equal(picked.get('town'), 'off');
  const typed = typedAddressOf(addressAnswer, 10);
  assert.ok(typed);
  const wider = nextV2Params(url, addressDistanceChanges(typed, '25'));
  assert.equal(wider.get('distance'), '25');
  assert.equal(wider.get('coords'), '-120.51,46.59');
});
