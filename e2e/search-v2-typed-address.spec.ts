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

/** A street address typed in the search words is searched as a point, and the page names it. */

const WAIT = { timeout: SEARCH_NAV_TIMEOUT_MS };
const SCREENS = [
  ['phone', { width: 390, height: 844 }],
  ['tablet', { width: 834, height: 1112 }],
  ['desktop', { width: 1280, height: 900 }],
] as const;
const FIRST_CARDS = 10;
const NEAR_MILES = 10;
const YAKIMA_ORIGIN = /origin=46\.5\d+%2C-120\.5\d+/;

const line = (page: Page) =>
  page.getByTestId('typed-town-line').filter({ visible: true });
const undo = (page: Page) =>
  page.getByTestId('typed-town-undo').filter({ visible: true });
const cards = (page: Page) => page.locator('[data-search-result]');
const param = (page: Page, key: string) =>
  new URL(page.url()).searchParams.get(key);

// The phone list never says the place: its Map tab does (Lucas, 2026-12-17).
async function showPlaceLine(page: Page) {
  const shownCards = cards(page).filter({ visible: true });
  await expect(shownCards.or(line(page)).first()).toBeVisible(WAIT);
  if (page.viewportSize()!.width >= 768) return;
  if ((await line(page).count()) > 0) return;
  await page.getByRole('button', { name: 'Map', exact: true }).click();
}

async function cardMiles(page: Page) {
  const texts = await cards(page)
    .locator('[data-component-id="address"]')
    .allTextContents();
  return texts.flatMap((text) => {
    const miles = /([\d.]+)\s*mi\b/.exec(text)?.[1];
    return miles ? [Number(miles)] : [];
  });
}

test.skip(!hasWashingtonV2Data(), 'needs the Washington v2 search data');

for (const [screen, viewport] of SCREENS) {
  test.describe(`on a ${screen}`, () => {
    test.use({ viewport });

    // A person who types a whole address wants what is near that address. The page searched all of Yakima.
    test('a typed address is the place of the search', async ({ page }) => {
      await openTextSearch(page, 'food 402 S 4th Ave Yakima');
      await waitForSearchResultsSettled(page);
      await expect(cards(page).first()).toBeVisible(WAIT);
      const miles = await cardMiles(page);
      expect(
        miles.length,
        'the cards hold their distance from the address',
      ).toBeGreaterThan(0);
      expect(
        Math.max(...miles.slice(0, FIRST_CARDS)),
        'the first cards are near the address',
      ).toBeLessThanOrEqual(NEAR_MILES);
      await cards(page).first().locator('[data-card-toggle]').click();
      await expect(
        cards(page).first().locator('[data-component-id="address"] a').first(),
        'directions start at the address',
      ).toHaveAttribute('href', YAKIMA_ORIGIN);
      await showPlaceLine(page);
      await expect(line(page), 'the page names the address').toContainText(
        /near 402 (S|South) 4th Ave/,
        WAIT,
      );
    });

    // A person with a town already chosen names only a street of it. The page ignored the street.
    test('a street alone works with the town already chosen', async ({
      page,
    }) => {
      await openTextSearch(page, 'food S 4th Ave', YAKIMA);
      await showPlaceLine(page);
      await expect(line(page), 'the page names the street').toContainText(
        /near (S|South) 4th Ave/,
        WAIT,
      );
    });

    // A person who did not mean the address refuses it with one press.
    test('a refused address is only offered, not searched', async ({
      page,
    }) => {
      await openTextSearch(page, 'food 402 S 4th Ave Yakima');
      await showPlaceLine(page);
      await expect(line(page)).toContainText('4th Ave', WAIT);
      await undo(page).click();
      await expect(
        page.getByTestId('typed-town-back').filter({ visible: true }),
      ).toHaveText(/^Search .*4th Ave.* instead$/, WAIT);
      expect(param(page, 'location'), 'the chosen place stays').toContain(
        'Seattle',
      );
    });

    // A service with a number or a street word in its name is no address.
    test('a service named after a street sets no address', async ({ page }) => {
      await openTextSearch(page, '4th street clinic');
      await showPlaceLine(page);
      await expect(
        page
          .getByTestId('search-serving-sentence')
          .filter({ visible: true })
          .first(),
      ).toContainText('Seattle', WAIT);
      await expect(line(page)).toBeHidden();
    });
  });
}

// A house number that no map knows must not move the person to a wrong house: the town stays, and the street is offered.
test('an address the map does not know keeps the town and offers the street', async ({
  page,
}) => {
  await openTextSearch(page, 'food 9999 S 4th Ave Yakima');
  await expect(line(page).first()).toContainText('Yakima', WAIT);
  await expect(line(page).first()).not.toContainText('near 9999');
  await expect(
    page.getByTestId('typed-town-pick').filter({ visible: true }).first(),
    'the street is offered',
  ).toContainText('4th Ave', WAIT);
});

// A person who picks another distance after a typed address keeps the address.
test('another distance keeps the typed address', async ({ page }) => {
  await openTextSearch(page, 'food 402 S 4th Ave Yakima');
  await expect(line(page)).toContainText('4th Ave', WAIT);
  const distance = page
    .getByRole('combobox', { name: /radius/i })
    .filter({ visible: true })
    .first();
  await distance.click();
  const smallest = page.getByRole('option').nth(1);
  const miles = /^\d+/.exec(await smallest.innerText())![0];
  await smallest.click();
  await expect.poll(() => param(page, 'location'), WAIT).toContain('4th Ave');
  await expect.poll(() => param(page, 'distance'), WAIT).toBe(miles);
});

const LATER_ADDRESS = '10417 NE 17th St, Bellevue';

async function setPlaceInBox(page: Page, typed: string, shown: RegExp) {
  await expect(cards(page).first()).toBeVisible(WAIT);
  if (page.viewportSize()!.width < 768) {
    await page.getByRole('button', { name: 'Map', exact: true }).click();
  }
  const opener = page
    .getByRole('button', { name: /^(Change location|Add your location)/ })
    .filter({ visible: true })
    .first();
  if (!(await opener.isVisible())) {
    await page.getByTestId('search-inline-input').click();
  }
  await opener.click();
  await expect(page.locator('input:focus')).toHaveAttribute('role', 'combobox');
  await page.locator('input:focus').fill('');
  if (typed) await page.keyboard.type(typed);
  await page.getByRole('option', { name: shown }).first().click();
}

for (const [screen, viewport] of SCREENS) {
  test.describe(`the newest place on a ${screen}`, () => {
    test.use({ viewport });

    // A person who sets a place after typing a town wants what is near that place. The page kept the town.
    test('a place set after the words wins over the town in them', async ({
      page,
      browser,
    }) => {
      await openTextSearch(page, 'food seattle');
      await showPlaceLine(page);
      await expect(line(page)).toContainText('Seattle', WAIT);
      const withTown = page.url();

      await setPlaceInBox(page, LATER_ADDRESS, /17th/);
      await expect.poll(() => param(page, 'location'), WAIT).toContain('17th');
      await expect.poll(() => param(page, 'town'), WAIT).toBe('off');
      const back = page
        .getByTestId('typed-town-back')
        .filter({ visible: true });
      await expect(back).toHaveText('Search Seattle instead', WAIT);
      const placed = page.url();

      await back.click();
      await expect.poll(() => param(page, 'town'), WAIT).toBeNull();
      await showPlaceLine(page);
      await expect(line(page)).toContainText('Seattle', WAIT);
      await page.goBack();
      await showPlaceLine(page);
      await expect(back).toBeVisible(WAIT);

      await page.reload();
      await waitForSearchResultsSettled(page);
      expect(param(page, 'town')).toBe('off');
      await showPlaceLine(page);
      await expect(back).toBeVisible(WAIT);

      const context = await browser.newContext({ viewport });
      const fresh = await context.newPage();
      await fresh.goto(placed);
      await expect(
        fresh.getByTestId('typed-town-back').filter({ visible: true }),
      ).toBeVisible(WAIT);
      if (viewport.width < 768) {
        await fresh.getByRole('button', { name: 'Map', exact: true }).click();
      }
      await expect(
        fresh
          .getByTestId('search-serving-sentence')
          .filter({ visible: true })
          .first(),
      ).toContainText('17th', WAIT);
      await context.close();

      await page.goto(withTown);
      await page.goto(placed);
      await page.goBack();
      await showPlaceLine(page);
      await expect(line(page)).toContainText('Seattle', WAIT);

      await page.goto(placed);
      const box = page.getByTestId('search-inline-input');
      await box.click();
      await box.fill('food yakima');
      await box.press('Enter');
      await expect.poll(() => param(page, 'query'), WAIT).toBe('food yakima');
      expect(param(page, 'town')).toBeNull();
      await showPlaceLine(page);
      await expect(line(page)).toContainText('Yakima', WAIT);
    });
  });
}

const HERE = { latitude: 47.625, longitude: -122.2 };
const LATER_PLACES = [
  { name: 'the device place', typed: '', shown: /my location/i },
  { name: 'the typed town again', typed: 'Seattle', shown: /^Seattle/ },
];

for (const [screen, viewport] of SCREENS) {
  test.describe(`a later place on a ${screen}`, () => {
    test.use({ viewport, geolocation: HERE, permissions: ['geolocation'] });

    for (const { name, typed, shown } of LATER_PLACES) {
      test(`${name} wins over the town in the words`, async ({ page }) => {
        await openTextSearch(page, 'food seattle');
        await setPlaceInBox(page, typed, shown);
        await expect.poll(() => param(page, 'town'), WAIT).toBe('off');
      });
    }
  });
}
