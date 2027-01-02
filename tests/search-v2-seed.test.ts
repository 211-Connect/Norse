import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { V2Response } from '../src/app/(app)/features/search/v2/v2-contract';
import { buildV2Url } from '../src/app/(app)/features/search/v2/v2-request';
import {
  seedMatches,
  v2CallString,
} from '../src/app/(app)/features/search/v2/v2-seed';

const response = (hits: unknown[]) =>
  ({ search: { hits: { total: hits.length, hits } } }) as unknown as V2Response;

test('seedMatches needs the same tenant and call string', () => {
  const seed = { tenantId: 't', callString: 'query=a' };
  assert.equal(seedMatches(seed, 't', 'query=a'), true);
  assert.equal(seedMatches(seed, 't', 'query=b'), false);
  assert.equal(seedMatches(seed, 'u', 'query=a'), false);
  assert.equal(seedMatches(null, 't', 'query=a'), false);
});

test('v2CallString keeps only call keys, drops N-X, in a stable order', () => {
  const p = new URLSearchParams(
    'refine=1&page=2&query=food&needs=N-X,N-FOD-01&locale=en',
  );
  assert.equal(v2CallString(p), 'query=food&needs=N-FOD-01&page=2&tabs=need');
});

test('v2CallString and buildV2Url carry no asked=', () => {
  const p = new URLSearchParams('query=food&asked=start,spread');
  assert.equal(v2CallString(p), 'query=food');
  assert.equal(
    v2CallString(p),
    v2CallString(new URLSearchParams('query=food')),
  );
  const url = buildV2Url('http://api', p, 't1');
  assert.doesNotMatch(url, /asked/);
});

test('v2CallString puts facet filters in the key, so a filtered URL is not the unfiltered seed', () => {
  const plain = v2CallString(new URLSearchParams('query=food'));
  const filtered = v2CallString(
    new URLSearchParams('query=food&filters[lang]=es'),
  );
  assert.notEqual(plain, filtered);
  assert.match(filtered, /filters/);
});

test('v2CallString keeps clarify, so a clarify=never URL refetches the same answer', () => {
  const s = v2CallString(new URLSearchParams('query=rent&clarify=never'));
  assert.match(s, /clarify=never/);
  assert.notEqual(s, v2CallString(new URLSearchParams('query=rent')));
});

test('seededResult: a server render with a seed is idle and successful, whatever the stale entry says', async () => {
  const { seededResult } =
    await import('../src/app/(app)/features/search/v2/v2-seed-result');
  const data = response([]);
  const stale = {
    data: undefined,
    isFetching: true,
    isPending: true,
    isLoading: true,
    isPlaceholderData: true,
    isError: true,
    isSuccess: false,
    failureCount: 2,
    status: 'pending',
    fetchStatus: 'fetching',
    other: 'kept',
  };
  const seed = { data };
  const out = seededResult(stale, seed, true);
  assert.equal(out.data, data);
  assert.equal(out.isFetching, false);
  assert.equal(out.isPending, false);
  assert.equal(out.isLoading, false);
  assert.equal(out.isPlaceholderData, false);
  assert.equal(out.isError, false);
  assert.equal(out.isSuccess, true);
  assert.equal(out.failureCount, 0);
  assert.equal(out.status, 'success');
  assert.equal(out.fetchStatus, 'idle');
  assert.equal(out.other, 'kept');
  assert.equal(seededResult(stale, seed, false), stale);
  assert.equal(seededResult(stale, null, true), stale);
});
