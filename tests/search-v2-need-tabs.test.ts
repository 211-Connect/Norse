import assert from 'node:assert/strict';
import test from 'node:test';

import {
  confirmedNeedCodes,
  inNeedTab,
  needTabsOf,
  nextV2Params,
  resolveNeedTab,
  tabHitsOf,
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

test('needTabsOf: All, Matches all needs, then one Helps-with tab per tier-1 need, each with its count', () => {
  assert.deepEqual(needTabsOf(hits, picked, labels), [
    { key: 'all', label: 'All results', count: 3 },
    { key: 'every', label: 'Matches all needs', count: 1 },
    { key: 'N-FOD', label: 'Helps with Food', count: 2 },
    { key: 'N-HLT', label: 'Helps with Health', count: 2 },
  ]);
});

test('needTabsOf: one confirmed need gives All plus its Helps-with tab and no Matches-all tab', () => {
  const food = [
    { matched_needs: ['N-FOD-01'] },
    { matched_needs: ['N-FOD-02'] },
  ];
  assert.deepEqual(needTabsOf(food, ['N-FOD-01'], labels), [
    { key: 'all', label: 'All results', count: 2 },
    { key: 'N-FOD', label: 'Helps with Food', count: 2 },
  ]);
});

test('needTabsOf: a guess alone (tier-1 code, cards tagged with it) makes its tab', () => {
  const guessed = confirmedNeedCodes([], [{ value: 'N-FOD', state: 'use' }]);
  assert.deepEqual(guessed, ['N-FOD']);
  const tabs = needTabsOf(tabHitsOf([{}, {}], guessed, false), guessed, labels);
  assert.deepEqual(
    tabs.map((t) => [t.key, t.count]),
    [
      ['all', 2],
      ['N-FOD', 2],
    ],
  );
});

test('confirmedNeedCodes: a guess that only asks is not confirmed; a pick and a guess join once', () => {
  assert.deepEqual(
    confirmedNeedCodes(
      ['N-FOD-06'],
      [
        { value: 'N-FOD', state: 'use' },
        { value: 'N-HOU', state: 'ask' },
      ],
    ),
    ['N-FOD-06', 'N-FOD'],
  );
});

test('tabHitsOf: cards the API tagged keep their tags; untagged cards take the guess only when nothing was checked', () => {
  const tagged = [{ matched_needs: ['N-HLT-01'] }];
  assert.deepEqual(tabHitsOf(tagged, ['N-FOD'], true), tagged);
  assert.deepEqual(tabHitsOf([{}], ['N-FOD'], false), [
    { matched_needs: ['N-FOD'] },
  ]);
  assert.deepEqual(tabHitsOf([{}], ['N-FOD'], true), [{}]);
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

test('needTabsOf: a tab with no cards is left out; Matches-all stays whenever a card matches every need', () => {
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
    inNeedTab({ matched_needs: ['N-FOD-06'] }, picked, 'N-FOD'),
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

test('resolveNeedTab: the default is Matches all needs, else the first need tab, else All', () => {
  const tabs = needTabsOf(hits, picked, labels);
  assert.equal(resolveNeedTab(tabs, 'N-HLT'), 'N-HLT');
  assert.equal(resolveNeedTab(tabs, 'all'), 'all');
  assert.equal(resolveNeedTab(tabs, null), 'every');
  assert.equal(resolveNeedTab(tabs, 'N-HOU'), 'every');
  const noEvery = needTabsOf(
    [{ matched_needs: ['N-FOD-01'] }, { matched_needs: ['N-HLT-01'] }],
    picked,
    labels,
  );
  assert.equal(resolveNeedTab(noEvery, null), 'N-FOD');
  const one = needTabsOf([{ matched_needs: ['N-FOD-01'] }], picked, labels);
  assert.equal(resolveNeedTab(one, null), 'N-FOD');
  assert.equal(resolveNeedTab([], 'N-FOD'), 'all');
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
    ['Helps with Food & Water', 'Helps with Health'],
  );
});
