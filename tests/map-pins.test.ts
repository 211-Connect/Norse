// A map's pins: what shares a circle, what is a pin instead, and the list cap they share.
import { expression } from '@maplibre/maplibre-gl-style-spec';
import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  getCentralExtent,
  getCoreExtent,
  toPlacesSignature,
} from '../src/app/(app)/shared/components/map/map-shared';
import {
  radiusAt,
  toFeatureCollection,
  toSubtleColor,
} from '../src/app/(app)/shared/components/map/maplibre/points-layer';
import {
  MAP_PINS_LIMIT,
  SearchPin,
  groupPinsBySite,
  lastPageWithinPinLimit,
  omitPagePins,
} from '../src/app/(app)/features/search/utils/map-pins';
import { roundCoordinatesForPins } from '../src/app/(app)/shared/lib/search-params';

const pin = (id: string, coordinates?: [number, number]): SearchPin => ({
  id,
  resourceId: id,
  name: id,
  address: '',
  coordinates,
});

test('resources at one address share a site; unlocated pins stay apart', () => {
  const sites = groupPinsBySite([
    pin('a', [-77.43, 37.54]),
    pin('b', [-77.43, 37.54]),
    pin('c', [-77.5, 37.6]),
    pin('d'),
    pin('e'),
  ]);

  assert.deepEqual(
    sites.map((site) => site.map(({ id }) => id)),
    [['a', 'b'], ['c'], ['d'], ['e']],
  );
});

test('a result on the current page is a pin, so it gets no circle', () => {
  const circles = omitPagePins(
    [pin('a', [1, 1]), pin('b', [2, 2])],
    [pin('a', [1, 1])],
  );

  assert.deepEqual(
    circles.map(({ id }) => id),
    ['b'],
  );
});

test('a listed resource whose cached pin has an older _id is still omitted', () => {
  // Pins outlive the list in the cache; an import re-ids the same resource.
  const stale = { ...pin('old-a', [1, 1]), resourceId: 'a' };
  const unlinked = { ...pin('old-b', [2, 2]), resourceId: null };

  const circles = omitPagePins([stale, unlinked], [pin('a', [1, 1])]);

  assert.deepEqual(
    circles.map(({ id }) => id),
    ['old-b'],
  );
});

test('coordinates round to two decimals, so neighbours share a cache entry', () => {
  assert.deepEqual(
    roundCoordinatesForPins([-77.4361, 37.5407]),
    [-77.44, 37.54],
  );
  assert.equal(roundCoordinatesForPins(undefined), undefined);
});

test('the last list page still holds the last result within the limit', () => {
  assert.equal(lastPageWithinPinLimit(25), MAP_PINS_LIMIT / 25);
  assert.equal(lastPageWithinPinLimit(30), 334);
});

test('a few distant locations do not stretch the frame', () => {
  const nearby = Array.from({ length: 98 }, (_, index): [number, number] => [
    -120 - index / 100,
    47 + index / 100,
  ]);

  assert.deepEqual(getCoreExtent([[-70, 25], ...nearby, [-150, 60]]), [
    [-120.96, 47.01],
    [-120.01, 47.96],
  ]);
});

test('a small result set keeps every location in the frame', () => {
  assert.deepEqual(
    getCoreExtent([
      [-70, 25],
      [-120, 47],
    ]),
    [
      [-120, 25],
      [-70, 47],
    ],
  );
});

test('no locations have no extent to fit', () => {
  assert.equal(getCoreExtent([]), null);
});

test('circles are known by place and count their resources', () => {
  const { features } = toFeatureCollection(
    [
      { id: 'no-location', inList: true },
      { id: 'one', coordinates: [-120, 46] },
      { id: 'site', coordinates: [-121.123456, 47], count: 3, inList: true },
    ],
    'subtle',
  );

  assert.deepEqual(
    features.map(({ properties }) => properties),
    [
      { key: '-120.00000,46.00000', resources: 1, stack: 0, tone: 'subtle' },
      { key: '-121.12346,47.00000', resources: 3, stack: 1, tone: 'subtle' },
    ],
  );
});

test('a page change keeps the signature of the same places', () => {
  const a = { id: 'a', coordinates: [-120, 46] as [number, number] };
  const b = { id: 'b', coordinates: [-121, 47] as [number, number], count: 2 };

  // Another page puts other results first and marks others as in the list.
  assert.equal(
    toPlacesSignature([a, b]),
    toPlacesSignature([{ ...b, id: 'b2', inList: true }, a]),
  );
  assert.notEqual(
    toPlacesSignature([a, b]),
    toPlacesSignature([a, { ...b, count: 3 }]),
  );
});

test('a subtle circle is a solid colour halfway to white', () => {
  assert.equal(toSubtleColor('#000000'), '#808080');
  assert.equal(toSubtleColor('hsl(221, 83%, 53%)'), '#91B1F5');
});

test('central extent leaves one far pin out of the frame', () => {
  const nearby: [number, number][] = Array.from({ length: 19 }, (_, i) => [
    -122.3 + (i % 5) * 0.02,
    47.6 + Math.floor(i / 5) * 0.02,
  ]);
  const extent = getCentralExtent([...nearby, [-117.4, 47.65]]);

  assert.ok(extent);
  assert.ok(extent[0][0] > -122.4 && extent[1][0] < -122.0);
});

test('central extent keeps every pin of a small set', () => {
  assert.deepEqual(
    getCentralExtent([
      [-70, 25],
      [-120, 47],
      [-100, 40],
    ]),
    [
      [-120, 25],
      [-70, 47],
    ],
  );
  assert.equal(getCentralExtent([]), null);
});

test('central extent drops the farthest tenth by distance from the centroid', () => {
  const tight: [number, number][] = Array.from({ length: 18 }, (_, i) => [
    i * 0.001,
    0,
  ]);
  const extent = getCentralExtent([...tight, [5, 5], [-5, -5]]);

  assert.ok(extent);
  assert.ok(extent[1][0] < 1 && extent[0][0] > -1);
});

test('once counts show, a single-result dot is as large as a numbered pin', () => {
  const radius = (resources: number) => {
    const built = expression.createExpression(radiusAt(11));
    assert.equal(built.result, 'success');
    return (built.value as { evaluate: Function }).evaluate(
      { zoom: 11 },
      { type: 'Point', properties: { resources } },
    );
  };

  assert.equal(radius(1), radius(2));
});

test('a shared address is large enough for its count at every zoom', () => {
  for (const zoom of [3, 6, 11]) {
    const built = expression.createExpression(radiusAt(zoom));
    assert.equal(built.result, 'success');
    const radius = (built.value as { evaluate: Function }).evaluate(
      { zoom },
      { type: 'Point', properties: { resources: 2 } },
    );
    assert.ok(radius >= 9, `zoom ${zoom}: ${radius}`);
  }
});
