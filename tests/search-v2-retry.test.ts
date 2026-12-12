import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';

import { QueryClient } from '@tanstack/react-query';

import {
  v2PageLoadOptions,
  v2SearchQueryOptions,
} from '../src/app/(app)/features/search/v2/use-v2-search';

const originalFetch = globalThis.fetch;

afterEach(() => {
  globalThis.fetch = originalFetch;
});

const run = async (status: number) => {
  let calls = 0;
  globalThis.fetch = (async () => {
    calls += 1;
    return new Response('{}', { status });
  }) as typeof fetch;
  const client = new QueryClient();
  const options = v2SearchQueryOptions({
    tenantId: 't1',
    locale: 'en',
    callString: 'query=food',
    limit: 10,
    enabled: true,
  });
  await client.fetchQuery({ ...options, retryDelay: 0 }).catch(() => null);
  return calls;
};

test('a 429 is not retried', async () => {
  assert.equal(await run(429), 1);
});

test('a 403 is not retried', async () => {
  assert.equal(await run(403), 1);
});

test('a 500 is retried once', async () => {
  assert.equal(await run(500), 2);
});

test('a page load for a pin click survives one failed answer', async () => {
  let calls = 0;
  globalThis.fetch = (async () => {
    calls += 1;
    return calls === 1
      ? new Response('{}', { status: 502 })
      : Response.json({
          search: { hits: { hits: [] } },
          clarification: { questions: [] },
        });
  }) as typeof fetch;
  const options = v2PageLoadOptions({
    tenantId: 't1',
    locale: 'en',
    callString: 'query=food&page=2',
    limit: 10,
  });
  await new QueryClient()
    .fetchQuery({ ...options, retryDelay: 0 })
    .catch(() => null);
  assert.equal(calls, 2);
});
