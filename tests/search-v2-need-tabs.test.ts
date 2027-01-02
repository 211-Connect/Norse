import assert from 'node:assert/strict';
import test from 'node:test';

import {
  defaultNeedTabOf,
  apiTabHitsOf,
  inNeedTab,
  needTabsFromApi,
  needTabsOf,
  nextV2Params,
  resolveNeedTabHits,
  v2BodyOf,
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

test('needTabsOf: All, Matches all needs, then one option per tier-1 need, each with its count', () => {
  assert.deepEqual(needTabsOf(hits, picked, labels), [
    { key: 'all_results', label: 'All results', count: 3 },
    { key: 'all_needs', label: 'All needs', count: 1 },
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
    { key: 'all_results', label: 'All results', count: 2 },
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
    ['all_results', 'N-FOD'],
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
      ['all_results', 2],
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
    { key: 'all_results', label: 'All results', count: 3 },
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
    tabs.some((t) => t.key === 'all_needs'),
    false,
  );
  assert.equal(resolveNeedTab(tabs, null), 'all_results');
});

test('needTabsOf: the All tab count can be the full result total, not only the held cards', () => {
  const tabs = needTabsOf(hits, picked, labels, undefined, 40);
  assert.equal(tabs[0].count, 40);
  assert.equal(tabs.find((t) => t.key === 'all_needs')?.count, 1);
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
    ['all_results', 'all_needs', 'N-FOD', 'N-HLT'],
  );
  const onlyFood = [{ matched_needs: ['N-FOD-01'] }];
  assert.deepEqual(
    needTabsOf(onlyFood, picked, labels).map((t) => t.key),
    ['all_results', 'N-FOD'],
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
  assert.equal(inNeedTab({}, picked, 'all_results'), true);
  assert.equal(inNeedTab(hits[0], picked, 'all_needs'), true);
  assert.equal(inNeedTab(hits[1], picked, 'all_needs'), false);
});

test('resolveNeedTab: a valid key wins, else the fallback when it exists, else All results', () => {
  const tabs = needTabsOf(hits, picked, labels);
  assert.equal(resolveNeedTab(tabs, 'N-HLT', 'all_needs'), 'N-HLT');
  assert.equal(resolveNeedTab(tabs, 'all_results', 'all_needs'), 'all_results');
  assert.equal(resolveNeedTab(tabs, null, 'all_needs'), 'all_needs');
  assert.equal(resolveNeedTab(tabs, 'N-HOU', 'all_results'), 'all_results');
  assert.equal(resolveNeedTab(tabs, null), 'all_results');
  const one = needTabsOf([{ matched_needs: ['N-FOD-01'] }], picked, labels);
  assert.equal(resolveNeedTab(one, null, 'all_needs'), 'all_results');
  assert.equal(resolveNeedTab([], 'N-FOD', 'all_needs'), 'all_results');
});

const both = { matched_needs: ['N-FOD-01', 'N-HLT-01'] };
const foodOnly = { matched_needs: ['N-FOD-01'] };
const ranked = (bothCount: number, topRank: number) => [
  ...Array(topRank - 1).fill(foodOnly),
  ...Array(bothCount).fill(both),
];

test('defaultNeedTabOf: 6 services that match all needs open All results (Yakima)', () => {
  assert.equal(defaultNeedTabOf(ranked(6, 1), picked), 'all_results');
});

test('defaultNeedTabOf: 14 such services whose first is rank 14 open All results (Seattle)', () => {
  assert.equal(defaultNeedTabOf(ranked(14, 14), picked), 'all_results');
});

test('defaultNeedTabOf: more than 10 with the first in the top 5 opens All needs', () => {
  assert.equal(defaultNeedTabOf(ranked(12, 2), picked), 'all_needs');
  assert.equal(defaultNeedTabOf(ranked(11, 5), picked), 'all_needs');
});

test('defaultNeedTabOf: the edges, 10 services or rank 6, open All results', () => {
  assert.equal(defaultNeedTabOf(ranked(10, 1), picked), 'all_results');
  assert.equal(defaultNeedTabOf(ranked(11, 6), picked), 'all_results');
});

test('defaultNeedTabOf: one area picked without an answer inside it never opens a need view', () => {
  assert.equal(
    defaultNeedTabOf(Array(20).fill(foodOnly), ['N-FOD']),
    'all_results',
  );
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
  assert.equal(defaultNeedTabOf(food, ['N-FOD']), 'all_results');
  assert.equal(defaultNeedTabOf(food, []), 'all_results');
});

test('single-need switch resolves to the area tab when offered and falls back to All results when not', () => {
  const food = [{ matched_needs: ['N-FOD-01'] }];
  const tabs = needTabsOf(food, ['N-FOD-01'], labels);
  assert.equal(
    resolveNeedTab(tabs, null, defaultNeedTabOf(food, ['N-FOD-01'])),
    'N-FOD',
  );
  assert.equal(resolveNeedTab([tabs[0]], null, 'N-FOD'), 'all_results');
});

const tab = (
  key: string,
  count: number,
  ids: string[],
  areas: string[],
  opens = false,
) => ({ key, count, areas, ids, default: opens });
const apiTabs = [
  tab('all_results', 100, ['ecd6713b'], []),
  tab('all_needs', 57, ['ecd6713b'], ['N-MHS', 'N-HOU'], true),
  tab('N-MHS', 77, ['83e5036a'], ['N-MHS']),
  { ...tab('N-HOU', 72, ['3e5ce5fd'], ['N-HOU']), hits: [{ _id: '3e5ce5fd' }] },
];
const apiLabels = new Map([
  ['N-MHS', 'Mental health'],
  ['N-HOU', 'Housing'],
]);
const apiPicked = ['N-MHS-01', 'N-HOU-01'];

test('needTabsFromApi: tabs come from the API with its counts and covers_all (copy of the real tabs=need answer)', () => {
  assert.deepEqual(needTabsFromApi(apiTabs as never, apiPicked, apiLabels), [
    { key: 'all_results', label: 'All results', count: 100 },
    {
      key: 'all_needs',
      label: 'All needs',
      count: 57,
      default: true,
    },
    {
      key: 'N-MHS',
      label: 'Mental health',
      count: 77,
    },
    { key: 'N-HOU', label: 'Housing', count: 72 },
  ]);
});

test('needTabsFromApi: every tab counts its cards, so folded locations never count on All results (copy of the real answer: 100 services, 136 hits)', () => {
  assert.equal(
    needTabsFromApi(apiTabs as never, apiPicked, apiLabels)[0].count,
    100,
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
    ['all_results', 'all_needs'],
  );
});

test('apiTabHitsOf: All has no own hits; a tab gives its hits; an unknown key gives none', () => {
  assert.equal(apiTabHitsOf(apiTabs as never, 'all_results'), null);
  assert.equal(apiTabHitsOf(apiTabs as never, 'N-HOU')?.length, 1);
  assert.equal(apiTabHitsOf(apiTabs as never, 'N-XXX'), null);
  assert.equal(apiTabHitsOf(undefined, 'N-HOU'), null);
});

test('resolveNeedTab: API tabs open on the given default, else All results', () => {
  const tabs = needTabsFromApi(apiTabs as never, apiPicked, apiLabels);
  assert.equal(resolveNeedTab(tabs, null), 'all_results');
  assert.equal(resolveNeedTab(tabs, null, 'all_needs'), 'all_needs');
  assert.equal(
    resolveNeedTab(
      tabs.filter((t) => t.key !== 'all_needs'),
      null,
    ),
    'all_results',
  );
});

test('v2CallString: tabs=need on every page with picked needs, unless the caller is a load-more page', () => {
  const call = (q: string, withTabs?: boolean) =>
    new URLSearchParams(v2CallString(new URLSearchParams(q), { withTabs }));
  assert.equal(call('query=a&needs=N-FOD-01').get('tabs'), 'need');
  assert.equal(call('query=a&needs=N-FOD-01&page=1').get('tabs'), 'need');
  assert.equal(call('query=a&needs=N-FOD-01&page=2').get('tabs'), 'need');
  assert.equal(call('query=a&needs=N-FOD-01&page=2', false).get('tabs'), null);
  assert.equal(call('query=a').get('tabs'), null);
});

test('needTabsFromApi: a null total shows no count, never the page length', () => {
  const tabs = needTabsFromApi(
    [
      { key: 'all_results', count: null, default: false },
      { key: 'N-HOU', count: null, default: false, hits: [{}, {}] },
    ] as never,
    apiPicked,
    apiLabels,
  );
  assert.deepEqual(
    tabs.map((t) => [t.key, t.count]),
    [
      ['all_results', null],
      ['N-HOU', null],
    ],
  );
});

test('paging inside an API tab: the call names the tab, asks no tabs, keeps the page', () => {
  const params = new URLSearchParams(
    'query=rent&needs=N-HOU-01&page=2&need_tab=N-HOU',
  );
  const call = new URLSearchParams(v2CallString(params, { tab: 'N-HOU' }));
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
  for (const key of ['all_results', 'all_needs', 'N-HOU', 'N-MHS']) {
    assert.equal(validV2Value('need_tab', key, null), key);
  }
  for (const key of ['n-hou', 'N-HOU-01', 'x', '']) {
    assert.equal(validV2Value('need_tab', key, null), null);
  }
});

const producerHit = (_id: string, matched_needs: string[]) => ({
  _id,
  matched_needs,
  _source: { name: _id, organization: { name: 'An Org' } },
});
const producerBody = {
  search: {
    hits: {
      total: { value: 2 },
      hits: [
        producerHit('both', ['N-FOD', 'N-HOU']),
        producerHit('main', []),
        producerHit('food', ['N-FOD', 'N-HOU']),
        producerHit('home', ['N-HOU']),
      ],
    },
  },
  need_tabs: [
    tab('all_results', 2, ['both', 'main'], []),
    tab('all_needs', 1, ['both'], ['N-FOD', 'N-HOU'], true),
    tab('N-FOD', 2, ['food', 'both'], ['N-FOD']),
    tab('N-HOU', 2, ['food', 'home'], ['N-HOU']),
  ],
};
const producerTabsOneFailed = {
  need_tabs: [
    tab('all_results', 1, ['main'], [], true),
    tab('N-FOD', 1, ['food'], ['N-FOD']),
    tab('N-HOU', 1, ['home'], ['N-HOU']),
  ],
  need_tabs_failed: true,
};
const producerLabels = new Map([
  ['N-FOD', 'Food'],
  ['N-HOU', 'Housing'],
]);
const producerPicked = ['N-FOD', 'N-HOU-02'];

test('resolveNeedTabHits: hits.hits with the cards of 3 tabs shows only the open tab cards (copy of the Norse-API spec "every card of every tab once")', () => {
  const read = resolveNeedTabHits(producerBody as never);
  assert.deepEqual(
    read.search.hits.hits.map((h) => h._id),
    ['both', 'main'],
  );
  assert.deepEqual(
    apiTabHitsOf(read.need_tabs, 'N-FOD')?.map((h) => h._id),
    ['food', 'both'],
  );
  assert.deepEqual(
    apiTabHitsOf(read.need_tabs, 'N-HOU')?.map((h) => h._id),
    ['food', 'home'],
  );
  assert.deepEqual(
    needTabsFromApi(read.need_tabs, producerPicked, producerLabels).map((t) => [
      t.key,
      t.count,
      Boolean(t.default),
    ]),
    [
      ['all_results', 2, false],
      ['all_needs', 1, true],
      ['N-FOD', 2, false],
      ['N-HOU', 2, false],
    ],
  );
});

test('resolveNeedTabHits: the first card of a service in a tab leads and the next ones fold under it', () => {
  const card = (_id: string, folded?: true) => ({
    _id,
    group_key: 'g',
    ...(folded && { folded }),
  });
  const read = resolveNeedTabHits({
    search: { hits: { hits: [card('a'), card('b', true)] } },
    need_tabs: [tab('N-FOD', 1, ['b', 'a'], ['N-FOD'])],
  } as never);
  assert.deepEqual(read.need_tabs?.[0].hits, [card('b'), card('a', true)]);
});

test('resolveNeedTabHits: a reply with no need_tabs is left as it is', () => {
  const body = { search: { hits: { hits: [] } } } as never;
  assert.equal(resolveNeedTabHits(body), body);
});

test('needTabsFromApi with a tab the API could not read keeps the read tabs (output of its "drops a failed tab" spec)', () => {
  assert.equal(producerTabsOneFailed.need_tabs_failed, true);
  assert.deepEqual(
    needTabsFromApi(
      producerTabsOneFailed.need_tabs as never,
      producerPicked,
      producerLabels,
    ).map((tab) => tab.key),
    ['all_results', 'N-FOD', 'N-HOU'],
  );
});

test('resolveNeedTab: one picked area opens on its tab only through the default rule', () => {
  const tabs = needTabsOf(
    [{ matched_needs: ['N-LEG-01'] }, { matched_needs: ['N-HOU-01'] }],
    ['N-LEG'],
    new Map([['N-LEG', 'Legal']]),
  );
  assert.deepEqual(
    tabs.map((t) => t.key),
    ['all_results', 'N-LEG'],
  );
  assert.equal(resolveNeedTab(tabs, null), 'all_results');
  assert.equal(resolveNeedTab(tabs, null, 'N-LEG'), 'N-LEG');
  assert.equal(resolveNeedTab(tabs, 'all_results'), 'all_results');
});

test('v2BodyOf: the server render and the browser fetch read the same body, so All results never holds the cards of other tabs', () => {
  const body = { ...producerBody, clarification: { questions: [] } };
  assert.deepEqual(
    v2BodyOf(body)?.search.hits.hits.map((h) => h._id),
    ['both', 'main'],
  );
  assert.equal(v2BodyOf({ search: {} }), null);
});

test('need_tabs_failed: the reader keeps the flag and the notice shows only then', async () => {
  const { renderToStaticMarkup } = await import('react-dom/server');
  const { createElement } = await import('react');
  const { readFileSync } = await import('node:fs');
  const { NeedTabsFailedNotice } =
    await import('../src/app/(app)/features/search/components/need-tabs-failed-notice');
  const body = resolveNeedTabHits({
    search: { hits: { hits: [] } },
    need_tabs_failed: true,
  } as unknown as Parameters<typeof resolveNeedTabHits>[0]);
  assert.equal(body.need_tabs_failed, true);
  const html = (failed: boolean) =>
    renderToStaticMarkup(createElement(NeedTabsFailedNotice, { failed }));
  assert.match(html(true), /role="status"[^>]*>Some tabs could not load</);
  assert.equal(html(false), '');
  for (const locale of ['en', 'es']) {
    const strings = JSON.parse(
      readFileSync(`public/locales/${locale}/page-search.json`, 'utf8'),
    );
    assert.ok(strings.need_tabs_failed, locale);
  }
  const src = (name: string) =>
    readFileSync(
      `src/app/(app)/features/search/components/${name}.tsx`,
      'utf8',
    );
  assert.match(src('results-toolbar-v2'), /<NeedTabsFailedNotice/);
});

test('the page groups cards itself only when the API sent no need_tabs', async () => {
  const { readFileSync } = await import('node:fs');
  const source = readFileSync(
    'src/app/(app)/features/search/v2/use-tabbed-results.ts',
    'utf8',
  );
  assert.match(
    source,
    /: v2On && \(highlighted \|\| !data\?\.need_tabs\)\s*\? needTabsOf\(/,
  );
});

test('defaultNeedTabOf: the API keeping All results open wins over a single answered area', () => {
  const tab = (key: string, isDefault: boolean) => ({
    key,
    count: 1,
    areas: [],
    ids: [],
    default: isDefault,
  });
  const hits = [{ matched_needs: ['N-FOD-01'] }];
  const open = [tab('all_results', true), tab('N-FOD', false)];
  const decided = [tab('all_results', false), tab('N-FOD', true)];
  assert.equal(defaultNeedTabOf(hits, ['N-FOD-01'], open), 'all_results');
  assert.equal(defaultNeedTabOf(hits, ['N-FOD-01'], decided), 'N-FOD');
});
