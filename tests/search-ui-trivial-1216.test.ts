import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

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
