import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import {
  appendNew,
  loadPagesThrough,
  freshPages,
  listWithLoaded,
  tabPageOf,
  nextPageOf,
  statusFor,
} from '../src/app/(app)/features/search/v2/loaded-pages';
import {
  needTabsFor,
  NO_NEED_TABS,
} from '../src/app/(app)/features/search/v2/need-tab-state';

import type {
  V2Hit,
  V2Response,
} from '../src/app/(app)/features/search/v2/v2-contract';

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

test('nextPageOf: unreadable inputs stop loading', () => {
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

test('listWithLoaded: loaded tab pages follow the tab first page, never the All page', () => {
  const all = [{ _id: 'a1' }, { _id: 'a2' }];
  const tab = [{ _id: 't1' }];
  const more = [{ _id: 't2' }];
  assert.deepEqual(listWithLoaded(all, tab, more), [tab[0], more[0]]);
  assert.deepEqual(listWithLoaded(all, null, more), [...all, ...more]);
});

test('needTabsFor: tab state from another search is empty', () => {
  const state = {
    tabs: [{ key: 'N-FOD', label: 'Food', count: 3 }],
    active: 'N-FOD',
    holdsOwnHits: true,
    search: 'q=food',
  };
  assert.equal(needTabsFor(state, 'q=food'), state);
  assert.equal(needTabsFor(state, 'q=rent'), NO_NEED_TABS);
});

test('nextPageOf: goes on past row 10,000 to the last result', () => {
  const statewide = { ...base, total: 15_695 };
  assert.equal(nextPageOf({ ...statewide, extraPages: 399 }), 401);
  assert.equal(nextPageOf({ ...statewide, extraPages: 626 }), 628);
  assert.equal(nextPageOf({ ...statewide, extraPages: 627 }), null);
});

test('loadPagesThrough: rows past 10,000 load with no repeated card', async () => {
  const total = 10_150;
  const limit = 100;
  const rows = (page: number) =>
    Array.from(
      { length: Math.min(limit, total - (page - 1) * limit) },
      (_, i) => ({ _id: `r${(page - 1) * limit + i}` }),
    );
  const { pages, failed } = await loadPagesThrough({
    loaded: [] as { results: { _id: string }[] }[],
    first: rows(1),
    target: 102,
    nextPage: (extraPages) =>
      nextPageOf({ currentPage: 1, extraPages, limit, total }),
    fetchPage: async (page) => ({ results: rows(page) }),
  });
  const ids = [...rows(1), ...pages.flatMap((page) => page.results)].map(
    (row) => row._id,
  );
  assert.equal(failed, false);
  assert.equal(ids.length, total);
  assert.equal(new Set(ids).size, total);
});

test('statusFor: a load state belongs to the search that started it', () => {
  const status = { a: { loading: true, failed: true } };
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

test('tabPageOf: a tab page holds only the hits of that tab, and a missing tab is no page', () => {
  const hit = (id: string) => ({ _id: id }) as V2Hit;
  const data = {
    search: { hits: { hits: [hit('all')] } },
    need_tabs: [
      {
        key: 'N-FOD',
        count: 1,
        areas: [],
        ids: ['food'],
        default: false,
        hits: [hit('food')],
      },
    ],
  } as unknown as V2Response;
  assert.equal(tabPageOf(data, undefined), data);
  assert.deepEqual(tabPageOf(data, 'N-FOD')?.search.hits.hits, [hit('food')]);
  assert.equal(tabPageOf(data, 'N-HOU'), null);
});

test('more pages are asked with the same search as the first page', () => {
  const source = readFileSync(
    'src/app/(app)/features/search/components/v2-results-bridge.tsx',
    'utf8',
  );
  assert.match(source, /useLoadMorePages\(\{[^}]*params: v2Params,/);
});
