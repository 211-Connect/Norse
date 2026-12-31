import assert from 'node:assert/strict';
import test, { type TestContext } from 'node:test';

import {
  fetchV2Pins,
  handlePinsRequest,
  type PinsHandlerDeps,
} from '../src/app/(app)/features/search/v2/v2-pins-handler';
import { cachePins } from '../src/app/(app)/shared/services/search-pins-service';
import { cacheService } from '../src/cacheService';

const HOST_TENANT = 'host-tenant';

const goodBody = {
  total: 1,
  truncated: false,
  pins: [
    {
      id: 'a',
      service_at_location_id: 's',
      name: 'n',
      physical_address: null,
      coordinates: [-76, 43],
    },
  ],
};

const config = (enableV2Api: boolean) => async () => ({
  tenantId: HOST_TENANT,
  featureFlags: { enableV2Api },
  i18n: { locales: ['en'] },
  search: {},
});

const neverResolves = (init: RequestInit | undefined) =>
  new Promise<Response>((_, reject) => {
    const keepAlive = setInterval(() => {}, 1000);
    init?.signal?.addEventListener('abort', () => {
      clearInterval(keepAlive);
      reject(init.signal?.reason);
    });
  });

const makeDeps = (
  enableV2Api: boolean,
  respond: (init: RequestInit | undefined) => Promise<Response>,
) => {
  const calls: { url: string; init?: RequestInit }[] = [];
  const logs: { fields: unknown; message: string }[] = [];
  const v1Calls: unknown[][] = [];
  const deps: PinsHandlerDeps = {
    fetch: (async (input: string | URL | Request, init?: RequestInit) => {
      calls.push({ url: String(input), init });
      return respond(init);
    }) as typeof fetch,
    apiUrl: 'http://api',
    getApiKey: async () => 'key',
    timeoutMs: 20,
    log: { warn: (fields, message) => logs.push({ fields, message }) },
    getConfig: config(enableV2Api),
    findV1Pins: async (...args) => {
      v1Calls.push(args);
      return [{ id: 'v1' }];
    },
    cachePins,
    parseQuery: (search) => Object.fromEntries(new URLSearchParams(search)),
  };
  return { calls, logs, v1Calls, deps };
};

const request = (query: string) => ({
  nextUrl: {
    search: `?${query}`,
    searchParams: new URLSearchParams(query),
  },
});

const ok = async () => Response.json(goodBody);

test('v2=1 with enableV2Api off: 404 and no upstream call', async () => {
  const { calls, v1Calls, deps } = makeDeps(false, ok);
  const res = await handlePinsRequest(request('v2=1&locale=en&query=x'), deps);
  assert.equal(res.status, 404);
  assert.equal(calls.length, 0);
  assert.equal(v1Calls.length, 0);
});

test('v2=1 with enableV2Api on: one call to /v2/search/pins with the host tenant', async () => {
  const { calls, v1Calls, deps } = makeDeps(true, ok);
  const res = await handlePinsRequest(
    request('v2=1&locale=en&query=food&tenant_id=evil'),
    deps,
  );
  assert.equal(res.status, 200);
  assert.equal(calls.length, 1);
  assert.equal(v1Calls.length, 0);
  const url = new URL(calls[0].url);
  assert.equal(url.pathname, '/v2/search/pins');
  assert.deepEqual(url.searchParams.getAll('tenant_id'), [HOST_TENANT]);
  assert.equal(url.searchParams.get('query'), 'food');
  assert.deepEqual(calls[0].init?.headers, { 'x-api-key': 'key' });
  assert.deepEqual(res.body, {
    pins: [
      {
        id: 'a',
        resourceId: 's',
        name: 'n',
        address: '',
        coordinates: [-76, 43],
      },
    ],
  });
});

test('no v2 param: the v1 pins service is used and the v2 fetch is not called', async () => {
  for (const enableV2Api of [true, false]) {
    const { calls, v1Calls, deps } = makeDeps(enableV2Api, ok);
    const res = await handlePinsRequest(request('locale=en&query=x'), deps);
    assert.equal(res.status, 200);
    assert.deepEqual(res.body, { pins: [{ id: 'v1' }] });
    assert.equal(calls.length, 0);
    assert.deepEqual(v1Calls, [
      [{ locale: 'en', query: 'x' }, 'en', HOST_TENANT],
    ]);
  }
});

test('v1 pins failure still gives 502 Pins unavailable', async () => {
  const { deps } = makeDeps(true, ok);
  deps.findV1Pins = async () => null;
  const res = await handlePinsRequest(request('locale=en&query=x'), deps);
  assert.deepEqual(res, { status: 502, body: { error: 'Pins unavailable' } });
});

test('v2 failure: route result is 502 Pins unavailable and one line is logged', async () => {
  const { calls, logs, deps } = makeDeps(
    true,
    async () => new Response('boom', { status: 500 }),
  );
  const res = await handlePinsRequest(request('v2=1&locale=en&query=x'), deps);
  assert.deepEqual(res, { status: 502, body: { error: 'Pins unavailable' } });
  assert.equal(calls.length, 1);
  assert.equal(logs.length, 1);
});

const failureKinds: [
  string,
  (i: RequestInit | undefined) => Promise<Response>,
  unknown,
][] = [
  [
    'network error',
    async () => Promise.reject(new TypeError('fetch failed')),
    { reason: 'network', status: 0 },
  ],
  ['timeout', neverResolves, { reason: 'timeout', status: 0 }],
  [
    'non-2xx',
    async () => new Response('no', { status: 503 }),
    { reason: 'status', status: 503 },
  ],
  [
    '200 without pins array',
    async () => Response.json({ pins: {} }),
    { reason: 'invalid_body', status: 200 },
  ],
  [
    '200 not JSON',
    async () => new Response('<html>'),
    { reason: 'invalid_body', status: 200 },
  ],
];

for (const [kind, respond, fields] of failureKinds) {
  test(`fetchV2Pins ${kind}: null, one log line, one call`, async () => {
    const { calls, logs, deps } = makeDeps(true, respond);
    const result = await fetchV2Pins(
      new URLSearchParams('query=x'),
      { tenantId: HOST_TENANT },
      deps,
    );
    assert.equal(result, null);
    assert.equal(logs.length, 1);
    assert.deepEqual(logs[0].fields, fields);
    assert.equal(calls.length, 1);
  });
}

test('fetchV2Pins: never-resolving fetch with timeoutMs 20 returns null, no retry', async () => {
  const { calls, deps } = makeDeps(true, neverResolves);
  const started = Date.now();
  const result = await fetchV2Pins(
    new URLSearchParams('query=x'),
    { tenantId: HOST_TENANT },
    deps,
  );
  assert.equal(result, null);
  assert.ok(Date.now() - started < 2000);
  assert.equal(calls.length, 1);
  assert.ok(calls[0].init?.signal);
});

test('fetchV2Pins: waits for a whole directory longer than a list search does', async (t) => {
  const timeout = t.mock.method(AbortSignal, 'timeout');
  const { deps } = makeDeps(true, async () => Response.json(goodBody));
  delete deps.timeoutMs;

  await fetchV2Pins(new URLSearchParams(), { tenantId: HOST_TENANT }, deps);

  const [waited] = timeout.mock.calls[0].arguments;
  assert.ok(waited >= 15_000, `waited only ${waited} ms`);
});

test('fetchV2Pins: no API_URL logs once and makes no call', async () => {
  const { calls, logs, deps } = makeDeps(true, ok);
  const result = await fetchV2Pins(
    new URLSearchParams('query=x'),
    { tenantId: HOST_TENANT },
    { ...deps, apiUrl: undefined },
  );
  assert.equal(result, null);
  assert.equal(logs.length, 1);
  assert.equal(calls.length, 0);
});

const badPin = { ...goodBody.pins[0], id: 'bad', coordinates: ['x', 1] };

test('fetchV2Pins: some pins dropped logs one unusable_pins warning and keeps the rest', async () => {
  const { logs, deps } = makeDeps(true, async () =>
    Response.json({ ...goodBody, pins: [...goodBody.pins, badPin] }),
  );
  const result = await fetchV2Pins(
    new URLSearchParams('query=x'),
    { tenantId: HOST_TENANT },
    deps,
  );
  assert.equal(result?.length, 1);
  assert.equal(logs.length, 1);
  assert.deepEqual(logs[0].fields, {
    reason: 'unusable_pins',
    status: 200,
    dropped: 1,
  });
});

test('fetchV2Pins: pins sent but none usable is a failure: null and one unusable_pins warning', async () => {
  const { calls, logs, deps } = makeDeps(true, async () =>
    Response.json({ ...goodBody, pins: [badPin, badPin] }),
  );
  const result = await fetchV2Pins(
    new URLSearchParams('query=x'),
    { tenantId: HOST_TENANT },
    deps,
  );
  assert.equal(result, null);
  assert.equal(logs.length, 1);
  assert.deepEqual(logs[0].fields, {
    reason: 'unusable_pins',
    status: 200,
    dropped: 2,
  });
  assert.equal(calls.length, 1);
});

test('fetchV2Pins: upstream pins [] is a valid empty result with no warning', async () => {
  const { logs, deps } = makeDeps(true, async () =>
    Response.json({ ...goodBody, total: 0, pins: [] }),
  );
  const result = await fetchV2Pins(
    new URLSearchParams('query=x'),
    { tenantId: HOST_TENANT },
    deps,
  );
  assert.deepEqual(result, []);
  assert.equal(logs.length, 0);
});

test('route: v2 with no usable pins gives 502 and no cache header', async () => {
  const { deps } = makeDeps(true, async () =>
    Response.json({ ...goodBody, pins: [badPin] }),
  );
  const res = await handlePinsRequest(request('v2=1&locale=en&query=x'), deps);
  assert.equal(res.status, 502);
  assert.equal(res.headers, undefined);
});

const CACHE = { 'Cache-Control': 'private, max-age=3600' };

test('response headers: v1 200 and v2 200 carry the private cache header', async () => {
  const { deps } = makeDeps(true, ok);
  const v1 = await handlePinsRequest(request('locale=en&query=x'), deps);
  assert.equal(v1.status, 200);
  assert.deepEqual(v1.headers, CACHE);
  const v2 = await handlePinsRequest(request('v2=1&locale=en&query=x'), deps);
  assert.equal(v2.status, 200);
  assert.deepEqual(v2.headers, CACHE);
});

test('response headers: 400, 404 and 502 carry none', async () => {
  const { deps } = makeDeps(true, ok);
  const bad = await handlePinsRequest(request('locale=zz&query=x'), deps);
  assert.equal(bad.status, 400);
  assert.equal(bad.headers, undefined);

  const hidden = makeDeps(true, ok);
  hidden.deps.getConfig = async () => ({
    ...(await config(true)()),
    i18n: { locales: ['es'] },
  });
  const notFound = await handlePinsRequest(
    request('locale=en&query=x'),
    hidden.deps,
  );
  assert.equal(notFound.status, 404);
  assert.equal(notFound.headers, undefined);

  const v1Fail = makeDeps(true, ok);
  v1Fail.deps.findV1Pins = async () => null;
  const v1 = await handlePinsRequest(request('locale=en&query=x'), v1Fail.deps);
  assert.equal(v1.status, 502);
  assert.equal(v1.headers, undefined);

  const v2Fail = makeDeps(
    true,
    async () => new Response('boom', { status: 500 }),
  );
  const v2 = await handlePinsRequest(
    request('v2=1&locale=en&query=x'),
    v2Fail.deps,
  );
  assert.equal(v2.status, 502);
  assert.equal(v2.headers, undefined);
});

const fakeRedis = (t: TestContext) => {
  const store = new Map<string, Buffer>();
  const lifetimes: number[] = [];
  t.mock.method(cacheService, 'getBuffer', async (key: string) =>
    store.get(key),
  );
  t.mock.method(
    cacheService,
    'set',
    async (key: string, value: string | Buffer, ttl: number) => {
      store.set(key, Buffer.from(value));
      lifetimes.push(ttl);
    },
  );
  return { store, lifetimes };
};

const WHOLE_DIRECTORY = 'v2=1&&locale=en';

test('whole directory: the second call reads Redis and makes no API call', async (t) => {
  const { store, lifetimes } = fakeRedis(t);
  const { calls, deps } = makeDeps(true, ok);
  const first = await handlePinsRequest(request(WHOLE_DIRECTORY), deps);
  const second = await handlePinsRequest(request(WHOLE_DIRECTORY), deps);
  assert.equal(calls.length, 1);
  assert.equal(second.status, 200);
  assert.deepEqual(second, first);
  assert.match([...store.keys()][0], /^search_pins:host-tenant:en:/);
  assert.deepEqual(lifetimes, [6 * 60 * 60]);
});

test('whole directory: another tenant, language or grouping never reads the saved pins', async (t) => {
  const { store } = fakeRedis(t);
  const { calls, deps } = makeDeps(true, ok);
  const site = {
    tenantId: HOST_TENANT,
    featureFlags: { enableV2Api: true },
    i18n: { locales: ['en', 'es'] },
    search: {},
  };
  const sites: [string, object][] = [
    ['en', {}],
    ['es', {}],
    ['en', { tenantId: 'other-tenant' }],
    ['en', { search: { groupV2ByService: false } }],
  ];
  for (const [locale, change] of sites) {
    deps.getConfig = async () => ({ ...site, ...change });
    await handlePinsRequest(request(`v2=1&locale=${locale}`), deps);
  }
  assert.equal(calls.length, sites.length);
  assert.equal(store.size, sites.length);
});

test('a search that names anything is not saved and never reads the whole directory', async (t) => {
  const { store } = fakeRedis(t);
  const { calls, deps } = makeDeps(true, ok);
  await handlePinsRequest(request(WHOLE_DIRECTORY), deps);
  const searches = [
    'query=food',
    'needs=N-FOD-01',
    'filters[languages][0]=es',
    'region=state:VA',
    'coords=-77.4,37.5',
    'organization_id=o',
    'age=4',
  ];
  for (const search of searches) {
    await handlePinsRequest(request(`${WHOLE_DIRECTORY}&${search}`), deps);
  }
  assert.equal(calls.length, 1 + searches.length);
  assert.equal(store.size, 1);
});

const unsaved: [string, () => Promise<Response>][] = [
  ['a failed answer', async () => new Response('boom', { status: 503 })],
  [
    'an answer the API marks no-store',
    async () =>
      Response.json(goodBody, {
        headers: {
          'Cache-Control': 'no-store, no-cache, must-revalidate, private',
        },
      }),
  ],
];

for (const [kind, respond] of unsaved) {
  test(`whole directory: ${kind} is not saved`, async (t) => {
    const { store } = fakeRedis(t);
    const { calls, deps } = makeDeps(true, respond);
    await handlePinsRequest(request(WHOLE_DIRECTORY), deps);
    await handlePinsRequest(request(WHOLE_DIRECTORY), deps);
    assert.equal(calls.length, 2);
    assert.equal(store.size, 0);
  });
}
