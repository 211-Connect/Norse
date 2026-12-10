import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  appendNew,
  nextPageOf,
} from '../src/app/(app)/features/search/v2/loaded-pages';

const base = { currentPage: 1, extraPages: 0, limit: 25, total: 118 };

test('nextPageOf: the page after the last loaded one', () => {
  assert.equal(nextPageOf(base), 2);
  assert.equal(nextPageOf({ ...base, extraPages: 2 }), 4);
  assert.equal(nextPageOf({ ...base, currentPage: 3 }), 4);
});

test('nextPageOf: nothing left once the loaded pages cover the total', () => {
  assert.equal(nextPageOf({ ...base, extraPages: 3 }), 5);
  assert.equal(nextPageOf({ ...base, extraPages: 4 }), null);
  assert.equal(nextPageOf({ ...base, total: 25 }), null);
});

test('nextPageOf: the page cap and unreadable inputs stop loading', () => {
  assert.equal(nextPageOf({ ...base, extraPages: 1, cap: 2 }), null);
  assert.equal(nextPageOf({ ...base, limit: 0 }), null);
  assert.equal(nextPageOf({ ...base, total: 0 }), null);
});

test('appendNew: drops results that an earlier page already showed', () => {
  assert.deepStrictEqual(
    appendNew([{ _id: 'a' }, { _id: 'b' }], [{ _id: 'b' }, { _id: 'c' }]),
    [{ _id: 'c' }],
  );
});
