import type { Page } from '@playwright/test';

import {
  expect,
  hasWashingtonV2Data,
  openTextSearch,
  test,
  waitForSearchResultsSettled,
  YAKIMA,
} from './helpers';
import { SEARCH_NAV_TIMEOUT_MS } from './timeouts';

/** The walk of 2027-01-02: one place says where the search looks, on the list and on the map. */

const WAIT = { timeout: SEARCH_NAV_TIMEOUT_MS };
const HEIGHTS: Record<number, number> = {
  390: 844,
  834: 1112,
  1024: 768,
  1280: 900,
};
const WIDTHS = [390, 834, 1024, 1280];
const LONG_ADDRESS = 'food 402 S 4th Ave Yakima';

const cards = (page: Page) => page.locator('[data-search-result]');
const visible = (page: Page, id: string) =>
  page.getByTestId(id).filter({ visible: true });
const searchBox = (page: Page) => page.getByTestId('search-inline-input');
const param = (page: Page, key: string) =>
  new URL(page.url()).searchParams.get(key);

async function open(
  page: Page,
  width: number,
  query: string,
  params?: Record<string, string>,
) {
  await page.setViewportSize({ width, height: HEIGHTS[width] });
  await openTextSearch(page, query, params);
  if (params?.view === 'map' && width < 1024) {
    await expect(page.getByTestId('map-search-bar')).toBeVisible(WAIT);
    return;
  }
  await waitForSearchResultsSettled(page);
}

async function edges(page: Page, id: string) {
  const box = await visible(page, id).first().boundingBox();
  if (!box) throw new Error(`${id} has no box`);
  return { ...box, right: box.x + box.width, bottom: box.y + box.height };
}

test.skip(!hasWashingtonV2Data(), 'needs the Washington v2 search data');

for (const width of WIDTHS) {
  test.describe(`at ${width}`, () => {
    test('"Did you mean" stands once, in the location box', async ({
      page,
    }) => {
      await open(page, width, 'food spokan');
      const line = visible(page, 'typed-town-line');
      await expect(line).toHaveCount(1, WAIT);
      await expect(line).toContainText('Did you mean');
      await expect(
        page
          .locator('[data-slot="place-controls"], [data-map-control]')
          .filter({
            has: page.getByTestId('typed-town-line'),
          }),
      ).not.toHaveCount(0);
    });

    test('a long typed address stays on the screen with its links', async ({
      page,
    }) => {
      await open(page, width, LONG_ADDRESS);
      await expect(visible(page, 'typed-town-line')).toBeVisible(WAIT);
      for (const id of ['typed-town-line', 'typed-town-undo']) {
        const box = await edges(page, id);
        expect(box.right, id).toBeLessThanOrEqual(width);
        expect(box.x, id).toBeGreaterThanOrEqual(0);
      }
    });
  });
}

for (const width of [390, 834, 1024]) {
  test(`at ${width} the suggestions open directly under the search box`, async ({
    page,
  }) => {
    await open(page, width, 'food');
    await searchBox(page).click();
    await searchBox(page).pressSequentially(' pan');
    const list = page.getByRole('listbox');
    await expect(list).toBeVisible(WAIT);
    const input = await edges(page, 'search-inline-input');
    await expect(async () => {
      const box = await list.boundingBox();
      expect(box!.y - input.bottom).toBeLessThanOrEqual(20);
    }).toPass();
  });
}

test('at 390 a person opens the call buttons with the phone icon only', async ({
  page,
}) => {
  await open(page, 390, 'food');
  await searchBox(page).click();
  const icon = visible(page, 'emergency-phone');
  await expect(icon).toBeVisible();
  await expect(visible(page, 'always-on-911-link')).toHaveCount(0);
  await icon.click();
  await expect(visible(page, 'always-on-911-link')).toHaveCount(1);
});

test('a picked place wins over the town typed earlier', async ({ page }) => {
  await open(page, 1280, 'food seattle');
  await page
    .getByRole('button', { name: /^(Change location|Add your location)/ })
    .filter({ visible: true })
    .first()
    .click();
  const place = page.locator('#location-input');
  await place.fill('Tacoma');
  await page
    .getByRole('option', { name: /^Tacoma/ })
    .first()
    .click();
  await expect.poll(() => param(page, 'town'), WAIT).toBe('off');
  expect(param(page, 'location')).toContain('Tacoma');
});

for (const width of [390, 1024]) {
  test(`at ${width} a small location box shows only the place and the radius`, async ({
    page,
  }) => {
    await open(page, width, 'food', {
      location: '10025 Northeast 21st Street, Bellevue, Washington',
      coords: '-122.2029,47.6271',
      distance: '25',
      view: 'map',
    });
    const sentence = visible(page, 'search-serving-sentence');
    await expect(sentence).toContainText('within 25 miles', WAIT);
    const lead = sentence.getByText('Results serving');
    expect((await lead.boundingBox())?.width ?? 0).toBeLessThanOrEqual(1);
  });
}

for (const width of [390, 834]) {
  test(`at ${width} a search from the map stays on the map`, async ({
    page,
  }) => {
    await open(page, width, 'food', { ...YAKIMA, view: 'map' });
    await searchBox(page).click();
    await searchBox(page).fill('rent help');
    await searchBox(page).press('Enter');
    await expect.poll(() => param(page, 'query'), WAIT).toBe('rent help');
    await expect(page.getByTestId('map-search-bar')).toBeVisible(WAIT);
    expect(param(page, 'view')).toBe('map');
    await page.reload();
    await expect(page.getByTestId('map-search-bar')).toBeVisible(WAIT);
  });
}

for (const width of WIDTHS) {
  test(`at ${width} the location box leaves plus and minus free`, async ({
    page,
  }) => {
    await open(
      page,
      width,
      'food seattle',
      width < 1024 ? { ...YAKIMA, view: 'map' } : YAKIMA,
    );
    await expect(visible(page, 'typed-town-line')).toBeVisible(WAIT);
    const card = await page.locator('[data-map-control]').first().boundingBox();
    const zoom = await edges(page, 'map-zoom-controls');
    const apart =
      card!.x + card!.width <= zoom.x ||
      card!.x >= zoom.right ||
      card!.y >= zoom.bottom ||
      card!.y + card!.height <= zoom.y;
    expect(apart, 'the box and the buttons do not overlap').toBe(true);
  });
}
