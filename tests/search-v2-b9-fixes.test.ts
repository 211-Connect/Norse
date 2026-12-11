import assert from 'node:assert/strict';
import { test } from 'node:test';

import { addChosenDistance } from '../src/app/(app)/features/search/utils/area-settings';
import {
  dropNeedFromTrail,
  needsNoMatchText,
} from '../src/app/(app)/features/search/v2/v2-contract';

test('removing a need chip also removes it from the answer trail', () => {
  const trail = [
    { query: 'food', params: 'query=food&needs=BD-1,BD-2&asked=q1' },
    { query: 'food', params: 'query=food&needs=BD-2&asked=q1' },
    { query: 'food', params: 'query=food&asked=q1' },
  ];
  const next = dropNeedFromTrail(trail, 'BD-2');
  assert.deepEqual(
    next.map((entry) => entry.params),
    [
      'query=food&needs=BD-1&asked=q1',
      'query=food&asked=q1',
      'query=food&asked=q1',
    ],
  );
});

test('the request carries the radius the control shows: URL first, then the chosen one', () => {
  const point = (qs: string, chosen: string) => {
    const params = new URLSearchParams(qs);
    addChosenDistance(params, chosen);
    return params.get('distance');
  };
  assert.equal(point('query=food&coords=1,2', '25'), '25');
  assert.equal(point('query=food&coords=1,2&distance=5', '25'), '5');
  assert.equal(point('query=food&coords=1,2', '0'), null);
  assert.equal(point('query=food&coords=1,2', ''), null);
  assert.equal(point('query=food', '25'), null);
  assert.equal(point('query=food&coords=1,2&region=R-1', '25'), null);
});

test('the no-match line names only needs with a label, never a raw code', () => {
  const labels = new Map([['N-FOD-01', 'Food']]);
  assert.equal(needsNoMatchText(['N-FOD-01'], labels), 'for Food');
  assert.equal(needsNoMatchText(['N-FOD-01', 'N-XX-99'], labels), 'for Food');
  assert.equal(needsNoMatchText(['N-XX-99'], labels), 'for your answers');
});
