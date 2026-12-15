import assert from 'node:assert/strict';
import test from 'node:test';

import {
  defaultNeedTabOf,
  inNeedTab,
  needTabsOf,
  nextV2Params,
  resolveNeedTab,
  tabScopeOf,
} from '../src/app/(app)/features/search/v2/v2-contract';
import { v2CallString } from '../src/app/(app)/features/search/v2/v2-seed';

const labels = new Map([
  ['N-FOD', 'Food'],
  ['N-HLT', 'Health'],
]);
const picked = ['N-FOD-01', 'N-HLT-01'];
const hits = [
  { matched_needs: ['N-FOD-01', 'N-HLT-01'] },
  { matched_needs: ['N-FOD-01'] },
  { matched_needs: ['N-HLT-01'] },
];

test('needTabsOf: All, Matches all needs, then one option per tier-1 need, each with its count', () => {
  assert.deepEqual(needTabsOf(hits, picked, labels), [
    { key: 'all', label: 'All results', count: 3 },
    { key: 'every', label: 'All needs', count: 1 },
    { key: 'N-FOD', label: 'Food', count: 2 },
    { key: 'N-HLT', label: 'Health', count: 2 },
  ]);
});

test('needTabsOf: one confirmed need gives All plus its Helps-with tab and no Matches-all tab', () => {
  const food = [
    { matched_needs: ['N-FOD-01'] },
    { matched_needs: ['N-FOD-02'] },
  ];
  assert.deepEqual(needTabsOf(food, ['N-FOD-01'], labels), [
    { key: 'all', label: 'All results', count: 2 },
    { key: 'N-FOD', label: 'Food', count: 1 },
  ]);
});

test('guess only -> no tabs: no picked need makes no tab', () => {
  assert.deepEqual(needTabsOf([{}, {}], [], labels), []);
});

test('needTabsOf: a tier-2 pick (food stamps) makes only its tier-1 tab', () => {
  const stamps = [{ matched_needs: ['N-FOD-06'] }];
  assert.deepEqual(
    needTabsOf(stamps, ['N-FOD-06'], labels).map((t) => t.key),
    ['all', 'N-FOD'],
  );
});

test('needTabsOf: a plain search (no matched_needs) gives no tabs', () => {
  assert.deepEqual(needTabsOf([{}, {}], picked, labels), []);
});

test('needTabsOf: with picks in 2+ areas Matches all needs is hidden when no card matches all (Lucas 12-10; URL: rent + food stamps)', () => {
  const split = [
    { matched_needs: ['N-HOU-02'] },
    { matched_needs: ['N-FOD-06'] },
  ];
  const tabs = needTabsOf(split, ['N-HOU-02', 'N-FOD-06'], labels);
  assert.deepEqual(
    tabs.map((t) => [t.key, t.count]),
    [
      ['all', 2],
      ['N-FOD', 1],
    ],
  );
});

test('needTabsOf: two picks in one tier-1 area make one tab and no Matches-all tab', () => {
  const money = new Map([['N-MON', 'Money']]);
  const cards = [
    { matched_needs: ['N-MON-01'] },
    { matched_needs: ['N-MON-02'] },
    { matched_needs: ['N-MON-01', 'N-MON-02'] },
  ];
  assert.deepEqual(needTabsOf(cards, ['N-MON-01', 'N-MON-02'], money), [
    { key: 'all', label: 'All results', count: 3 },
    { key: 'N-MON', label: 'Money', count: 3 },
  ]);
});

test('inNeedTab: an area tab keeps only cards that match a picked need of that area', () => {
  assert.equal(
    inNeedTab(
      { matched_needs: ['N-FOD-02'] },
      ['N-FOD-01', 'N-HLT-01'],
      'N-FOD',
    ),
    false,
  );
  assert.equal(
    inNeedTab(
      { matched_needs: ['N-FOD-01'] },
      ['N-FOD-01', 'N-HLT-01'],
      'N-FOD',
    ),
    true,
  );
});

test('resolveNeedTab: with no Matches-all tab the default is All results', () => {
  const tabs = needTabsOf(
    [{ matched_needs: ['N-FOD-01'] }, { matched_needs: ['N-HLT-01'] }],
    picked,
    labels,
  );
  assert.equal(
    tabs.some((t) => t.key === 'every'),
    false,
  );
  assert.equal(resolveNeedTab(tabs, null), 'all');
});

test('needTabsOf: the All tab count can be the full result total, not only the held cards', () => {
  const tabs = needTabsOf(hits, picked, labels, undefined, 40);
  assert.equal(tabs[0].count, 40);
  assert.equal(tabs.find((t) => t.key === 'every')?.count, 1);
});

test('tabScopeOf: inside a tab the count and the card numbers restart at 1', () => {
  const ids = ['a', 'b', 'c', 'd'];
  const scope = tabScopeOf(ids, (id) => id === 'b' || id === 'd');
  assert.equal(scope.count, 2);
  assert.equal(scope.rankOf.get('b'), 1);
  assert.equal(scope.rankOf.get('d'), 2);
  assert.equal(scope.rankOf.has('a'), false);
});

test('needTabsOf: a tab with no cards is left out, Matches-all included', () => {
  const same = [
    { matched_needs: ['N-FOD-01', 'N-HLT-01'] },
    { matched_needs: ['N-FOD-01', 'N-HLT-01'] },
  ];
  assert.deepEqual(
    needTabsOf(same, picked, labels).map((t) => t.key),
    ['all', 'every', 'N-FOD', 'N-HLT'],
  );
  const onlyFood = [{ matched_needs: ['N-FOD-01'] }];
  assert.deepEqual(
    needTabsOf(onlyFood, picked, labels).map((t) => t.key),
    ['all', 'N-FOD'],
  );
});

test('inNeedTab: a tier-1 tab keeps a card matched on its tier-1 or a child code', () => {
  assert.equal(
    inNeedTab({ matched_needs: ['N-FOD-01-02'] }, picked, 'N-FOD'),
    true,
  );
  assert.equal(inNeedTab({ matched_needs: ['N-FOD'] }, picked, 'N-FOD'), true);
  assert.equal(
    inNeedTab({ matched_needs: ['N-HLT-01'] }, picked, 'N-FOD'),
    false,
  );
  assert.equal(inNeedTab({}, picked, 'N-FOD'), false);
});

test('inNeedTab: all keeps every card, every keeps cards matching every picked need', () => {
  assert.equal(inNeedTab({}, picked, 'all'), true);
  assert.equal(inNeedTab(hits[0], picked, 'every'), true);
  assert.equal(inNeedTab(hits[1], picked, 'every'), false);
});

test('resolveNeedTab: a valid key wins, else the fallback when it exists, else All results', () => {
  const tabs = needTabsOf(hits, picked, labels);
  assert.equal(resolveNeedTab(tabs, 'N-HLT', 'every'), 'N-HLT');
  assert.equal(resolveNeedTab(tabs, 'all', 'every'), 'all');
  assert.equal(resolveNeedTab(tabs, null, 'every'), 'every');
  assert.equal(resolveNeedTab(tabs, 'N-HOU', 'all'), 'all');
  assert.equal(resolveNeedTab(tabs, null), 'all');
  const one = needTabsOf([{ matched_needs: ['N-FOD-01'] }], picked, labels);
  assert.equal(resolveNeedTab(one, null, 'every'), 'all');
  assert.equal(resolveNeedTab([], 'N-FOD', 'every'), 'all');
});

const both = { matched_needs: ['N-FOD-01', 'N-HLT-01'] };
const foodOnly = { matched_needs: ['N-FOD-01'] };
const ranked = (bothCount: number, topRank: number) => [
  ...Array(topRank - 1).fill(foodOnly),
  ...Array(bothCount).fill(both),
];

test('defaultNeedTabOf: 6 services that match all needs open All results (Yakima)', () => {
  assert.equal(defaultNeedTabOf(ranked(6, 1), picked), 'all');
});

test('defaultNeedTabOf: 14 such services whose first is rank 14 open All results (Seattle)', () => {
  assert.equal(defaultNeedTabOf(ranked(14, 14), picked), 'all');
});

test('defaultNeedTabOf: more than 10 with the first in the top 5 opens All needs', () => {
  assert.equal(defaultNeedTabOf(ranked(12, 2), picked), 'every');
  assert.equal(defaultNeedTabOf(ranked(11, 5), picked), 'every');
});

test('defaultNeedTabOf: the edges, 10 services or rank 6, open All results', () => {
  assert.equal(defaultNeedTabOf(ranked(10, 1), picked), 'all');
  assert.equal(defaultNeedTabOf(ranked(11, 6), picked), 'all');
});

test('defaultNeedTabOf: one area picked without an answer inside it never opens a need view', () => {
  assert.equal(defaultNeedTabOf(Array(20).fill(foodOnly), ['N-FOD']), 'all');
});

test('need_tab is cleared by a new query text and never reaches the API call', () => {
  const current = new URLSearchParams(
    'query=food&need_tab=N-FOD&needs=N-FOD-01',
  );
  assert.equal(nextV2Params(current, { query: 'rent' }).get('need_tab'), null);
  assert.equal(
    v2CallString(
      new URLSearchParams('query=food&need_tab=N-FOD&needs=N-FOD-01'),
    ).includes('need_tab'),
    false,
  );
});

test('tier-1 name map names every tab without question labels', async () => {
  const { NEED_TIER1_NAMES } =
    await import('../src/app/(app)/features/search/v2/need-tier1-names');
  assert.equal(NEED_TIER1_NAMES.size, 16);
  const tabs = needTabsOf(hits, picked, NEED_TIER1_NAMES);
  assert.deepEqual(
    tabs.filter((t) => t.key.startsWith('N-')).map((t) => t.label),
    ['Food', 'Health'],
  );
});

test('defaultNeedTabOf: one area with an answer inside it opens that area (single-need switch)', () => {
  const food = [
    { matched_needs: ['N-FOD-01'] },
    { matched_needs: ['N-FOD-02'] },
  ];
  assert.equal(defaultNeedTabOf(food, ['N-FOD-01']), 'N-FOD');
  assert.equal(defaultNeedTabOf(food, ['N-FOD-01', 'N-FOD-02']), 'N-FOD');
});

test('defaultNeedTabOf: one area picked without an answer inside it stays on All results', () => {
  const food = [{ matched_needs: ['N-FOD-01'] }];
  assert.equal(defaultNeedTabOf(food, ['N-FOD']), 'all');
  assert.equal(defaultNeedTabOf(food, []), 'all');
});

test('single-need switch resolves to the area tab when offered and falls back to All results when not', () => {
  const food = [{ matched_needs: ['N-FOD-01'] }];
  const tabs = needTabsOf(food, ['N-FOD-01'], labels);
  assert.equal(
    resolveNeedTab(tabs, null, defaultNeedTabOf(food, ['N-FOD-01'])),
    'N-FOD',
  );
  assert.equal(resolveNeedTab([tabs[0]], null, 'N-FOD'), 'all');
});
