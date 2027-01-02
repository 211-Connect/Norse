import assert from 'node:assert/strict';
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

import { appConfigContext } from '../src/app/(app)/shared/context/app-config-context';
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

async function placeLine({
  miles,
  region = '',
}: {
  miles: number;
  region?: string;
}) {
  const { SearchInlineBox } =
    await import('../src/app/(app)/shared/components/search/search-inline-box');
  const { MainSearchLayoutContextProvider } =
    await import('../src/app/(app)/shared/components/search/main-search-layout/main-search-layout-context');
  const { FilterPanelDistance } =
    await import('../src/app/(app)/features/search/components/filter/filter-panel-distance');
  const config = {
    tenantId: 'tenant-a',
    i18n: { defaultLocale: 'en', locales: ['en'] },
    featureFlags: { enableV2Api: true },
    search: { radiusOptions: [{ value: 5 }], facets: [], texts: {} },
    suggestions: [],
    header: {},
    newLayout: {},
  };
  const store = createStore();
  store.set(searchAtom, {
    ...store.get(searchAtom),
    searchLocation: '299 Minor Ave N, Seattle',
    searchCoordinates: [-122.3, 47.6],
    searchRegion: region,
    searchDistance: String(miles),
  });
  const wrap = (
    provider: unknown,
    props: object,
    child: ReturnType<typeof createElement>,
  ) => createElement(provider as never, props as never, child);
  const box = createElement(SearchInlineBox, {
    locationAside: createElement(FilterPanelDistance, {
      compact: true,
      className: 'contents',
    }),
  });
  const client = new QueryClient();
  const html = renderToStaticMarkup(
    wrap(
      QueryClientProvider,
      { client },
      wrap(
        Provider,
        { store },
        wrap(
          I18nextProvider,
          { i18n },
          wrap(
            appConfigContext.Provider,
            { value: config },
            wrap(
              AppRouterContext.Provider,
              { value: { push: () => undefined } },
              wrap(
                PathnameContext.Provider,
                { value: '/en/search' },
                wrap(
                  SearchParamsContext.Provider,
                  { value: new URLSearchParams('query=food') },
                  wrap(MainSearchLayoutContextProvider, {}, box),
                ),
              ),
            ),
          ),
        ),
      ),
    ),
  );
  client.clear();
  return html.slice(html.indexOf('data-testid="search-serving-sentence"'));
}

test('with no radius, Add a radius is a link in the text size of the place', async () => {
  const line = await placeLine({ miles: 0 });
  const trigger = line.match(
    /<button[^>]*id="distance-select[^"]*"[^>]*>/,
  )?.[0];
  assert.ok(trigger, line);
  assert.match(trigger, /text-primary/);
  assert.match(trigger, /underline/);
  assert.match(trigger, /text-sm/);
  assert.doesNotMatch(trigger, /class="[^"]*(?<!:)text-muted-foreground/);
  assert.doesNotMatch(trigger, /class="[^"]*(?<!:)\btext-xs\b/);
});

test('the comma stays with the place, so no line starts with it', async () => {
  const line = await placeLine({ miles: 5 });
  assert.match(line, /<\/button><span[^>]*>,<\/span><\/span>/);
  assert.equal(line.split('>,<').length - 1, 1);
});

test('an area keeps its "and places" words beside the radius', async () => {
  const line = await placeLine({ miles: 5, region: 'place:5363000' });
  assert.match(line, />and places</);
  assert.doesNotMatch(line, />,</);
});
