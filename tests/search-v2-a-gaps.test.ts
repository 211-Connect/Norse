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
import { milesFrom } from '../src/app/(app)/features/search/utils/fold-miles';
import { buildV2Url } from '../src/app/(app)/features/search/v2/v2-request';
import { hitToResult } from '../src/app/(app)/features/search/v2/v2-results';
import { v2CallString } from '../src/app/(app)/features/search/v2/v2-seed';
import { searchResponsePins } from '../src/app/(app)/features/search/v2/v2-pins';
import { appConfigContext } from '../src/app/(app)/shared/context/app-config-context';

const API_PINS = [
  {
    id: 'a',
    lat: 47.6,
    lng: -122.3,
    name: 'Pantry A',
    service_at_location_id: 'sal-a',
    needs: ['N-FOD'],
  },
  {
    id: 'b',
    lat: 47.7,
    lng: -122.4,
    name: null,
    group_key: 'g1',
    needs: [],
  },
];

test('call string: a map search asks for pins, a page-only search does not', () => {
  const params = new URLSearchParams('query=food&page=2');
  assert.match(
    v2CallString(params, { includePins: true }),
    /include_pins=true/,
  );
  assert.doesNotMatch(v2CallString(params), /include_pins/);
});

test('call string: a page call alone (prefetch, load more, page probe) asks for no pins', () => {
  const params = new URLSearchParams('query=food&page=9');
  const call = v2CallString(params);
  assert.doesNotMatch(call, /include_pins/);
  assert.match(call, /page=9/);
});

test('route: include_pins is forwarded only as true', () => {
  const url = (value: string) =>
    new URL(
      buildV2Url(
        'http://api',
        new URLSearchParams(`query=food&include_pins=${value}`),
        'T-1',
      ),
    ).searchParams;
  assert.equal(url('true').get('include_pins'), 'true');
  assert.equal(url('false').has('include_pins'), false);
  assert.equal(url('1').has('include_pins'), false);
});

test('searchResponsePins: API pins become map pins, lng first', () => {
  assert.deepEqual(searchResponsePins({ pins: API_PINS }), [
    {
      id: 'a',
      resourceId: 'sal-a',
      name: 'Pantry A',
      address: '',
      coordinates: [-122.3, 47.6],
    },
    {
      id: 'b',
      resourceId: null,
      name: null,
      address: '',
      coordinates: [-122.4, 47.7],
      groupKey: 'g1',
    },
  ]);
});

test('searchResponsePins: absent pins and unusable pins are not zero pins', () => {
  assert.equal(searchResponsePins({}), undefined);
  assert.equal(searchResponsePins(null), undefined);
  const odd = [
    { id: 'x', lat: Number.NaN, lng: 1, name: null, needs: [] },
    API_PINS[0],
  ];
  assert.equal(searchResponsePins({ pins: odd })?.length, 1);
  assert.deepEqual(searchResponsePins({ pins: [] }), []);
});

test('hitToResult keeps distance_miles; milesFrom prefers it', () => {
  const near = hitToResult({ _id: 'h', _source: {}, distance_miles: 7.9 });
  assert.equal(near.distanceMiles, 7.9);
  assert.equal(milesFrom(null, near), 7.9);
  assert.equal(milesFrom([-122.3, 47.6], near), 7.9);
  const none = hitToResult({ _id: 'h2', _source: {} });
  assert.equal(none.distanceMiles, undefined);
  assert.equal(milesFrom(null, none), undefined);
});

test('milesFrom: inside the area (0) shows no distance; no API miles falls back to the search point', () => {
  const inside = hitToResult({ _id: 'h', _source: {}, distance_miles: 0 });
  assert.equal(milesFrom(null, inside), undefined);
  const point = {
    location: { type: 'Point', coordinates: [-122.3, 47.7] },
  } as never;
  const miles = milesFrom([-122.3, 47.6], point);
  assert.ok(miles !== undefined && miles > 6 && miles < 8);
});

const i18n = createInstance();
i18n.use(initReactI18next).init({ lng: 'en', resources: {}, initAsync: false });

function pinsSeenByMap(data: unknown, search: string) {
  let seen: unknown = 'unset';
  const Probe = () => {
    seen = useSearchResults().pins;
    return null;
  };
  const config = {
    tenantId: 'T-1',
    featureFlags: { enableV2Api: true },
    search: { resultsLimit: 25 },
  };
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  client.setQueryData(
    [
      'v2-search',
      'T-1',
      'en',
      v2CallString(new URLSearchParams(search), { includePins: true }),
    ],
    data,
  );
  const base = {
    results: [],
    totalResults: 0,
    isTotalCapped: false,
    pinsQuery: null,
    currentPage: 1,
    filters: {},
    sort: 'relevance',
    coordinates: null,
    region: null,
    regionMiles: 0,
  };
  renderToStaticMarkup(
    createElement(
      AppRouterContext.Provider,
      { value: {} as never },
      createElement(
        I18nextProvider,
        { i18n },
        createElement(
          QueryClientProvider,
          { client },
          createElement(
            appConfigContext.Provider,
            { value: config as never },
            createElement(
              PathnameContext.Provider,
              { value: '/search' },
              createElement(
                SearchParamsContext.Provider,
                { value: new URLSearchParams(search) as never },
                createElement(
                  SearchResultsProvider,
                  { value: base as never },
                  createElement(V2ResultsBridge, null, createElement(Probe)),
                ),
              ),
            ),
          ),
        ),
      ),
    ),
  );
  return seen;
}

const BODY = (pins?: unknown) => ({
  search: { hits: { total: 0, hits: [] } },
  intent: { query: 'food', needs: [], urgency: {} },
  clarification: { rules_version: 'r', questions: [] },
  model_version: null,
  rules_version: 'r',
  grouped_by: 'service',
  ...(pins !== undefined && { pins }),
});

test('bridge: the map reads pins from the search response', () => {
  const seen = pinsSeenByMap(BODY(API_PINS), 'query=food');
  assert.equal((seen as unknown[]).length, 2);
});

test('bridge: a response without pins leaves the /v2/search/pins fallback on', () => {
  assert.equal(pinsSeenByMap(BODY(), 'query=food'), undefined);
});
