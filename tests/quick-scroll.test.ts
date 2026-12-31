import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  INSTANT_SCROLL_DISTANCE_PX,
  QUICK_SCROLL_MS,
  scrollDurationMs,
} from '../src/app/(app)/shared/lib/quick-scroll';

test('a short scroll takes the quick duration', () => {
  assert.equal(scrollDurationMs(400, false), QUICK_SCROLL_MS);
  assert.equal(scrollDurationMs(-400, false), QUICK_SCROLL_MS);
});

test('a far scroll is instant', () => {
  assert.equal(scrollDurationMs(INSTANT_SCROLL_DISTANCE_PX + 1, false), 0);
  assert.equal(scrollDurationMs(-(INSTANT_SCROLL_DISTANCE_PX + 1), false), 0);
});

test('reduced motion is instant at any distance', () => {
  assert.equal(scrollDurationMs(10, true), 0);
});

test('the quick duration sits between the 3x speed (about 133 ms) and the browser smooth scroll (about 400 ms)', () => {
  assert.ok(QUICK_SCROLL_MS > 400 / 3 && QUICK_SCROLL_MS < 400);
});

test('a caller can ask a far scroll to animate', () => {
  assert.equal(
    scrollDurationMs(INSTANT_SCROLL_DISTANCE_PX + 1, false, Infinity),
    QUICK_SCROLL_MS,
  );
  assert.equal(scrollDurationMs(100, true, Infinity), 0);
});

test('a scroll to the place it already is at starts no animation', async () => {
  const { quickScrollTo } =
    await import('../src/app/(app)/shared/lib/quick-scroll');
  let frames = 0;
  Object.assign(globalThis, {
    Window: class {},
    window: { matchMedia: () => ({ matches: false }) },
    requestAnimationFrame: () => {
      frames += 1;
      return 0;
    },
  });
  const scroller = { scrollTop: 400 } as unknown as Element;
  quickScrollTo(scroller, 400);
  assert.equal(frames, 0);
  quickScrollTo(scroller, 900);
  assert.equal(frames, 1);
});
