import { baseURL } from '../playwright.config';
import { getCurrentTenant } from './fixtures/tenants';
import { expect, isAgeFilterShown, LOCALE, test } from './helpers';
import { SEARCH_NAV_TIMEOUT_MS } from './timeouts';

/** The next-step buttons of the v2 results toolbar on a computer. */

const tenant = getCurrentTenant();

test('at 1280 the toolbar buttons share one style, sit left and leave a gap before print and share, which keep the standard button', async ({
  page,
}) => {
  test.skip(!tenant.areaSearch, 'v2 tenants only');
  const base = baseURL.endsWith('/') ? baseURL : `${baseURL}/`;
  const url = new URL(`${LOCALE}/search`, base);
  url.searchParams.set('query', tenant.broadQuery);
  url.searchParams.set('query_type', 'text');
  url.searchParams.set('location', 'Seattle');
  url.searchParams.set('coords', '-122.3321,47.6062');
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(url.href);

  const bar = page.getByTestId('results-bar');
  const filter = bar.getByTestId('toolbar-filter');
  const share = bar.getByRole('button', { name: /share/i });
  await expect(share).toBeVisible({ timeout: SEARCH_NAV_TIMEOUT_MS });

  const styles = await bar.getByRole('button').evaluateAll((buttons) =>
    buttons
      .filter((button) => !button.closest('[data-testid="toolbar-tools"]'))
      .map((button) => {
        const style = getComputedStyle(button);
        return [
          button.getBoundingClientRect().height,
          style.borderRadius,
          style.borderColor,
          style.fontSize,
        ].join(' ');
      }),
  );
  expect(new Set(styles).size).toBe(1);

  const filterBox = (await filter.boundingBox())!;
  const shareBox = (await share.boundingBox())!;
  const barBox = (await bar.boundingBox())!;
  const toolsBox = (await bar.getByTestId('toolbar-tools').boundingBox())!;
  expect(toolsBox.x - (filterBox.x + filterBox.width)).toBeGreaterThanOrEqual(
    16,
  );
  expect(
    barBox.x + barBox.width - (shareBox.x + shareBox.width),
  ).toBeGreaterThan(100);
});

// A person whose search found nothing wants no button that opens an empty
// panel. On a phone the same panel holds the sort, so the button stays there.
for (const { width, buttons } of [
  { width: 390, buttons: 1 },
  { width: 768, buttons: 0 },
  { width: 1280, buttons: 0 },
]) {
  test(`at ${width} a search with nothing to filter shows ${buttons} filter button`, async ({
    page,
  }) => {
    test.skip(!tenant.areaSearch, 'v2 tenants only');
    test.skip(isAgeFilterShown(), 'the age filter is always in the panel');
    const base = baseURL.endsWith('/') ? baseURL : `${baseURL}/`;
    const url = new URL(`${LOCALE}/search`, base);
    url.searchParams.set('query', tenant.broadQuery);
    url.searchParams.set('query_type', 'text');
    url.searchParams.set('location', 'Seattle');
    url.searchParams.set('coords', '-122.3321,47.6062');
    url.searchParams.set('organization_name', 'zzzqqqnomatch');
    await page.setViewportSize({ width, height: 900 });
    await page.goto(url.href);
    await expect(
      page.getByTestId('no-results-card').filter({ visible: true }),
    ).toBeVisible({ timeout: SEARCH_NAV_TIMEOUT_MS });
    await expect(
      page.getByTestId('results-bar').filter({ visible: true }),
    ).toBeVisible();

    const filter = page.getByTestId('toolbar-filter').filter({ visible: true });
    await expect(filter).toHaveCount(buttons);
    if (!buttons) return;
    await filter.click();
    await expect(
      page.getByRole('dialog').getByRole('combobox').first(),
    ).toBeVisible();
  });
}
