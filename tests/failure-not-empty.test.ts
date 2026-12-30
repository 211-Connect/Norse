import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { test } from 'node:test';

import { AppRouterContext } from 'next/dist/shared/lib/app-router-context.shared-runtime';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

import { withCache } from '../src/utilities/withCache';

process.env.API_URL = 'https://services.test.invalid/norse-api/v1';

const stubs: Record<string, string> = {
  'next/font/google': 'export const Open_Sans=()=>({className:""})',
  'next/dynamic': 'export default () => () => null',
  'next/link': 'export default () => null',
  'next/image': 'export default () => null',
};

registerHooks({
  resolve: (specifier, context, next) =>
    stubs[specifier]
      ? {
          url: `data:text/javascript,${encodeURIComponent(stubs[specifier])}`,
          shortCircuit: true,
        }
      : next(specifier, context),
});

const TENANT = 'tenant-1';
await withCache(
  `tenant:${TENANT}`,
  async () => ({ api: { apiKey: 'test-key' } }),
  { memory: true, redis: false },
);

let apiStatus = 500;
let apiBody: unknown = {};
let apiCalls = 0;
const realFetch = globalThis.fetch;
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = input instanceof Request ? input.url : String(input);
  if (!url.startsWith('https://services.test.invalid')) {
    return realFetch(input, init);
  }
  apiCalls += 1;
  return new Response(JSON.stringify(apiBody), {
    status: apiStatus,
    headers: { 'content-type': 'application/json' },
  });
}) as typeof fetch;

function apiAnswers(status: number, body: unknown = {}) {
  apiStatus = status;
  apiBody = body;
  apiCalls = 0;
}

const { getSearchSuggestions } =
  await import('../src/app/(app)/shared/services/search-suggestions-service');
const { findResources } =
  await import('../src/app/(app)/shared/services/search-service');

test('a failed suggestion call is not cached, so the next call asks again', async () => {
  const ask = () =>
    getSearchSuggestions('food', { locale: 'en', tenantId: TENANT });

  apiAnswers(500);
  assert.deepEqual(await ask(), { taxonomies: [], organizations: [] });

  apiAnswers(200, { taxonomies: [{ code: 'BD' }], organizations: [] });
  assert.deepEqual((await ask()).taxonomies, [{ code: 'BD' }]);
  assert.equal(apiCalls, 1);
});

const search = () =>
  findResources({ query: 'food' }, 'en', 1, 10, TENANT, 'postgres' as never);

test('a failed v1 search says it failed', async () => {
  apiAnswers(500);
  assert.equal((await search())?.failed, true);
});

test('a malformed v1 answer says it failed', async () => {
  apiAnswers(200, {});
  assert.equal((await search())?.failed, true);
});

test('a v1 search with no matches is not a failure', async () => {
  apiAnswers(200, { search: { hits: { total: { value: 0 }, hits: [] } } });
  const result = await search();
  assert.equal(result?.failed, undefined);
  assert.equal(result?.totalResults, 0);
});

async function renderResults(failed: boolean) {
  const { RenderResults } =
    await import('../src/app/(app)/features/search/components/render-results');
  const { SearchResultsProvider } =
    await import('../src/app/(app)/features/search/context/search-results-context');
  const { appConfigContext } =
    await import('../src/app/(app)/shared/context/app-config-context');
  const appConfig = {
    search: { texts: {} },
    featureFlags: {},
    contact: {},
  };
  return renderToStaticMarkup(
    createElement(
      AppRouterContext.Provider,
      { value: {} as never },
      createElement(
        appConfigContext.Provider,
        { value: appConfig as never },
        createElement(
          SearchResultsProvider,
          { value: { results: [], failed, coordinates: null } as never },
          createElement(RenderResults, { cardLayout: [] as never }),
        ),
      ),
    ),
  );
}

test('the v1 list shows the error card for a failed search, not "no results"', async () => {
  const html = await renderResults(true);
  assert.match(html, /data-testid="v2-search-error"/);
  assert.doesNotMatch(html, /no_results/);
});

test('the v1 list shows "no results" for a search with no matches', async () => {
  const html = await renderResults(false);
  assert.match(html, /no_results/);
  assert.doesNotMatch(html, /v2-search-error/);
});

test('favorite lists that fail to load are not an empty set of lists', async () => {
  const { getFavoriteLists } =
    await import('../src/app/(app)/shared/serverActions/favorites/getFavoriteLists');
  apiAnswers(500);
  assert.equal(await getFavoriteLists(TENANT), null);
});

test('only a refused directory read is "not found"; an outage stays a failure', async () => {
  const { nullWhenRefused } =
    await import('../src/app/(app)/shared/utils/nullWhenRefused');
  assert.equal(nullWhenRefused({ status: 404 }), null);
  assert.throws(() => nullWhenRefused({ status: 500 }));
  assert.throws(() => nullWhenRefused(new TypeError('fetch failed')));
});
