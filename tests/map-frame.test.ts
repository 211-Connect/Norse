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

test('the frame is the box of the person and every near result', () => {
  const extent = getPersonExtent(PERSON, [
    near(0.01, -0.01),
    near(0.02, -0.02),
    near(0.015, -0.015),
    near(0.012, -0.018),
  ])!;
  const [[west, south], [east, north]] = extent;

  assert.ok(Math.abs(west - PERSON[0]) < 1e-9);
  assert.ok(Math.abs(north - PERSON[1]) < 1e-9);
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

const AREA: [[number, number], [number, number]] = [
  [-118.2, 46.5],
  [-117.8, 46.9],
];
const far = [0.01, 0.02, 0.03, 0.04, 0.05].map((d) => near(d, 0));

test('an area with no result inside widens to the results, outline kept', () => {
  const [[west, south], [east, north]] = getPersonExtent(null, far, AREA)!;

  assert.ok(Math.abs(west - far[0][0]) < 1e-9);
  assert.equal(east, AREA[1][0]);
  assert.equal(south, AREA[0][1]);
  assert.ok(Math.abs(north - PERSON[1]) < 1e-9);
});

test('a large area holding every result frames the area alone', () => {
  const state: typeof AREA = [
    [-124.8, 45.5],
    [-116.9, 49],
  ];

  assert.deepEqual(getPersonExtent(null, far, state), state);
});

test('without a person or an area, strays are measured among the results', () => {
  const cluster = [
    0.008, 0.009, 0.01, 0.012, 0.013, 0.015, 0.018, 0.02, 0.025,
  ].map((d) => near(d, d / 2));
  const [[west], [east]] = getPersonExtent(null, [near(4, 1), ...cluster])!;

  assert.ok(Math.abs(west - (PERSON[0] + 0.008)) < 1e-9);
  assert.ok(Math.abs(east - (PERSON[0] + 0.025)) < 1e-9);
});

test('an area with no results frames the area', () => {
  assert.deepEqual(getPersonExtent(null, [], AREA), AREA);
  assert.equal(getPersonExtent(null, []), null);
});

test('a small area with three far results among ten does not stretch to them', () => {
  const zip: typeof AREA = [
    [-96.02, 41.23],
    [-95.98, 41.27],
  ];
  const omaha = [
    [-96.0, 41.25],
    [-96.01, 41.26],
    [-95.99, 41.24],
    [-95.93, 41.26],
    [-96.05, 41.28],
    [-95.86, 41.26],
    [-95.94, 41.24],
  ] as [number, number][];
  const desMoinesAndLincoln = [
    [-93.62, 41.59],
    [-93.6, 41.58],
    [-96.68, 40.81],
  ] as [number, number][];
  const [[west], [east, north]] = getPersonExtent(
    null,
    [...omaha, ...desMoinesAndLincoln],
    zip,
  )!;

  assert.equal(west, -96.05);
  assert.equal(east, -95.86);
  assert.equal(north, 41.28);
});
