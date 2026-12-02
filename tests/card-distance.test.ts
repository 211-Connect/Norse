import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  cardDistanceLabel,
  distanceMiles,
  pointFromCoordsParam,
  pointFromLocation,
} from '../src/app/(app)/features/search/v2/card-distance';

test('computes miles between two points', () => {
  const miles = distanceMiles([-76.1474, 43.0481], [-76.1474, 43.0771]);
  assert.ok(miles > 1.9 && miles < 2.1);
});

test('one decimal under 10 miles, whole miles above', () => {
  assert.equal(cardDistanceLabel([0, 0], [0, 0.0333], 'mi'), '2.3 mi');
  assert.equal(cardDistanceLabel([0, 0], [0, 0.5], 'mi'), '35 mi');
});

test('nothing without both points', () => {
  assert.equal(cardDistanceLabel(null, [1, 1], 'mi'), null);
  assert.equal(cardDistanceLabel([1, 1], null, 'mi'), null);
  assert.equal(pointFromLocation(null), null);
  assert.equal(pointFromLocation({ coordinates: [] }), null);
  assert.equal(pointFromLocation({ coordinates: [null, null] }), null);
  assert.equal(pointFromCoordsParam(''), null);
  assert.equal(pointFromCoordsParam('abc,def'), null);
  assert.deepEqual(pointFromCoordsParam('-76.1,43.0'), [-76.1, 43]);
});
