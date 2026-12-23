import assert from 'node:assert/strict';
import { test } from 'node:test';

import { nextV2Params } from '../src/app/(app)/features/search/v2/v2-contract';
import {
  buildPinsUrl,
  v2PinsPageQuery,
} from '../src/app/(app)/features/search/v2/v2-pins';
import { buildV2Url } from '../src/app/(app)/features/search/v2/v2-request';
import { v2CallString } from '../src/app/(app)/features/search/v2/v2-seed';
import {
  isEndOfBest,
  listCountCall,
  listChanges,
  menuValue,
  offeredList,
  pickedList,
} from '../src/app/(app)/features/search/v2/result-lists';

const params = (text: string) => new URLSearchParams(text);
const api = (text: string) =>
  new URL(buildV2Url('http://api', params(text), 't1')).searchParams;

test('list=all goes from the address bar to the search and the pins', () => {
  assert.equal(api('query=food&list=all').get('list'), 'all');
  assert.match(v2CallString(params('query=food&list=all')), /list=all/);
  assert.equal(
    new URL(
      buildPinsUrl('http://api', params('query=food&list=all'), 't1'),
    ).searchParams.get('list'),
    'all',
  );
  assert.match(
    v2PinsPageQuery(params('query=food&list=all'), {
      query: 'food',
      tenantId: 't1',
      locale: 'en',
    }) ?? '',
    /list=all/,
  );
});

test('Best is the default: no other list value is sent', () => {
  assert.equal(api('query=food').get('list'), null);
  assert.equal(api('query=food&list=best').get('list'), null);
  assert.equal(api('query=food&list=junk').get('list'), null);
});

test('a new text goes back to Best', () => {
  const next = nextV2Params(params('query=food&list=all'), { query: 'rent' });
  assert.equal(next.get('list'), null);
  const same = nextV2Params(params('query=food&list=all'), { sort: 'name' });
  assert.equal(same.get('list'), 'all');
});

test('picking a list entry sets the list, leaves the need tab and page one', () => {
  const at = params('query=food&need_tab=N-FOD&page=3');
  const all = nextV2Params(at, listChanges('all'));
  assert.equal(all.get('list'), 'all');
  assert.equal(all.get('need_tab'), 'all_results');
  assert.equal(all.get('page'), null);
  assert.equal(nextV2Params(all, listChanges('best')).get('list'), null);
});

test('the count of the other list is the same search with that list, on page one', () => {
  const call = params(
    listCountCall(
      params('query=food&needs=N-FOD-PAN&page=3&need_tab=N-FOD&list=all'),
      'best',
    ),
  );
  assert.equal(call.get('query'), 'food');
  assert.equal(call.get('needs'), 'N-FOD-PAN');
  for (const key of ['list', 'page', 'need_tab', 'tabs', 'include_pins']) {
    assert.equal(call.get(key), null, key);
  }
  assert.equal(
    params(listCountCall(params('query=food'), 'all')).get('list'),
    'all',
  );
});

test('Best and All are offered only when the answer has a list and no crisis', () => {
  assert.equal(offeredList({ list: 'best' }, 'none'), 'best');
  assert.equal(offeredList({ list: 'all' }, 'medium'), 'all');
  assert.equal(offeredList({ list: 'best' }, 'high'), null);
  assert.equal(offeredList({}, 'none'), null);
  assert.equal(offeredList(undefined, 'none'), null);
});

test('the menu shows the open list, or the open need entry', () => {
  assert.equal(menuValue('best', 'all_results'), 'list:best');
  assert.equal(menuValue('all', 'all_results'), 'list:all');
  assert.equal(menuValue('all', 'N-FOD'), 'N-FOD');
  assert.equal(menuValue(null, 'all_results'), 'all_results');
  assert.equal(pickedList('list:all'), 'all');
  assert.equal(pickedList('list:best'), 'best');
  assert.equal(pickedList('N-FOD'), null);
});

test('End of Best shows only after the last card of Best', () => {
  const end = {
    open: 'best',
    tab: 'all_results',
    hasMore: false,
    stale: false,
  } as const;
  assert.equal(isEndOfBest(end), true);
  assert.equal(isEndOfBest({ ...end, open: 'all' }), false);
  assert.equal(isEndOfBest({ ...end, open: null }), false);
  assert.equal(isEndOfBest({ ...end, tab: 'N-FOD' }), false);
  assert.equal(isEndOfBest({ ...end, hasMore: true }), false);
  assert.equal(isEndOfBest({ ...end, stale: true }), false);
});
