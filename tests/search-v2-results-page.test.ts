import assert from 'node:assert/strict';
import { test } from 'node:test';

import { QueryClient, QueryObserver } from '@tanstack/react-query';

import {
  lastPageWithinPinLimit,
  MAP_PINS_LIMIT,
} from '../src/app/(app)/features/search/utils/map-pins';
import { resultsBlockedWithoutPlace } from '../src/app/(app)/features/search/v2/guide-rules';
import {
  V2_QUERY_RETRIES,
  v2SearchQueryOptions,
} from '../src/app/(app)/features/search/v2/use-v2-search';
import { v2CallString } from '../src/app/(app)/features/search/v2/v2-seed';
import {
  cappedListTotal,
  seedOnServer,
  serverPlaceMissing,
  serverSearch,
  v2ServerCall,
} from '../src/app/(app)/features/search/v2/v2-server-plan';
import { resultsUrlFor } from '../src/app/(app)/features/search/v2/landing';
import type { V2Response } from '../src/app/(app)/features/search/v2/v2-contract';

const answer = {
  search: { hits: { total: { value: 1 }, hits: [{ _id: 'a' }] } },
  clarification: { rules_version: 'r', questions: [] },
  intent: { query: 'food', needs: [], urgency: {} },
} as unknown as V2Response;

function stubFetch(respond: () => Response | Promise<Response>) {
  const calls: string[] = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    calls.push(String(input));
    return respond();
  }) as typeof fetch;
  return {
    calls,
    restore: () => {
      globalThis.fetch = realFetch;
    },
  };
}

test('F3: a client navigation does not seed on the server; a document request does', () => {
  assert.equal(seedOnServer({ plan: 'v2', isClientNavigation: true }), false);
  assert.equal(seedOnServer({ plan: 'v2', isClientNavigation: false }), true);
  assert.equal(seedOnServer({ plan: 'v1', isClientNavigation: false }), false);
});

test('F3: guide to results is one v2 fetch: the results URL reuses the guide cache entry', async () => {
  const guideParams = new URLSearchParams('query=food&needs=N-FOD-01');
  const resultsUrl = resultsUrlFor(guideParams.toString(), 'classic');
  const resultsParams = new URL(resultsUrl, 'http://x').searchParams;
  const guideString = v2CallString(guideParams);
  const resultsString = v2CallString(resultsParams);
  assert.equal(resultsString, guideString);

  const stub = stubFetch(() => Response.json(answer));
  try {
    const client = new QueryClient();
    const options = (callString: string) =>
      v2SearchQueryOptions({
        tenantId: 'tenant-a',
        locale: 'en',
        callString,
        limit: 25,
        enabled: true,
      });
    await client.fetchQuery(options(guideString));
    await client.fetchQuery(options(resultsString));
    assert.equal(stub.calls.length, 1);
  } finally {
    stub.restore();
  }
});

test('F5 server: plan v2 and a failing v2 server call makes 0 v1 calls and no seed', async () => {
  let v1Calls = 0;
  let v2Calls = 0;
  const outcome = await serverSearch({
    plan: 'v2',
    isClientNavigation: false,
    placeMissing: false,
    runV2: async () => {
      v2Calls += 1;
      return null;
    },
    runV1: async () => {
      v1Calls += 1;
      return 'v1';
    },
  });
  assert.equal(v1Calls, 0);
  assert.equal(v2Calls, 1);
  assert.equal(outcome.engine, 'v2');
  assert.equal(outcome.v2, null);
  assert.equal(outcome.v1, null);
});

test('F5 server: plan v1 runs v1 once and never v2', async () => {
  let v2Calls = 0;
  const outcome = await serverSearch({
    plan: 'v1',
    isClientNavigation: false,
    placeMissing: false,
    runV2: async () => {
      v2Calls += 1;
      return null;
    },
    runV1: async () => 'v1',
  });
  assert.equal(v2Calls, 0);
  assert.equal(outcome.engine, 'v1');
  assert.equal(outcome.v1, 'v1');
});

test('F5 server: a failing v2 server call plus the browser query is at most 1 + 2 v2 calls', async () => {
  const stub = stubFetch(() => new Response('{}', { status: 500 }));
  try {
    const client = new QueryClient();
    const observer = new QueryObserver(client, {
      ...v2SearchQueryOptions({
        tenantId: 'tenant-a',
        locale: 'en',
        callString: 'query=food',
        limit: 25,
        enabled: true,
      }),
      retryDelay: 0,
    });
    const unsubscribe = observer.subscribe(() => undefined);
    await observer.refetch().catch(() => undefined);
    unsubscribe();
    assert.equal(V2_QUERY_RETRIES, 1);
    assert.equal(stub.calls.length, 2);
  } finally {
    stub.restore();
  }
});

test('F15a: a required place missing from the URL blocks the results and the server seed', async () => {
  const config = (requireUserLocation: boolean) => ({
    featureFlags: { enableV2Api: true, requireUserLocation },
  });
  assert.equal(serverPlaceMissing(config(true), { query: 'food' }), true);
  assert.equal(
    serverPlaceMissing(config(true), { query: 'food', location: 'Seattle' }),
    false,
  );
  assert.equal(
    serverPlaceMissing(config(true), { query: 'food', coords: '-122.3,47.6' }),
    false,
  );
  assert.equal(serverPlaceMissing(config(false), { query: 'food' }), false);

  let v2Calls = 0;
  const outcome = await serverSearch({
    plan: 'v2',
    isClientNavigation: false,
    placeMissing: true,
    runV2: async () => {
      v2Calls += 1;
      return answer;
    },
    runV1: async () => 'v1',
  });
  assert.equal(v2Calls, 0);
  assert.equal(outcome.v2, null);
  assert.equal(outcome.v1, null);
});

test('F15a: the results page makes 0 v2 calls until a place is set, then 1', async () => {
  const blocked = (
    over: Partial<Parameters<typeof resultsBlockedWithoutPlace>[0]>,
  ) =>
    resultsBlockedWithoutPlace({
      requireLocation: true,
      urlLocation: null,
      urlCoords: null,
      searchLocation: null,
      searchCoordinates: null,
      searchRegion: null,
      ...over,
    });
  assert.equal(blocked({}), true);
  assert.equal(blocked({ urlLocation: 'Seattle' }), false);
  assert.equal(blocked({ requireLocation: false }), false);

  const stub = stubFetch(() => Response.json(answer));
  try {
    const client = new QueryClient();
    const make = (enabled: boolean) =>
      v2SearchQueryOptions({
        tenantId: 'tenant-a',
        locale: 'en',
        callString: 'query=food',
        limit: 25,
        enabled,
      });
    const observer = new QueryObserver(client, make(!blocked({})));
    const unsubscribe = observer.subscribe(() => undefined);
    await new Promise((resolve) => setTimeout(resolve, 20));
    assert.equal(stub.calls.length, 0);
    observer.setOptions(make(!blocked({ urlLocation: 'Seattle' })));
    await new Promise((resolve) => setTimeout(resolve, 50));
    unsubscribe();
    assert.equal(stub.calls.length, 1);
  } finally {
    stub.restore();
  }
});

test('F15c: with showAllResultsOnMap the v2 total is capped at the pin limit and flagged', () => {
  assert.deepEqual(cappedListTotal(MAP_PINS_LIMIT + 5, true), {
    totalResults: MAP_PINS_LIMIT,
    isTotalCapped: true,
  });
  assert.deepEqual(cappedListTotal(MAP_PINS_LIMIT, true), {
    totalResults: MAP_PINS_LIMIT,
    isTotalCapped: false,
  });
  assert.deepEqual(cappedListTotal(MAP_PINS_LIMIT + 5, false), {
    totalResults: MAP_PINS_LIMIT + 5,
    isTotalCapped: false,
  });
});

test('F15c: with showAllResultsOnMap the v2 call asks for no page past the pin limit page', () => {
  const lastPage = lastPageWithinPinLimit(25);
  const raw = { query: 'food', page: String(lastPage + 50) };
  assert.match(
    v2ServerCall(raw, 25, { showAllResultsOnMap: true }).callString,
    new RegExp(`page=${lastPage}(&|$)`),
  );
  assert.match(
    v2ServerCall(raw, 25, { showAllResultsOnMap: false }).callString,
    new RegExp(`page=${lastPage + 50}(&|$)`),
  );
  assert.match(
    v2CallString(new URLSearchParams(raw), lastPage),
    new RegExp(`page=${lastPage}(&|$)`),
  );
  assert.match(
    v2ServerCall({ query: 'food', page: '3' }, 25, {
      showAllResultsOnMap: true,
    }).callString,
    /page=3(&|$)/,
  );
});
