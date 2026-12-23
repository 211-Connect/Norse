import assert from 'node:assert/strict';
import { test } from 'node:test';

import { QueryClient } from '@tanstack/react-query';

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
  keptAnswerKey,
  listCallString,
  listChanges,
  menuValue,
  offeredList,
  openList,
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
      active: true,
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

test('the other list is the same search with that list, on page one', () => {
  const call = params(
    listCallString(
      params(
        'query=food&needs=N-FOD-PAN&page=3&need_tab=N-FOD&relevance_cutoff=loose',
      ),
      'best',
    ),
  );
  assert.equal(call.get('query'), 'food');
  assert.equal(call.get('needs'), 'N-FOD-PAN');
  assert.equal(call.get('tabs'), 'need');
  for (const key of ['relevance_cutoff', 'page', 'need_tab']) {
    assert.equal(call.get(key), null, key);
  }
  assert.equal(
    params(listCallString(params('query=food'), 'all')).get('relevance_cutoff'),
    'loose',
  );
});

const cached = (...calls: string[]) => {
  const client = new QueryClient();
  calls.forEach((call, at) =>
    client.setQueryData(['v2-search', 't1', 'en', call], {}, { updatedAt: at }),
  );
  return client;
};
const kept = (client: QueryClient, at: string, list: 'best' | 'all') =>
  keptAnswerKey(client, 't1', 'en', listCallString(params(at), list))?.[3];

test('a list that was not opened has no kept answer', () => {
  assert.equal(kept(cached('query=food'), 'query=food', 'all'), undefined);
});

test('a list opened on any page keeps its answer for the same search', () => {
  const client = cached(
    'query=food&page=3&include_pins=true',
    'query=food&relevance_cutoff=loose&include_pins=true',
  );
  assert.equal(
    kept(client, 'query=food&relevance_cutoff=loose', 'best'),
    'query=food&page=3&include_pins=true',
  );
  assert.equal(
    kept(client, 'query=food&page=2', 'all'),
    'query=food&relevance_cutoff=loose&include_pins=true',
  );
});

test('a new text, place, radius or filter drops the kept answer', () => {
  const client = cached('query=food&coords=1%2C2&distance=10');
  const at = 'query=food&coords=1%2C2&distance=10&relevance_cutoff=loose';
  assert.ok(kept(client, at, 'best'));
  for (const other of [
    at.replace('food', 'rent'),
    at.replace('1%2C2', '3%2C4'),
    at.replace('distance=10', 'distance=25'),
    `${at}&filters[cost]=free`,
  ]) {
    assert.equal(kept(client, other, 'best'), undefined, other);
  }
});

test('a need tab or an unanswered call is not the list itself', () => {
  const client = cached('query=food&need_tab=N-FOD');
  client
    .getQueryCache()
    .build(client, { queryKey: ['v2-search', 't1', 'en', 'query=food'] });
  assert.equal(kept(client, 'query=food', 'best'), undefined);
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

test('one organization has no Best and All entries, also while its answer loads', () => {
  const open = (at: string, placeBlocked = false) =>
    openList({
      data: { relevance_cutoff: 'on' },
      crisisView: 'none',
      params: params(at),
      placeBlocked,
    });
  assert.equal(open('query=salvation+army'), 'best');
  assert.equal(open('query=x&organization_name=%20'), 'best');
  assert.equal(
    open('query=salvation+army&organization_name=Salvation+Army'),
    null,
  );
  assert.equal(open('query=food', true), null);
});

test('a new text drops both the list and the organization', () => {
  const next = nextV2Params(
    params('query=x&relevance_cutoff=loose&organization_name=Acme'),
    { query: 'rent' },
  );
  assert.equal(next.toString(), 'query=rent');
});
