import assert from 'node:assert/strict';
import test from 'node:test';

import {
  pagerCardIds,
  pagerLabel,
  stepPager,
} from '../src/app/(app)/shared/components/map/maplibre/pin-pager';

test('a pin with several services pages through its cards, starting at the tapped one', () => {
  const point = {
    id: 'a',
    labelCardIds: ['a', 'b', 'c'],
    memberIds: ['a', 'b', 'c'],
  };
  assert.deepEqual(pagerCardIds(point), ['a', 'b', 'c']);
});

test('a pin with one service has no pager', () => {
  assert.equal(pagerCardIds({ id: 'a', memberIds: ['a'] }), null);
  assert.equal(pagerCardIds({ id: 'a' }), null);
});

test('the arrows wrap at both ends', () => {
  assert.equal(stepPager(0, 2, 1), 1);
  assert.equal(stepPager(1, 2, 1), 0);
  assert.equal(stepPager(0, 2, -1), 1);
});

test('the label counts from 1', () => {
  assert.equal(pagerLabel(0, 2), 'Service 1 of 2 at this address');
  assert.equal(pagerLabel(1, 2), 'Service 2 of 2 at this address');
});
