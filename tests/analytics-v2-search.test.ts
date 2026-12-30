import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const { resultNavMap, loadPagesThrough } =
  await import('../src/app/(app)/features/search/v2/loaded-pages');
const { withSearchId } =
  await import('../src/app/(app)/features/search/v2/v2-contract');
const { resultNavOf } =
  await import('../src/app/(app)/features/search/hooks/useNavFrom');
const { fetchV2, v2SearchQueryOptions } =
  await import('../src/app/(app)/features/search/v2/use-v2-search');
const {
  answerRefinementType,
  carryShowing,
  enterShowing,
  isShown,
  markNextSearch,
  nextNavFor,
  resetShowing,
} = await import('../src/app/(app)/features/search/v2/v2-showing');
const { hashKey, QueryClient, QueryObserver } =
  await import('@tanstack/react-query');

const A = '01990000-0000-7000-8000-00000000000a';
const B = '01990000-0000-7000-8000-00000000000b';

test('resultNavMap: each search ranks its own results from 1; an earlier search keeps a repeat', () => {
  const map = resultNavMap([
    { searchId: A, ids: ['r1', 'r2'] },
    { searchId: B, ids: ['r2', 'r3'] },
    { searchId: undefined, ids: ['r4'] },
  ]);
  assert.deepEqual(map.get('r1'), { searchId: A, rank: 1 });
  assert.deepEqual(map.get('r2'), { searchId: A, rank: 2 });
  assert.deepEqual(map.get('r3'), { searchId: B, rank: 2 });
  assert.deepEqual(
    map.get('r4'),
    { searchId: B, rank: 3 },
    'a page loaded for a map pin goes on from the search above it',
  );
  assert.equal(resultNavMap([{ ids: ['r1'] }]).size, 0);
});

test('resultNavOf: the map wins; without it, searchId and the place in the list', () => {
  const resultNav = new Map([['r3', { searchId: B, rank: 2 }]]);
  assert.deepEqual(resultNavOf('r3', { searchId: A, resultNav }), {
    searchId: B,
    rank: 2,
  });
  assert.equal(resultNavOf('r1', { searchId: A, resultNav }), undefined);
  assert.deepEqual(
    resultNavOf('r2', { searchId: A, results: [{ _id: 'r1' }, { _id: 'r2' }] }),
    { searchId: A, rank: 2 },
  );
  assert.equal(resultNavOf('r2', { results: [{ _id: 'r2' }] }), undefined);
});

test('withSearchId: adds a valid x-search-id, lower-cased; ignores anything else', () => {
  const body = { rules_version: '1' } as never;
  assert.equal(
    (withSearchId(body, A.toUpperCase()) as { searchId?: string }).searchId,
    A,
  );
  assert.equal(withSearchId(body, 'nope'), body);
  assert.equal(withSearchId(body, null), body);
});

test('loadPagesThrough: each page gets the pages before it (its parent is the last)', async () => {
  const seen: [number, (string | undefined)[]][] = [];
  const { pages } = await loadPagesThrough<{
    results: { _id: string }[];
    searchId: string;
  }>({
    loaded: [],
    first: [],
    target: 3,
    nextPage: (extra) => (extra < 2 ? extra + 2 : null),
    fetchPage: async (page, earlier) => {
      seen.push([page, earlier.map((entry) => entry.searchId)]);
      return { results: [{ _id: `p${page}` }], searchId: `s${page}` };
    },
  });
  assert.equal(pages.length, 2);
  assert.deepEqual(seen, [
    [2, []],
    [3, ['s2']],
  ]);
});

test('showing: on screen while any component shows it; another search replaces it', () => {
  resetShowing();
  const leaveBridge = enterShowing('a');
  const leaveFilters = enterShowing('a');
  leaveFilters();
  assert.ok(isShown('a'));
  const leaveB = enterShowing('b');
  leaveBridge();
  assert.ok(!isShown('a'));
  assert.ok(isShown('b'), 'the cleanup of an earlier search leaves it alone');
  leaveB();
  assert.ok(!isShown('b'));
});

test('carryShowing: the same search stays on screen through a change of page', () => {
  resetShowing();
  const leaveGuide = enterShowing('a');
  carryShowing('a');
  leaveGuide();
  assert.ok(isShown('a'));
  const leaveResults = enterShowing('a');
  leaveResults();
  assert.ok(!isShown('a'), 'only until the next page shows it');
  carryShowing('a');
  assert.ok(!isShown('a'), 'nothing on screen to carry');
});

test('nextNavFor: the search on screen is the parent of the next one, and of no other', () => {
  resetShowing();
  const nav = { searchId: A, refinementType: 'answered_questions' as const };
  const leaveA = enterShowing('a');
  markNextSearch('b', undefined);
  assert.equal(nextNavFor('b'), undefined, 'no searchId known, no parent');

  markNextSearch('b', nav);
  assert.deepEqual(nextNavFor('b'), nav);
  assert.equal(nextNavFor('c'), undefined);

  leaveA();
  const leaveB = enterShowing('b');
  assert.deepEqual(nextNavFor('b'), nav, 'kept for a retry');
  leaveB();
  assert.equal(nextNavFor('b'), undefined, 'the same search made anew later');

  enterShowing('a');
  markNextSearch('b', nav);
  enterShowing('c');
  assert.equal(nextNavFor('b'), undefined, 'the visitor went elsewhere');
});

const body = {
  search: { hits: { total: 0, hits: [] } },
  intent: { query: 'food', needs: [], urgency: {} },
  clarification: { rules_version: '1', questions: [] },
  model_version: null,
  rules_version: '1',
};

/** Runs `run` with a stubbed `/api/v2-search`; `calls` lists each call's visitor marker. */
async function withRoute(
  run: (calls: { visitor: boolean; signal?: AbortSignal }[]) => Promise<void>,
  answer: (call: number, visitor: boolean) => Promise<Response> | Response = (
    _call,
    visitor,
  ) => Response.json(body, visitor ? { headers: { 'x-search-id': A } } : {}),
) {
  resetShowing();
  const calls: { visitor: boolean; signal?: AbortSignal }[] = [];
  const original = globalThis.fetch;
  globalThis.fetch = (async (_url: string, init?: RequestInit) => {
    const headers = init?.headers as Record<string, string> | undefined;
    const visitor = headers?.['x-norse-search'] === 'visitor';
    calls.push({ visitor, signal: init?.signal ?? undefined });
    return answer(calls.length, visitor);
  }) as typeof fetch;
  try {
    await run(calls);
  } finally {
    globalThis.fetch = original;
  }
}

const search = (visitor: boolean) => ({
  ...v2SearchQueryOptions({
    tenantId: 't',
    locale: 'en',
    callString: 'query=food',
    limit: 25,
    enabled: true,
    visitor,
  }),
  retryDelay: 0,
});
const showingKey = hashKey(['v2-search', 't', 'en', 'query=food']);
const settle = () => new Promise((resolve) => setTimeout(resolve, 20));

test('v2 query: the search on screen is not called again when stale, and keeps its searchId', async () => {
  await withRoute(async (calls) => {
    const client = new QueryClient();
    const stop = new QueryObserver(client, search(true)).subscribe(() => {});
    await settle();
    const leave = enterShowing(showingKey);
    const old = Date.now() - 120_000;
    const { queryKey } = search(true);
    client.setQueryData(queryKey, (data) => data, { updatedAt: old });

    const stopFilters = new QueryObserver(client, search(true)).subscribe(
      () => {},
    );
    await settle();
    assert.equal(calls.length, 1);
    assert.equal(
      client.getQueryData<{ searchId: string }>(queryKey)?.searchId,
      A,
    );
    stopFilters();
    stop();
    leave();

    new QueryObserver(client, search(true)).subscribe(() => {});
    await settle();
    assert.equal(calls.length, 2, 'left and opened again after a minute');
    assert.ok(calls[1].visitor);
    client.clear();
  });
});

test('v2 query: a background answer is fetched again as the visitor search', async () => {
  await withRoute(async (calls) => {
    const client = new QueryClient();
    await client.fetchQuery(search(false));
    await client.fetchQuery(search(false));
    const seen = await client.fetchQuery(search(true));
    assert.deepEqual(
      calls.map((call) => call.visitor),
      [false, true],
    );
    assert.equal(seen.searchId, A);
    assert.equal(seen.background, undefined);
    client.clear();
  });
});

test('v2 query: an incomplete answer on screen is not called again by itself; one fetched for nobody is', async () => {
  await withRoute(
    async (calls) => {
      const client = new QueryClient();
      await client.fetchQuery(search(false));
      const stop = new QueryObserver(client, search(true)).subscribe(() => {});
      await settle();
      assert.deepEqual(
        calls.map((call) => call.visitor),
        [false, true],
      );

      const leave = enterShowing(showingKey);
      client.setQueryData(search(true).queryKey, (data) => data, {
        updatedAt: Date.now() - 120_000,
      });
      const stopFilters = new QueryObserver(client, search(true)).subscribe(
        () => {},
      );
      await settle();
      assert.equal(calls.length, 2);
      stopFilters();
      stop();
      leave();
      client.clear();
    },
    (_call, visitor) =>
      Response.json(
        { ...body, notices: [{ code: 'partial_results', text: '' }] },
        visitor ? { headers: { 'x-search-id': A } } : {},
      ),
  );
});

test('v2 query: a visitor call outlives an unmount, so a remount joins it', async () => {
  await withRoute(
    async (calls) => {
      const client = new QueryClient();
      new QueryObserver(client, search(true)).subscribe(() => {})();
      const observer = new QueryObserver(client, search(true));
      observer.subscribe(() => {});
      await settle();
      assert.equal(calls.length, 1);
      assert.equal(calls[0].signal, undefined);
      assert.equal(observer.getCurrentResult().data?.searchId, A);
      client.clear();
    },
    async () => {
      await new Promise((resolve) => setTimeout(resolve, 5));
      return Response.json(body, { headers: { 'x-search-id': A } });
    },
  );
});

test('v2 query: the retry of a failed visitor call is the visitor call too', async () => {
  await withRoute(
    async (calls) => {
      const client = new QueryClient();
      const observer = new QueryObserver(client, search(true));
      observer.subscribe(() => {});
      await settle();
      assert.deepEqual(
        calls.map((call) => call.visitor),
        [true, true],
      );
      assert.equal(observer.getCurrentResult().data?.searchId, A);
      client.clear();
    },
    (call) =>
      call === 1
        ? new Response(null, { status: 503 })
        : Response.json(body, { headers: { 'x-search-id': A } }),
  );
});

test('fetchV2: the visitor marker and nav headers only for a visitor call', async () => {
  const sent: (Record<string, string> | undefined)[] = [];
  const original = globalThis.fetch;
  globalThis.fetch = (async (_url: string, init?: RequestInit) => {
    sent.push(init?.headers as Record<string, string> | undefined);
    return Response.json(
      {
        search: { hits: { total: 0, hits: [] } },
        intent: { query: 'food', needs: [], urgency: {} },
        clarification: { rules_version: '1', questions: [] },
        model_version: null,
        rules_version: '1',
      },
      { headers: { 'x-search-id': A } },
    );
  }) as typeof fetch;
  try {
    const nav = { searchId: B, refinementType: 'refine' as const };
    const seen = await fetchV2('t', 'query=food', 25, 'en', undefined, {
      visitor: true,
      nav,
    });
    await fetchV2('t', 'query=food', 25, 'en', undefined, { nav });
    assert.equal(seen.searchId, A);
    assert.deepEqual(sent[0], {
      'x-norse-search': 'visitor',
      'x-parent-request-id': B,
      'x-refinement-type': 'refine',
    });
    assert.equal(sent[1], undefined);
  } finally {
    globalThis.fetch = original;
  }
});

test('serverRecordsSearch: not when the browser may search with other parameters', async () => {
  const { browserMayChangeSearch, serverRecordsSearch } =
    await import('../src/app/(app)/features/search/v2/v2-server-plan');
  assert.ok(serverRecordsSearch({ query: 'food' }));
  assert.ok(serverRecordsSearch({ query: 'food', urgency: 'U-0' }));
  assert.ok(!serverRecordsSearch({ query: 'food', urgency: 'U-1' }));
  const point = { query: 'food', location: 'Seattle', coords: '-122.3,47.6' };
  assert.ok(serverRecordsSearch(point));
  const settles = (params: Record<string, string>) =>
    !browserMayChangeSearch(new URLSearchParams(params));
  assert.ok(!settles(point), 'the distance atom may still change');
  assert.ok(settles({ ...point, distance: '10' }));
  assert.ok(settles({ ...point, region: 'place:5363000' }));
  assert.ok(!settles({ query: 'food', urgency: 'U-1' }));
});

test('v2ServerCall: a point without a distance gets the default radius, as in the browser', async () => {
  const { v2ServerCall } =
    await import('../src/app/(app)/features/search/v2/v2-server-plan');
  const point = { query: 'food', location: 'Seattle', coords: '-122.3,47.6' };
  const distance = (raw: Record<string, string>, radius?: unknown) =>
    new URLSearchParams(v2ServerCall(raw, 25, radius).callString).get(
      'distance',
    );
  assert.equal(distance(point, 25), '25');
  assert.equal(distance(point, null), null);
  assert.equal(distance({ ...point, distance: '10' }, 25), '10');
  assert.equal(distance({ ...point, region: 'place:5363000' }, 25), null);
});

test('seedSeenAt: the age of a seed counts from when the browser first saw it', async () => {
  const { seedSeenAt } =
    await import('../src/app/(app)/features/search/v2/v2-seed');
  const seed = { tenantId: 't', callString: 'query=food', data: body };
  assert.equal(seedSeenAt(seed as never, 1000), 1000);
  assert.equal(seedSeenAt(seed as never, 90_000), 1000);
});

test('lastSearchId: "load more" after a map pin follows the last recorded search', async () => {
  const { lastSearchId } =
    await import('../src/app/(app)/features/search/v2/loaded-pages');
  assert.equal(lastSearchId(A, []), A);
  assert.equal(lastSearchId(A, [{ searchId: B }, {}]), B);
  assert.equal(lastSearchId(A, [{}, {}]), A);
});

test('fetchV2Server: only a visitor search carries the context, and has a searchId', async () => {
  const { fetchV2Server } =
    await import('../src/app/(app)/features/search/v2/v2-server');
  const sent: Headers[] = [];
  const deps = {
    apiUrl: 'http://api',
    fetch: (async (_url: string, init?: RequestInit) => {
      sent.push(new Headers(init?.headers));
      return Response.json(body, { headers: { 'x-search-id': A } });
    }) as typeof fetch,
    getApiKey: async () => 'key',
    contextHeaders: async () => ({ 'x-surface': 'website' }),
    coordsHeaders: async () => ({ 'x-user-coords': '-122.3,47.6' }),
  };
  const run = (visitor: boolean) =>
    fetchV2Server(
      new URLSearchParams('query=food'),
      't',
      'en',
      null,
      { searchId: B, refinementType: 'refine' } as never,
      visitor,
      deps as never,
    );

  const seen = await run(true);
  assert.equal(seen?.searchId, A);
  assert.equal(seen?.background, undefined);
  assert.equal(sent[0].get('x-surface'), 'website');
  assert.equal(sent[0].get('x-user-coords'), '-122.3,47.6');
  assert.equal(sent[0].get('x-parent-request-id'), B);
  assert.equal(sent[0].get('x-refinement-type'), 'refine');

  const unseen = await run(false);
  assert.equal(unseen?.searchId, undefined);
  assert.equal(unseen?.background, true);
  for (const name of ['x-surface', 'x-user-coords', 'x-parent-request-id']) {
    assert.equal(sent[1].get(name), null, name);
  }
});

test('v2CallString: a radius without a place is not part of the search', async () => {
  const { v2CallString } =
    await import('../src/app/(app)/features/search/v2/v2-seed');
  const call = (search: string) => v2CallString(new URLSearchParams(search));
  assert.equal(call('query=food&distance=25'), call('query=food'));
  assert.match(
    call('query=food&coords=-122.3,47.6&distance=25'),
    /distance=25/,
  );
  assert.match(
    call('query=food&region=place:5363000&distance=25'),
    /distance=25/,
  );
});

test('answerRefinementType: only an answered question is answered_questions', () => {
  assert.equal(answerRefinementType(['need'], true), 'answered_questions');
  assert.equal(answerRefinementType(['need'], false), 'answered_questions');
  assert.equal(answerRefinementType(undefined, true), 'answered_questions');
  assert.equal(answerRefinementType(['need', 'location'], false), 'refine');
  assert.equal(answerRefinementType(null, true), 'refine');
  assert.equal(answerRefinementType(undefined, false), 'refine');
});

test('a click on a card of a loaded page names that page (phone, website, ... events)', () => {
  const renderer = readFileSync(
    new URL(
      '../src/app/(app)/features/search/components/card-layout-renderer.tsx',
      import.meta.url,
    ),
    'utf8',
  );
  assert.match(
    renderer,
    /resultNavOf\(resultKey, \{ searchId, results, resultNav \}\)/,
  );
});
