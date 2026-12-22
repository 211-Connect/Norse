import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, test } from 'node:test';

import {
  breadcrumbJsonLd,
  landingAlternates,
  redirectHref,
} from '../src/app/(app)/features/landing-pages/lib/seo';
import { localizedLandingHref } from '../src/app/(app)/features/landing-pages/lib/slugs';
import { landingSitemapUrls } from '../src/app/(app)/features/landing-pages/lib/xmlSitemap';
import { resourceUrlsetXml } from '../src/app/(app)/features/resource-sitemap/lib/resourceSitemap';
import { resourceCanonicalUrl } from '../src/app/(app)/features/resource/seo/resourceSeo';

const origin = 'https://mn.gov/adresources';
const paths = {
  en: 'food/hennepin-county-mn',
  es: 'comida/hennepin-county-mn',
};

/**
 * MBOA serves every page with a trailing slash and redirects the rest, so an
 * address told to search engines without one costs them a redirect.
 */
describe('with trailing slashes on', () => {
  let before: string | undefined;
  beforeEach(() => {
    before = process.env.NEXT_PUBLIC_WITH_TRAILING_SLASHES;
    process.env.NEXT_PUBLIC_WITH_TRAILING_SLASHES = 'true';
  });
  afterEach(() => {
    if (before === undefined)
      delete process.env.NEXT_PUBLIC_WITH_TRAILING_SLASHES;
    else process.env.NEXT_PUBLIC_WITH_TRAILING_SLASHES = before;
  });

  test('landing hrefs, in every locale', () => {
    assert.equal(
      localizedLandingHref(paths.en, 'en', 'en'),
      '/food/hennepin-county-mn/',
    );
    assert.equal(
      localizedLandingHref(paths.es, 'es', 'en'),
      '/es/comida/hennepin-county-mn/',
    );
  });

  test('sitemap entries and their language versions', () => {
    const [en, es] = landingSitemapUrls(
      { entries: [{ id: '1', paths, lastModified: '2026-12-22' }] },
      { origin, defaultLocale: 'en' },
    );
    assert.equal(en.loc, `${origin}/food/hennepin-county-mn/`);
    assert.equal(es.loc, `${origin}/es/comida/hennepin-county-mn/`);
    assert.equal(en.alternates['x-default'], en.loc);
  });

  test('canonical keeps the slash before the page number', () => {
    const { canonical } = landingAlternates({
      origin,
      locale: 'en',
      defaultLocale: 'en',
      alternates: paths,
      page: 2,
    });
    assert.equal(canonical, `${origin}/food/hennepin-county-mn/?page=2`);
  });

  test('redirects to a landing page or a stored path go straight there', () => {
    assert.equal(redirectHref(paths.en, 'en', 'en'), `/${paths.en}/`);
    assert.equal(
      redirectHref('/search?query=food', 'es', 'en', 'page=2'),
      '/es/search/?query=food&page=2',
    );
  });

  test("the last breadcrumb is the page's own address", () => {
    const path = localizedLandingHref(paths.en, 'en', 'en');
    const { itemListElement } = JSON.parse(
      breadcrumbJsonLd([{ label: 'Food' }], origin, path),
    );
    assert.equal(itemListElement[0].item, `${origin}/${paths.en}/`);
  });

  test('resource pages: sitemap and canonical agree', () => {
    const canonical = resourceCanonicalUrl({
      protocol: 'https',
      host: 'mn.gov',
      locale: 'en',
      defaultLocale: 'en',
      id: 'ABC',
    });
    assert.equal(canonical, 'https://mn.gov/search/abc/');
    assert.match(
      resourceUrlsetXml([['abc', null]], 'https://mn.gov'),
      /<loc>https:\/\/mn\.gov\/search\/abc\/<\/loc>/,
    );
  });
});
