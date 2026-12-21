import type { Page } from '@playwright/test';

import { baseURL } from '../playwright.config';
import {
  expect,
  isV2SearchEnabled,
  openFilterGroups,
  searchResultsUrl,
  test,
  waitForSearchResultsSettled,
} from './helpers';
import { SEARCH_NAV_TIMEOUT_MS, SLOW_SEARCH_DELAY_MS } from './timeouts';

/** Bugs found by the v2 break-it sweep. Skips for tenants without v2. */

const PLACE = 'location=Seattle&coords=-122.3321,47.6062';

test.skip(!isV2SearchEnabled(), 'This site runs v1 search');

test.beforeEach(async ({ page }) => {
  await page.goto(searchResultsUrl(`query=food&${PLACE}`));
  await expect(page.getByTestId('search-inline-input')).toBeVisible({
    timeout: SEARCH_NAV_TIMEOUT_MS,
  });
});

test.describe('at 1280px', () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test('the toolbar has Sort and Filter as two controls and the page never scrolls away', async ({
    page,
  }) => {
    await expect(page.getByRole('combobox', { name: /sort/i })).toBeVisible();
    await expect(page.getByRole('button', { name: /^filter$/i })).toBeVisible();
    await expect(
      page.getByRole('button', { name: /^sort and filter$/i }),
    ).toHaveCount(0);
    await expect(page.getByTestId('resource-link').first()).toBeVisible({
      timeout: SEARCH_NAV_TIMEOUT_MS,
    });
    await expect(async () => {
      await page.evaluate(() => window.scrollTo(0, 100000));
      expect(await page.evaluate(() => window.scrollY)).toBe(0);
    }).toPass({ timeout: SEARCH_NAV_TIMEOUT_MS });
  });
});

test('a negative page shows the first page', async ({ page }) => {
  await page.goto(searchResultsUrl(`query=food&page=-1&${PLACE}`));
  await expect(
    page.getByTestId('result-rank').filter({ visible: true }).first(),
  ).toHaveText(/^1\.?$/);
});

test('the crisis card asks no location when a place is set', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(searchResultsUrl(`query=i+want+to+kill+myself&${PLACE}`));
  await expect(page.getByTestId('crisis-card')).toBeVisible({
    timeout: SEARCH_NAV_TIMEOUT_MS,
  });
  await expect(page.getByTestId('crisis-add-location')).toHaveCount(0);
});

test('a page past the end goes back to the first page', async ({ page }) => {
  await page.goto(searchResultsUrl(`query=food&page=999&${PLACE}`));
  await expect(
    page.getByTestId('result-rank').filter({ visible: true }).first(),
  ).toHaveText(/^1\.?$/, {
    timeout: SEARCH_NAV_TIMEOUT_MS,
  });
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
  const body = await response.json();
  expect(
    body.pins?.length ?? 0,
    'pins returned for an invalid radius',
  ).toBeGreaterThan(0);
});

test('a place that matches nothing keeps the results and says so', async ({
  page,
}) => {
  await waitForSearchResultsSettled(page);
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
  await waitForSearchResultsSettled(page);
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
  await waitForSearchResultsSettled(page);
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

test('a reloaded answered search names the answered need in Matches, never its code', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(searchResultsUrl(`query=food&needs=N-FOD-01&${PLACE}`));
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
  await page.keyboard.press('Escape');
  const lines = await page.getByTestId('matched-needs').allInnerTexts();
  for (const text of lines) {
    expect(text, 'a card line that names a need').not.toMatch(/N-[A-Z]{3}-\d+/);
  }
  await expect(page.getByText('N-FOD-01')).toHaveCount(0);
});

test('share still gives a link when the short link service fails', async ({
  page,
}) => {
  await page.goto(searchResultsUrl(`query=food&${PLACE}`));
  let shortLinkCalls = 0;
  await page.route(
    (url) => url.pathname.includes('/search'),
    async (route) => {
      const request = route.request();
      if (request.method() === 'POST' && 'next-action' in request.headers()) {
        shortLinkCalls += 1;
        return route.fulfill({ status: 500, body: 'short link service down' });
      }
      return route.fallback();
    },
  );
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
  expect(
    shortLinkCalls,
    'the short link call was made and failed',
  ).toBeGreaterThan(0);
  await expect(page.getByTestId('copy-short-url-btn')).not.toContainText(
    '/share/',
  );
});

test('card actions stack in at most two readable rows on a phone', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(searchResultsUrl(`query=food&${PLACE}`));
  const card = page.locator('[data-search-result]:visible').first();
  const call = card.getByRole('link', { name: /^Call\b/ });
  await expect(call).toBeVisible({ timeout: SEARCH_NAV_TIMEOUT_MS });
  const actionLinks = card
    .getByRole('link')
    .filter({ hasText: /^\s*(Call|Website|Directions|See more)(\s|$)/ });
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

test('a radius that is not a distance is shown as no radius, never as a number', async ({
  page,
}) => {
  const trigger = page.locator('#distance-select-trigger');
  const address = `location=${encodeURIComponent('5622 16th Ave NW, Seattle')}&coords=-122.375843,47.669925`;
  await page.goto(searchResultsUrl(`query=food&distance=25&${address}`));
  await expect(trigger).toContainText(/25 miles/, {
    timeout: SEARCH_NAV_TIMEOUT_MS,
  });
  for (const distance of ['-5', '99999']) {
    await page.goto(
      searchResultsUrl(`query=food&distance=${distance}&${address}`),
    );
    await expect(trigger).toContainText(/add a radius/i, {
      timeout: SEARCH_NAV_TIMEOUT_MS,
    });
    expect(await trigger.innerText()).not.toContain(distance);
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

  test('a tap on Use my location uses it', async ({ page }) => {
    await page.goto(
      searchResultsUrl('query=food&location=Spokane&coords=-117.426,47.6588'),
    );
    await page
      .getByTestId('results-view-toggle')
      .getByRole('button', { name: 'Map' })
      .click();
    await expect(async () => {
      await page.getByRole('button', { name: /change location/i }).click();
      await expect(page.getByTestId('autocomplete-option').first()).toBeVisible(
        {
          timeout: 3000,
        },
      );
    }).toPass({ timeout: SEARCH_NAV_TIMEOUT_MS * 2 });
    await page
      .getByRole('button', { name: /use my location/i })
      .filter({ visible: true })
      .first()
      .tap();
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

    test('Back after a second filter click unticks only the second', async ({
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

      await page.goBack();
      await expect(() => expect(filterKeys()).toHaveLength(1)).toPass({
        timeout: SEARCH_NAV_TIMEOUT_MS,
      });
      await expect(option(firstLabel)).toHaveAttribute('data-state', 'checked');
      await expect(option(secondLabel)).toHaveAttribute(
        'data-state',
        'unchecked',
      );
    });
  });
}

const SEARCH_API = '**/api/v2-search?**';

async function typeSearch(page: Page, text: string) {
  const input = page.getByTestId('search-inline-input');
  await input.fill(text);
  await input.press('Enter');
}

async function leaveSearchBox(page: Page) {
  const input = page.getByTestId('search-inline-input');
  const spot = await page.evaluate(() => {
    const interactive =
      'a, button, input, select, textarea, label, [role], [tabindex], li';
    for (let y = window.innerHeight - 8; y > 8; y -= 16) {
      for (let x = 4; x < window.innerWidth - 4; x += 16) {
        const hit = document.elementFromPoint(x, y);
        const ownText = [...(hit?.childNodes ?? [])].some(
          (node) =>
            node.nodeType === Node.TEXT_NODE && node.textContent?.trim(),
        );
        if (hit && !hit.closest(interactive) && !ownText) return { x, y };
      }
    }
    return null;
  });
  expect(spot, 'a bare spot on the page to click').not.toBeNull();
  await page.mouse.click(spot!.x, spot!.y);
  await expect(input).not.toBeFocused();
}

const searchAnswer = (page: Page, query: string) =>
  page.waitForResponse(
    (response) => {
      const url = new URL(response.url());
      return (
        url.pathname.endsWith('/api/v2-search') &&
        url.searchParams.get('query') === query
      );
    },
    { timeout: SEARCH_NAV_TIMEOUT_MS },
  );

for (const viewport of [
  { width: 1280, height: 800 },
  { width: 390, height: 844 },
]) {
  test.describe(`trouble at ${viewport.width}px`, () => {
    test.use({ viewport });

    const results = (page: Page) =>
      page.getByTestId('resource-link').filter({ visible: true });
    const errorCard = (page: Page) => page.getByTestId('v2-search-error');

    test.beforeEach(async ({ page }) => {
      await expect(results(page).first()).toBeVisible({
        timeout: SEARCH_NAV_TIMEOUT_MS,
      });
      await waitForSearchResultsSettled(page);
    });

    test('a typo is corrected, and the typed text can still be searched', async ({
      page,
    }) => {
      const answer = searchAnswer(page, 'dentst');
      await typeSearch(page, 'dentst');
      const body = await (await answer).json();
      expect(body.corrected_query, 'the API sent no correction').toBe(
        'dentist',
      );

      const line = page.getByTestId('spelling-line');
      await expect(line).toBeVisible({ timeout: SEARCH_NAV_TIMEOUT_MS });
      await expect(line.getByTestId('spelling-search-corrected')).toHaveText(
        'dentist',
      );
      await expect(line.getByTestId('spelling-search-typed')).toHaveText(
        'dentst',
      );

      await leaveSearchBox(page);
      await line.getByTestId('spelling-search-corrected').click();
      await expect(page).toHaveURL(/query=dentist/, {
        timeout: SEARCH_NAV_TIMEOUT_MS,
      });
      await expect(page.getByTestId('search-inline-input')).toHaveValue(
        'dentist',
      );

      await page.goBack();
      await expect(line).toBeVisible({ timeout: SEARCH_NAV_TIMEOUT_MS });
      await leaveSearchBox(page);
      await line.getByTestId('spelling-search-typed').click();
      await expect(page).toHaveURL(/autocorrect=off/, {
        timeout: SEARCH_NAV_TIMEOUT_MS,
      });
      await expect(page).toHaveURL(/query=dentst/);
      await expect(line).toHaveCount(0, { timeout: SEARCH_NAV_TIMEOUT_MS });
    });

    test('a search that finds nothing gives a number to call and needs to pick', async ({
      page,
    }) => {
      await typeSearch(page, 'asdfghjkl');
      const none = page.getByTestId('no-results-card');
      await expect(none).toContainText('asdfghjkl', {
        timeout: SEARCH_NAV_TIMEOUT_MS,
      });
      await expect(none.locator('a[href^="tel:"]')).toBeVisible();

      const question = page
        .getByTestId('search-refine-question')
        .filter({ visible: true });
      await leaveSearchBox(page);
      await question.locator('[role=group] button').first().click();
      await question.getByRole('button', { name: /^continue$/i }).click();
      await expect(results(page).first()).toBeVisible({
        timeout: SEARCH_NAV_TIMEOUT_MS,
      });
      await expect(none).toHaveCount(0);
    });

    test('a slow search shows loading and never the old results as new', async ({
      page,
    }) => {
      const oldTitle = await results(page).first().innerText();
      await page.route(SEARCH_API, async (route) => {
        await new Promise((resolve) =>
          setTimeout(resolve, SLOW_SEARCH_DELAY_MS),
        );
        await route.continue();
      });
      const answer = searchAnswer(page, 'dentist');
      await typeSearch(page, 'dentist');
      await expect(page.getByTestId('v2-results-loading')).toBeVisible();
      await expect(
        results(page).filter({ hasText: oldTitle }),
        'old results while the new search loads',
      ).toHaveCount(0, { timeout: 1 });
      await answer;
      await expect(results(page).first()).toBeVisible({
        timeout: SEARCH_NAV_TIMEOUT_MS,
      });
      await expect(page.getByTestId('v2-results-loading')).toHaveCount(0);
    });

    test('the second search wins when the first one answers last', async ({
      page,
      request,
    }) => {
      let firstReleased = false;
      await page.route(SEARCH_API, async (route) => {
        const query = new URL(route.request().url()).searchParams.get('query');
        if (query !== 'rent help') return route.fallback();
        await new Promise((resolve) =>
          setTimeout(resolve, SLOW_SEARCH_DELAY_MS),
        );
        await route.continue().catch((error: Error) => {
          if (!/already handled|aborted|closed/i.test(error.message)) {
            throw error;
          }
        });
        firstReleased = true;
      });
      await typeSearch(page, 'rent help');
      await expect(page).toHaveURL(/query=rent\+help/, {
        timeout: SEARCH_NAV_TIMEOUT_MS,
      });
      const answer = searchAnswer(page, 'dentist');
      await typeSearch(page, 'dentist');
      const truth = await request.get((await answer).url());
      const firstName: string = (await truth.json()).search.hits.hits[0]._source
        .name;
      await expect(results(page).first()).toContainText(firstName, {
        timeout: SEARCH_NAV_TIMEOUT_MS,
      });
      await expect
        .poll(() => firstReleased, { timeout: SEARCH_NAV_TIMEOUT_MS })
        .toBe(true);
      await waitForSearchResultsSettled(page);

      await expect(page).toHaveURL(/query=dentist/);
      await expect(page.getByTestId('search-inline-input')).toHaveValue(
        'dentist',
      );
      await expect(results(page).first()).toContainText(firstName);
    });

    test('a search that fails offers Try again and a number to call', async ({
      page,
    }) => {
      let down = true;
      const calls = new Map<string, number>();
      await page.route(SEARCH_API, async (route) => {
        const asked = route.request().url();
        calls.set(asked, (calls.get(asked) ?? 0) + 1);
        if (down) await route.fulfill({ status: 500, body: '{}' });
        else await route.continue();
      });
      await typeSearch(page, 'dentist');
      await expect(errorCard(page)).toBeVisible({
        timeout: SEARCH_NAV_TIMEOUT_MS,
      });
      await expect(errorCard(page).locator('a[href^="tel:"]')).toBeVisible();
      expect(
        Math.max(...calls.values()),
        'the page asks once and retries once by itself',
      ).toBe(2);

      await leaveSearchBox(page);
      down = false;
      await errorCard(page).getByTestId('v2-search-retry').click();
      await expect(results(page).first()).toBeVisible({
        timeout: SEARCH_NAV_TIMEOUT_MS,
      });
      await expect(errorCard(page)).toHaveCount(0);
    });

    test('the suggestion list closes on Enter so Try again can be clicked', async ({
      page,
    }) => {
      let down = true;
      await page.route(SEARCH_API, async (route) => {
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
      await expect(results(page).first()).toBeVisible({
        timeout: SEARCH_NAV_TIMEOUT_MS,
      });
      await expect(errorCard(page)).toHaveCount(0);
    });

    test('a crisis search while search is down still shows 911 and 988', async ({
      page,
    }) => {
      await page.route(SEARCH_API, (route) =>
        route.fulfill({ status: 500, body: '{}' }),
      );
      await typeSearch(page, 'i want to kill myself');
      await expect(errorCard(page)).toBeVisible({
        timeout: SEARCH_NAV_TIMEOUT_MS,
      });
      // The 911 and 988 buttons sit in the always-on hotline bar, beside the
      // error card, not inside it (v2-fixes). Two bars exist (phone and
      // desktop layout), so only the visible link counts. On a phone the
      // bar is the Emergency button's list: one tap away.
      if (page.viewportSize()!.width < 768) {
        await page.getByRole('button', { name: 'Emergency' }).click();
      }
      for (const number of ['911', '988']) {
        await expect(
          page
            .locator(`a[href="tel:${number}"]`)
            .filter({ visible: true })
            .first(),
        ).toBeInViewport();
      }
    });
  });
}

test.describe('trouble with a tap after typing at 390px', () => {
  test.use({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });

  test('the first tap after a typed search is not lost', async ({ page }) => {
    await waitForSearchResultsSettled(page);
    const input = page.getByTestId('search-inline-input');
    await input.fill('dentst');
    await input.press('Enter');
    const corrected = page.getByTestId('spelling-search-corrected');
    await expect(corrected).toBeVisible({ timeout: SEARCH_NAV_TIMEOUT_MS });
    await waitForSearchResultsSettled(page);

    await corrected.tap();

    await expect(page, 'the first tap opens the corrected search').toHaveURL(
      /query=dentist/,
      { timeout: SEARCH_NAV_TIMEOUT_MS },
    );
  });
});

test.describe('trouble with a very long search at 390px', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('a text over the limit says so and never scrolls sideways', async ({
    page,
  }) => {
    await page.goto(searchResultsUrl(`query=${'a'.repeat(600)}&${PLACE}`));
    await expect(page.getByTestId('v2-search-error')).toContainText(
      'shorten your search to 500 characters',
      { timeout: SEARCH_NAV_TIMEOUT_MS },
    );
    await expect(page.getByTestId('v2-search-retry')).toHaveCount(0);
    expect(
      await page.evaluate(
        () =>
          document.documentElement.scrollWidth -
          document.documentElement.clientWidth,
      ),
    ).toBeLessThanOrEqual(0);
  });
});
