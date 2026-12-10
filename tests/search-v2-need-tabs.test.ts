import assert from 'node:assert/strict';
import test from 'node:test';

import {
  inNeedTab,
  needTabsOf,
  nextV2Params,
  resolveNeedTab,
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

test('needTabsOf: All, Matches all needs, then one tab per tier-1 need, each with its count', () => {
  assert.deepEqual(needTabsOf(hits, picked, labels), [
    { key: 'all', label: 'All results', count: 3 },
    { key: 'every', label: 'Matches all needs', count: 1 },
    { key: 'N-FOD', label: 'Food', count: 2 },
    { key: 'N-HLT', label: 'Health', count: 2 },
  ]);
});

test('needTabsOf: one tier-1 need gives no tabs', () => {
  assert.deepEqual(needTabsOf(hits, ['N-FOD-01', 'N-FOD-02'], labels), []);
  assert.deepEqual(needTabsOf(hits, ['N-FOD-01'], labels), []);
});

test('needTabsOf: a plain search (no matched_needs) gives no tabs', () => {
  assert.deepEqual(needTabsOf([{}, {}], picked, labels), []);
});

test('needTabsOf: a tab with no cards and a Matches-all equal to All are left out', () => {
  const same = [
    { matched_needs: ['N-FOD-01', 'N-HLT-01'] },
    { matched_needs: ['N-FOD-01', 'N-HLT-01'] },
  ];
  assert.deepEqual(
    needTabsOf(same, picked, labels).map((t) => t.key),
    ['all', 'N-FOD', 'N-HLT'],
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

test('resolveNeedTab: a missing key or a key with no tab is All', () => {
  const tabs = needTabsOf(hits, picked, labels);
  assert.equal(resolveNeedTab(tabs, 'N-HLT'), 'N-HLT');
  assert.equal(resolveNeedTab(tabs, 'N-HOU'), 'all');
  assert.equal(resolveNeedTab(tabs, null), 'all');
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
    ['Food & Water', 'Health'],
  );
});
