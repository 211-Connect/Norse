import assert from 'node:assert/strict';
import test from 'node:test';

import {
  isInsidePadding,
  paddingForControls,
} from '../src/app/(app)/shared/components/map/maplibre/control-padding';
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

test('isInsidePadding: a pin under a control or at the edge is outside, one in the open is inside', () => {
  const size = { width: 400, height: 400 };
  const padding = { top: 100, bottom: 40, left: 40, right: 40 };
  assert.equal(isInsidePadding({ x: 200, y: 200 }, size, padding), true);
  assert.equal(isInsidePadding({ x: 200, y: 60 }, size, padding), false);
  assert.equal(isInsidePadding({ x: 390, y: 200 }, size, padding), false);
  assert.equal(isInsidePadding({ x: 200, y: 380 }, size, padding), false);
});

test('paddingForControls: a narrow control low in a corner keeps results off its side, not off the whole top', () => {
  const wide = { top: 0, bottom: 700, left: 0, right: 700 };
  const chip = box(8, 45, 6, 496);
  const zoomButtons = box(76, 142, 658, 691);
  const padding = paddingForControls(wide, [chip, zoomButtons]);
  assert.equal(padding.top, 45 + 12);
  assert.equal(padding.right, 700 - 658 + 12);
  assert.equal(padding.left, 40);
});
