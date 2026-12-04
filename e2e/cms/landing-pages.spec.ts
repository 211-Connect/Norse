/**
 * Landing-page redirects a visitor cannot find on their own
 * (docs/landing-pages.md, "Old URLs keep working" and "Coverage"): a retired
 * page's 308, an old address's 308, and a low-result page's 307 to a bigger
 * area with its notice. The pages are found through the admin REST API as a
 * super-admin, then requested on the tenant's public host.
 *
 * Dev CMS only (never production), for tenants with a `landingPages`
 * fixture. Read-only: nothing is saved. A test skips when the tenant has no
 * page in that state (for example no minimum set, so nothing redirects).
 */
import { type APIRequestContext, type Page } from '@playwright/test';

import {
  getBaseUrlForCurrentTenant,
  getLandingPagesFixtureForCurrentTenant,
} from '../fixtures/tenants';
import { expect, loginToCms, test } from '../helpers';
import { PAGE_LOAD_TIMEOUT_MS, UI_SHELL_TIMEOUT_MS } from '../timeouts';
import { CMS_SUPER_ADMIN, cmsSkipReason } from './users';

const fixture = getLandingPagesFixtureForCurrentTenant();

test.skip(!!cmsSkipReason, cmsSkipReason);
test.skip(
  !fixture,
  'Landing pages are not on for this tenant/environment (no landingPages in e2e/fixtures/tenants.ts)',
);

/** The tenant's public site; the project's base URL is the CMS. */
const appOrigin = new URL(
  process.env.E2E_BASE_URL || getBaseUrlForCurrentTenant(),
).origin;

type LandingPageDoc = {
  id: number;
  tenant: string;
  placeSlug: string;
  coverageTarget?: number | null;
};

/** The first landing page matching `where` (REST query string), or null. */
async function findPage(
  page: Page,
  where: string,
): Promise<LandingPageDoc | null> {
  const response = await page.request.get(
    `/api/landing-pages?${where}&limit=1&depth=0`,
  );
  expect(response.ok()).toBe(true);
  const { docs } = (await response.json()) as { docs: LandingPageDoc[] };
  return docs[0] ?? null;
}

/** A page's address in the default locale: its current one, or an old one. */
async function findPath(
  page: Page,
  pageId: number,
  current: boolean,
): Promise<string | null> {
  const response = await page.request.get(
    `/api/landing-page-slugs?where[page][equals]=${pageId}` +
      `&where[locale][equals]=en&where[current][equals]=${current}&limit=1&depth=0`,
  );
  expect(response.ok()).toBe(true);
  const { docs } = (await response.json()) as { docs: { path: string }[] };
  return docs[0] ? `/${docs[0].path}` : null;
}

/** The public host's answer to `path`, without following redirects. */
async function requestPublic(request: APIRequestContext, path: string) {
  const response = await request.get(`${appOrigin}${path}`, {
    maxRedirects: 0,
  });
  const location = response.headers().location;
  return {
    status: response.status(),
    target: location ? new URL(location, appOrigin) : null,
  };
}

test.describe('Landing page redirects', () => {
  /** `where[tenant]…` for the tenant's pages: the CMS serves several. */
  let ofTenant = '';

  test.beforeEach(async ({ page }) => {
    await loginToCms(page, CMS_SUPER_ADMIN);
    const any = await findPage(
      page,
      `where[regionState][equals]=${fixture!.state}`,
    );
    test.skip(!any, `No landing page in ${fixture!.state}`);
    ofTenant = `where[tenant][equals]=${any!.tenant}`;
  });

  test('a retired city page redirects permanently to a live page', async ({
    page,
    request,
  }) => {
    const retired = await findPage(
      page,
      `${ofTenant}&where[status][equals]=retired&where[regionType][equals]=place`,
    );
    test.skip(!retired, 'No retired city page');
    const path = await findPath(page, retired!.id, true);
    test.skip(!path, 'The retired page has no English address');

    const { status, target } = await requestPublic(request, path!);
    expect(status).toBe(308);
    const landed = await page.goto(target!.href, {
      timeout: PAGE_LOAD_TIMEOUT_MS,
      waitUntil: 'domcontentloaded',
    });
    expect(landed?.ok()).toBe(true);
  });

  test("an old address redirects permanently to the page's current one", async ({
    page,
    request,
  }) => {
    const response = await page.request.get(
      `/api/landing-page-slugs?${ofTenant}&where[current][equals]=false` +
        '&where[locale][equals]=en&limit=1&depth=0',
    );
    const { docs } = (await response.json()) as {
      docs: { path: string; page: number }[];
    };
    test.skip(docs.length === 0, 'No old address');
    const current = await findPath(page, docs[0].page, true);
    test.skip(!current, 'The page has no current English address');

    const { status, target } = await requestPublic(request, `/${docs[0].path}`);
    expect(status).toBe(308);
    expect(target!.pathname).toBe(current);
  });

  for (const level of ['place', 'county'] as const) {
    test(`a ${level === 'place' ? 'city' : 'county'} page with too few results sends visitors to a bigger area`, async ({
      page,
      request,
    }) => {
      const thin = await findPage(
        page,
        `${ofTenant}&where[status][equals]=live&where[visibility][equals]=redirect&where[regionType][equals]=${level}`,
      );
      test.skip(!thin, 'No page redirects for too few results');
      const [path, targetPath] = await Promise.all([
        findPath(page, thin!.id, true),
        findPath(page, thin!.coverageTarget!, true),
      ]);

      // Temporary, so search engines check the address again later.
      const { status, target } = await requestPublic(request, path!);
      expect(status).toBe(307);
      expect(target!.pathname).toBe(targetPath);
      expect(target!.searchParams.get('from')).toBe(thin!.placeSlug);

      await page.goto(target!.href, {
        timeout: PAGE_LOAD_TIMEOUT_MS,
        waitUntil: 'domcontentloaded',
      });
      await expect(page.getByTestId('landing-low-results-notice')).toBeVisible({
        timeout: UI_SHELL_TIMEOUT_MS,
      });
      // The canonical leaves `from` out.
      const canonical = await page
        .locator('link[rel="canonical"]')
        .getAttribute('href');
      expect(new URL(canonical!).pathname).toBe(targetPath);
      expect(new URL(canonical!).search).toBe('');
    });
  }
});
