import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { QueryClient } from '@tanstack/react-query';

import { blocksResultsWithoutLocation } from '../src/app/(app)/features/search/v2/guide-rules';
import { trackV2Search } from '../src/app/(app)/features/search/v2/track-v2-search';
import {
  v2CallString,
  v2SearchQueryOptions,
} from '../src/app/(app)/features/search/v2/use-v2-search';
import { nextV2Params } from '../src/app/(app)/features/search/v2/v2-contract';

const SRC = new URL('../src/app/(app)/', import.meta.url);
const read = (path: string) => readFileSync(new URL(path, SRC), 'utf8');

const BODY = {
  search: { hits: { hits: [] } },
  clarification: { questions: [] },
};

async function withFetch<T>(run: (calls: string[]) => Promise<T>) {
  const calls: string[] = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    calls.push(String(input));
    return new Response(JSON.stringify(BODY), { status: 200 });
  }) as typeof fetch;
  try {
    return await run(calls);
  } finally {
    globalThis.fetch = realFetch;
  }
}

const optionsFor = (params: URLSearchParams) =>
  v2SearchQueryOptions({
    tenantId: 'tenant-a',
    locale: 'en',
    callString: v2CallString(params),
    limit: 25,
    enabled: true,
  });

test('F6: every /find path builds the same query options for one URL, and one load fetches once', async () => {
  const url = new URLSearchParams('query=food&refine=1&query_label=food');
  const hook = optionsFor(url);
  const prefetch = optionsFor(
    nextV2Params(new URLSearchParams('query=food&refine=1'), {
      query: 'food',
      query_label: null,
      asked: null,
      refine: '1',
    }),
  );
  assert.deepEqual(prefetch.queryKey, hook.queryKey);
  await withFetch(async (calls) => {
    const client = new QueryClient();
    await Promise.all([
      client.fetchQuery(prefetch),
      client.fetchQuery(hook),
      client.fetchQuery(hook),
    ]);
    await client.fetchQuery(hook);
    assert.equal(calls.length, 1);
    assert.ok(calls[0].includes('/api/v2-search'));
  });
});

test('F6: the landing prefetch builds its options through v2PrefetchOptions', () => {
  const source = read('features/search/v2/use-v2-search.ts');
  assert.match(
    source,
    /export function useV2Prefetch\(\)[\s\S]*v2PrefetchOptions\(/,
  );
});

const track = (query: string) => {
  const events: Array<{
    type: string | undefined;
    data: Record<string, string>;
  }> = [];
  return {
    events,
    run: () =>
      trackV2Search(
        {
          query,
          queryLabel: query,
          originQueryType: 'text',
          searchEngine: 'classic',
          tenantId: 'tenant-a',
          sessionId: 's1',
          locationPayload: Promise.resolve({}),
          emergency: Promise.resolve({ fired: false, popup: false }),
        },
        (type, data) => events.push({ type, data }),
      ),
  };
};

test('F12: one search action sends one event with the v1 payload shape', async () => {
  const { events, run } = track('food');
  assert.equal(await run(), true);
  assert.equal(events.length, 1);
  assert.deepEqual(events[0].data, {
    query: 'food',
    queryLabel: 'food',
    tenantId: 'tenant-a',
  });
});

test('F12: an empty submit sends no event', async () => {
  const { events, run } = track('   ');
  assert.equal(await run(), false);
  assert.equal(events.length, 0);
});

test('F12: the landing submit, the landing pick and the need form pick each call the tracker once', () => {
  const landing = read('features/search/components/search-landing.tsx');
  assert.equal(landing.match(/track\(\{/g)?.length, 2);
  const form = read('shared/components/search/search-need-form.tsx');
  assert.equal(form.match(/track\(\{/g)?.length, 1);
});

test('F15a (landing): a required missing location blocks results from the landing pick', () => {
  assert.equal(
    blocksResultsWithoutLocation({ requireLocation: true, hasLocation: false }),
    true,
  );
  const landing = read('features/search/components/search-landing.tsx');
  assert.match(
    landing,
    /blocksResultsWithoutLocation\(\{ requireLocation, hasLocation \}\)/,
  );
  assert.match(landing, /return write\(\{ \.\.\.changes, refine: '1' \}\)/);
});

test('landing prefetch: one try only, same cache key as the results query', async () => {
  const { v2PrefetchOptions, v2SearchQueryOptions } =
    await import('../src/app/(app)/features/search/v2/use-v2-search');
  const input = {
    tenantId: 't1',
    locale: 'en',
    callString: 'query=food',
    limit: 25,
  };
  const prefetch = v2PrefetchOptions(input);
  assert.equal(prefetch.retry, false);
  assert.deepEqual(
    prefetch.queryKey,
    v2SearchQueryOptions({ ...input, enabled: true }).queryKey,
  );
});

test('landing prefetch: a failing v2 answer makes exactly 1 fetch', async () => {
  const { QueryClient } = await import('@tanstack/react-query');
  const { v2PrefetchOptions } =
    await import('../src/app/(app)/features/search/v2/use-v2-search');
  const original = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = (async () => {
    calls += 1;
    return new Response('{}', { status: 502 });
  }) as typeof fetch;
  try {
    const client = new QueryClient();
    await client
      .fetchQuery(
        v2PrefetchOptions({
          tenantId: 't1',
          locale: 'en',
          callString: 'query=food',
          limit: 25,
        }),
      )
      .catch(() => undefined);
    assert.equal(calls, 1);
  } finally {
    globalThis.fetch = original;
  }
});

test('one landing submit is one request: prefetch and results share the page call string', async () => {
  const { v2PageCallString } =
    await import('../src/app/(app)/features/search/v2/use-v2-search');
  const params = new URLSearchParams('query=food&refine=1');
  assert.ok(v2PageCallString(params, 25).includes('include_pins=true'));
  assert.equal(
    v2PageCallString(params, undefined).includes('include_pins'),
    false,
  );
  const source = read('features/search/v2/use-v2-search.ts');
  assert.match(source, /=> v2PageCallString\(params, search\.resultsLimit\)/);
  assert.match(source, /= v2PageCallString\(next, search\.resultsLimit\)/);
});
