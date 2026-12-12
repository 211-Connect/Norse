import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  FRAME_RESULT_COUNT,
  getPersonExtent,
} from '../src/app/(app)/shared/components/map/map-shared';

const PERSON: [number, number] = [-122.35, 47.63];
const near = (dLng: number, dLat: number): [number, number] => [
  PERSON[0] + dLng,
  PERSON[1] + dLat,
];

test('frames ten results by default', () => {
  assert.equal(FRAME_RESULT_COUNT, 10);
});

test('the frame is centred on the person and holds every near result', () => {
  const extent = getPersonExtent(PERSON, [
    near(0.01, -0.01),
    near(0.02, -0.02),
    near(0.015, -0.015),
    near(0.012, -0.018),
  ])!;
  const [[west, south], [east, north]] = extent;

  assert.ok(Math.abs((west + east) / 2 - PERSON[0]) < 1e-9);
  assert.ok(Math.abs((south + north) / 2 - PERSON[1]) < 1e-9);
  assert.ok(Math.abs(east - (PERSON[0] + 0.02)) < 1e-9);
  assert.ok(Math.abs(south - (PERSON[1] - 0.02)) < 1e-9);
});

test('a result far outside the spread of the others does not widen the frame', () => {
  const cluster = [
    0.008, 0.009, 0.01, 0.012, 0.013, 0.015, 0.018, 0.02, 0.025,
  ].map((d) => near(d, d / 2));
  const [, [east]] = getPersonExtent(PERSON, [...cluster, near(0.4, 0.3)])!;

  assert.ok(Math.abs(east - (PERSON[0] + 0.025)) < 1e-9);
});

test('a result a little farther than the others stays in the frame', () => {
  const cluster = [0.01, 0.02, 0.03, 0.04, 0.05].map((d) => near(d, 0));
  const [, [east]] = getPersonExtent(PERSON, [...cluster, near(0.07, 0)])!;

  assert.ok(Math.abs(east - (PERSON[0] + 0.07)) < 1e-9);
});

test('two far-apart results are both kept, and none gives no frame', () => {
  const [, [east]] = getPersonExtent(PERSON, [near(0.01, 0), near(0.5, 0)])!;

  assert.ok(Math.abs(east - (PERSON[0] + 0.5)) < 1e-9);
  assert.equal(getPersonExtent(PERSON, []), null);
});
