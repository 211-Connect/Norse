// Every rendered link carries exactly one locale prefix. Google crawled ~300 `/es/es/search?…` 404s on
// search.211md.org: from v2.5.0 to v2.29.0 pagination built `${usePathname()}?…&page=N`, the pathname already
// held `/es`, and LocalizedLink prefixed it again. These render the real components with a Spanish page.
import assert from 'node:assert/strict';
import { test } from 'node:test';

import i18next from 'i18next';
import {
  PathnameContext,
  SearchParamsContext,
} from 'next/dist/shared/lib/hooks-client-context.shared-runtime';
import { createElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { I18nextProvider, initReactI18next } from 'react-i18next';

import { CustomPagination } from '../src/app/(app)/shared/components/custom-pagination';
import { LocalizedLink } from '../src/app/(app)/shared/components/LocalizedLink';
import { appConfigContext } from '../src/app/(app)/shared/context/app-config-context';
import type { AppConfig } from '../src/types/appConfig';

const TAXONOMY_SEARCH =
  'query=HH-0500.8000-150%2CPH-3500&query_label=HH-0500.8000-150&query_type=taxonomy&distance=25';

async function renderAs(
  locale: string,
  pathname: string,
  search: string,
  node: ReactNode,
): Promise<string> {
  const i18n = i18next.createInstance();
  await i18n.use(initReactI18next).init({ lng: locale, resources: {} });
  const appConfig = {
    i18n: { defaultLocale: 'en', locales: ['en', 'es'] },
  } as unknown as AppConfig;

  return renderToStaticMarkup(
    createElement(
      I18nextProvider,
      { i18n },
      createElement(
        appConfigContext.Provider,
        { value: appConfig },
        createElement(
          PathnameContext.Provider,
          { value: pathname },
          createElement(
            SearchParamsContext.Provider,
            { value: new URLSearchParams(search) as never },
            node,
          ),
        ),
      ),
    ),
  );
}

const hrefs = (html: string) =>
  [...html.matchAll(/href="([^"]*)"/g)].map(([, href]) =>
    href.replace(/&amp;/g, '&'),
  );

/** Resolve an href the way a browser (or Googlebot) does from the page it is on. */
const resolve = (href: string, page: string) =>
  new URL(href, `https://search.211md.org${page}`).pathname;

test('Spanish search pagination links resolve to /es/search, never /es/es/search', async () => {
  const page = `/es/search?${TAXONOMY_SEARCH}&page=2`;
  const html = await renderAs(
    'es',
    '/es/search',
    `${TAXONOMY_SEARCH}&page=2`,
    createElement(CustomPagination, {
      total: 12,
      totalResults: 120,
      activePage: 2,
      siblings: 1,
      boundaries: 1,
    }),
  );

  const links = hrefs(html);
  assert.ok(links.length >= 3, `expected page links, got ${html}`);
  for (const href of links) {
    assert.equal(resolve(href, page), '/es/search', `page link ${href}`);
    assert.match(href, /query_type=taxonomy/);
  }
  // page 1 (Previous and "1"), page 3 (Next) and the last page are all there.
  for (const n of [1, 3, 12]) {
    assert.ok(
      links.some(
        (href) =>
          new URL(href, 'https://x/').searchParams.get('page') === String(n),
      ),
      `a link to page ${n}`,
    );
  }
});

test('LocalizedLink adds the locale to an unprefixed path exactly once', async () => {
  const html = await renderAs(
    'es',
    '/es',
    '',
    createElement(LocalizedLink, {
      href: `/search?${TAXONOMY_SEARCH}`,
      children: 'x',
    }),
  );
  assert.deepEqual(hrefs(html), [`/es/search?${TAXONOMY_SEARCH}`]);
});

for (const href of [
  `/es/search?${TAXONOMY_SEARCH}`, // already prefixed, e.g. built from usePathname() or a CMS link
  '/es/search/0b3c2c55-5f5d-4c1e-9d41-6c1f0f1d6a11', // a resource page
  '/es', // the Spanish home page
  '/en/search?query=food', // an explicit link to another enabled locale
  '/fr/search?query=food', // a locale Norse knows but this tenant has not enabled
]) {
  test(`LocalizedLink leaves an href that already carries the locale alone: ${href}`, async () => {
    const html = await renderAs(
      'es',
      '/es',
      '',
      createElement(LocalizedLink, { href, children: 'x' }),
    );
    assert.deepEqual(hrefs(html), [href]);
  });
}

test('LocalizedLink does not mistake a path that merely starts with the locale letters for a prefix', async () => {
  const html = await renderAs(
    'es',
    '/es',
    '',
    createElement(LocalizedLink, { href: '/espanol-guide', children: 'x' }),
  );
  assert.deepEqual(hrefs(html), ['/es/espanol-guide']);
});

test('LocalizedLink leaves default-locale links unprefixed', async () => {
  const html = await renderAs(
    'en',
    '/search',
    '',
    createElement(LocalizedLink, {
      href: `/search?${TAXONOMY_SEARCH}`,
      children: 'x',
    }),
  );
  assert.deepEqual(hrefs(html), [`/search?${TAXONOMY_SEARCH}`]);
});
