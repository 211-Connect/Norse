import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  toPlacesSignature,
  toSavedSignature,
} from '../src/app/(app)/shared/components/map/map-shared';
import { toFeatureCollection } from '../src/app/(app)/shared/components/map/maplibre/points-layer';
import { isSavedSite } from '../src/app/(app)/features/search/utils/map-pins';

const pin = (id: string, resourceId: string | null) => ({
  id,
  resourceId,
  name: id,
  address: '',
});

test('a site is saved when any of its resources is saved', () => {
  const saved = new Set(['r2']);

  assert.equal(isSavedSite([pin('a', 'r1'), pin('b', 'r2')], saved), true);
  assert.equal(isSavedSite([pin('a', 'r1')], saved), false);
  assert.equal(isSavedSite([pin('a', null)], saved), false);
});

test('a saved location reaches the map layer with saved set', () => {
  const [plain, saved] = toFeatureCollection(
    [
      { id: 'a', coordinates: [-95.9, 41.25] },
      { id: 'b', coordinates: [-95.8, 41.26], saved: true },
    ],
    'list',
  ).features;

  assert.equal(Boolean(plain.properties?.saved), false);
  assert.equal(saved.properties?.saved, true);
});

test('saving a location changes the saved signature, not the places signature', () => {
  const place = { id: 'a', coordinates: [-95.9, 41.25] as [number, number] };
  const savedPlace = { ...place, saved: true };

  assert.equal(toPlacesSignature([place]), toPlacesSignature([savedPlace]));
  assert.notEqual(toSavedSignature([place]), toSavedSignature([savedPlace]));
});
