import assert from 'node:assert/strict';
import test from 'node:test';

import {
  CATEGORY_LIMIT,
  isLongList,
  limitList,
  splitAudienceTerms,
} from '../src/app/(app)/features/resource/utils/category-groups';

const term = (code: string, name: string) => ({ code, name });

test('target population terms (HSIS Y codes) leave the service list', () => {
  const pantry = term('BD-1800.2000', 'Food Pantries');
  const older = term('YB-8000', 'Older Adults');
  const youth = term('YV-3000.8000', 'Homeless Youth');
  const issue = term('YZ-3000', 'Hunger/Food Issues');
  assert.deepEqual(splitAudienceTerms([older, pantry, youth, issue]), {
    services: [pantry, issue],
    audiences: [older, youth],
  });
});

test('a long list shows the first six and counts the rest', () => {
  const list = Array.from({ length: 9 }, (_, i) => i);
  assert.equal(CATEGORY_LIMIT, 6);
  assert.deepEqual(limitList(list, false), {
    shown: [0, 1, 2, 3, 4, 5],
    hidden: 3,
  });
  assert.deepEqual(limitList(list, true), { shown: list, hidden: 0 });
  assert.deepEqual(limitList(list.slice(0, 6), false), {
    shown: [0, 1, 2, 3, 4, 5],
    hidden: 0,
  });
});

test('only a list longer than the limit can be cut', () => {
  assert.equal(isLongList(Array.from({ length: CATEGORY_LIMIT })), false);
  assert.equal(isLongList(Array.from({ length: CATEGORY_LIMIT + 1 })), true);
});
