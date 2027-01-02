import assert from 'node:assert/strict';
import { test } from 'node:test';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createInstance } from 'i18next';
import { AppRouterContext } from 'next/dist/shared/lib/app-router-context.shared-runtime';
import {
  PathnameContext,
  SearchParamsContext,
} from 'next/dist/shared/lib/hooks-client-context.shared-runtime';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { I18nextProvider, initReactI18next } from 'react-i18next';

import { V2ResultsBridge } from '../src/app/(app)/features/search/components/v2-results-bridge';
import {
  SearchResultsProvider,
  useSearchResults,
} from '../src/app/(app)/features/search/context/search-results-context';
import { handlePinsRequest } from '../src/app/(app)/features/search/v2/v2-pins-handler';
import { V2SeedProvider } from '../src/app/(app)/features/search/v2/use-v2-search';
import { v2CallString } from '../src/app/(app)/features/search/v2/v2-seed';
import { cachePins } from '../src/app/(app)/shared/services/search-pins-service';
import { appConfigContext } from '../src/app/(app)/shared/context/app-config-context';

const V1_PINS_QUERY = 'query=food&query_type=text&locale=en';
const PAGE =
  'query=food&query_type=hybrid&needs=N-FOD-01,N-X&organization_id=org-1&geo_type=proximity&coords=-76.1,43.0&distance=10&filters[language][0]=es&page=3&sort=name&urgency=U-2';

const i18n = createInstance();
i18n.use(initReactI18next).init({ lng: 'en', resources: {}, initAsync: false });

function mapPinsQuery({
  page = PAGE,
  v2 = true,
  requireUserLocation = false,
  tab = '',
  responsePins = false,
  read = 'query' as 'query' | 'pins',
} = {}) {
  const needTabs = tab
    ? [
        { key: 'all_results', count: 1, hits: [] },
        ...(tab === 'all_results' ? [] : [{ key: tab, count: 1, hits: [] }]),
      ]
    : undefined;
  const address = tab ? `${page}&need_tab=${tab}` : page;
  const seed =
    responsePins || tab
      ? {
          tenantId: 'tenant-a',
          callString: v2CallString(new URLSearchParams(address), {
            includePins: true,
          }),
          fetchedAt: Date.now(),
          data: {
            search: { hits: { total: { value: 1 }, hits: [] } },
            need_tabs: needTabs,
            ...(responsePins && {
              pins: [{ id: 'a', lat: 43, lng: -76, name: 'n' }],
            }),
            clarification: { questions: [] },
          } as never,
        }
      : undefined;
  let seen: unknown;
  const Probe = () => {
    const results = useSearchResults();
    seen = read === 'pins' ? results.pins : results.pinsQuery;
    return null;
  };
  const config = {
    tenantId: 'tenant-a',
    featureFlags: { enableV2Api: v2, requireUserLocation },
    search: { resultsLimit: 25 },
  };
  const base = {
    results: [],
    totalResults: 0,
    isTotalCapped: false,
    pinsQuery: V1_PINS_QUERY,
    currentPage: 1,
    filters: {},
    sort: 'relevance',
    coordinates: null,
    region: null,
  };
  renderToStaticMarkup(
    createElement(
      AppRouterContext.Provider,
      { value: {} as never },
      createElement(
        QueryClientProvider,
        { client: new QueryClient() },
        createElement(
          I18nextProvider,
          { i18n },
          createElement(
            appConfigContext.Provider,
            { value: config as never },
            createElement(
              PathnameContext.Provider,
              { value: '/en/search' },
              createElement(
                SearchParamsContext.Provider,
                { value: new URLSearchParams(address) },
                createElement(
                  SearchResultsProvider,
                  { value: base as never },
                  createElement(V2SeedProvider, {
                    seed,
                    children: createElement(
                      V2ResultsBridge,
                      null,
                      createElement(Probe),
                    ),
                  }),
                ),
              ),
            ),
          ),
        ),
      ),
    ),
  );
  return seen as string | null | undefined;
}

test('v2 map pins ask the v2 route with the same search as the v2 list', () => {
  const query = mapPinsQuery();
  assert.ok(query);
  const pins = new URLSearchParams(query);
  assert.equal(pins.get('v2'), '1');
  assert.equal(pins.get('locale'), 'en');
  const list = new URLSearchParams(v2CallString(new URLSearchParams(PAGE)));
  for (const key of [
    'query',
    'needs',
    'organization_id',
    'geo_type',
    'coords',
    'distance',
    'filters[language][0]',
  ]) {
    assert.equal(pins.get(key), list.get(key), key);
  }
  for (const key of ['page', 'sort', 'query_type']) {
    assert.equal(pins.has(key), false, key);
  }
});

test('v2 map pins carry the open need tab, so they are the places of the list', () => {
  const pins = new URLSearchParams(mapPinsQuery({ tab: 'N-FOD' }) ?? '');
  assert.equal(pins.get('need_tab'), 'N-FOD');
  assert.equal(pins.get('needs'), 'N-FOD-01');
  assert.equal(pins.has('tabs'), false);
});

test('v2 map pins carry no tab on All results', () => {
  for (const tab of ['', 'all_results']) {
    const pins = new URLSearchParams(mapPinsQuery({ tab }) ?? '');
    assert.equal(pins.has('need_tab'), false, tab);
  }
});

test('v2 map pins come with the list answer only on All results', () => {
  const pinsOf = (tab: string) =>
    mapPinsQuery({ tab, responsePins: true, read: 'pins' }) as unknown;
  assert.equal((pinsOf('') as unknown[]).length, 1);
  assert.equal(pinsOf('N-FOD'), undefined);
});

test('v2 map pins: a taxonomy link sends the code the list sends, not the text', () => {
  const pins = new URLSearchParams(
    mapPinsQuery({
      page: 'query=BD-1800&query_label=Food&query_type=taxonomy',
    }) ?? '',
  );
  assert.equal(pins.get('taxonomy'), 'BD-1800');
  assert.equal(pins.has('query'), false);
});

test('v2 map pins: none before the required place', () => {
  assert.equal(
    mapPinsQuery({ page: 'query=food', requireUserLocation: true }),
    null,
  );
});

test('a v1 tenant keeps the v1 pins query', () => {
  assert.equal(mapPinsQuery({ v2: false }), V1_PINS_QUERY);
});

test('a v2 results page with no search text asks for v2 pins', () => {
  assert.match(mapPinsQuery({ page: '' }) ?? '', /^v2=1&/);
});

test('one map load on v2 calls /v2/search/pins once and v1 pins zero times', async () => {
  const upstream: URL[] = [];
  let v1Calls = 0;
  const search = new URLSearchParams(mapPinsQuery() ?? '');
  const result = await handlePinsRequest(
    { nextUrl: { search: `?${search}`, searchParams: search } },
    {
      apiUrl: 'http://api',
      getApiKey: async () => 'key',
      log: { warn: () => undefined },
      fetch: (async (input: RequestInfo | URL) => {
        upstream.push(new URL(String(input)));
        return Response.json({ total: 0, truncated: false, pins: [] });
      }) as typeof fetch,
      getConfig: async () =>
        ({
          tenantId: 'tenant-a',
          featureFlags: { enableV2Api: true },
          search: {},
          i18n: { locales: ['en'], defaultLocale: 'en' },
        }) as never,
      findV1Pins: async () => {
        v1Calls += 1;
        return [];
      },
      cachePins,
      parseQuery: (text) => Object.fromEntries(new URLSearchParams(text)),
    },
  );
  assert.equal(result.status, 200);
  assert.equal(v1Calls, 0);
  assert.equal(upstream.length, 1);
  assert.equal(upstream[0].pathname, '/v2/search/pins');
  assert.equal(upstream[0].searchParams.get('organization_id'), 'org-1');
});
