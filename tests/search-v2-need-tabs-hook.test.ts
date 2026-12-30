import { registerHooks } from 'node:module';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createInstance } from 'i18next';
import { AppRouterContext } from 'next/dist/shared/lib/app-router-context.shared-runtime';
import {
  PathnameContext,
  SearchParamsContext,
} from 'next/dist/shared/lib/hooks-client-context.shared-runtime';
import { createElement, type FunctionComponent, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { I18nextProvider, initReactI18next } from 'react-i18next';

import { V2ResultsBridge } from '../src/app/(app)/features/search/components/v2-results-bridge';
import {
  SearchResultsProvider,
  useSearchResults,
} from '../src/app/(app)/features/search/context/search-results-context';
import { useLoadedPages } from '../src/app/(app)/features/search/v2/use-loaded-pages';
import { useTabbedResults } from '../src/app/(app)/features/search/v2/use-tabbed-results';
import { v2CallString } from '../src/app/(app)/features/search/v2/v2-seed';
import { appConfigContext } from '../src/app/(app)/shared/context/app-config-context';

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === 'next/font/google') {
      return {
        url: 'data:text/javascript,export const Open_Sans = () => ({ className: "", variable: "" })',
        shortCircuit: true,
      };
    }
    if (specifier === 'next/image') {
      return {
        url: 'data:text/javascript,export default () => null',
        shortCircuit: true,
      };
    }
    return nextResolve(specifier, context);
  },
});

const i18n = createInstance();
i18n.use(initReactI18next).init({ lng: 'en', resources: {}, initAsync: false });

const hit = (id: string, needs: string[]) => ({
  _id: id,
  _source: {},
  matched_needs: needs,
});
const food = [hit('food-1', ['N-FOD']), hit('food-2', ['N-FOD'])];
const all = [hit('home-1', ['N-HOU']), food[0]];
const tab = (key: string, count: number, hits: unknown[], extra = {}) => ({
  key,
  count,
  hits,
  ...extra,
});

const ANSWER = {
  search: { hits: { total: { value: 9 }, hits: all } },
  need_tabs: [
    tab('all_results', 9, all),
    tab('N-FOD', 7, food),
    tab('N-HOU', 4, [all[0]]),
  ],
  pins: [],
  intent: { query: 'text', needs: [], urgency: {} },
  clarification: { rules_version: 'r', questions: [] },
  model_version: null,
  rules_version: 'r',
};

function pageState(search: string, bridge = true, list?: ReactNode) {
  const seen = {} as {
    tabs: ReturnType<typeof useTabbedResults>;
    list: ReturnType<typeof useSearchResults>;
    pages: ReturnType<typeof useLoadedPages>;
  };
  const Probe = () => {
    seen.tabs = useTabbedResults();
    seen.list = useSearchResults();
    seen.pages = useLoadedPages();
    return null;
  };
  const config = {
    tenantId: 'T-1',
    featureFlags: { enableV2Api: true },
    search: { resultsLimit: 2 },
    i18n: { defaultLocale: 'en', locales: ['en'] },
  };
  const client = new QueryClient();
  const call = v2CallString(new URLSearchParams(search), { includePins: true });
  client.setQueryData(['v2-search', 'T-1', 'en', call], ANSWER);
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
  const providers = [
    [I18nextProvider, { i18n }],
    [QueryClientProvider, { client }],
    [appConfigContext.Provider, { value: config }],
    [AppRouterContext.Provider, { value: {} }],
    [PathnameContext.Provider, { value: '/search' }],
    [SearchParamsContext.Provider, { value: new URLSearchParams(search) }],
    [SearchResultsProvider, { value: base }],
    ...(bridge ? [[V2ResultsBridge, {}]] : []),
  ] as [FunctionComponent<object>, object][];
  renderToStaticMarkup(
    providers.reduceRight<ReactNode>(
      (children, [type, props]) => createElement(type, props, children),
      bridge ? createElement(Probe) : list!,
    ),
  );
  return seen;
}

const ids = (results: { _id: string }[]) => results.map((r) => r._id);

test('the open tab, its cards and its pages are known on the first draw', () => {
  const { tabs, list, pages } = pageState('query=food&need_tab=N-FOD');
  assert.equal(tabs.activeTab, 'N-FOD');
  assert.deepEqual(ids(tabs.results), ['food-1', 'food-2']);
  assert.deepEqual(ids(list.results), ['food-1', 'food-2']);
  assert.equal(tabs.scopedTotal, 7);
  assert.equal(pages.tab, 'N-FOD');
  assert.equal(pages.hasMore, true);
});

test('All results keeps the whole list and no tab pages', () => {
  const { tabs, list, pages } = pageState('query=food&need_tab=all_results');
  assert.equal(tabs.activeTab, 'all_results');
  assert.deepEqual(ids(list.results), ['home-1', 'food-1']);
  assert.equal(tabs.scopedTotal, null);
  assert.equal(pages.tab, undefined);
});

test('a landing page draws its list with no search bridge above it', async () => {
  const { RenderResultsV2 } =
    await import('@/app/(app)/features/search/components/render-results-v2');
  const list = createElement(RenderResultsV2, { cardLayout: {} as never });
  assert.doesNotThrow(() => pageState('query=food', false, list));
});
