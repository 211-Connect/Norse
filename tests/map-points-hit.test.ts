import assert from 'node:assert/strict';
import { test } from 'node:test';

import { bindPointEvents } from '../src/app/(app)/shared/components/map/maplibre/points-layer';

const circle = (key: string, x: number, y: number) => ({
  properties: { key },
  geometry: { type: 'Point', coordinates: [x, y] },
  layer: { id: 'points' },
});

function clickedKey(features: unknown[], point: { x: number; y: number }) {
  let click: (event: unknown) => void = () => undefined;
  const map = {
    getLayer: () => true,
    queryRenderedFeatures: () => features,
    project: ([x, y]: [number, number]) => ({ x, y }),
    on: (type: string, handler: (event: unknown) => void) => {
      if (type === 'click') click = handler;
    },
    off: () => undefined,
  };
  let picked: string | undefined;
  bindPointEvents(map as never, (key) => {
    picked = key;
  });
  click({ point });
  return picked;
}

test('a click picks the circle under the pointer, not a neighbor in reach', () => {
  const features = [circle('neighbor', 114, 100), circle('under', 100, 100)];

  assert.equal(clickedKey(features, { x: 101, y: 100 }), 'under');
});

test('circles the same distance from the pointer keep their drawn order', () => {
  const features = [circle('top', 100, 100), circle('below', 100, 100)];

  assert.equal(clickedKey(features, { x: 100, y: 100 }), 'top');
});
