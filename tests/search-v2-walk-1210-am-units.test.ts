import assert from 'node:assert/strict';
import test from 'node:test';

import { paddingForControls } from '../src/app/(app)/shared/components/map/maplibre/control-padding';
import { isPlaceCenter } from '../src/app/(app)/features/search/utils/navigateToSearchWithCoords';

const map = { top: 100, bottom: 500, left: 0, right: 400 };
const box = (top: number, bottom: number, left = 10, right = 100) => ({
  top,
  bottom,
  left,
  right,
});

test('paddingForControls: top and bottom controls push the padding past their own box', () => {
  const padding = paddingForControls(map, [box(108, 190), box(440, 500)]);
  assert.equal(padding.top, 190 - 100 + 12);
  assert.equal(padding.bottom, 500 - 440 + 12);
  assert.equal(padding.left, 40);
  assert.equal(padding.right, 40);
});

test('paddingForControls: a hidden control adds nothing, and a huge one falls back to the base', () => {
  assert.equal(paddingForControls(map, [box(100, 100)]).top, 40);
  assert.equal(paddingForControls(map, [box(100, 480)]).top, 40);
});

test('isPlaceCenter: coords of a place center match, others do not', () => {
  assert.equal(
    isPlaceCenter([-122.3321, 47.6062], [-122.330286, 47.603243]),
    true,
  );
  assert.equal(isPlaceCenter([-122.5, 47.2], [-122.330286, 47.603243]), false);
  assert.equal(isPlaceCenter(undefined, [-122.3, 47.6]), false);
});
