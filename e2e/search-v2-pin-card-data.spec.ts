import type { Page } from '@playwright/test';

import { baseURL } from '../playwright.config';
import { getCurrentTenant } from './fixtures/tenants';
import {
  askForFirstPageFromBrowser,
  expect,
  getSearchMap,
  LOCALE,
  test,
} from './helpers';
import { SEARCH_NAV_TIMEOUT_MS } from './timeouts';

/**
 * A pin's card takes its number from the search answer, not from the list card in the page.
 */

const tenant = getCurrentTenant();
const PIN = { id: 'pantry', name: 'Food pantry', lat: 47.612, lng: -122.325 };
const WIDTHS = [390, 768, 1280];

const answer = () => ({
  total_items: 1,
  results: [
    {
      id: PIN.id,
      service_name: PIN.name,
      description: 'Food for one week.',
      lat: PIN.lat,
      lng: PIN.lng,
    },
  ],
  pins: [{ ...PIN, needs: [] }],
  questions: [],
  intent: {
    query: tenant.broadQuery,
    needs: [],
    urgency: { value: 'U-X', source: 'inferred', state: 'ask' },
  },
  rules_version: '1',
  model_version: null,
});

async function serveAnswer(page: Page) {
  await askForFirstPageFromBrowser(page);
  await page.route(/\/api\/v2-search/, (route) =>
    route.fulfill({ json: answer() }),
  );
  await page.route(/\/api\/search-pins/, (route) =>
    route.fulfill({
      json: {
        pins: [
          {
            id: PIN.id,
            resourceId: null,
            name: PIN.name,
            address: '',
            coordinates: [PIN.lng, PIN.lat],
          },
        ],
      },
    }),
  );
}

async function openPinCard(page: Page, width: number) {
  await serveAnswer(page);
  await page.setViewportSize({ width, height: 900 });
  const base = baseURL.endsWith('/') ? baseURL : `${baseURL}/`;
  const query = new URLSearchParams({
    query: tenant.broadQuery,
    query_type: 'text',
    location: 'Seattle, Washington',
    coords: '-122.3321,47.6062',
  });
  await page.goto(new URL(`${LOCALE}/search?${query}`, base).href);
  const listCard = page.locator(`[data-search-result] [id="${PIN.id}"]`);
  await expect(listCard).toBeAttached({ timeout: SEARCH_NAV_TIMEOUT_MS });
  if (width < 1024) {
    await page
      .getByTestId('results-view-toggle')
      .getByRole('button', { name: /map/i })
      .click();
  }
  const point = getSearchMap(page).getByTestId('map-point');
  await expect(point).toHaveCount(1, { timeout: SEARCH_NAV_TIMEOUT_MS });
  await listCard.evaluate((card) => card.removeAttribute('id'));
  await expect(async () => {
    const at = (await point.boundingBox())!;
    const x = at.x + at.width / 2;
    const y = at.y + at.height / 2;
    if (width < 1024) await page.touchscreen.tap(x, y);
    else await page.mouse.move(x, y);
    await expect(page.getByTestId('pin-card')).toBeVisible({ timeout: 2000 });
  }).toPass({ timeout: SEARCH_NAV_TIMEOUT_MS });
  return page.getByTestId('pin-card');
}

test.use({ hasTouch: true });

// A person who opens a pin reads the result's number, also when the list shows no card to copy it from.
for (const width of WIDTHS) {
  test(`${width}: the pin card has its number without a list card in the page`, async ({
    page,
  }) => {
    test.skip(!tenant.areaSearch, 'v2 tenants only');
    const card = await openPinCard(page, width);
    await expect(
      card.getByTestId(width === 768 ? 'result-rank' : 'pin-card-rank'),
    ).toHaveText(/^#?1\D*$/);
  });
}
