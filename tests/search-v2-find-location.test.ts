import assert from 'node:assert/strict';
import i18next from 'i18next';
import { initReactI18next } from 'react-i18next';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { test } from 'node:test';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createStore, Provider } from 'jotai';
import { AppRouterContext } from 'next/dist/shared/lib/app-router-context.shared-runtime';
import {
  PathnameContext,
  SearchParamsContext,
} from 'next/dist/shared/lib/hooks-client-context.shared-runtime';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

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

const ENGLISH_COMMON = 'public/locales/en/common.json';

const read = (file: string) => readFileSync(`src/app/(app)/${file}`, 'utf8');

async function locationRow(searchLocation: string) {
  await i18next.use(initReactI18next).init({
    lng: 'en',
    defaultNS: 'common',
    interpolation: { escapeValue: false },
    resources: {
      en: { common: JSON.parse(readFileSync(ENGLISH_COMMON, 'utf8')) },
    },
  });
  const { LandingLocation } =
    await import('../src/app/(app)/features/search/components/landing-location');
  const store = createStore();
  store.set(searchAtom, { ...store.get(searchAtom), searchLocation });
  const wrap = (
    provider: unknown,
    props: object,
    child: ReturnType<typeof createElement>,
  ) => createElement(provider as never, props as never, child);
  const row = createElement(LandingLocation, {
    onEverywhere: () => undefined,
    onReplacing: () => undefined,
  });
  return renderToStaticMarkup(
    wrap(
      QueryClientProvider,
      { client: new QueryClient() },
      wrap(
        Provider,
        { store },
        wrap(
          appConfigContext.Provider,
          { value: { featureFlags: {}, search: {} } },
          wrap(
            AppRouterContext.Provider,
            { value: { push: () => undefined } },
            wrap(
              PathnameContext.Provider,
              { value: '/en/find' },
              wrap(
                SearchParamsContext.Provider,
                { value: new URLSearchParams() },
                row,
              ),
            ),
          ),
        ),
      ),
    ),
  );
}

test('the location button stands on the find page with and without a place', async () => {
  for (const place of ['', 'Everywhere']) {
    assert.match(
      await locationRow(place),
      /<button[^>]*data-testid="landing-location-change"[^>]*>Add your location</,
    );
  }
  const placed = await locationRow('Seattle, WA');
  assert.match(placed, /Near Seattle, WA/);
  assert.match(
    placed,
    /<button[^>]*data-testid="landing-location-change"[^>]*>Change</,
  );
});

test('find page suggestions open below the location button', () => {
  const landing = read('features/search/components/search-landing.tsx');
  assert.match(landing, /listClassName="order-last"/);
  assert.match(landing, /<form\s+className="contents"/);
});

test('the opened search box lists suggestions after the place line', () => {
  const box = read('shared/components/search/search-inline-box.tsx');
  assert.ok(
    box.indexOf('data-slot="place-controls"') < box.indexOf('{suggestionList}'),
    'the suggestion list comes before the place line',
  );
});
