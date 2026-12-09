import { baseURL } from '../playwright.config';
import { expect, LOCALE, test } from './helpers';
import { SEARCH_NAV_TIMEOUT_MS } from './timeouts';

/** Bugs found by the v2 break-it sweep. Skips for tenants without v2. */

const PLACE = 'location=Seattle&coords=-122.3321,47.6062';

function searchUrl(params: string): string {
  const base = baseURL.endsWith('/') ? baseURL : `${baseURL}/`;
  return new URL(`${LOCALE}/search?${params}`, base).href;
}

test.beforeEach(async ({ page }) => {
  await page.goto(searchUrl(`query=food&${PLACE}`));
  test.skip(
    !(await page
      .getByTestId('search-inline-input')
      .waitFor({ timeout: SEARCH_NAV_TIMEOUT_MS })
      .then(() => true)
      .catch(() => false)),
    'tenant has no v2 search',
  );
});

test.describe('at 1280px', () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test('the page never scrolls the exit and crisis row away', async ({
    page,
  }) => {
    await expect(page.getByTestId('filter-scroll')).toBeVisible();
    await expect(async () => {
      await page.evaluate(() => window.scrollTo(0, 100000));
      expect(await page.evaluate(() => window.scrollY)).toBe(0);
    }).toPass({ timeout: SEARCH_NAV_TIMEOUT_MS });
  });
});

test('a negative page shows the first page', async ({ page }) => {
  await page.goto(searchUrl(`query=food&page=-1&${PLACE}`));
  await expect(page.getByText(/\b1-\d+ of [\d,]+/).first()).toBeVisible();
});

test('the crisis card asks no location when a place is set', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(searchUrl(`query=i+want+to+kill+myself&${PLACE}`));
  await expect(page.getByTestId('crisis-card')).toBeVisible({
    timeout: SEARCH_NAV_TIMEOUT_MS,
  });
  await expect(page.getByTestId('crisis-add-location')).toHaveCount(0);
});

test('a page past the end goes back to the first page', async ({ page }) => {
  await page.goto(searchUrl(`query=food&page=999&${PLACE}`));
  await expect(page.getByText(/\b1-\d+ of [\d,]+/).first()).toBeVisible({
    timeout: SEARCH_NAV_TIMEOUT_MS,
  });
});

test('a second search sent during a slow first one wins', async ({ page }) => {
  await page.waitForLoadState('networkidle');
  await page.route(/\/search\?|api\/v2-search/, async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 3000));
    await route.continue();
  });
  const input = page.getByTestId('search-inline-input');
  await input.fill('rent help');
  await input.press('Enter');
  await expect(
    input.locator('xpath=..').locator('button[type=submit]'),
  ).toBeDisabled();
  await input.fill('food bank');
  await input.press('Enter');
  await expect(page).toHaveURL(/query=food\+bank/, {
    timeout: SEARCH_NAV_TIMEOUT_MS,
  });
  await expect(input).toHaveValue('food bank');
});

test('the map pins load when the radius in the URL is invalid', async ({
  page,
}) => {
  const response = await page.request.get(
    new URL(
      '/api/search-pins?v2=1&locale=en&query=food&distance=abc&coords=-122.3321,47.6062',
      baseURL,
    ).href,
  );
  expect(response.status()).toBe(200);
});

test('a place that matches nothing keeps the results and says so', async ({
  page,
}) => {
  await page.waitForLoadState('networkidle');
  await page.getByRole('button', { name: /Change location/ }).click();
  const box = page.getByTestId('location-field');
  const field = box.locator('input');
  await box.getByRole('button').first().click();
  await expect(field).toHaveValue('');
  await field.pressSequentially('zzzzqq');
  await expect(field).toHaveValue('zzzzqq');
  await field.press('Enter');
  await expect(page.getByText('We could not find that place.')).toBeVisible({
    timeout: SEARCH_NAV_TIMEOUT_MS,
  });
  expect(page.url()).toContain('location=Seattle');
});

test('a reloaded answered search says which need each card helps with', async ({
  page,
}) => {
  await page.goto(
    searchUrl(`query=food&needs=N-FOD-01&asked=area%3AN-FOD&${PLACE}`),
  );
  await expect(page.getByTestId('matched-needs').first()).toBeVisible({
    timeout: SEARCH_NAV_TIMEOUT_MS,
  });
});

test('share still gives a link when the short link service fails', async ({
  page,
}) => {
  await page.goto(searchUrl(`query=food&${PLACE}`));
  await expect(async () => {
    await page.getByTestId('share-btn').click();
    await expect(page.getByTestId('share-dialog')).toBeVisible({
      timeout: 2000,
    });
  }).toPass({ timeout: SEARCH_NAV_TIMEOUT_MS });
  await expect(page.getByTestId('copy-short-url-btn')).toContainText(
    '/search?query=food',
    { timeout: SEARCH_NAV_TIMEOUT_MS },
  );
});

test('card actions share one row on a phone', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(searchUrl(`query=food&${PLACE}`));
  const call = page.getByRole('link', { name: /^Call Food/ }).first();
  const directions = page.getByRole('link', { name: /directions/i }).first();
  await expect(call).toBeVisible({ timeout: SEARCH_NAV_TIMEOUT_MS });
  expect((await directions.boundingBox())?.y).toBe(
    (await call.boundingBox())?.y,
  );
});
