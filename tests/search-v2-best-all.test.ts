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
  answerOfList,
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

test('All goes from the address bar to the search and the pins', () => {
  const at = 'query=food&relevance_cutoff=loose';
  assert.equal(api(at).get('relevance_cutoff'), 'loose');
  assert.match(v2CallString(params(at)), /relevance_cutoff=loose/);
  assert.equal(
    new URL(buildPinsUrl('http://api', params(at), 't1')).searchParams.get(
      'relevance_cutoff',
    ),
    'loose',
  );
  assert.match(
    v2PinsPageQuery(params(at), {
      query: 'food',
      tenantId: 't1',
      locale: 'en',
    }) ?? '',
    /relevance_cutoff=loose/,
  );
});

test('Best is the default: nothing is sent, and junk is dropped', () => {
  assert.equal(api('query=food').get('relevance_cutoff'), null);
  assert.equal(
    api('query=food&relevance_cutoff=junk').get('relevance_cutoff'),
    null,
  );
});

test('a cut named in the address reaches the search as it reaches the pins', () => {
  for (const value of ['on', 'off']) {
    const at = `query=food&relevance_cutoff=${value}`;
    assert.equal(api(at).get('relevance_cutoff'), value);
    assert.equal(
      new URL(buildPinsUrl('http://api', params(at), 't1')).searchParams.get(
        'relevance_cutoff',
      ),
      value,
    );
  }
});

test('a new text goes back to Best', () => {
  const next = nextV2Params(params('query=food&relevance_cutoff=loose'), {
    query: 'rent',
  });
  assert.equal(next.get('relevance_cutoff'), null);
  const same = nextV2Params(params('query=food&relevance_cutoff=loose'), {
    sort: 'name',
  });
  assert.equal(same.get('relevance_cutoff'), 'loose');
});

test('picking a list entry sets the cut, leaves the need tab and page one', () => {
  const at = params('query=food&need_tab=N-FOD&page=3');
  const all = nextV2Params(at, listChanges('all'));
  assert.equal(all.get('relevance_cutoff'), 'loose');
  assert.equal(all.get('need_tab'), 'all_results');
  assert.equal(all.get('page'), null);
  assert.equal(
    nextV2Params(all, listChanges('best')).get('relevance_cutoff'),
    null,
  );
});

test('the count of the other list is the same search with that list, on page one', () => {
  const call = params(
    listCountCall(
      params(
        'query=food&needs=N-FOD-PAN&page=3&need_tab=N-FOD&relevance_cutoff=loose',
      ),
      'best',
    ),
  );
  assert.equal(call.get('query'), 'food');
  assert.equal(call.get('needs'), 'N-FOD-PAN');
  for (const key of [
    'relevance_cutoff',
    'page',
    'need_tab',
    'tabs',
    'include_pins',
  ]) {
    assert.equal(call.get(key), null, key);
  }
  assert.equal(
    params(listCountCall(params('query=food'), 'all')).get('relevance_cutoff'),
    'loose',
  );
});

test('Best and All are offered only when the answer names a cut and no crisis', () => {
  assert.equal(offeredList({ relevance_cutoff: 'on' }, 'none'), 'best');
  assert.equal(offeredList({ relevance_cutoff: 'loose' }, 'medium'), 'all');
  assert.equal(offeredList({ relevance_cutoff: 'on' }, 'high'), null);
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

test('a count comes only from an answer of the list that was asked', () => {
  const loose = { relevance_cutoff: 'loose' as const };
  assert.equal(answerOfList(loose, 'all', 'none'), loose);
  assert.equal(answerOfList(loose, 'best', 'none'), null);
  assert.equal(answerOfList({}, 'all', 'none'), null);
  assert.equal(answerOfList(undefined, 'all', 'none'), null);
});
