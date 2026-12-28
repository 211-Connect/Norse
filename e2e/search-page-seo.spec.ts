import type { Page } from '@playwright/test';

import en from '../public/locales/en/landing-pages.json' with { type: 'json' };
import { getCurrentTenant } from './fixtures/tenants';
import {
  expect,
  getCanonicalHref,
  isSiteNoindex,
  isV2SearchEnabled,
  publicSiteUrl,
  test,
} from './helpers';
import { PAGE_LOAD_TIMEOUT_MS } from './timeouts';

/**
 * What a `/search` page tells search engines (docs/seo.md, "Search pages"),
 * on every tenant: anyone can write a link's `query_label`, `location` and
 * query text, so none of them may reach the title, the description or the
 * H1, and the canonical names only the codes and the region. Searches that
 * equal a landing page are in `landing-pages.spec.ts`.
 */
const SPAM = 'e2e spam';
const UNKNOWN_CODE = 'ZZ-9999';

const { taxonomy, areaSearch } = getCurrentTenant();
const { county, zip, address } = areaSearch;

const taxonomySearch = {
  query: taxonomy.code,
  query_type: 'taxonomy',
  query_label: `${SPAM} label`,
};

async function openSearch(
  page: Page,
  params: Record<string, string>,
  locale = 'en',
) {
  const prefix = locale === 'en' ? '' : `${locale}/`;
  const response = await page.goto(
    publicSiteUrl(`${prefix}search?${new URLSearchParams(params)}`),
    { timeout: PAGE_LOAD_TIMEOUT_MS, waitUntil: 'domcontentloaded' },
  );
  expect(response?.status()).toBe(200);
}

/** The H1, after checking that the tags agree with it and carry no spam. */
async function expectSafeTexts(page: Page): Promise<string> {
  const heading =
    (
      await page.getByRole('heading', { level: 1 }).first().textContent()
    )?.trim() ?? '';
  expect(heading).not.toBe('');
  const title = await page.title();
  expect(title.startsWith(heading), `"${title}" starts with the H1`).toBe(true);
  const metas = await page
    .locator(
      'meta[name="description"], meta[property="og:title"], meta[property="og:description"]',
    )
    .evaluateAll((tags) => tags.map((tag) => tag.getAttribute('content')));
  expect([heading, title, ...metas].join('\n')).not.toContain(SPAM);
  return heading;
}

/**
 * Names not cached yet have a second to arrive; that page goes without them
 * (docs/seo.md) and a later one has them. So open it again until it does.
 */
const onceNamesAreCached = (check: () => Promise<void>) =>
  expect(check).toPass({ timeout: PAGE_LOAD_TIMEOUT_MS });

test.describe('Search page titles and canonicals', () => {
  test('a taxonomy search is titled by its real topic and place', async ({
    page,
  }) => {
    await onceNamesAreCached(async () => {
      await openSearch(page, {
        ...taxonomySearch,
        location: `${SPAM} place`,
        region: county.regionId,
      });

      const heading = await expectSafeTexts(page);
      expect(heading).toContain(county.typed);
      expect(heading).not.toContain(en.search.results);
    });
  });

  test('a code nobody knows gets the generic title', async ({ page }) => {
    await openSearch(page, { ...taxonomySearch, query: UNKNOWN_CODE });

    expect(await expectSafeTexts(page)).toBe(en.search.results);
  });

  test('a text search gets the generic title', async ({ page }) => {
    await openSearch(page, {
      query: `${SPAM} text`,
      query_type: 'text',
      query_label: `${SPAM} label`,
      // Already checked for AI classification: no redirect to its options.
      sllc: '1',
    });

    expect(await expectSafeTexts(page)).toBe(en.search.results);
    await expect(page.locator('link[rel="canonical"]')).toHaveCount(0);
  });

  test('an address is in neither the title nor a canonical', async ({
    page,
  }) => {
    await openSearch(page, { ...taxonomySearch, location: address.typed });

    expect(await expectSafeTexts(page)).not.toContain(address.typed);
    expect(await page.title()).not.toContain(address.typed);
    await expect(page.locator('link[rel="canonical"]')).toHaveCount(0);
  });

  // A ZIP: no landing page is for one, so the search names itself.
  // The site owner wants search engines to list one clean address per topic and
  // ZIP, or nothing at all when the site is set to stay out of search engines.
  for (const locale of ['en', 'es'] as const) {
    test(`the canonical keeps only the codes and the region (${locale})`, async ({
      page,
    }) => {
      const prefix = locale === 'en' ? '' : `${locale}/`;
      const search = {
        ...taxonomySearch,
        location: zip.typed,
        region: zip.regionId,
        sort: 'distance',
        gclid: 'e2e',
      };
      const link = page.locator('link[rel="canonical"]');
      if (isSiteNoindex()) {
        await openSearch(page, search, locale);
        await expectSafeTexts(page);
        await expect(
          page.locator('meta[name="robots"]').first(),
        ).toHaveAttribute('content', /noindex/);
        await expect(link).toHaveCount(0);
        return;
      }
      // v1 has no canonical while the ZIP's name is missing.
      await onceNamesAreCached(async () => {
        await openSearch(page, search, locale);
        expect(await link.count()).toBe(1);
      });

      await expectSafeTexts(page);
      const canonical = new URL((await getCanonicalHref(page))!);
      expect(canonical.pathname).toBe(
        new URL(publicSiteUrl(`${prefix}search`)).pathname,
      );
      const { location, ...params } = Object.fromEntries(
        canonical.searchParams,
      );
      expect(location).toContain(zip.typed);
      expect(params).toEqual({
        query_type: 'taxonomy',
        // v1 finds nothing with `taxonomy`.
        [isV2SearchEnabled() ? 'taxonomy' : 'query']: taxonomy.code,
        region: zip.regionId,
      });
    });
  }

  test('a later page of a search has no canonical', async ({ page }) => {
    await openSearch(page, {
      ...taxonomySearch,
      location: zip.typed,
      region: zip.regionId,
      page: '2',
    });

    await expectSafeTexts(page);
    await expect(page.locator('link[rel="canonical"]')).toHaveCount(0);
  });
});
