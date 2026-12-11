import assert from 'node:assert/strict';
import { test } from 'node:test';

import { dropNeedFromTrail } from '../src/app/(app)/features/search/v2/v2-contract';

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
