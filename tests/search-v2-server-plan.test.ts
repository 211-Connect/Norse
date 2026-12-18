import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  rawToSearchParams,
  serverSearchPlan,
  v2ServerCall,
} from '../src/app/(app)/features/search/v2/v2-server-plan';
import { v2CallString } from '../src/app/(app)/features/search/v2/v2-seed';
import { lastPageWithinPinLimit } from '../src/app/(app)/features/search/utils/map-pins';

const on = { featureFlags: { enableV2Api: true } };
const off = { featureFlags: { enableV2Api: false } };

test('serverSearchPlan: v2 off is v1, also with a query', () => {
  assert.equal(serverSearchPlan(off, { query: 'food' }), 'v1');
});

test('serverSearchPlan: v2 on with a query is v2; query_label counts like the client hook', () => {
  assert.equal(serverSearchPlan(on, { query: 'food' }), 'v2');
  assert.equal(serverSearchPlan(on, { query_label: 'food' }), 'v2');
});

test('serverSearchPlan: v2 on with no or a blank query is v1', () => {
  assert.equal(serverSearchPlan(on, {}), 'v1');
  assert.equal(serverSearchPlan(on, { query: '  ' }), 'v1');
  assert.equal(serverSearchPlan(on, { location: 'Chicago' }), 'v1');
});

test('server and client build the same callString for a sample URL', () => {
  const url =
    '/en/search?query=food&needs=N-FOD-01,N-NX&urgency=U-1&location=Chicago&coords=1,2&page=2&asked=a&filters[a]=2&filters[a]=1&age=5&a=1';
  const client = v2CallString(new URL(url, 'https://x').searchParams);
  const raw: Record<string, string | string[]> = {};
  for (const [k, v] of new URL(url, 'https://x').searchParams) {
    const prev = raw[k];
    raw[k] = prev === undefined ? v : [...[prev].flat(), v];
  }
  assert.equal(v2ServerCall(raw).callString, client);
  assert.equal(v2CallString(rawToSearchParams(raw)), client);
  assert.equal(
    v2ServerCall(raw, 25).callString,
    v2CallString(
      new URL(url, 'https://x').searchParams,
      lastPageWithinPinLimit(25),
      { includePins: true },
    ),
  );
});

test('v2ServerCall: the incoming params carry the call, and the limit', () => {
  const { incoming } = v2ServerCall({ query: 'food', page: '2' }, 25);
  assert.equal(incoming.get('query'), 'food');
  assert.equal(incoming.get('page'), '2');
  assert.equal(incoming.get('limit'), '25');
});
