import assert from 'node:assert/strict';
import test from 'node:test';

import { nextV2Params } from '../src/app/(app)/features/search/v2/v2-contract';
import { buildPinsUrl } from '../src/app/(app)/features/search/v2/v2-pins';
import { buildV2Url } from '../src/app/(app)/features/search/v2/v2-request';
import { v2CallString } from '../src/app/(app)/features/search/v2/v2-seed';
import {
  pickTownChanges,
  typedTownLine,
  undoTownChanges,
} from '../src/app/(app)/features/search/v2/v2-typed-town';

const get = (url: string, key: string) => new URL(url).searchParams.get(key);
const spokane = { id: 'place:1', name: 'Spokane', state: 'WA' };

test('setting off or unset: every search call sends town=off, even if the URL asks for nothing', () => {
  for (const search of [undefined, null, {}, { typedTownV2: false }]) {
    const page = new URLSearchParams('query=food+bank+spokane');
    assert.equal(
      get(buildV2Url('http://api', page, 't', search), 'town'),
      'off',
    );
    assert.equal(
      get(buildPinsUrl('http://api', page, 't', search), 'town'),
      'off',
    );
  }
});

test('setting on: no town param, except the undo town=off from the URL; junk values are dropped', () => {
  const on = { typedTownV2: true };
  const plain = new URLSearchParams('query=food');
  assert.equal(get(buildV2Url('http://api', plain, 't', on), 'town'), null);
  assert.equal(get(buildPinsUrl('http://api', plain, 't', on), 'town'), null);
  const undone = new URLSearchParams('query=food&town=off');
  assert.equal(get(buildV2Url('http://api', undone, 't', on), 'town'), 'off');
  assert.equal(get(buildPinsUrl('http://api', undone, 't', on), 'town'), 'off');
  const junk = new URLSearchParams('query=food&town=../x');
  assert.equal(get(buildV2Url('http://api', junk, 't', on), 'town'), null);
  assert.equal(get(buildPinsUrl('http://api', junk, 't', on), 'town'), null);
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
  assert.equal(
    get(buildV2Url('http://api', next, 't', { typedTownV2: true }), 'region'),
    'place:9',
  );
});
