import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  backParams,
  clearAnswersParams,
  keptTabChange,
  needTabsOf,
  wantsNeedTabs,
  withNeedTabs,
  type V2Response,
} from '../src/app/(app)/features/search/v2/v2-contract';
import { v2CallString } from '../src/app/(app)/features/search/v2/v2-seed';

const reply = (needs: V2Response['intent']['needs'], hits = [{ _id: 'a' }]) =>
  ({
    search: { hits: { hits } },
    intent: { query: 'food and rent', needs, urgency: {} },
  }) as unknown as V2Response;

const used = (...codes: string[]) =>
  codes.map((value) => ({
    value,
    state: 'use' as const,
    source: 'inferred' as const,
  }));

test('the first page asks for no tabs, even with picks', () => {
  const params = new URLSearchParams('query=food&needs=N-FOD-01');
  assert.equal(new URLSearchParams(v2CallString(params)).get('tabs'), null);
  assert.equal(
    new URLSearchParams(
      v2CallString(params, undefined, { withTabs: true }),
    ).get('tabs'),
    'need',
  );
});

test('tabs are asked for when used needs span 2 areas, guessed or picked', () => {
  assert.equal(wantsNeedTabs(reply(used('N-FOD', 'N-HOU', 'N-HOU-02'))), true);
  assert.equal(wantsNeedTabs(reply(used('N-HOU', 'N-HOU-02'))), false);
  assert.equal(wantsNeedTabs(reply(used('N-FOD', 'N-X'))), false);
  assert.equal(
    wantsNeedTabs(
      reply([
        ...used('N-FOD'),
        { value: 'N-HOU', state: 'ask', source: 'inferred' },
      ]),
    ),
    false,
  );
  assert.equal(wantsNeedTabs(reply(used('N-FOD', 'N-HOU'), [])), false);
  assert.equal(wantsNeedTabs(undefined), false);
});

test('the tab reply adds tabs and leaves the first page cards alone', () => {
  const first = reply(used('N-FOD', 'N-HOU'), [{ _id: 'a' }]);
  const tabs = {
    ...reply(used('N-FOD', 'N-HOU'), [{ _id: 'b' }]),
    need_tabs: [
      { key: 'all_results', count: 1, areas: [], ids: ['b'], default: true },
    ],
  } as unknown as V2Response;
  const merged = withNeedTabs(first, tabs);
  assert.equal(merged.search, first.search);
  assert.equal(merged.need_tabs, tabs.need_tabs);
  assert.equal(withNeedTabs(first, undefined), first);
});

test('one area shows no tabs', () => {
  assert.deepEqual(
    needTabsOf(
      [{ matched_needs: ['N-FOD-01'] }],
      ['N-FOD-01'],
      new Map([['N-FOD', 'Food']]),
    ),
    [],
  );
});

const shown = {
  tabs: [
    { key: 'all_results' },
    { key: 'all_needs' },
    { key: 'N-FOD' },
    { key: 'N-HOU' },
  ],
  active: 'N-HOU',
};

test('an answer in the same areas writes the shown tab to need_tab', () => {
  assert.deepEqual(keptTabChange(shown, { needs: ['N-FOD-01'] }), {
    need_tab: 'N-HOU',
  });
  assert.deepEqual(keptTabChange(shown, { not_needed: ['N-FOD-01'] }), {
    need_tab: 'N-HOU',
  });
});

test('an answer that adds or removes an area drops need_tab', () => {
  assert.deepEqual(keptTabChange(shown, { needs: ['N-MHS-01'] }), {
    need_tab: null,
  });
  assert.deepEqual(keptTabChange(shown, { not_needed: ['N-FOD'] }), {
    need_tab: null,
  });
});

test('an answer with no area tabs on screen leaves need_tab alone', () => {
  assert.deepEqual(
    keptTabChange({ tabs: [], active: 'all_results' }, { needs: ['N-FOD'] }),
    {},
  );
});

const entry = (params: string) => ({ query: 'food', params });

test('back restores the answers before the last one and keeps filters and location', () => {
  const current = new URLSearchParams(
    'query=food&needs=N-FOD-01&asked=a,b&coords=1,2&sort=distance&page=2',
  );
  const back = backParams(
    [entry('query=food'), entry('query=food&asked=a')],
    'food',
    current,
  );
  assert.deepEqual(Object.fromEntries(back?.params ?? []), {
    query: 'food',
    asked: 'a',
    coords: '1,2',
    sort: 'distance',
  });
  assert.deepEqual(back?.rest, [entry('query=food')]);
});

test('back never reopens an answered crisis question', () => {
  assert.equal(
    backParams(
      [entry('query=food')],
      'food',
      new URLSearchParams('query=food&crisis=no'),
    ),
    null,
  );
  assert.equal(backParams([], 'food', new URLSearchParams()), null);
});

test('clearAnswersParams drops every answer key and need_tab and keeps the rest', () => {
  const current = new URLSearchParams(
    'query=food&urgency=U-1&crisis=no&needs=N-FOD&not_needed=N-HOU&unanswered=a&passed_needs=b&asked=c&need_tab=N-FOD&page=2&coords=1,2&distance=10&filter=x',
  );
  assert.equal(
    clearAnswersParams(current).toString(),
    'query=food&coords=1%2C2&distance=10&filter=x',
  );
});
