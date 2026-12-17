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
import { useCrisis } from '../src/app/(app)/features/search/v2/use-crisis';
import { useV2Search } from '../src/app/(app)/features/search/v2/use-v2-search';
import { v2CallString } from '../src/app/(app)/features/search/v2/v2-seed';
import { appConfigContext } from '../src/app/(app)/shared/context/app-config-context';

const i18n = createInstance();
i18n.use(initReactI18next).init({ lng: 'en', resources: {}, initAsync: false });

const EMERGENCY = {
  id: 'emergency',
  type: 'emergency',
  placement: 'popup',
  stem: 'Are you in danger?',
  options: [],
  multi_select: false,
  allow_other: false,
  none_of_these: false,
};
const NEED = {
  ...EMERGENCY,
  id: 'need',
  type: 'need',
  placement: 'with_results',
};

const answerWith = (questions: unknown[]) => ({
  search: {
    hits: { total: { value: 1 }, hits: [{ _id: 'a', _source: {} }] },
  },
  pins: [{ id: 'a', lat: 47.6, lng: -122.3, name: 'A', needs: [] }],
  intent: { query: 'text', needs: [], urgency: {} },
  clarification: { rules_version: 'r', questions },
  model_version: null,
  rules_version: 'r',
});

function pageState(
  search: string,
  {
    answer,
    requireUserLocation = true,
  }: { answer?: unknown; requireUserLocation?: boolean } = {},
) {
  const seen = {} as {
    search: ReturnType<typeof useV2Search>;
    crisis: ReturnType<typeof useCrisis>['view'];
    list: ReturnType<typeof useSearchResults>;
  };
  const Probe = () => {
    seen.search = useV2Search();
    seen.crisis = useCrisis().view;
    seen.list = useSearchResults();
    return null;
  };
  const config = {
    tenantId: 'T-1',
    featureFlags: { enableV2Api: true, requireUserLocation },
    search: { resultsLimit: 25 },
  };
  const client = new QueryClient();
  if (answer) {
    const call = v2CallString(new URLSearchParams(search), 400, {
      includePins: true,
    });
    client.setQueryData(['v2-search', 'T-1', 'en', call], answer);
  }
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
    [V2ResultsBridge, {}],
  ] as [FunctionComponent<object>, object][];
  renderToStaticMarkup(
    providers.reduceRight<ReactNode>(
      (children, [type, props]) => createElement(type, props, children),
      createElement(Probe),
    ),
  );
  return seen;
}

test('a required place that is missing does not stop the search that finds a crisis, nor show the page as loading', () => {
  const { search } = pageState('query=kill+myself');
  assert.equal(search.placeBlocked, true);
  assert.equal(search.fetchStatus, 'fetching');
  assert.equal(search.isFetching, false);
});

test('without the required place, a crisis answer shows the crisis and no service', () => {
  const { search, crisis, list } = pageState('query=kill+myself', {
    answer: answerWith([EMERGENCY, NEED]),
  });
  assert.equal(crisis, 'high');
  assert.deepEqual(
    search.data?.clarification.questions.map((q) => q.id),
    ['emergency'],
  );
  assert.deepEqual(list.results, []);
  assert.equal(list.totalResults, 0);
  assert.equal(list.pins?.length ?? 0, 0);
});

test('without the required place, a soft crisis signal still asks about danger', () => {
  const soft = { ...EMERGENCY, placement: 'with_results' };
  const { crisis, list } = pageState('query=hopeless', {
    answer: answerWith([soft, NEED]),
  });
  assert.equal(crisis, 'medium');
  assert.deepEqual(list.results, []);
});

test('without the required place, a declined crisis does not come back', () => {
  const { crisis, list } = pageState('query=kill+myself&crisis=no', {
    answer: answerWith([EMERGENCY, NEED]),
  });
  assert.equal(crisis, 'none');
  assert.deepEqual(list.results, []);
});

test('without the required place, an ordinary answer stays off the page', () => {
  const { search, crisis, list } = pageState('query=food', {
    answer: answerWith([NEED]),
  });
  assert.equal(search.data, undefined);
  assert.equal(crisis, 'none');
  assert.deepEqual(list.results, []);
});

test('with a place, or where no place is required, the whole answer is used', () => {
  const answer = answerWith([EMERGENCY, NEED]);
  for (const state of [
    pageState('query=kill+myself&location=Omaha&coords=-96,41.2', { answer }),
    pageState('query=kill+myself', { answer, requireUserLocation: false }),
  ]) {
    assert.equal(state.search.data, answer);
    assert.equal(state.crisis, 'high');
    assert.equal(state.list.results.length, 1);
  }
});
