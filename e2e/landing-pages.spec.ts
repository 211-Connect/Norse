import {
  getCurrentTenantEnv,
  getLandingPagesFixtureForCurrentTenant,
} from './fixtures/tenants';
import {
  type LandingLevel,
  expect,
  findListedLandingPages,
  getCanonicalHref,
  getHreflangHrefs,
  getResultTotalNumber,
  getRobotsMeta,
  test,
  waitForSearchResultsSettled,
} from './helpers';
import { PAGE_LOAD_TIMEOUT_MS, UI_SHELL_TIMEOUT_MS } from './timeouts';

/**
 * SEO landing pages (docs/landing-pages.md): a topic's state, county and city
 * pages render with their search, SEO tags and links; the hub; another
 * locale's slug; refinements, pagination and unknown paths. Pages are found
 * through the HTML sitemap, so the spec follows the tenant's live pages.
 * Redirects of retired and low-result pages need the admin API: see
 * `e2e/cms/landing-pages.spec.ts`.
 *
 * The XML sitemap follows the deployment: dev hosts don't set
 * `NEXT_PUBLIC_ALLOW_SEARCH_ENGINES=true`, so they serve none, while the
 * HTML sitemap (a page for people, linked from the footer) still works.
 */
test.describe('Landing pages', () => {
  const fixture = getLandingPagesFixtureForCurrentTenant();
  test.skip(
    !fixture,
    'Landing pages are not on for this tenant/environment (no landingPages in e2e/fixtures/tenants.ts)',
  );
  const topicSlug = fixture?.topicSlug ?? '';

  // Found per test with the test's own page, which carries the Arcjet bypass.
  let pages: Partial<Record<LandingLevel, string>> = {};
  test.beforeEach(async ({ page }) => {
    pages = await findListedLandingPages(page, topicSlug);
  });

  for (const level of ['state', 'county', 'city'] as const) {
    test(`a ${level} page shows its search with SEO tags`, async ({ page }) => {
      const path = pages[level];
      test.skip(!path, `The HTML sitemap lists no ${level} page for the topic`);

      const response = await page.goto(path!, {
        timeout: PAGE_LOAD_TIMEOUT_MS,
        waitUntil: 'domcontentloaded',
      });
      expect(response?.status()).toBe(200);
      await waitForSearchResultsSettled(page);

      const h1 = page.getByRole('heading', { level: 1 });
      await expect(h1).toBeVisible({ timeout: UI_SHELL_TIMEOUT_MS });
      expect(await page.title()).toContain((await h1.textContent())?.trim());

      // The topic crumb links to the hub.
      await expect(
        page
          .getByTestId('landing-breadcrumbs')
          .locator(`a[href="/${topicSlug}"]`),
      ).toBeVisible();

      expect(new URL((await getCanonicalHref(page))!).pathname).toBe(path);
      const hreflang = await getHreflangHrefs(page);
      expect(new URL(hreflang['x-default']).pathname).toBe(path);
      // `x-default` plus each of the tenant's languages for search engines,
      // which may be English alone (docs/landing-pages.md).
      expect(Object.keys(hreflang).length).toBeGreaterThanOrEqual(2);

      await expect(page.locator('#search-container')).toBeVisible({
        timeout: UI_SHELL_TIMEOUT_MS,
      });
      if (level === 'state') {
        expect(await getResultTotalNumber(page)).toBeGreaterThan(0);
        await expect(page.getByTestId('landing-places')).toBeVisible();
      }
    });
  }

  test('the topic crumb opens the hub, which links to the regions', async ({
    page,
  }) => {
    const path = pages.city ?? pages.county ?? pages.state;
    test.skip(!path, 'The HTML sitemap lists no page for the topic');

    await page.goto(path!, {
      timeout: PAGE_LOAD_TIMEOUT_MS,
      waitUntil: 'domcontentloaded',
    });
    await page
      .getByTestId('landing-breadcrumbs')
      .locator(`a[href="/${topicSlug}"]`)
      .click();
    await expect(page).toHaveURL(new RegExp(`/${topicSlug}$`), {
      timeout: PAGE_LOAD_TIMEOUT_MS,
    });
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible({
      timeout: UI_SHELL_TIMEOUT_MS,
    });
    await expect(
      page.getByTestId('landing-places').locator(`a[href^="/${topicSlug}/"]`),
    ).not.toHaveCount(0);
  });

  test("another locale's address goes to this locale's", async ({
    page,
    request,
  }) => {
    // A city: other locales are not warmed, and its search is the quickest.
    const path = pages.city ?? pages.county ?? pages.state;
    test.skip(!path, 'The HTML sitemap lists no page for the topic');

    await page.goto(path!, {
      timeout: PAGE_LOAD_TIMEOUT_MS,
      waitUntil: 'domcontentloaded',
    });
    const spanish = (await getHreflangHrefs(page)).es;
    test.skip(!spanish, 'The page has no Spanish version');
    const spanishPath = new URL(spanish).pathname; // /es/<slug>/<place>
    const spanishSlugPath = spanishPath.replace(/^\/es/, '');
    test.skip(
      spanishSlugPath === path,
      'The topic has the same slug in Spanish',
    );

    // The language switcher keeps the path: English asked for the Spanish
    // slug is a temporary redirect to the English address.
    const response = await request.get(spanishSlugPath, { maxRedirects: 0 });
    expect(response.status()).toBe(307);
    expect(new URL(response.headers().location, page.url()).pathname).toBe(
      path,
    );

    const localized = await page.goto(spanishPath, {
      timeout: PAGE_LOAD_TIMEOUT_MS,
      waitUntil: 'domcontentloaded',
    });
    expect(localized?.status()).toBe(200);
    await expect(page.locator('html')).toHaveAttribute('lang', 'es');
  });

  test('a refined page is noindex with its canonical on the plain URL', async ({
    page,
  }) => {
    const path = pages.state;
    test.skip(!path, 'The HTML sitemap lists no state page for the topic');

    await page.goto(`${path}?sort=distance`, {
      timeout: PAGE_LOAD_TIMEOUT_MS,
      waitUntil: 'domcontentloaded',
    });
    expect(await getRobotsMeta(page)).toContain('noindex');
    expect(new URL((await getCanonicalHref(page))!).pathname).toBe(path);
  });

  test('the same search on /search points to the page, whatever its label says', async ({
    page,
  }) => {
    const path = pages.state;
    test.skip(!path, 'The HTML sitemap lists no state page for the topic');

    const query = new URLSearchParams({
      query: fixture!.taxonomyCode,
      query_label: 'e2e spam label',
      query_type: 'taxonomy',
      location: 'e2e spam place',
      region: `state:${fixture!.state}`,
    });
    await page.goto(`/search?${query}`, {
      timeout: PAGE_LOAD_TIMEOUT_MS,
      waitUntil: 'domcontentloaded',
    });
    expect(new URL((await getCanonicalHref(page))!).pathname).toBe(path);
    expect(new URL(page.url()).pathname).toBe('/search');
    const title = await page.title();
    expect(title).not.toContain('e2e spam');
    const heading = page.getByRole('heading', { level: 1 });
    expect(title).toContain((await heading.textContent())?.trim());
  });

  test('the XML sitemap is served only where search engines are allowed', async ({
    request,
  }) => {
    const response = await request.get('/sitemap.xml');
    if (getCurrentTenantEnv() === 'dev') {
      expect(response.status()).toBe(404);
      return;
    }
    expect(response.status()).toBe(200);
    expect(await response.text()).toContain('<sitemapindex');
  });

  test('a results page past the last one, and an unknown topic, are 404s', async ({
    request,
  }) => {
    const path = pages.state;
    test.skip(!path, 'The HTML sitemap lists no state page for the topic');

    expect((await request.get(`${path}?page=9999`)).status()).toBe(404);
    expect(
      (
        await request.get(`/no-such-topic-e2e/${path!.split('/').pop()}`)
      ).status(),
    ).toBe(404);
  });
});
