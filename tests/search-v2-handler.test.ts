import assert from 'node:assert/strict';
import test from 'node:test';

import type { DestinationStream } from 'pino';

import { setLogDestination } from '../src/lib/logger';

const logLines: string[] = [];
setLogDestination({
  write(chunk: string) {
    logLines.push(chunk);
    return true;
  },
} as unknown as DestinationStream);

const { V2_ROUTE_TIMEOUT_MS } =
  await import('../src/app/(app)/features/search/v2/v2-request');
const { handleV2SearchRequest } =
  await import('../src/app/(app)/features/search/v2/v2-search-handler');
import type { V2SearchDeps } from '../src/app/(app)/features/search/v2/v2-search-handler';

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
    isDenied: async () => false,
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

test('denied by the bot check: 403, no config read and no upstream call', async () => {
  const { calls, deps } = makeDeps(true, async () => Response.json(v2Body));
  let configCalls = 0;
  let keyCalls = 0;
  deps.getConfig = async () => {
    configCalls += 1;
    return config(true)();
  };
  deps.getApiKey = async () => {
    keyCalls += 1;
    return 'key';
  };
  deps.isDenied = async () => true;
  const res = await handleV2SearchRequest(request('query=food'), deps);
  assert.equal(res.status, 403);
  assert.deepEqual(await res.json(), { error: 'Forbidden' });
  assert.equal(calls.length, 0);
  assert.equal(configCalls, 0);
  assert.equal(keyCalls, 0);
});

test('allowed by the bot check: the request goes upstream', async () => {
  const { calls, deps } = makeDeps(true, async () => Response.json(v2Body));
  deps.isDenied = async () => false;
  const res = await handleV2SearchRequest(request('query=food'), deps);
  assert.equal(res.status, 200);
  assert.equal(calls.length, 1);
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

const FAILED = { error: 'v2 search failed', status: 0 };

test('200 with a body that is not JSON: 502 error shape, one call', async () => {
  const { calls, deps } = makeDeps(
    true,
    async () => new Response('<html>', { status: 200 }),
  );
  const res = await handleV2SearchRequest(request('query=food'), deps);
  assert.equal(res.status, 502);
  assert.deepEqual(await res.json(), FAILED);
  assert.equal(calls.length, 1);
});

test('200 with JSON that fails the v2 contract: 502 error shape, one call', async () => {
  const { calls, deps } = makeDeps(true, async () =>
    Response.json({ hits: [] }),
  );
  const res = await handleV2SearchRequest(request('query=food'), deps);
  assert.equal(res.status, 502);
  assert.deepEqual(await res.json(), FAILED);
  assert.equal(calls.length, 1);
});

test('200 whose body read throws: 502 error shape, one call', async () => {
  const { calls, deps } = makeDeps(true, async () => {
    const stream = new ReadableStream({
      pull(controller) {
        controller.error(new Error('aborted'));
      },
    });
    return new Response(stream, { status: 200 });
  });
  const res = await handleV2SearchRequest(request('query=food'), deps);
  assert.equal(res.status, 502);
  assert.deepEqual(await res.json(), FAILED);
  assert.equal(calls.length, 1);
});

for (const [name, getApiKey] of [
  ['null', async () => null],
  ['empty', async () => ''],
  [
    'throws',
    async () => {
      throw new Error('lookup failed');
    },
  ],
] as const) {
  test(`api key ${name}: 502 error shape, one warning, no upstream call`, async () => {
    const { calls, deps } = makeDeps(true, async () => Response.json(v2Body));
    deps.getApiKey = getApiKey;
    logLines.length = 0;
    const res = await handleV2SearchRequest(request('query=food'), deps);
    assert.equal(res.status, 502);
    assert.deepEqual(await res.json(), FAILED);
    assert.equal(calls.length, 0);
    const warnings = logLines
      .map((line) => JSON.parse(line))
      .filter((line) => line.reason === 'no_api_key');
    assert.equal(warnings.length, 1);
    assert.equal(warnings[0].level, 'warn');
  });
}

const SEARCH_ID = '01990000-0000-7000-8000-000000000001';
const PARENT_ID = '01990000-0000-7000-8000-000000000002';

const visitorRequest = (query: string, headers: Record<string, string>) => ({
  ...request(query),
  headers: new Headers(headers),
});

const withSearchId = async () =>
  Response.json(v2Body, { headers: { 'x-search-id': SEARCH_ID } });

test('a search the visitor sees: context and nav headers go upstream (ISS-3146)', async () => {
  const { calls, deps } = makeDeps(true, withSearchId);
  const asked: [string, string][] = [];
  deps.analyticsHeaders = async (tenantId, locale) => {
    asked.push([tenantId, locale]);
    return { 'x-surface': 'website', 'x-session-id': 's1' };
  };
  await handleV2SearchRequest(
    visitorRequest('query=food&locale=en', {
      'x-norse-search': 'visitor',
      'x-parent-request-id': PARENT_ID,
      'x-refinement-type': 'answered_questions',
    }),
    deps,
  );
  assert.deepEqual(asked, [[HOST_TENANT, 'en']]);
  assert.deepEqual(calls[0].init?.headers, {
    'x-api-key': 'key',
    'x-surface': 'website',
    'x-session-id': 's1',
    'x-parent-request-id': PARENT_ID,
    'x-refinement-type': 'answered_questions',
  });
});

test('a call nobody sees: no context, so Norse-API records no event', async () => {
  const { calls, deps } = makeDeps(true, withSearchId);
  let asked = 0;
  deps.analyticsHeaders = async () => {
    asked += 1;
    return { 'x-surface': 'website' };
  };
  await handleV2SearchRequest(
    visitorRequest('query=food', {
      'x-parent-request-id': PARENT_ID,
      'x-refinement-type': 'refine',
    }),
    deps,
  );
  assert.equal(asked, 0);
  assert.deepEqual(calls[0].init?.headers, { 'x-api-key': 'key' });
});

test('invalid nav headers are dropped; a failing context lookup still searches', async () => {
  const { calls, deps } = makeDeps(true, withSearchId);
  deps.analyticsHeaders = async () => {
    throw new Error('no request');
  };
  const res = await handleV2SearchRequest(
    visitorRequest('query=food', {
      'x-norse-search': 'visitor',
      'x-parent-request-id': 'not-a-uuid',
      'x-refinement-type': 'refine',
    }),
    deps,
  );
  assert.equal(res.status, 200);
  assert.deepEqual(calls[0].init?.headers, { 'x-api-key': 'key' });
});

test('relays x-search-id for a search the visitor sees, not for other calls or a failure', async () => {
  const visitor = { 'x-norse-search': 'visitor' };
  const context = async () => ({ 'x-surface': 'website' });
  const ok = makeDeps(true, withSearchId);
  ok.deps.analyticsHeaders = context;
  const good = await handleV2SearchRequest(
    visitorRequest('query=food', visitor),
    ok.deps,
  );
  assert.equal(good.headers.get('x-search-id'), SEARCH_ID);

  const quiet = await handleV2SearchRequest(request('query=food'), ok.deps);
  assert.equal(quiet.headers.get('x-search-id'), null);

  const noContext = makeDeps(true, withSearchId);
  noContext.deps.analyticsHeaders = async () => ({});
  const unrecorded = await handleV2SearchRequest(
    visitorRequest('query=food', visitor),
    noContext.deps,
  );
  assert.equal(unrecorded.headers.get('x-search-id'), null);

  const bad = makeDeps(
    true,
    async () =>
      new Response('boom', {
        status: 500,
        headers: { 'x-search-id': SEARCH_ID },
      }),
  );
  bad.deps.analyticsHeaders = context;
  const failed = await handleV2SearchRequest(
    visitorRequest('query=food', visitor),
    bad.deps,
  );
  assert.equal(failed.headers.get('x-search-id'), null);
});
