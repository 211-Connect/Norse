// Changing the place and radius many times over (docs/area-search.md).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { beforeEach, test } from 'node:test';

import { geocodeProximity } from '../src/app/(app)/shared/lib/geocode-proximity';
import {
  setLocationCookies,
  snapshotLocationCookies,
  syncUrlLocationCookies,
} from '../src/app/(app)/shared/lib/location-cookies';
import { locationState } from '../src/app/(app)/shared/lib/location-draft';
import { DEFAULT_SEARCH_STATE } from '../src/app/(app)/shared/store/search';
import type { GeocodeResult } from '../src/types/resource';

const read = (path: string) => readFileSync(`src/app/(app)/${path}`, 'utf8');

const jar = new Map<string, string>();
beforeEach(() => {
  jar.clear();
  const doc = {
    get cookie() {
      return [...jar].map(([name, value]) => `${name}=${value}`).join('; ');
    },
    set cookie(line: string) {
      const [pair] = line.split(';');
      const at = pair.indexOf('=');
      const expired = /max-age=(0|-\d+)\b|expires=Thu, 01 Jan 1970/i.test(line);
      if (expired) jar.delete(pair.slice(0, at));
      else jar.set(pair.slice(0, at), pair.slice(at + 1));
    },
  };
  Object.assign(globalThis, { document: doc, window: { document: doc } });
});

const SCRANTON: GeocodeResult = {
  type: 'coordinates',
  address: 'Scranton, Pennsylvania, United States',
  coordinates: [-75.665084, 41.408792],
  place: 'Scranton',
  district: 'Lackawanna County',
  region: 'Pennsylvania',
  country: 'United States',
  region_id: 'place:4269000',
  place_type: ['place'],
} as GeocodeResult;

test('a URL for the saved place keeps its city and county', () => {
  setLocationCookies(SCRANTON.address, SCRANTON);
  syncUrlLocationCookies({
    location: SCRANTON.address,
    coordinates: SCRANTON.coordinates as number[],
    region: 'place:4269000',
  });
  const saved = snapshotLocationCookies();
  assert.equal(saved['user-pref-place'], 'Scranton');
  assert.equal(saved['user-pref-district'], 'Lackawanna County');
});

test('a URL for another place (back, forward, a link) drops them', () => {
  setLocationCookies(SCRANTON.address, SCRANTON);
  syncUrlLocationCookies({
    location: 'Erie County, Pennsylvania, United States',
    coordinates: [-80.0, 42.1],
    region: 'county:42049',
  });
  assert.deepEqual(snapshotLocationCookies(), {
    'user-pref-coords': '-80,42.1',
    'user-pref-location': 'Erie County, Pennsylvania, United States',
    'user-pref-region-id': 'county:42049',
  });
});

test('the tenant map center becomes the geocoder proximity, when it is one', () => {
  assert.equal(geocodeProximity([-94.3053, 46.2807]), '-94.3,46.3');
  assert.equal(geocodeProximity(['-77.2', '41.2']), '-77.2,41.2');
  // The fallback center is [lat, lng]: not a valid pair, so no bias.
  assert.equal(geocodeProximity([39.8283459, -98.5794797]), undefined);
  for (const value of [undefined, null, [], [1], ['a', 'b'], [NaN, 1]]) {
    assert.equal(geocodeProximity(value), undefined);
  }
});

test('the place put back on leaving the dialog covers its radius too', () => {
  const before = {
    ...DEFAULT_SEARCH_STATE,
    searchTerm: 'food',
    searchLocation: SCRANTON.address,
    searchCoordinates: SCRANTON.coordinates as number[],
    searchRegion: 'place:4269000',
    searchDistance: '20',
    searchRegionDistance: '20',
  };
  const edited = { ...DEFAULT_SEARCH_STATE, searchTerm: 'rent' };
  const back = { ...edited, ...locationState(before) };
  assert.equal(back.searchTerm, 'rent');
  assert.equal(back.searchLocation, SCRANTON.address);
  assert.equal(back.searchRegion, 'place:4269000');
  assert.equal(back.searchRegionDistance, '20');
});

test('an area search never saves its miles as the address radius', () => {
  for (const hook of ['useNavigateClassicSearch', 'useNavigateAiSearch']) {
    assert.match(
      read(`features/search/hooks/${hook}.ts`),
      /if \(!search\.searchRegion\)\s*\{?\s*persistSearchDistancePreference\(distance\)/,
      hook,
    );
  }
});

test('the v1 dialog resolves a typed place before it searches', () => {
  const dialog = read('shared/components/search/search-dialog.tsx');
  assert.match(dialog, /commitAfterLoad/);
  assert.match(
    dialog,
    /uncommittedPlaceRef\.current && commitPlaceRef\.current/,
  );
  // An emptied field offers no places, so leaving it picks none.
  assert.match(
    read('shared/hooks/api/use-locations.ts'),
    /searchTerm\.length > 0 \? places : NO_PLACES/,
  );
});

test('a saved place is cleared whole before its suggestions have loaded', () => {
  assert.match(
    read('shared/components/ui/autocomplete/use-autocomplete.ts'),
    /valueCommitted \|\| Boolean\(selectedOption\)/,
  );
  assert.match(
    read('shared/components/search/location-search-bar.tsx'),
    /valueCommitted=\{/,
  );
});
