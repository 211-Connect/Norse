import type { Page } from '@playwright/test';

import { baseURL } from '../playwright.config';
import { getCurrentTenant } from './fixtures/tenants';
import { expect, getSearchMap, LOCALE, test } from './helpers';
import { SEARCH_NAV_TIMEOUT_MS } from './timeouts';

/**
 * A tapped pin's card takes its number and crisis label from the search answer, not from the list card.
 */

const tenant = getCurrentTenant();

test.use({ hasTouch: true });

async function serveOneCrisisPin(page: Page) {
  await page.route(/\/api\/v2-search/, async (route) => {
    const url = new URL(route.request().url());
    const isFirstPage = (url.searchParams.get('page') ?? '1') === '1';
    const response = await route.fetch();
    const body = await response.json();
    url.searchParams.delete('page');
    url.searchParams.set('include_pins', 'true');
    const first = isFirstPage
      ? body
      : await (await route.fetch({ url: url.href })).json();
    const top = first.search.hits.hits[0]._id;
    if (isFirstPage) body.search.hits.hits[0].crisis_pin = true;
    if (body.pins) {
      body.pins = first.pins.filter((pin: { id: string }) => pin.id === top);
    }
    await route.fulfill({ response, json: body });
  });
}

async function tapThePin(page: Page, width: number, resultsPage: number) {
  test.skip(!tenant.areaSearch, 'v2 tenants only');
  await serveOneCrisisPin(page);
  await page.setViewportSize({ width, height: 900 });
  const base = baseURL.endsWith('/') ? baseURL : `${baseURL}/`;
  const query = new URLSearchParams({
    query: tenant.broadQuery,
    query_type: 'text',
    location: 'Seattle, Washington',
    coords: '-122.3321,47.6062',
    crisis: 'yes',
    view: 'map',
    ...(resultsPage > 1 && { page: String(resultsPage) }),
  });
  await page.goto(new URL(`${LOCALE}/search?${query}`, base).href);
  const marker = getSearchMap(page).locator('.custom-marker');
  await expect(marker).toHaveCount(1, { timeout: SEARCH_NAV_TIMEOUT_MS });
  await marker.dispatchEvent('click');
  return page.getByTestId('pin-card');
}

// A person on an upright tablet sees that a pin is a crisis service, on the page that lists it and on a later page.
for (const resultsPage of [1, 2]) {
  test(`768: the pin card of the first result has its number and crisis label on page ${resultsPage}`, async ({
    page,
  }) => {
    const card = await tapThePin(page, 768, resultsPage);
    await expect(card.getByTestId('result-rank')).toHaveText(/^#?1\D*$/, {
      timeout: SEARCH_NAV_TIMEOUT_MS,
    });
    await expect(card.getByTestId('crisis-service-label')).toBeVisible();
  });
}

// A person on a phone or a wide screen reads the same number on the pin as in the list.
for (const resultsPage of [1, 2]) {
  test(`390: the pin card of the first result has its number on page ${resultsPage}`, async ({
    page,
  }) => {
    const card = await tapThePin(page, 390, resultsPage);
    await expect(card.getByTestId('pin-card-rank')).toHaveText('#1', {
      timeout: SEARCH_NAV_TIMEOUT_MS,
    });
  });
}
