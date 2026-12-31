import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';

import { metrics } from '@opentelemetry/api';
import {
  AggregationTemporality,
  InMemoryMetricExporter,
  MeterProvider,
  PeriodicExportingMetricReader,
} from '@opentelemetry/sdk-metrics';

import { cacheService } from '../src/cacheService';
import type { SearchCacheHit } from '../src/lib/analytics-events/search-cache-hit';
import { markTelemetryReady } from '../src/lib/telemetry/meter';
import { withCache } from '../src/utilities/withCache';

// Only the joined-search test records search metrics (`record: true`); it reads them from here.
const metricExporter = new InMemoryMetricExporter(
  AggregationTemporality.CUMULATIVE,
);
const meterProvider = new MeterProvider({
  readers: [
    new PeriodicExportingMetricReader({
      exporter: metricExporter,
      exportIntervalMillis: 60_000,
    }),
  ],
});
metrics.setGlobalMeterProvider(meterProvider);
markTelemetryReady();

// `constants.ts` reads API_URL at module load; the services are imported below.
process.env.API_URL = 'https://services.test.invalid/norse-api/v1';

const TENANT = '0b5f6c1e-3c39-4c0e-9d1f-1f4b0c0c0a11';
const ORIGINAL_SEARCH_ID = '019b0a2e-6a40-7c3e-8f00-1234567890ab';

// A cached tenant (which carries the API key) keeps getApiHeaders() from initialising Payload.
await withCache(
  `tenant:${TENANT}`,
  async () => ({ api: { apiKey: 'test-key' } }),
  { memory: true, redis: false },
);

type Captured = { url: string; init: RequestInit };
let requests: Captured[] = [];
let respond: (url: string) => Response = () =>
  new Response(null, { status: 202 });
const originalFetch = globalThis.fetch;
globalThis.fetch = (async (
  input: RequestInfo | URL,
  init: RequestInit = {},
) => {
  const url = input instanceof Request ? input.url : String(input);
  requests.push({ url, init });
  return respond(url);
}) as typeof fetch;
process.on('exit', () => {
  globalThis.fetch = originalFetch;
});

const { findResources } =
  await import('../src/app/(app)/shared/services/search-service');
const { normalizeUuidV7, recordSearchCacheHit, searchCacheHitEvent } =
  await import('../src/lib/analytics-events/search-cache-hit');
const { postAnalyticsEvents } =
  await import('../src/lib/analytics-events/post-events');
const { analyticsLocale } = await import('../src/lib/analytics-events/locale');

const originalGetBuffer = cacheService.getBuffer.bind(cacheService);
const originalSet = cacheService.set.bind(cacheService);
afterEach(() => {
  requests = [];
  respond = () => new Response(null, { status: 202 });
  cacheService.getBuffer = originalGetBuffer;
  cacheService.set = originalSet;
});

const hit: SearchCacheHit = {
  tenantId: TENANT,
  locale: 'es',
  searchId: '019b0a2e-7000-7000-8000-000000000001',
  resultsFromSearchId: ORIGINAL_SEARCH_ID,
  page: 1,
  limit: 25,
  query: { query: 'food', coordinates: [-120.5059, 46.6021], distance: '10' },
  searchEngine: 'classic',
  results: [
    { _id: 'r1', id: 'sal-1' },
    { _id: 'r2', id: 'sal-2' },
  ],
};

/** The search fields of a cache-hit event built from `hit` with these changes. */
const searchFieldsOf = (changes: Partial<SearchCacheHit>) => {
  const event = searchCacheHitEvent(
    { ...hit, ...changes },
    { surface: 'website' },
  );
  assert.ok(event);
  const {
    apiVersion,
    engine,
    queryType,
    query,
    locale,
    results,
    resultCount,
    coordinates,
    region,
    distance,
  } = event;
  return Object.fromEntries(
    Object.entries({
      apiVersion,
      engine,
      queryType,
      query,
      locale,
      results,
      resultCount,
      coordinates,
      region,
      distance,
    }).filter(([, value]) => value !== undefined),
  );
};

test('normalizeUuidV7: lower-cases a v7, rejects other versions and junk', () => {
  assert.equal(
    normalizeUuidV7(ORIGINAL_SEARCH_ID.toUpperCase()),
    ORIGINAL_SEARCH_ID,
  );
  assert.equal(
    normalizeUuidV7('6f1c2a7e-1b2c-4d3e-8f00-1234567890ab'),
    undefined,
    'v4',
  );
  assert.equal(normalizeUuidV7('nope'), undefined);
  assert.equal(normalizeUuidV7(null), undefined);
});

test('searchCacheHitEvent: the cache-hit input fields only, with the cached search', () => {
  const event = searchCacheHitEvent(
    {
      ...hit,
      navFrom: {
        routeKind: 'search',
        searchId: ORIGINAL_SEARCH_ID,
        refinementType: 'next_page',
      },
      widgetId: 'w-1',
    },
    {
      sessionId: 'session-1',
      surface: 'website',
      websiteId: 'c9b0f3d4-5e6f-4a1b-8c2d-3e4f5a6b7c8d',
      utmSource: 'newsletter',
      referrerHost: 'example.org',
      botVerdict: 'allow',
    },
  );
  assert.deepEqual(event, {
    event: 'search',
    eventId: hit.searchId,
    eventVersion: 1,
    tenantId: TENANT,
    sessionId: 'session-1',
    surface: 'website',
    searchId: hit.searchId,
    parentRequestId: ORIGINAL_SEARCH_ID,
    refinementType: 'next_page',
    websiteId: 'c9b0f3d4-5e6f-4a1b-8c2d-3e4f5a6b7c8d',
    utmSource: 'newsletter',
    referrerHost: 'example.org',
    botVerdict: 'allow',
    page: 1,
    limit: 25,
    servedFrom: 'norse_cache',
    resultsFromSearchId: ORIGINAL_SEARCH_ID,
    apiVersion: 'v1',
    engine: 'classic',
    modelVersion: null,
    rulesVersion: null,
    queryType: 'text',
    query: 'food',
    queryLabel: null,
    locale: 'es',
    limitedLocale: null,
    request: null,
    needs: [],
    urgency: null,
    questions: [],
    results: ['sal-1', 'sal-2'],
    resultCount: 2,
    coordinates: [-120.5059, 46.6021],
    distance: 10,
    filters: [],
    sort: 'relevance',
    weakMatch: null,
  });
});

test('searchCacheHitEvent: the visitor location as userCoordinates, only when the cookie gave one (ISS-3169)', () => {
  const withCookie = searchCacheHitEvent(hit, {
    surface: 'website',
    userCoordinates: [-122.27, 37.8],
  });
  assert.deepEqual(withCookie?.userCoordinates, [-122.27, 37.8]);
  // The search place stays as it was: the visitor's location is not `coordinates`.
  assert.deepEqual(withCookie?.coordinates, [-120.5059, 46.6021]);

  const withoutCookie = searchCacheHitEvent(hit, { surface: 'website' });
  assert.equal(
    withoutCookie !== null && 'userCoordinates' in withoutCookie,
    false,
  );
});

test('searchCacheHitEvent: a text search near a point, as sent to GET /search', () => {
  assert.deepEqual(
    searchFieldsOf({
      locale: 'es-MX',
      query: {
        query: '  food pantry ',
        coordinates: [-120.5059, 46.6021],
        distance: '10',
        filters: { languages: ['Spanish'] },
      },
      results: [
        { _id: 'r1', id: 'sal-1' },
        { _id: 'r2' },
        { _id: 'r3', id: 'x'.repeat(129) },
        { _id: 'r4', id: 'sal-4' },
      ],
    }),
    {
      apiVersion: 'v1',
      engine: 'classic',
      queryType: 'text',
      query: 'food pantry',
      locale: 'es',
      results: ['sal-1', 'sal-4'],
      resultCount: 4,
      coordinates: [-120.5059, 46.6021],
      distance: 10,
    },
  );
});

test('searchCacheHitEvent: a taxonomy search in a region, with the area distance', () => {
  const search = searchFieldsOf({
    locale: 'en',
    query: { queryType: 'taxonomy', query: 'BD-1800', region: 'region-1' },
    searchEngine: 'hybrid',
    results: [],
  });
  assert.equal(search.queryType, 'taxonomy');
  assert.equal(search.region, 'region-1');
  assert.equal('coordinates' in search, false);
  assert.deepEqual(search.results, []);
  assert.equal(search.resultCount, 0);
});

test('searchCacheHitEvent: an area search sends the whole miles past its outline, as GET /search got them', () => {
  const search = searchFieldsOf({
    query: {
      queryType: 'taxonomy',
      query: 'BD-1800',
      region: 'region-1',
      distance: '12.7',
    },
    results: [],
  });
  assert.equal(search.region, 'region-1');
  assert.equal(search.distance, 12);
});

test('searchCacheHitEvent: a region with coordinates sends both, and no distance when none was set', () => {
  const search = searchFieldsOf({
    query: {
      queryType: 'taxonomy',
      query: 'BD-1800',
      region: 'region-1',
      coordinates: [-120.5059, 46.6021],
    },
    results: [],
  });
  assert.equal(search.region, 'region-1');
  assert.deepEqual(search.coordinates, [-120.5059, 46.6021]);
  assert.equal('distance' in search, false);
});

test('searchCacheHitEvent: no place input without coordinates or a region; hybrid engine gives query_type hybrid', () => {
  const search = searchFieldsOf({
    query: { query: 'rent' },
    searchEngine: 'hybrid',
    results: [],
  });
  assert.equal(search.queryType, 'hybrid');
  assert.equal(search.engine, 'hybrid');
  assert.equal(search.query, 'rent');
  assert.equal('coordinates' in search, false);
  assert.equal('region' in search, false);
  assert.equal('distance' in search, false);
});

// The cases of Norse-API's `facetFilters` tests: both must give the same list for the same search.
test('searchCacheHitEvent: the filters as key:value, by the rules of Norse-API (ISS-3335)', () => {
  const filtersOf = (filters?: Record<string, string[]>) =>
    searchCacheHitEvent(
      { ...hit, query: { query: 'food', filters } },
      { surface: 'website' },
    )?.filters;

  assert.deepEqual(filtersOf(undefined), [], 'no filters');
  assert.deepEqual(filtersOf({}), []);
  assert.deepEqual(filtersOf({ languages: [] }), []);
  assert.deepEqual(
    filtersOf({
      ' languages ': [' Spanish', 'English', 'Spanish'],
      age_group: ['Seniors'],
    }),
    ['age_group:Seniors', 'languages:English', 'languages:Spanish'],
    'trimmed, sorted, no repeats',
  );
  assert.deepEqual(filtersOf({ d: ['', '  ', 'ok'], ' ': ['x'] }), ['d:ok']);
  assert.deepEqual(filtersOf({ region: ['state:WA'] }), ['region:state:WA']);
  // `filters[languages]=Spanish` in the page URL gives a string, not a list.
  const fromUrl = { languages: 'Spanish' } as unknown as Record<
    string,
    string[]
  >;
  assert.deepEqual(filtersOf(fromUrl), ['languages:Spanish']);
});

test('searchCacheHitEvent: long filters are cut, so the contract never refuses the event', () => {
  const many = Object.fromEntries(
    Array.from({ length: 60 }, (_, i) => [
      `k${String(i).padStart(2, '0')}`,
      ['v'],
    ]),
  );
  const filters = searchCacheHitEvent(
    {
      ...hit,
      query: { query: 'food', filters: { ...many, a: ['x'.repeat(500)] } },
    },
    { surface: 'website' },
  )?.filters;

  assert.equal(filters?.length, 50);
  assert.equal(filters?.[0].length, 200);
  assert.equal(filters?.at(-1), 'k48:v', 'sorted first, then cut');
});

test('analyticsLocale: reduces a locale as Norse-API reduces accept-language', () => {
  assert.equal(analyticsLocale('es-MX'), 'es');
  assert.equal(analyticsLocale('es-MX,es;q=0.9'), 'es');
  assert.equal(analyticsLocale('zh-Hant-TW'), 'zh-hant');
  assert.equal(analyticsLocale('EN'), 'en');
  assert.equal(analyticsLocale(''), 'en');
});

test('searchCacheHitEvent: the sort as sent, relevance when none was', () => {
  const sortOf = (sort?: unknown) =>
    searchCacheHitEvent(
      { ...hit, query: { ...hit.query, sort: sort as never } },
      { surface: 'website' },
    )?.sort;
  assert.equal(sortOf('distance'), 'distance');
  assert.equal(sortOf(), 'relevance');
  assert.equal(sortOf('newest'), 'relevance', 'one bad field fails the event');
});

test('searchCacheHitEvent: the category name of a taxonomy search only', () => {
  const labelOf = (
    queryLabel?: unknown,
    queryType = 'taxonomy',
    query = 'BD-1800',
  ) =>
    searchCacheHitEvent(
      {
        ...hit,
        query: { query, queryType, queryLabel: queryLabel as never },
      },
      { surface: 'website' },
    )?.queryLabel;
  assert.equal(labelOf(' Food Pantries '), 'Food Pantries');
  assert.equal(labelOf('Food\u0000 Pantries'), 'Food Pantries');
  assert.equal(labelOf('a'.repeat(300)), 'a'.repeat(200));
  assert.equal(labelOf(`${'a'.repeat(199)}🍎`), 'a'.repeat(199));
  assert.equal(labelOf('  '), null);
  assert.equal(labelOf(), null);
  assert.equal(labelOf(['a', 'b']), null, 'one bad field fails the event');
  assert.equal(labelOf('food', 'text', 'food'), null);
});

test('searchCacheHitEvent: a blank query is null', () => {
  const event = searchCacheHitEvent(
    { ...hit, query: { query: '   ', queryType: 'text' } },
    { surface: 'website' },
  );
  assert.equal(event?.query, null);
});

test('searchCacheHitEvent: widgetId on the widget surface; a non-v7 parent, a too-long session and a non-UUID websiteId are left out', () => {
  const event = searchCacheHitEvent(
    {
      ...hit,
      navFrom: {
        routeKind: 'search',
        searchId: '6f1c2a7e-1b2c-4d3e-8f00-1234567890ab',
        refinementType: 'refine',
      },
      widgetId: ' w-1 ',
    },
    {
      surface: 'widget',
      sessionId: 'x'.repeat(129),
      websiteId: 'not-a-uuid',
    },
  );
  assert.ok(event);
  assert.equal(event.widgetId, 'w-1');
  assert.equal(event.surface, 'widget');
  assert.equal('parentRequestId' in event, false);
  assert.equal('refinementType' in event, false);
  assert.equal('sessionId' in event, false);
  assert.equal('websiteId' in event, false, 'a websiteId that is not a UUID');
});

test('postAnalyticsEvents: one POST of the batch with the tenant headers', async () => {
  const event = searchCacheHitEvent(hit, { surface: 'website' })!;
  await postAnalyticsEvents(TENANT, [event]);

  assert.equal(requests.length, 1);
  const [{ url, init }] = requests;
  assert.equal(
    url,
    'https://services.test.invalid/norse-api/v1/analytics/v2/events',
  );
  assert.equal(init.method, 'POST');
  const headers = new Headers(init.headers);
  assert.equal(headers.get('x-tenant-id'), TENANT);
  assert.equal(headers.get('x-api-key'), 'test-key');
  assert.equal(headers.get('content-type'), 'application/json');
  assert.deepEqual(JSON.parse(String(init.body)), { events: [event] });
});

test('postAnalyticsEvents: a rejection or a network error never throws', async () => {
  const event = searchCacheHitEvent(hit, { surface: 'website' })!;
  respond = () =>
    new Response(
      JSON.stringify({ message: ['events[0].page: must be an integer'] }),
      {
        status: 400,
        headers: { 'content-type': 'application/json' },
      },
    );
  assert.equal(await postAnalyticsEvents(TENANT, [event]), undefined);
  assert.equal(requests.length, 1, 'one try, no retry');

  respond = () => {
    throw new TypeError('fetch failed');
  };
  assert.equal(await postAnalyticsEvents(TENANT, [event]), undefined);
  assert.equal(requests.length, 2, 'one try, no retry');
});

test('searchCacheHitEvent: none outside a request, for a known bot, or without the original searchId', () => {
  assert.equal(searchCacheHitEvent(hit, null), null);
  assert.equal(
    searchCacheHitEvent(hit, { surface: 'website', botVerdict: 'bot' }),
    null,
  );
  assert.equal(
    searchCacheHitEvent(
      { ...hit, resultsFromSearchId: undefined },
      { surface: 'website' },
    ),
    null,
  );
  assert.ok(
    searchCacheHitEvent(hit, { surface: 'website', botVerdict: 'challenge' }),
    'only a known bot is left out',
  );
});

test('recordSearchCacheHit: a cache hit posts exactly one event pointing to the original search', async () => {
  const scheduled: (() => Promise<void>)[] = [];
  const recorded = await recordSearchCacheHit(hit, {
    readContext: async () => ({ surface: 'website', sessionId: 'session-1' }),
    schedule: (task) => scheduled.push(task),
  });

  assert.equal(scheduled.length, 1);
  assert.equal(requests.length, 0, 'nothing is posted before the response');
  assert.equal(recorded, true);
  await scheduled[0]();

  assert.equal(requests.length, 1);
  const { events } = JSON.parse(String(requests[0].init.body));
  assert.equal(events.length, 1);
  assert.equal(events[0].resultsFromSearchId, ORIGINAL_SEARCH_ID);
  assert.equal(events[0].searchId, hit.searchId);
  assert.notEqual(events[0].searchId, ORIGINAL_SEARCH_ID);
});

test('recordSearchCacheHit: nothing scheduled for a bot or an entry without a searchId', async () => {
  const scheduled: (() => Promise<void>)[] = [];
  const schedule = (task: () => Promise<void>) => scheduled.push(task);
  assert.equal(
    await recordSearchCacheHit(hit, {
      readContext: async () => ({ surface: 'website', botVerdict: 'bot' }),
      schedule,
    }),
    false,
  );
  let contextRead = false;
  await recordSearchCacheHit(
    { ...hit, resultsFromSearchId: undefined },
    {
      readContext: async () => {
        contextRead = true;
        return { surface: 'website' };
      },
      schedule,
    },
  );
  assert.equal(scheduled.length, 0);
  assert.equal(contextRead, false, 'no context read when no event can follow');
});

const searchBody = JSON.stringify({
  search: {
    hits: { total: 1, hits: [{ _id: 'r1', _source: { name: 'Food bank' } }] },
  },
  facets: [],
});

test('findResources: a miss keeps x-search-id and stores it with the results', async () => {
  cacheService.getBuffer = async () => null;
  const stored: string[] = [];
  cacheService.set = async (key, value) => {
    if (key.startsWith('search_results:')) stored.push(String(value));
  };
  respond = () =>
    new Response(searchBody, {
      status: 200,
      headers: {
        'content-type': 'application/json',
        'x-search-id': ORIGINAL_SEARCH_ID.toUpperCase(),
      },
    });

  const result = await findResources(
    { queryType: 'taxonomy', query: 'BD-1800' },
    'en',
    1,
    25,
    TENANT,
    'classic',
    { record: false, cacheHitEvent: {} },
  );

  assert.equal(result?.searchId, ORIGINAL_SEARCH_ID);
  assert.equal(stored.length, 1, 'a cacheable search is written');
  assert.equal(JSON.parse(stored[0]).searchId, ORIGINAL_SEARCH_ID);
});

test('findResources: a hit with no event gets no searchId, never the stored one', async () => {
  const cached = {
    results: [{ _id: 'r1' }],
    totalResults: 1,
    page: 1,
    filters: {},
    searchId: ORIGINAL_SEARCH_ID,
  };
  cacheService.getBuffer = async (key) =>
    key.startsWith('search_results:')
      ? Buffer.from(JSON.stringify(cached))
      : null;

  const result = await findResources(
    { queryType: 'taxonomy', query: 'BD-1800' },
    'en',
    1,
    25,
    TENANT,
    'classic',
    { record: false, cacheHitEvent: {} },
  );

  // Outside a request no event can be recorded (as for a bot or a landing page).
  assert.ok(result);
  assert.equal(result.searchId, undefined);
  assert.deepEqual(result.results, cached.results);
  assert.equal(requests.length, 0, 'no search call and no event post');
});

test('findResources: a search that joins another one in flight never gets its searchId', async () => {
  cacheService.getBuffer = async () => null;
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  let searchCalls = 0;
  respond = (url) => {
    if (url.includes('/search')) searchCalls += 1;
    return new Response(searchBody, {
      status: 200,
      headers: {
        'content-type': 'application/json',
        'x-search-id': ORIGINAL_SEARCH_ID,
      },
    });
  };
  const search = () =>
    findResources(
      { queryType: 'text', query: 'food' },
      'en',
      1,
      25,
      TENANT,
      'classic',
      { record: true, cacheHitEvent: {} },
    );

  // Hold the first call's fetch open so the second one joins it.
  const heldFetch = globalThis.fetch;
  globalThis.fetch = (async (...args: Parameters<typeof fetch>) => {
    await gate;
    return heldFetch(...args);
  }) as typeof fetch;
  try {
    const first = search();
    const second = search();
    release();
    const [a, b] = await Promise.all([first, second]);

    assert.equal(searchCalls, 1, 'one call to Norse-API for both');
    assert.equal(
      a?.searchId,
      ORIGINAL_SEARCH_ID,
      'the caller whose search it was',
    );
    // Outside a request no event can be recorded, so the joiner gets no searchId: never the first one's.
    assert.ok(b);
    assert.equal(b.searchId, undefined);
    assert.deepEqual(b.results, a?.results);

    // Metrics are unchanged by ISS-2955: the joined search still counts as a miss.
    await meterProvider.forceFlush();
    const requestsMetric = metricExporter
      .getMetrics()
      .flatMap((resource) => resource.scopeMetrics)
      .flatMap((scope) => scope.metrics)
      .find((metric) => metric.descriptor.name === 'norse.search.requests');
    assert.ok(requestsMetric, 'norse.search.requests was exported');
    assert.deepEqual(
      requestsMetric.dataPoints.map((point) => [
        point.attributes.cache_hit,
        point.value,
      ]),
      [['false', 2]],
    );
  } finally {
    globalThis.fetch = heldFetch;
  }
});
