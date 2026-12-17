import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import {
  isInsidePadding,
  withClearBorder,
} from '../src/app/(app)/shared/components/map/maplibre/control-padding';
import { cameraDuration } from '../src/app/(app)/shared/components/map/maplibre/camera-duration';

const APP = 'src/app/(app)/';
const read = (path: string) => readFileSync(`${APP}${path}`, 'utf8');

test('map moves take longer the farther they go, up to a cap', () => {
  assert.equal(cameraDuration(0, 0), 900);
  assert.equal(cameraDuration(1, -2), 1800);
  assert.equal(cameraDuration(50, 8), 2800);
});

test('the location input is 16px on a phone, so iOS does not zoom the page', () => {
  assert.match(
    read('shared/components/search/location-search-bar.tsx'),
    /enableV2Api && 'max-md:text-base'/,
  );
});

test('the framed area keeps a narrow clear border of the visible map on each side', () => {
  const size = { width: 400, height: 600 };
  const padding = withClearBorder({ top: 120, bottom: 0 }, size);
  assert.deepEqual(Object.values(padding).map(Math.round), [163, 43, 36, 36]);
  assert.equal(isInsidePadding({ x: 200, y: 150 }, size, padding), false);
  assert.equal(isInsidePadding({ x: 200, y: 360 }, size, padding), true);
});

test('the question box takes the tenant theme colour', () => {
  const card = read('features/search/components/search-follow-up.tsx');
  assert.doesNotMatch(card, /(bg|border)-blue-/);
});
