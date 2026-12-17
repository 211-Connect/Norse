import { getGuidesFixtureForCurrentTenant } from './fixtures/tenants';
import {
  chooseFirstGuideArea,
  expect,
  expectPdfDownload,
  getGuideDialog,
  goHome,
  gotoGuidesPage,
  makeGuideAndDownload,
  openGuideFromCard,
  test,
} from './helpers';
import { PAGE_LOAD_TIMEOUT_MS, UI_SHELL_TIMEOUT_MS } from './timeouts';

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
      // Areas are <details>; the visitor's own starts open.
      if ((await area.getAttribute('open')) === null) {
        await area.locator('summary').click();
      }
      const link = area.getByTestId('ready-made-guide').first();

      const { download, places } = await makeGuideAndDownload(page, () =>
        link.click(),
      );
      await expectPdfDownload(download);
      expect(places).toBeGreaterThan(0);
      // Downloaded in place: the link's own address is never followed.
      await expect(page).toHaveURL(/\/guides(#ready-made)?$/);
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
      await expect(
        page.locator(`[data-testid="ready-made-area"][data-area="${areaId}"]`),
      ).toHaveAttribute('open', '');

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
