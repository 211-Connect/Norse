import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  appendNew,
  loadPagesThrough,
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

const pageOf = (page: number) => ({
  page,
  results: [{ _id: `p${page}` }, { _id: 'repeat' }],
});

const through = (target: number, failAt?: number, loaded = [pageOf(2)]) => {
  const asked: number[] = [];
  return loadPagesThrough({
    loaded,
    first: [{ _id: 'p1' }],
    target,
    nextPage: (extraPages) => nextPageOf({ ...base, total: 200, extraPages }),
    fetchPage: async (page) => {
      asked.push(page);
      if (page === failAt) throw new Error('down');
      return pageOf(page);
    },
  }).then((answer) => ({ ...answer, asked }));
};

test('loadPagesThrough: loads the missing pages in order and drops repeats', async () => {
  const answer = await through(4);
  assert.deepEqual(answer.asked, [3, 4]);
  assert.deepEqual(
    answer.pages.map((page) => page.page),
    [2, 3, 4],
  );
  assert.deepEqual(answer.pages[1].results, [{ _id: 'p3' }]);
  assert.equal(answer.failed, false);
});

test('loadPagesThrough: a loaded target asks nothing', async () => {
  assert.deepEqual((await through(2)).asked, []);
});

test('loadPagesThrough: a failed page keeps the pages before it', async () => {
  const answer = await through(5, 4);
  assert.deepEqual(answer.asked, [3, 4]);
  assert.deepEqual(
    answer.pages.map((page) => page.page),
    [2, 3],
  );
  assert.equal(answer.failed, true);
});
