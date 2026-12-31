import { baseURL } from '../playwright.config';
import type { Page } from '@playwright/test';

import { expect, LOCALE, openFilterGroups, test } from './helpers';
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

  // A person in danger wants the exit and crisis row on screen at all times.
  test('the page never scrolls the exit and crisis row away', async ({
    page,
  }) => {
    await expect(page.getByRole('button', { name: /^filter$/i })).toBeVisible();
    await expect(async () => {
      await page.evaluate(() => window.scrollTo(0, 100000));
      expect(await page.evaluate(() => window.scrollY)).toBe(0);
    }).toPass({ timeout: SEARCH_NAV_TIMEOUT_MS });
  });
});

async function firstCardId(page: Page) {
  const card = page.locator('[data-search-result] [id]').first();
  await expect(card).toBeVisible({ timeout: SEARCH_NAV_TIMEOUT_MS });
  return card.getAttribute('id');
}

async function expectFirstPageAt(page: Page, pageNumber: number) {
  const top = await firstCardId(page);
  await page.goto(searchUrl(`query=food&page=${pageNumber}&${PLACE}`));
  await expect
    .poll(() => firstCardId(page), {
      message: `page=${pageNumber} shows the top result of page 1`,
      timeout: SEARCH_NAV_TIMEOUT_MS,
    })
    .toBe(top);
}

// A person who opens a link with a broken page number still gets the best results.
test('a negative page shows the first page', async ({ page }) => {
  await expectFirstPageAt(page, -1);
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

// A person who opens an old link to a page that no longer exists still sees results.
test('a page past the end goes back to the first page', async ({ page }) => {
  await expectFirstPageAt(page, 999);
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

test('Search after an unknown typed place shows the alert every time', async ({
  page,
}) => {
  await page.waitForLoadState('networkidle');
  await page.getByRole('button', { name: /Change location/ }).click();
  const box = page.getByTestId('location-field');
  const field = box.locator('input');
  await box.getByRole('button').first().click();
  await field.pressSequentially('zzzzqq');
  const search = page.getByRole('button', { name: /^Search$/ });
  const alert = page.getByText('We could not find that place.');
  for (let click = 0; click < 2; click += 1) {
    await search.click();
    await expect(alert).toBeVisible({ timeout: SEARCH_NAV_TIMEOUT_MS });
    await expect(field).toHaveValue('zzzzqq');
    await expect(field).toBeFocused();
    await page.getByTestId('search-inline-input').focus();
  }
  expect(page.url()).toContain('location=Seattle');
});

test('every phone link on the results page is a well-formed tel: link', async ({
  page,
}) => {
  await page.waitForLoadState('networkidle');
  const links = page.locator('a[href^="tel:"]');
  await expect(links.first()).toBeAttached({ timeout: SEARCH_NAV_TIMEOUT_MS });
  const hrefs = await links.evaluateAll((nodes) =>
    nodes.map((node) => node.getAttribute('href') ?? ''),
  );
  expect(hrefs.length).toBeGreaterThan(0);
  for (const href of hrefs) {
    expect(href).toMatch(/^tel:\+?[0-9]{3,15}(,[0-9]{1,6})?$/);
  }
  const callLabels = page.getByRole('link', { name: /^Call\b/ });
  for (const label of await callLabels.all()) {
    expect(await label.getAttribute('href')).toMatch(/^tel:/);
  }
});

// A person who opens a saved answered search sees the need by its name, not by an internal code.
test('a reloaded answered search names the answered need in Matches, never its code', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(searchUrl(`query=food&needs=N-FOD-01&${PLACE}`));
  const matches = page.locator('[data-testid="matches-select"]:visible');
  await expect(matches).toContainText(/Food\s*·\s*\d+/, {
    timeout: SEARCH_NAV_TIMEOUT_MS,
  });
  await matches.getByRole('combobox').click();
  await expect(
    page.getByRole('option', { name: /^All results/ }),
  ).toBeVisible();
  await expect(
    page.getByRole('option', { name: /^Food \(\d+\)/ }),
  ).toBeVisible();
  await expect(page.getByText('N-FOD-01')).toHaveCount(0);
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

// A person on a phone can read and tap every button of a card without sideways scroll.
test('card actions stack in at most two readable rows on a phone', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(searchUrl(`query=food&${PLACE}`));
  const card = page.locator('[data-search-result]:visible').first();
  const call = card.getByRole('link', { name: /^Call\b/ });
  await expect(call).toBeVisible({ timeout: SEARCH_NAV_TIMEOUT_MS });
  await expect(card.getByRole('link', { name: /directions/i })).toBeVisible();
  const actionLinks = call.locator('..').getByRole('link');
  await expect(async () => {
    expect(await actionLinks.count()).toBeGreaterThanOrEqual(3);
  }).toPass({ timeout: SEARCH_NAV_TIMEOUT_MS });
  const boxes: { x: number; y: number; width: number; height: number }[] = [];
  for (const link of await actionLinks.all()) {
    await expect(link).toBeVisible();
    const box = await link.boundingBox();
    expect(box, 'an action link has no layout box').not.toBeNull();
    boxes.push(box!);
  }
  expect(
    new Set(boxes.map((box) => Math.round(box.y))).size,
  ).toBeLessThanOrEqual(2);
  for (const box of boxes) {
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(390);
    expect(box.height).toBeGreaterThanOrEqual(24);
  }
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
});

// A person who opens a broken link wants to see no false radius.
test('a radius that is not a distance is not shown as one', async ({
  page,
}) => {
  for (const distance of ['-5', '99999']) {
    await page.goto(searchUrl(`query=food&distance=${distance}&${PLACE}`));
    await expect(page.locator('#distance-select-trigger')).toHaveText(
      '+ Add a radius',
    );
  }
});

test.describe('on a phone', () => {
  test.use({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
    userAgent:
      'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1',
    permissions: ['geolocation'],
    geolocation: { latitude: 47.6062, longitude: -122.3321 },
  });

  // Fails 2026-12-24 (Norse ac7337924, Norse-API bc6fc22d): on a phone the check cannot tap "Use my location". Also fails on development; cause not examined.
  test('a tap on Use my location uses it', async ({ page }) => {
    await page.goto(
      searchUrl('query=food&location=Spokane&coords=-117.426,47.6588'),
    );
    await expect(async () => {
      const change = page.getByRole('button', { name: /change location/i });
      if (!(await change.isVisible()))
        await page.getByTestId('search-inline-input').tap({ timeout: 2000 });
      await change.click({ timeout: 2000 });
      await expect(page.getByTestId('autocomplete-option').first()).toBeVisible(
        {
          timeout: 3000,
        },
      );
    }).toPass({ timeout: SEARCH_NAV_TIMEOUT_MS * 2 });
    await page.getByRole('button', { name: /use my location/i }).tap();
    await expect(page).toHaveURL(/coords=-122\.33/, {
      timeout: SEARCH_NAV_TIMEOUT_MS,
    });
  });
});

for (const viewport of [
  { width: 1280, height: 800 },
  { width: 390, height: 844 },
]) {
  test.describe(`filters at ${viewport.width}px`, () => {
    test.use({ viewport });

    test('a second filter click while the first loads keeps both', async ({
      page,
    }) => {
      await page.route(/^(tel|sms):/, (route) => route.abort());
      await page.route('**/*', async (route) => {
        if (
          route.request().headers()['rsc'] ||
          route.request().url().includes('/api/v2-search')
        ) {
          await new Promise((resolve) => setTimeout(resolve, 1500));
        }
        await route.fallback();
      });
      const openFilters = page.getByRole('button', {
        name: /^(sort and )?filter$/i,
      });
      const options = page.locator('button[role=checkbox]:visible');
      await expect(async () => {
        if (await openFilters.isVisible()) await openFilters.click();
        await openFilterGroups(page);
        await expect(options.nth(1)).toBeVisible({ timeout: 3000 });
      }).toPass({ timeout: SEARCH_NAV_TIMEOUT_MS });

      const labelOf = (index: number) =>
        options.nth(index).locator('xpath=ancestor::div[1]/label').innerText();
      const [firstLabel, secondLabel] = [await labelOf(0), await labelOf(1)];
      const option = (label: string) =>
        page
          .locator('label')
          .filter({ hasText: label })
          .getByRole('checkbox')
          .first();

      await option(firstLabel).click();
      await option(secondLabel).click({ timeout: 1000 });

      await expect(option(firstLabel)).toHaveAttribute('data-state', 'checked');
      await expect(option(secondLabel)).toHaveAttribute(
        'data-state',
        'checked',
      );
      await expect(async () => {
        const filters = new URL(page.url()).searchParams;
        expect(
          [...filters.keys()].filter((key) => key.startsWith('filters')),
        ).toHaveLength(2);
      }).toPass({ timeout: SEARCH_NAV_TIMEOUT_MS * 2 });
      await expect(option(firstLabel)).toHaveAttribute('data-state', 'checked');
      await expect(option(secondLabel)).toHaveAttribute(
        'data-state',
        'checked',
      );
    });

    // A person who has picked two filters and presses Back wants the results they
    // picked, not the page before: Back closes the list and keeps both.
    test('Back after two filter clicks closes the list and keeps both', async ({
      page,
    }) => {
      const openFilters = page.getByRole('button', {
        name: /^(sort and )?filter$/i,
      });
      const options = page.locator('button[role=checkbox]:visible');
      const groupToggle = page
        .locator('[data-testid="filter-group-toggle"]:visible')
        .first();
      await expect(async () => {
        if (await openFilters.isVisible()) await openFilters.click();
        else if (!(await options.count())) await groupToggle.click();
        await expect(options.nth(1)).toBeVisible({ timeout: 3000 });
      }).toPass({ timeout: SEARCH_NAV_TIMEOUT_MS });

      const labelOf = (index: number) =>
        options.nth(index).locator('xpath=ancestor::div[1]/label').innerText();
      const [firstLabel, secondLabel] = [await labelOf(0), await labelOf(1)];
      const option = (label: string) =>
        page
          .locator('label')
          .filter({ hasText: label })
          .getByRole('checkbox')
          .first();
      const filterKeys = () =>
        [...new URL(page.url()).searchParams.keys()].filter((key) =>
          key.startsWith('filters'),
        );

      await option(firstLabel).click();
      await expect(() => expect(filterKeys()).toHaveLength(1)).toPass({
        timeout: SEARCH_NAV_TIMEOUT_MS,
      });
      await option(secondLabel).click();
      await expect(() => expect(filterKeys()).toHaveLength(2)).toPass({
        timeout: SEARCH_NAV_TIMEOUT_MS,
      });
      await expect(option(firstLabel)).toHaveAttribute('data-state', 'checked');
      await expect(option(secondLabel)).toHaveAttribute(
        'data-state',
        'checked',
      );

      await page.goBack();
      await expect(options).toHaveCount(0, { timeout: SEARCH_NAV_TIMEOUT_MS });
      expect(filterKeys()).toHaveLength(2);
      await expect(
        page.getByRole('button', { name: /^(sort and )?filter \(2\)$/i }),
      ).toBeVisible();
    });
      await expect(option(firstLabel)).toHaveAttribute('data-state', 'checked');
      await expect(option(secondLabel)).toHaveAttribute(
        'data-state',
        'unchecked',
      );
    });
  });
}

for (const viewport of [
  { width: 1280, height: 800 },
  { width: 390, height: 844 },
]) {
  test.describe(`a failing search at ${viewport.width}px`, () => {
    test.use({ viewport });

    const errorCard = (page: Page) => page.getByTestId('v2-search-error');

    test('the suggestion list closes on Enter so Try again can be clicked', async ({
      page,
    }) => {
      let down = true;
      await page.route('**/api/v2-search?**', async (route) => {
        if (down) await route.fulfill({ status: 500, body: '{}' });
        else await route.continue();
      });
      const input = page.getByTestId('search-inline-input');
      await input.fill('dentist');
      await expect(page.getByTestId('search-need-suggestions')).toBeVisible({
        timeout: SEARCH_NAV_TIMEOUT_MS,
      });
      await input.press('Enter');
      await expect(errorCard(page)).toBeVisible({
        timeout: SEARCH_NAV_TIMEOUT_MS,
      });
      await expect(page.getByTestId('search-need-suggestions')).toHaveCount(0);

      down = false;
      await errorCard(page).getByTestId('v2-search-retry').click();
      await expect(
        page.getByTestId('resource-link').filter({ visible: true }).first(),
      ).toBeVisible({ timeout: SEARCH_NAV_TIMEOUT_MS });
      await expect(errorCard(page)).toHaveCount(0);
    });
  });
}
