import type { Route } from '@playwright/test';

import { getGuidesFixtureForCurrentTenant } from './fixtures/tenants';
import {
  chooseFirstGuideArea,
  expect,
  expectPdfDownload,
  getGuideDialog,
  goHome,
  gotoGuidesPage,
  isServerAction,
  makeGuideAndDownload,
  openGuideFromCard,
  test,
} from './helpers';
import {
  PAGE_LOAD_TIMEOUT_MS,
  PRESENCE_PROBE_TIMEOUT_MS,
  UI_SHELL_TIMEOUT_MS,
} from './timeouts';

const escapeRegExp = (text: string) =>
  text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** The saved search location cookie the guides read (docs/guides.md). */
const REGION_ID_COOKIE = 'user-pref-region-id';

/**
 * Printable guides (docs/guides.md): the Guides page, making and
 * downloading a guide, share links, the home page section and ready-made
 * guides. Guides and areas are read from the live Guides page, so the spec
 * follows the tenant's templates. Making a guide runs real searches in
 * Norse-API; the first listed area of the first guide must have services.
 */
test.describe('Printable guides', () => {
  const fixture = getGuidesFixtureForCurrentTenant();
  test.skip(
    !fixture,
    'Guides are not on for this tenant/environment (no guides in e2e/fixtures/tenants.ts)',
  );

  test('a guide downloads as a PDF for the chosen area', async ({ page }) => {
    await gotoGuidesPage(page);
    await openGuideFromCard(page, page.getByTestId('guide-card').first());
    await chooseFirstGuideArea(page);

    const { download, places } = await makeGuideAndDownload(page, () =>
      getGuideDialog(page).getByTestId('guide-download').click(),
    );
    await expectPdfDownload(download);
    expect(places).toBeGreaterThan(0);
  });

  test('Customize offers the three layouts, phone book first', async ({
    page,
  }) => {
    await gotoGuidesPage(page);
    await openGuideFromCard(page, page.getByTestId('guide-card').first());
    const dialog = getGuideDialog(page);
    await dialog.getByRole('button', { name: /customi[sz]e/i }).click();
    const layout = dialog.getByTestId('guide-layout');
    await expect(layout).toHaveAttribute('data-layout', 'line-listing');
    await layout.click();
    await expect(page.getByRole('option')).toHaveCount(3);
    await page.getByRole('option').last().click();
    await expect(layout).toHaveAttribute('data-layout', 'full-listing');
  });

  test('a share link opens the guide on its area; closing drops the link', async ({
    page,
  }) => {
    await gotoGuidesPage(page);
    const card = page.getByTestId('guide-card').first();
    const guideId = await card.getAttribute('data-guide');
    await openGuideFromCard(page, card);
    const areaId = await chooseFirstGuideArea(page);

    const query = `?${new URLSearchParams({ guide: guideId!, area: areaId })}`;
    await gotoGuidesPage(page, query);
    const dialog = getGuideDialog(page);
    await expect(dialog).toBeVisible({ timeout: UI_SHELL_TIMEOUT_MS });
    await expect(dialog.getByTestId('guide-area')).toHaveAttribute(
      'data-area',
      areaId,
    );

    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await expect(page).toHaveURL(/\/guides$/, {
      timeout: PAGE_LOAD_TIMEOUT_MS,
    });
  });

  test('a failed network ends the making state with an error', async ({
    page,
  }) => {
    await gotoGuidesPage(page);
    await openGuideFromCard(page, page.getByTestId('guide-card').first());
    await chooseFirstGuideArea(page);
    await page.route('**/*', (route) =>
      isServerAction(route.request())
        ? route.abort('internetdisconnected')
        : route.fallback(),
    );

    const dialog = getGuideDialog(page);
    await dialog.getByTestId('guide-download').click();
    await expect(dialog.getByTestId('guide-error')).toBeVisible({
      timeout: UI_SHELL_TIMEOUT_MS,
    });
    await expect(dialog.getByTestId('guide-making')).toBeHidden();
  });

  test('a late result of a closed guide changes nothing', async ({ page }) => {
    await gotoGuidesPage(page);
    const cards = page.getByTestId('guide-card');
    test.skip((await cards.count()) < 2, 'Needs two guides');
    await openGuideFromCard(page, cards.first());
    await chooseFirstGuideArea(page);
    const held: Route[] = [];
    await page.route('**/*', (route) =>
      isServerAction(route.request())
        ? void held.push(route)
        : route.fallback(),
    );

    const dialog = getGuideDialog(page);
    await dialog.getByTestId('guide-download').click();
    await expect.poll(() => held.length).toBe(1);
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await openGuideFromCard(page, cards.nth(1));
    let lateDownloads = 0;
    page.on('download', () => {
      lateDownloads += 1;
    });
    const action = held[0].request();
    await held[0].continue();
    await (await action.response())?.finished();
    await page.waitForTimeout(PRESENCE_PROBE_TIMEOUT_MS);
    expect(lateDownloads).toBe(0);

    await expect(dialog.getByTestId('guide-download')).toBeVisible();
    await expect(dialog.getByTestId('guide-ready')).toBeHidden();
    await expect(dialog.getByTestId('guide-error')).toBeHidden();
  });

  test('the home page shows the guides', async ({ page }) => {
    test.skip(!fixture?.onHome, 'The home page section is hidden here');
    await goHome(page);
    const section = page.getByTestId('home-guides');
    await expect(section).toBeVisible({ timeout: UI_SHELL_TIMEOUT_MS });
    await expect(section.getByTestId('guide-card').first()).toBeVisible();
  });

  test.describe('Ready-made guides', () => {
    // Listed by the nightly check (docs/guides.md, "Ready-made guides"):
    // read from the Guides page per test, and skipped where none are listed
    // yet, e.g. a new environment before the first run.
    let areaId = '';
    test.beforeEach(async ({ page }) => {
      await gotoGuidesPage(page);
      const area = page.getByTestId('ready-made-area').first();
      test.skip(
        (await page.getByTestId('ready-made-guides').count()) === 0,
        'No ready-made guides are listed yet',
      );
      areaId = (await area.getAttribute('data-area')) ?? '';
    });

    test('a ready-made guide downloads in one click', async ({ page }) => {
      const area = page.locator(
        `[data-testid="ready-made-area"][data-area="${areaId}"]`,
      );
      const link = area.getByTestId('ready-made-guide').first();

      const { download, places } = await makeGuideAndDownload(page, () =>
        link.click(),
      );
      await expectPdfDownload(download);
      expect(places).toBeGreaterThan(0);
      // Downloaded in place: the link's own address is never followed.
      await expect(page).toHaveURL(/\/guides(#ready-made)?$/);
    });

    test('a ready-made guide has its own page that downloads the PDF', async ({
      page,
    }) => {
      const link = page
        .locator(`[data-testid="ready-made-area"][data-area="${areaId}"]`)
        .getByTestId('ready-made-guide')
        .first();
      // Search engines follow the link: /guides/{guide-slug}/{area-slug}.
      const href = (await link.getAttribute('href')) ?? '';
      expect(href).toMatch(/\/guides\/[a-z0-9-]+\/[a-z0-9-]+$/);

      await page.goto(href, { timeout: PAGE_LOAD_TIMEOUT_MS });
      await expect(page.locator('h1')).toBeVisible();
      await expect(page.getByTestId('guide-page-place').first()).toBeVisible();
      await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
        'href',
        new RegExp(`${escapeRegExp(href)}$`),
      );

      const { download, places } = await makeGuideAndDownload(page, () =>
        page.getByTestId('guide-page-download').click(),
      );
      await expectPdfDownload(download);
      expect(places).toBeGreaterThan(0);
    });

    test('the HTML sitemap lists the guide pages', async ({ page }) => {
      const href =
        (await page
          .locator(`[data-testid="ready-made-area"][data-area="${areaId}"]`)
          .getByTestId('ready-made-guide')
          .first()
          .getAttribute('href')) ?? '';
      await page.goto('/sitemap', { timeout: PAGE_LOAD_TIMEOUT_MS });
      await expect(
        page.getByTestId('sitemap-guides').locator(`a[href="${href}"]`),
      ).toBeVisible();
    });

    test("a one-search section's See more opens that search on the area", async ({
      page,
    }) => {
      const href =
        (await page
          .locator(`[data-testid="ready-made-area"][data-area="${areaId}"]`)
          .getByTestId('ready-made-guide')
          .first()
          .getAttribute('href')) ?? '';
      await page.goto(href, { timeout: PAGE_LOAD_TIMEOUT_MS });
      const seeMore = page.getByTestId('guide-page-see-more');
      test.skip(
        (await seeMore.count()) === 0,
        'This guide has no one-search section',
      );
      const target = new URL(
        (await seeMore.first().getAttribute('href')) ?? '',
        'http://x',
      );
      expect(target.pathname).toMatch(/\/search$/);
      expect(target.searchParams.get('query')).toBeTruthy();
      expect(target.searchParams.get('region')).toBe(areaId);
    });

    test('an unknown guide slug is not found', async ({ page }) => {
      const href =
        (await page
          .locator(`[data-testid="ready-made-area"][data-area="${areaId}"]`)
          .getByTestId('ready-made-guide')
          .first()
          .getAttribute('href')) ?? '';
      const response = await page.goto(
        href.replace(/(\/guides\/)[^/]+/, '$1no-such-guide-e2e'),
        { timeout: PAGE_LOAD_TIMEOUT_MS },
      );
      expect(response?.status()).toBe(404);
    });

    test("the visitor's saved area gets its ready-made guides", async ({
      page,
      context,
      baseURL,
    }) => {
      await context.addCookies([
        { name: REGION_ID_COOKIE, value: areaId, url: baseURL! },
      ]);

      await gotoGuidesPage(page);
      await expect(page.getByTestId('ready-made-visitor')).toHaveAttribute(
        'data-area',
        areaId,
      );
      await expect(
        page.locator(`[data-testid="ready-made-area"][data-area="${areaId}"]`),
      ).toHaveAttribute('data-yours', 'true');

      test.skip(!fixture?.onHome, 'The home page section is hidden here');
      await goHome(page);
      await expect(page.getByTestId('home-ready-made')).toHaveAttribute(
        'data-area',
        areaId,
        { timeout: UI_SHELL_TIMEOUT_MS },
      );
    });
  });
});
