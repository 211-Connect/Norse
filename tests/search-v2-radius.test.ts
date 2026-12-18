import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { test } from 'node:test';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createInstance } from 'i18next';
import { createStore, Provider } from 'jotai';
import { AppRouterContext } from 'next/dist/shared/lib/app-router-context.shared-runtime';
import {
  PathnameContext,
  SearchParamsContext,
} from 'next/dist/shared/lib/hooks-client-context.shared-runtime';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { I18nextProvider, initReactI18next } from 'react-i18next';

import { SearchResultsProvider } from '../src/app/(app)/features/search/context/search-results-context';
import { areaHref } from '../src/app/(app)/features/search/utils/radius';
import { appConfigContext } from '../src/app/(app)/shared/context/app-config-context';
import { radiusLead } from '../src/app/(app)/shared/lib/radius-phrase';
import { DISTANCE_SELECT_TRIGGER_ID } from '../src/app/(app)/shared/lib/aria-constants';
import { searchAtom } from '../src/app/(app)/shared/store/search';

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === 'next/font/google') {
      return {
        url: 'data:text/javascript,export const Open_Sans = () => ({ className: "", variable: "" })',
        shortCircuit: true,
      };
    }
    return nextResolve(specifier, context);
  },
});

const i18n = createInstance();
i18n.use(initReactI18next).init({ lng: 'en', resources: {}, initAsync: false });

const ADDRESS = 'query=food&query_type=hybrid&coords=-76.1,43.0&distance=10';
const TENANT_VALUES = [{ value: 5 }, { value: 10 }];

const components = async () => ({
  ...(await import('../src/app/(app)/features/search/components/results-sort-v2')),
  ...(await import('../src/app/(app)/features/search/components/filter/filter-panel-distance')),
});

async function render({
  v2 = true,
  page = ADDRESS,
  radiusOptions = TENANT_VALUES as { value: number }[],
  region = null as string | null,
  coordinates = [-76.1, 43.0] as number[] | null,
} = {}) {
  const { ResultsSortV2, FilterPanelDistance } = await components();
  const config = {
    tenantId: 'tenant-a',
    i18n: { defaultLocale: 'en', locales: ['en'] },
    featureFlags: { enableV2Api: v2 },
    search: { radiusOptions, facets: [], resultsLimit: 25, texts: {} },
    header: {},
    newLayout: {},
  };
  const results = {
    results: [],
    totalResults: 0,
    isTotalCapped: false,
    pinsQuery: null,
    currentPage: 1,
    filters: {},
    sort: 'relevance',
    coordinates,
    region,
  };
  const store = createStore();
  store.set(searchAtom, {
    ...store.get(searchAtom),
    query: 'food',
    queryType: 'hybrid',
    searchDistance: '10',
    searchCoordinates: coordinates ?? [],
    searchRegion: region ?? '',
  });
  const tree = (child: ReturnType<typeof createElement>) =>
    renderToStaticMarkup(
      createElement(
        QueryClientProvider,
        { client: new QueryClient() },
        createElement(
          Provider,
          { store },
          createElement(
            I18nextProvider,
            { i18n },
            createElement(
              appConfigContext.Provider,
              { value: config as never },
              createElement(
                AppRouterContext.Provider,
                { value: { push: () => undefined } as never },
                createElement(
                  PathnameContext.Provider,
                  { value: '/en/search' },
                  createElement(
                    SearchParamsContext.Provider,
                    { value: new URLSearchParams(page) },
                    createElement(
                      SearchResultsProvider,
                      { value: results as never },
                      child,
                    ),
                  ),
                ),
              ),
            ),
          ),
        ),
      ),
    );
  const count = (html: string) =>
    html.split(`id="${DISTANCE_SELECT_TRIGGER_ID}"`).length - 1;
  const besideSort = tree(createElement(ResultsSortV2));
  const panel = tree(createElement(FilterPanelDistance, {}));
  return {
    besideSort,
    beside: count(besideSort),
    panel: count(panel),
  };
}

test('v2 search: the radius dropdown sits in the filter panel, as on v1, and not beside Sort', async () => {
  for (const options of [
    {},
    { region: 'place:1772000' },
    { radiusOptions: [] },
    { page: 'coords=-76.1,43.0' },
  ]) {
    const out = await render(options);
    assert.deepEqual([out.beside, out.panel], [0, 1]);
  }
  assert.match((await render()).besideSort, /id="sort-select"/);
});

test('area choice: changes written to the URL, back on page 1', () => {
  const href = areaHref(
    '/search',
    new URLSearchParams('query=food&page=3&distance=5&region=place:1772000'),
    { distance: '10', town: 'off' },
  );
  const params = new URL(href, 'http://x').searchParams;
  assert.deepEqual(
    ['distance', 'town', 'page', 'query', 'region'].map((k) => params.get(k)),
    ['10', 'off', null, 'food', 'place:1772000'],
  );
});

test('wiring: the filter panel has no radius control of its own', () => {
  const panel = readFileSync(
    'src/app/(app)/features/search/components/filter/filter-panel.tsx',
    'utf8',
  );
  assert.match(panel, /<FilterPanelDistance/);
  assert.doesNotMatch(panel, /SearchLocationActions|DistanceSelect /);
});

test('v1 tenant: the radius control stays in the filter panel only', async () => {
  const out = await render({ v2: false });
  assert.equal(out.panel, 1);
});

test('the map sentence joins the place and the limit with "and"', () => {
  for (const region of [
    'place:5363000',
    'county:53033',
    'zip:98101',
    'state:WA',
  ]) {
    assert.equal(radiusLead(region, 0)?.fallback, 'and');
    assert.equal(radiusLead(region, 10)?.fallback, 'and places');
  }
  assert.equal(radiusLead(null, 10)?.fallback, 'and');
  assert.equal(radiusLead(null, 0), null);
});
