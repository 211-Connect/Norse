import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { join } from 'node:path';
import { test } from 'node:test';

import i18next from 'i18next';
import { createElement, type ComponentType } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { I18nextProvider, initReactI18next } from 'react-i18next';

const fontStub =
  'data:text/javascript,export const Open_Sans=()=>({className:""})';

registerHooks({
  resolve: (specifier, context, next) =>
    specifier === 'next/font/google'
      ? { url: fontStub, shortCircuit: true }
      : next(specifier, context),
});

const locale = (lang: string, file: string) =>
  JSON.parse(
    readFileSync(
      join(process.cwd(), 'public/locales', lang, `${file}.json`),
      'utf8',
    ),
  );

const renderWith = async (
  featureFlags: Record<string, boolean>,
  filters: Record<string, unknown>,
  Component: ComponentType,
) => {
  const { appConfigContext } =
    await import('../src/app/(app)/shared/context/app-config-context');
  const { SearchResultsProvider } =
    await import('../src/app/(app)/features/search/context/search-results-context');
  const { AppRouterContext } =
    await import('next/dist/shared/lib/app-router-context.shared-runtime');
  const { SearchParamsContext } =
    await import('next/dist/shared/lib/hooks-client-context.shared-runtime');
  const i18n = i18next.createInstance();
  await i18n.use(initReactI18next).init({
    lng: 'en',
    resources: { en: { 'page-search': { filters: 'Filtros' } } },
  });
  const appConfig = {
    featureFlags,
    search: { facets: [] },
    i18n: { defaultLocale: 'en', locales: ['en'] },
  };
  return renderToStaticMarkup(
    createElement(
      I18nextProvider,
      { i18n },
      createElement(
        appConfigContext.Provider,
        { value: appConfig as never },
        createElement(
          AppRouterContext.Provider,
          { value: {} as never },
          createElement(
            SearchParamsContext.Provider,
            { value: new URLSearchParams() as never },
            createElement(
              SearchResultsProvider,
              { value: { filters, coordinates: undefined } as never },
              createElement(Component),
            ),
          ),
        ),
      ),
    ),
  );
};

const virtualAddress = async (enableV2Api: boolean) => {
  const { AddressComponent } =
    await import('../src/app/(app)/features/resource/components/resource-components/address');
  return renderWith({ enableV2Api }, {}, () =>
    createElement(AddressComponent, {
      resource: { id: '1', name: 'Online', virtual: true } as never,
      withIcon: true,
    }),
  );
};

const blueVirtual = /text-primary"[^>]*><div[^>]*>Virtual/;

test('a virtual card with no address shows Virtual in blue only where v2 is on', async () => {
  const v1 = await virtualAddress(false);
  const v2 = await virtualAddress(true);
  assert.match(v1, /Virtual/);
  assert.doesNotMatch(v1, blueVirtual);
  assert.match(v2, blueVirtual);
});

test('the autocomplete show-more and the +N answers chip have text in en and es', () => {
  for (const lang of ['en', 'es']) {
    const common = locale(lang, 'common');
    assert.ok(common.v2_more_answers?.includes('{{count}}'), `${lang} chip`);
    assert.ok(common.autocomplete?.show_more, `${lang} show_more`);
  }
});

test('the filter column takes its name from the filters key', async () => {
  const { FilterColumnV2 } =
    await import('../src/app/(app)/features/search/components/filter/filter-column-v2');
  const html = await renderWith({ showAgeFilter: true }, {}, FilterColumnV2);
  assert.match(html, /aria-label="Filtros"/);
});

test('the shell drops the filter-column offset when the column is absent', async () => {
  const { useHasFilterColumn } =
    await import('../src/app/(app)/features/search/components/filter/filter-column-v2');
  const probe = (
    flags: Record<string, boolean>,
    filters: Record<string, unknown>,
  ) =>
    renderWith(flags, filters, () =>
      createElement('i', null, String(useHasFilterColumn())),
    );
  assert.match(await probe({}, {}), /false/);
  assert.match(await probe({ showAgeFilter: true }, {}), /true/);
  assert.match(await probe({}, { a: [] }), /true/);
});

test('the shell applies the 16rem filter offset only when the column exists', () => {
  const shell = readFileSync(
    join(
      process.cwd(),
      'src/app/(app)/features/search/components/search-page-shell-v2.tsx',
    ),
    'utf8',
  );
  assert.match(
    shell,
    /hasFilterColumn\s*&&\s*'min-\[1400px\]:md:\[--filter-col:16rem\]'/,
  );
});
