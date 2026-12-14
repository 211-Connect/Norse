import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  appendNew,
  freshPages,
  nextPageOf,
  statusFor,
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

test('nextPageOf: stops at the last page inside the result window', () => {
  const wide = { ...base, total: 50_000 };
  assert.equal(nextPageOf({ ...wide, extraPages: 398 }), 400);
  assert.equal(nextPageOf({ ...wide, extraPages: 399 }), null);
  assert.equal(nextPageOf({ ...wide, limit: 30, extraPages: 331 }), 333);
  assert.equal(nextPageOf({ ...wide, limit: 30, extraPages: 332 }), null);
});

test('statusFor: a load state belongs to the search that started it', () => {
  const status = { key: 'a', loading: true, failed: true };
  assert.deepStrictEqual(statusFor(status, 'a'), {
    loading: true,
    failed: true,
  });
  assert.deepStrictEqual(statusFor(status, 'b'), {
    loading: false,
    failed: false,
  });
});

test('freshPages: remembered pages older than the first page are dropped', () => {
  const pages = [{ page: 2 }];
  assert.deepStrictEqual(
    freshPages({ pages, at: 1_000 }, 1_000 + 59_999),
    pages,
  );
  assert.deepStrictEqual(freshPages({ pages, at: 1_000 }, 1_000 + 60_000), []);
  assert.deepStrictEqual(freshPages(undefined, 5), []);
});

test('freshPages: no pages is the same list on every call, so a render cannot loop on it', () => {
  assert.strictEqual(freshPages(undefined, 5), freshPages(undefined, 5));
  assert.strictEqual(
    freshPages({ pages: [{ page: 2 }], at: 0 }, 60_000),
    freshPages(undefined, 5),
  );
});
