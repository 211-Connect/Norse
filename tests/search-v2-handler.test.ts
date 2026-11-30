import assert from 'node:assert/strict';
import test from 'node:test';

import { V2_ROUTE_TIMEOUT_MS } from '../src/app/(app)/features/search/v2/v2-request';
import {
  handleV2SearchRequest,
  type V2SearchDeps,
} from '../src/app/(app)/features/search/v2/v2-search-handler';

const HOST_TENANT = 'host-tenant';
const OTHER_TENANT = 'other-tenant';

const v2Body = {
  search: { hits: { total: 1, hits: [{ _id: 'a' }] } },
  intent: { query: 'food', needs: [], urgency: {} },
  clarification: { rules_version: '1', questions: [] },
  model_version: null,
  rules_version: '1',
};

const config = (enableV2Api: boolean) => async () => ({
  tenantId: HOST_TENANT,
  featureFlags: { enableV2Api },
  i18n: { locales: ['en'] },
});

const makeDeps = (
  enableV2Api: boolean,
  respond: (init: RequestInit | undefined) => Promise<Response>,
) => {
  const calls: { url: string; init?: RequestInit }[] = [];
  const deps: V2SearchDeps = {
    fetch: (async (input: string | URL | Request, init?: RequestInit) => {
      calls.push({ url: String(input), init });
      return respond(init);
    }) as typeof fetch,
    getConfig: config(enableV2Api),
    getApiKey: async () => 'key',
    apiUrl: 'http://api',
    timeoutMs: 20,
  };
  return { calls, deps };
};

const request = (query: string) => ({
  nextUrl: { searchParams: new URLSearchParams(query) },
});

const neverResolves = (init: RequestInit | undefined) =>
  new Promise<Response>((_, reject) => {
    const keepAlive = setInterval(() => {}, 1000);
    init?.signal?.addEventListener('abort', () => {
      clearInterval(keepAlive);
      reject(init.signal?.reason);
    });
  });

test('the route timeout is 6 seconds', () => {
  assert.equal(V2_ROUTE_TIMEOUT_MS, 6000);
});

test('flag off: 404 and no upstream call', async () => {
  const { calls, deps } = makeDeps(false, async () => Response.json(v2Body));
  const res = await handleV2SearchRequest(request('query=food'), deps);
  assert.equal(res.status, 404);
  assert.equal(calls.length, 0);
});

test('flag on, good upstream: 200, one call, host tenant in the URL', async () => {
  const { calls, deps } = makeDeps(true, async () => Response.json(v2Body));
  const res = await handleV2SearchRequest(
    request(`query=food&tenant_id=${OTHER_TENANT}`),
    deps,
  );
  assert.equal(res.status, 200);
  assert.equal(calls.length, 1);
  const url = new URL(calls[0].url);
  assert.equal(url.pathname, '/v2/search');
  assert.deepEqual(url.searchParams.getAll('tenant_id'), [HOST_TENANT]);
  assert.ok(!calls[0].url.includes(OTHER_TENANT));
  assert.ok(calls[0].init?.signal);
});

test('upstream never resolves: the abort gives the 502 error once, no retry', async () => {
  const { calls, deps } = makeDeps(true, neverResolves);
  const res = await handleV2SearchRequest(request('query=food'), deps);
  assert.equal(res.status, 502);
  assert.deepEqual(await res.json(), { error: 'v2 search failed', status: 0 });
  assert.equal(calls.length, 1);
});

test('upstream 500: relayed 502 error, one call', async () => {
  const { calls, deps } = makeDeps(
    true,
    async () => new Response('boom', { status: 500 }),
  );
  const res = await handleV2SearchRequest(request('query=food'), deps);
  assert.equal(res.status, 502);
  assert.deepEqual(await res.json(), {
    error: 'v2 search failed',
    status: 500,
  });
  assert.equal(calls.length, 1);
});
