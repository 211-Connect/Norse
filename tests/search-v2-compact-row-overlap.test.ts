import assert from 'node:assert/strict';
import test from 'node:test';

import { getStickyOverlap } from '../src/app/(app)/shared/lib/scroll-to-result';

const scrollerWith = (position: string) => {
  Object.assign(globalThis, {
    getComputedStyle: () => ({ position, top: '0px' }),
  });
  const bar = { getBoundingClientRect: () => ({ height: 61 }) };
  return { querySelectorAll: () => [bar] } as unknown as ParentNode;
};

test('a jump to a result stays below a toolbar that is stuck or fixed', () => {
  assert.equal(getStickyOverlap(scrollerWith('sticky')), 61);
  assert.equal(getStickyOverlap(scrollerWith('fixed')), 61);
  assert.equal(getStickyOverlap(scrollerWith('relative')), 0);
});
