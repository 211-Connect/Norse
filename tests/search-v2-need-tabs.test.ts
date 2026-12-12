import assert from 'node:assert/strict';
import test from 'node:test';

import {
  apiTabHitsOf,
  inNeedTab,
  needTabsFromApi,
  needTabsOf,
  nextV2Params,
  resolveNeedTab,
  tabScopeOf,
} from '../src/app/(app)/features/search/v2/v2-contract';
import { v2CallString } from '../src/app/(app)/features/search/v2/v2-seed';
import { validV2Value } from '../src/app/(app)/features/search/v2/v2-request';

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
    { key: 'N-FOD', label: 'Helps with Food', count: 1 },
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
    { key: 'N-MON', label: 'Helps with Money', count: 3 },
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

test('NeedTabs: each tab label shows its service count', async () => {
  const { renderToStaticMarkup } = await import('react-dom/server');
  const { createElement } = await import('react');
  const { NeedTabs } =
    await import('../src/app/(app)/features/search/components/need-tabs');
  const html = renderToStaticMarkup(
    createElement(NeedTabs, {
      tabs: needTabsOf(hits, picked, labels),
      active: 'all',
      onSelect: () => {},
    }),
  );
  assert.match(html, /All results[^<]*(<[^>]+>)*\s*\(?3\)?/);
  assert.match(html, /Helps with Food[^<]*(<[^>]+>)*\s*\(?2\)?/);
  assert.match(html, /Matches all needs[^<]*(<[^>]+>)*\s*\(?1\)?/);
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

test('resolveNeedTab: the default is Matches all needs, else All results', () => {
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
  assert.equal(resolveNeedTab(noEvery, null), 'all');
  const one = needTabsOf([{ matched_needs: ['N-FOD-01'] }], picked, labels);
  assert.equal(resolveNeedTab(one, null), 'all');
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
    ['Helps with Food', 'Helps with Health'],
  );
});

const apiTabs = [
  { key: 'all', covers_all: false, total: 100 },
  {
    key: 'every',
    covers_all: true,
    total: 57,
    hits: [{ _id: 'ecd6713b', matched_needs: ['N-HOU-01'] }],
  },
  {
    key: 'N-MHS',
    covers_all: false,
    total: 77,
    hits: [{ _id: '83e5036a', matched_needs: ['N-MHS-01'] }],
  },
  {
    key: 'N-HOU',
    covers_all: false,
    total: 72,
    hits: [{ _id: '3e5ce5fd', matched_needs: ['N-HOU-01'] }],
  },
];
const apiLabels = new Map([
  ['N-MHS', 'Mental health'],
  ['N-HOU', 'Housing'],
]);
const apiPicked = ['N-MHS-01', 'N-HOU-01'];

test('needTabsFromApi: tabs come from the API with its counts and covers_all (copy of the real tabs=need answer)', () => {
  assert.deepEqual(needTabsFromApi(apiTabs as never, apiPicked, apiLabels), [
    { key: 'all', label: 'All results', count: 100, coversAll: false },
    { key: 'every', label: 'Matches all needs', count: 57, coversAll: true },
    {
      key: 'N-MHS',
      label: 'Helps with Mental health',
      count: 77,
      coversAll: false,
    },
    { key: 'N-HOU', label: 'Helps with Housing', count: 72, coversAll: false },
  ]);
});

test('needTabsFromApi: the All count can be the page total', () => {
  assert.equal(
    needTabsFromApi(apiTabs as never, apiPicked, apiLabels, undefined, 90)[0]
      .count,
    90,
  );
});

test('needTabsFromApi: a missing, empty or All-only need_tabs gives no API tabs (the page falls back to today)', () => {
  assert.deepEqual(needTabsFromApi(undefined, apiPicked, apiLabels), []);
  assert.deepEqual(needTabsFromApi([], apiPicked, apiLabels), []);
  assert.deepEqual(
    needTabsFromApi([apiTabs[0]] as never, apiPicked, apiLabels),
    [],
  );
});

test('needTabsFromApi: an area with no name is left out', () => {
  assert.deepEqual(
    needTabsFromApi(apiTabs as never, apiPicked, new Map()).map((t) => t.key),
    ['all', 'every'],
  );
});

test('apiTabHitsOf: All has no own hits; a tab gives its hits; an unknown key gives none', () => {
  assert.equal(apiTabHitsOf(apiTabs as never, 'all'), null);
  assert.equal(apiTabHitsOf(apiTabs as never, 'N-HOU')?.length, 1);
  assert.equal(apiTabHitsOf(apiTabs as never, 'N-XXX'), null);
  assert.equal(apiTabHitsOf(undefined, 'N-HOU'), null);
});

test('resolveNeedTab: API tabs open on Matches all needs, else All results', () => {
  const tabs = needTabsFromApi(apiTabs as never, apiPicked, apiLabels);
  assert.equal(resolveNeedTab(tabs, null), 'every');
  assert.equal(
    resolveNeedTab(
      tabs.filter((t) => t.key !== 'every'),
      null,
    ),
    'all',
  );
});

test('v2CallString: tabs=need on every page with picked needs, unless the caller is a load-more page', () => {
  const call = (q: string, withTabs?: boolean) =>
    new URLSearchParams(
      v2CallString(new URLSearchParams(q), undefined, undefined, withTabs),
    );
  assert.equal(call('query=a&needs=N-FOD-01').get('tabs'), 'need');
  assert.equal(call('query=a&needs=N-FOD-01&page=1').get('tabs'), 'need');
  assert.equal(call('query=a&needs=N-FOD-01&page=2').get('tabs'), 'need');
  assert.equal(call('query=a&needs=N-FOD-01&page=2', false).get('tabs'), null);
  assert.equal(call('query=a').get('tabs'), null);
});

test('needTabsFromApi: a null total shows no count, never the page length', () => {
  const tabs = needTabsFromApi(
    [
      { key: 'all', covers_all: false, total: null },
      { key: 'N-HOU', covers_all: false, total: null, hits: [{}, {}] },
    ] as never,
    apiPicked,
    apiLabels,
  );
  assert.deepEqual(
    tabs.map((t) => [t.key, t.count]),
    [
      ['all', null],
      ['N-HOU', null],
    ],
  );
});

test('paging inside an API tab: the call names the tab, asks no tabs, keeps the page', () => {
  const params = new URLSearchParams(
    'query=rent&needs=N-HOU-01&page=2&need_tab=N-HOU',
  );
  const call = new URLSearchParams(v2CallString(params, undefined, 'N-HOU'));
  assert.equal(call.get('need_tab'), 'N-HOU');
  assert.equal(call.get('tabs'), null);
  assert.equal(call.get('page'), '2');
});

test('the Norse URL need_tab is client state: it is not sent unless the loader names the tab', () => {
  const params = new URLSearchParams(
    'query=rent&needs=N-HOU-01&need_tab=N-HOU',
  );
  const call = new URLSearchParams(v2CallString(params));
  assert.equal(call.get('need_tab'), null);
  assert.equal(call.get('tabs'), 'need');
});

test('need_tab is forwarded for a tab key and refused for anything else', () => {
  for (const key of ['all', 'every', 'N-HOU', 'N-MHS']) {
    assert.equal(validV2Value('need_tab', key, null), key);
  }
  for (const key of ['n-hou', 'N-HOU-01', 'x', '']) {
    assert.equal(validV2Value('need_tab', key, null), null);
  }
});

const producerTabs = {
  need_tabs: [
    { key: 'all', covers_all: false, total: 4 },
    {
      key: 'every',
      covers_all: true,
      total: 4,
      hits: [{ _source: { name: 'x', organization: { name: 'An Org' } } }],
    },
    {
      key: 'N-FOD',
      covers_all: false,
      total: 4,
      hits: [{ _source: { name: 'x', organization: { name: 'An Org' } } }],
    },
    {
      key: 'N-HOU',
      covers_all: false,
      total: 4,
      hits: [{ _source: { name: 'x', organization: { name: 'An Org' } } }],
    },
  ],
};
const producerTabsOneFailed = {
  need_tabs: [
    { key: 'all', covers_all: false, total: 1 },
    {
      key: 'N-FOD',
      covers_all: false,
      total: 1,
      hits: [{ _source: { name: 'x', organization: { name: 'An Org' } } }],
    },
    {
      key: 'N-HOU',
      covers_all: false,
      total: 1,
      hits: [{ _source: { name: 'x', organization: { name: 'An Org' } } }],
    },
  ],
  need_tabs_failed: true,
};
const producerLabels = new Map([
  ['N-FOD', 'Food'],
  ['N-HOU', 'Housing'],
]);
const producerPicked = ['N-FOD', 'N-HOU-02'];

test('needTabsFromApi reads the need_tabs Norse-API builds (output of its v2-search.service.spec "runs one more search per area")', () => {
  assert.deepEqual(
    needTabsFromApi(
      producerTabs.need_tabs as never,
      producerPicked,
      producerLabels,
    ).map((tab) => [tab.key, tab.count, tab.coversAll]),
    [
      ['all', 4, false],
      ['every', 4, true],
      ['N-FOD', 4, false],
      ['N-HOU', 4, false],
    ],
  );
  assert.equal(
    apiTabHitsOf(producerTabs.need_tabs as never, 'N-HOU')?.length,
    1,
  );
});

test('needTabsFromApi with a tab the API could not read keeps the read tabs (output of its "drops a failed tab" spec)', () => {
  assert.equal(producerTabsOneFailed.need_tabs_failed, true);
  assert.deepEqual(
    needTabsFromApi(
      producerTabsOneFailed.need_tabs as never,
      producerPicked,
      producerLabels,
    ).map((tab) => tab.key),
    ['all', 'N-FOD', 'N-HOU'],
  );
});
