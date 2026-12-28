import assert from 'node:assert/strict';
import test from 'node:test';

import {
  favoriteToMarker,
  favoriteToResult,
} from '../src/app/(app)/features/favorites/utils/favorite-result-transformers';
import { type Favorite } from '../src/app/(app)/shared/store/favorites';

const favorite = {
  _id: '65f0c0ffee',
  serviceAtLocationId: 'sal-1',
  location: { type: 'Point', coordinates: [-122.33, 47.6] },
} as unknown as Favorite;

test("a favorite's dot has its card's id, also when the resource id differs", () => {
  const card = favoriteToResult(favorite, 'en');

  assert.notEqual(card._id, card.id);
  assert.equal(favoriteToMarker(favorite).id, card._id);
});

test('a favorite without a location has no coordinates', () => {
  assert.deepEqual(favoriteToMarker(favorite).coordinates, [-122.33, 47.6]);
  assert.equal(
    favoriteToMarker({ ...favorite, location: undefined }).coordinates,
    undefined,
  );
});
