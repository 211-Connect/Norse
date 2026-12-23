import assert from 'node:assert/strict';
import test from 'node:test';

import { createStore } from 'jotai';

import {
  needTabsAtom,
  needTabsLoadingAtom,
  NO_NEED_TABS,
  openNeedTabsAtom,
  withOpenNeedTab,
} from '@/app/(app)/features/search/v2/need-tab-state';
import {
  facetsOfTab,
  type V2Response,
} from '@/app/(app)/features/search/v2/v2-contract';

const counts = (key: string) => [{ key }] as unknown as V2Response['facets'];
const answer = {
  facets: counts('whole'),
  need_tabs: [{ key: 'N-HOU', facets: counts('housing') }, { key: 'N-FOD' }],
} as unknown as V2Response;

test('the chips read the counts of the open need list', () => {
  assert.deepEqual(facetsOfTab(answer, 'N-HOU'), counts('housing'));
});

test('no open need list, or a list with no counts, reads the answer counts', () => {
  assert.deepEqual(facetsOfTab(answer, null), counts('whole'));
  assert.deepEqual(facetsOfTab(answer, 'N-FOD'), counts('whole'));
});

const open = {
  tabs: [{ key: 'N-HOU', label: 'Housing', count: 2 }],
  active: 'N-HOU',
};

test('a filter click names the open need list and keeps Best or All', () => {
  const next = new URLSearchParams(
    withOpenNeedTab('query=winter+housing&relevance_cutoff=loose', open),
  );
  assert.equal(next.get('need_tab'), 'N-HOU');
  assert.equal(next.get('relevance_cutoff'), 'loose');
  assert.equal(next.get('query'), 'winter housing');
});

test('without need lists the search is unchanged', () => {
  assert.equal(withOpenNeedTab('query=food', NO_NEED_TABS), 'query=food');
});

test('need lists of the answer before are not carried while the next one loads', () => {
  const next = 'need_tab=all_results&query=food';
  const store = createStore();
  store.set(needTabsAtom, open);
  assert.equal(store.get(openNeedTabsAtom), open);
  store.set(needTabsLoadingAtom, true);
  assert.equal(withOpenNeedTab(next, store.get(openNeedTabsAtom)), next);
});
