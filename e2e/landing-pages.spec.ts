import type { Page } from '@playwright/test';

import {
  type TenantKey,
  getCurrentTenant,
  getCurrentTenantEnv,
  getCurrentTenantKey,
  getLandingPagesFixtureForCurrentTenant,
} from './fixtures/tenants';
import {
  type LandingLevel,
  collectSiteErrors,
  expect,
  expectKnownProductFault,
  expectPageUrl,
  expectV2Results,
  findListedLandingPages,
  getCanonicalHref,
  getHreflangHrefs,
  getResultTotalNumber,
  getRobotsMeta,
  isSearchResourceDetailUrl,
  isSearchSubmittedUrl,
  isV2SearchEnabled,
  openSearchDialog,
  searchFromHome,
  test,
  topicSearchLinkSel,
  waitForSearchResultsSettled,
} from './helpers';
import {
  PAGE_LOAD_TIMEOUT_MS,
  PRESENCE_PROBE_TIMEOUT_MS,
  SEARCH_NAV_TIMEOUT_MS,
  UI_SHELL_TIMEOUT_MS,
} from './timeouts';

/**
 * SEO landing pages (docs/landing-pages.md): a topic's state, county and city
 * pages render with their search, SEO tags and links; the hub; another
 * locale's slug; refinements, pagination and unknown paths. Pages are found
 * through the HTML sitemap, so the spec follows the tenant's live pages.
 * Redirects of retired and low-result pages need the admin API: see
 * `e2e/cms/landing-pages.spec.ts`.
 *
 * The v2 blocks cover what a visitor does on a v2 site's landing pages (home,
 * topics, SEO pages) at phone and computer width; v1 sites skip them.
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

/** Taxonomy code of a home topic that leads to an empty search. */
const KNOWN_EMPTY_TOPIC: Partial<Record<TenantKey, string>> = {
  WA: 'HH-0500.2500-250',
  DUPAGE: 'HH-0500.2500-250',
};

const VIEWPORTS = [
  { name: 'phone', width: 390, height: 844 },
  { name: 'computer', width: 1280, height: 800 },
];

/** The home page, or the Topics page where the home page has no topics. */
async function openTopics(page: Page) {
  await page.goto('/', { timeout: PAGE_LOAD_TIMEOUT_MS });
  const links = page.locator(topicSearchLinkSel);
  const onHome = await links
    .first()
    .waitFor({ timeout: UI_SHELL_TIMEOUT_MS })
    .then(
      () => true,
      () => false,
    );
  if (!onHome) {
    await page.goto('/topics', { timeout: PAGE_LOAD_TIMEOUT_MS });
  }
  await expect(links.first(), 'the site lists its topics').toBeVisible({
    timeout: UI_SHELL_TIMEOUT_MS,
  });
  return links;
}

async function hrefsOf(links: ReturnType<Page['locator']>) {
  const hrefs = await links.evaluateAll((anchors) =>
    anchors.map((anchor) => anchor.getAttribute('href') ?? ''),
  );
  return [...new Set(hrefs)];
}

/** At rest the results page shows a phone icon; a tap on it lists the lines. */
async function expectEmergencyNumbers(page: Page) {
  const link911 = page.locator('a[href="tel:911"]').filter({ visible: true });
  const phone = page.getByTestId('emergency-phone').filter({ visible: true });
  await expect(link911.or(phone).first(), 'a way to call 911').toBeVisible({
    timeout: UI_SHELL_TIMEOUT_MS,
  });
  await expect(async () => {
    if ((await link911.count()) === 0) await phone.click();
    await expect(link911.first()).toBeVisible({
      timeout: PRESENCE_PROBE_TIMEOUT_MS,
    });
  }).toPass({ timeout: UI_SHELL_TIMEOUT_MS });
  for (const number of ['911', '988']) {
    await expect(
      page.locator(`a[href="tel:${number}"]`).filter({ visible: true }).first(),
      `a call link for ${number}`,
    ).toBeVisible({ timeout: UI_SHELL_TIMEOUT_MS });
  }
}

test.describe('v2 home and topics', () => {
  test.skip(!isV2SearchEnabled(), 'This site runs v1 search');
  const { testLocation, broadQuery } = getCurrentTenant();

  for (const { name, ...viewport } of VIEWPORTS) {
    test.describe(`on a ${name}`, () => {
      test.use({ viewport });

      test('home loads with its search box and no error', async ({ page }) => {
        const errors = collectSiteErrors(page);
        await openTopics(page);
        await page.goto('/', { timeout: PAGE_LOAD_TIMEOUT_MS });
        await expect(page.getByTestId('search-trigger').first()).toBeVisible({
          timeout: UI_SHELL_TIMEOUT_MS,
        });
        expect(errors).toEqual([]);
      });

      test('the search popup on home offers 911 and 988', async ({ page }) => {
        await page.goto('/', { timeout: PAGE_LOAD_TIMEOUT_MS });
        await openSearchDialog(page);
        await expectEmergencyNumbers(page);
      });

      test('a topic link opens a v2 search with results', async ({ page }) => {
        const errors = collectSiteErrors(page);
        const links = await openTopics(page);
        await links.first().click();
        await expectPageUrl(page, isSearchSubmittedUrl);
        await expectV2Results(page, testLocation);
        expect(errors).toEqual([]);
      });

      test('the home search box starts a v2 search', async ({ page }) => {
        await page.goto('/', { timeout: PAGE_LOAD_TIMEOUT_MS });
        await searchFromHome(page, broadQuery, testLocation);
        await expectV2Results(page, testLocation);
        expect(new URL(page.url()).searchParams.get('query')).toBe(broadQuery);
      });
    });
  }

  test('every topic link opens a v2 search with results', async ({ page }) => {
    const hrefs = await hrefsOf(await openTopics(page));
    const failed: string[] = [];
    for (const href of hrefs) {
      await page.goto(href, {
        timeout: PAGE_LOAD_TIMEOUT_MS,
        waitUntil: 'domcontentloaded',
      });
      await expectV2Results(page, testLocation).catch(async () => {
        const empty = await page.getByTestId('no-results-card').isVisible();
        failed.push(`${href} (${empty ? 'no results' : 'did not load'})`);
      });
    }
    const emptyTopic = KNOWN_EMPTY_TOPIC[getCurrentTenantKey()];
    const isKnown = (failure: string) =>
      !!emptyTopic && failure.includes(emptyTopic);
    const message = `topic links without v2 results, of ${hrefs.length}`;
    expect(
      failed.filter((failure) => !isKnown(failure)),
      message,
    ).toEqual([]);
    if (emptyTopic) {
      await expectKnownProductFault(
        () => expect(failed, message).toEqual([]),
        'the GED Classes topic link finds nothing near the site',
        /GED%20Classes&query_type=taxonomy \(no results\)/,
      );
    }
  });

  test('every call and text link on home has a number', async ({ page }) => {
    await openTopics(page);
    await page.goto('/', { timeout: PAGE_LOAD_TIMEOUT_MS });
    await expect(page.getByTestId('search-trigger').first()).toBeVisible({
      timeout: UI_SHELL_TIMEOUT_MS,
    });
    const hrefs = await hrefsOf(
      page.locator('a[href^="tel:"], a[href^="sms:"]'),
    );
    test.skip(hrefs.length === 0, 'The home page has no call or text button');
    for (const href of hrefs) {
      expect(href).toMatch(/^(tel|sms):\+?[\d() .-]{3,}/);
    }
  });
});

test.describe('v2 landing pages', () => {
  const fixture = getLandingPagesFixtureForCurrentTenant();
  test.skip(!isV2SearchEnabled(), 'This site runs v1 search');
  test.skip(!fixture, 'Landing pages are not on for this tenant/environment');
  const { testLocation, broadQuery } = getCurrentTenant();

  let pages: Partial<Record<LandingLevel, string>> = {};
  test.beforeEach(async ({ page }) => {
    pages = await findListedLandingPages(page, fixture?.topicSlug ?? '');
  });

  async function openLandingPage(page: Page, level: LandingLevel) {
    const path = pages[level];
    expect(path, `the HTML sitemap lists a ${level} page`).toBeDefined();
    await page.goto(path!, {
      timeout: PAGE_LOAD_TIMEOUT_MS,
      waitUntil: 'domcontentloaded',
    });
    await expectV2Results(page, testLocation);
    return path!;
  }

  for (const { name, ...viewport } of VIEWPORTS) {
    test.describe(`on a ${name}`, () => {
      test.use({ viewport });

      test('a city page shows its heading over v2 results with no error', async ({
        page,
      }) => {
        const errors = collectSiteErrors(page);
        await openLandingPage(page, 'city');
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
        await expect(page.getByTestId('landing-breadcrumbs')).toBeVisible();
        expect(errors).toEqual([]);
      });

      test('911 and 988 are one tap away', async ({ page }) => {
        await openLandingPage(page, 'city');
        await expectEmergencyNumbers(page);
      });

      test('a result opens its page and Back returns', async ({ page }) => {
        const path = await openLandingPage(page, 'city');
        await page.getByTestId('resource-link').first().click();
        await expectPageUrl(page, isSearchResourceDetailUrl);
        await page.goBack();
        await expectPageUrl(page, (url) => url.pathname === path);
        await expectV2Results(page, testLocation);
      });

      test('the search box starts a new v2 search', async ({ page }) => {
        await openLandingPage(page, 'city');
        const input = page.getByTestId('search-inline-input').first();
        // Text typed before the box is live is replaced by the page's search.
        await expect(async () => {
          await input.click();
          await input.fill(broadQuery);
          await input.press('Enter');
          await expect(page).toHaveURL(
            (url) =>
              isSearchSubmittedUrl(url) &&
              url.searchParams.get('query') === broadQuery,
            { timeout: PRESENCE_PROBE_TIMEOUT_MS },
          );
        }).toPass({ timeout: SEARCH_NAV_TIMEOUT_MS });
        await expectV2Results(page, testLocation);
      });
    });
  }

  test('every region link opens a page with results', async ({
    page,
    request,
  }) => {
    test.skip(!pages.state, 'The HTML sitemap lists no state page');
    await openLandingPage(page, 'state');
    const hrefs = await hrefsOf(
      page.getByTestId('landing-places').getByRole('link'),
    );
    expect(hrefs.length).toBeGreaterThan(0);
    const failed: string[] = [];
    for (const href of hrefs) {
      const response = await request.get(href, {
        timeout: PAGE_LOAD_TIMEOUT_MS,
      });
      const html = await response.text();
      if (!response.ok() || !html.includes('data-testid="resource-link"')) {
        failed.push(`${response.status()} ${href}`);
      }
    }
    expect(failed, `region links without results, of ${hrefs.length}`).toEqual(
      [],
    );
  });
});
