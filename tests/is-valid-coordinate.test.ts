import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  isCoordinatePairOnGlobe,
  isValidCoordinate,
} from '../src/utils/isValidCoordinate';

describe('isCoordinatePairOnGlobe', () => {
  it('accepts a pair on the globe, the origin and the edges included', () => {
    for (const pair of [
      [-122.3, 47.6],
      [0, 0],
      [180, 90],
      [-180, -90],
    ]) {
      assert.equal(isCoordinatePairOnGlobe(pair), true, String(pair));
    }
  });

  it('rejects anything that is not exactly two finite numbers in range', () => {
    const bad: Array<number[] | null | undefined> = [
      null,
      undefined,
      [],
      [1],
      [1, 2, 3],
      [NaN, 1],
      [1, NaN],
      [Infinity, 1],
      [1, -Infinity],
      [180.01, 0],
      [0, 90.01],
      [999, 999],
    ];
    for (const pair of bad) {
      assert.equal(isCoordinatePairOnGlobe(pair), false, String(pair));
    }
  });
});

describe('isValidCoordinate', () => {
  it('accepts a real place', () => {
    assert.equal(isValidCoordinate([-122.3, 47.6]), true);
  });

  it('rejects the unset origin [0, 0]', () => {
    assert.equal(isValidCoordinate([0, 0]), false);
  });

  it('keeps a point that has one zero part', () => {
    assert.equal(isValidCoordinate([0, 47.6]), true);
    assert.equal(isValidCoordinate([-122.3, 0]), true);
  });

  it('rejects a pair that is off the globe or not a pair', () => {
    for (const pair of [
      null,
      undefined,
      [],
      [1],
      [1, 2, 3],
      [NaN, 1],
      [999, 1],
      [1, 91],
    ]) {
      assert.equal(isValidCoordinate(pair), false, String(pair));
    }
  });
});
