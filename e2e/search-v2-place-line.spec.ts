import type { Page } from '@playwright/test';

import { baseURL } from '../playwright.config';
import { getCurrentTenant } from './fixtures/tenants';
import { expect, LOCALE, test } from './helpers';
import { SEARCH_NAV_TIMEOUT_MS } from './timeouts';

/** The sentence that names the searched place and its radius. */

const tenant = getCurrentTenant();
const TOWN = {
  location: 'Seattle, Washington',
  coords: '-122.3321,47.6062',
  region: 'place:5363000',
};
const ADDRESS = {
  location: '299 Minor Avenue North, Seattle, Washington',
  coords: '-122.3321,47.6205',
};
const CASES = [
  {
    name: 'a town',
    params: TOWN,
    line: /^Results serving Seattle, Washington \+ Add a radius$/,
  },
  {
    name: 'a town with a radius',
    params: { ...TOWN, distance: '5' },
    line: /^Results serving Seattle, Washington and places located within 5 miles$/,
  },
  {
    name: 'a town whose name starts with a number',
    params: { ...TOWN, location: '29 Palms, California' },
    line: /^Results serving 29 Palms, California \+ Add a radius$/,
  },
  {
    name: 'an address',
    params: { ...ADDRESS, distance: '0' },
    line: /^Results serving 299 Minor Avenue North(, Seattle, Washington)? \+ Add a radius$/,
  },
  {
    name: 'an address with a radius',
    params: { ...ADDRESS, distance: '5' },
    line: /^Results serving 299 Minor Avenue North(, Seattle, Washington)?, located within 5 miles$/,
  },
];

async function open(page: Page, width: number, params: Record<string, string>) {
  const base = baseURL.endsWith('/') ? baseURL : `${baseURL}/`;
  const url = new URL(`${LOCALE}/search`, base);
  url.searchParams.set('query', tenant.broadQuery);
  url.searchParams.set('query_type', 'text');
  for (const [key, value] of Object.entries(params)) {
    url.searchParams.set(key, value);
  }
  await page.setViewportSize({ width, height: 900 });
  await page.goto(url.href);
  if (width < 768) await page.getByRole('button', { name: 'Map' }).click();
}

for (const width of [390, 1280]) {
  for (const { name, params, line } of CASES) {
    test(`at ${width} the place line for ${name}`, async ({ page }) => {
      test.skip(!tenant.areaSearch, 'v2 tenants only');
      await open(page, width, params);
      const sentence = page
        .getByTestId('search-serving-sentence')
        .filter({ visible: true });
      await expect
        .poll(
          () =>
            sentence.evaluate((node) =>
              (node as HTMLElement).innerText
                .replace('Radius:', '')
                .replace(/\s+/g, ' ')
                .replace(' ,', ',')
                .trim(),
            ),
          { timeout: SEARCH_NAV_TIMEOUT_MS },
        )
        .toMatch(line);
    });
  }
}

const LONG_PLACE =
  '10417 Northeast 17th Street, Bellevue, Washington 98004, United States';

for (const [width, shown] of [
  [390, '10417 Northeast 17th Street'],
  [834, '10417 Northeast 17th Street, Bellevue, Washington 98004'],
] as const) {
  // A person wants the whole address when it fits, and its street when it does not.
  test(`at ${width} a long address shows ${shown}`, async ({ page }) => {
    test.skip(!tenant.areaSearch, 'v2 tenants only');
    await open(page, width, {
      location: LONG_PLACE,
      coords: '-122.200852,47.625052',
      distance: '0',
    });
    const place = page
      .getByTestId('search-serving-sentence')
      .filter({ visible: true })
      .getByRole('button', { name: /^Change location/ });
    await expect(place).toHaveText(shown, { timeout: SEARCH_NAV_TIMEOUT_MS });
    await expect(place).toHaveAccessibleName(
      'Change location, now 10417 Northeast 17th Street, Bellevue, Washington 98004',
    );
  });
}

const LONG_STREET =
  '1234 Extraordinarily Long Boulevard Northeast Extension Avenue South';

for (const width of [390, 1280]) {
  test(`at ${width} a long street is cut with an ellipsis and the line stays on the page`, async ({
    page,
  }) => {
    test.skip(!tenant.areaSearch, 'v2 tenants only');
    await open(page, width, {
      location: `${LONG_STREET}, Seattle, Washington`,
      coords: ADDRESS.coords,
      distance: '0',
    });
    const sentence = page
      .getByTestId('search-serving-sentence')
      .filter({ visible: true });
    const place = sentence.getByRole('button', { name: /^Change location/ });
    await expect(place).toBeVisible({ timeout: SEARCH_NAV_TIMEOUT_MS });
    await expect(place).toContainText(LONG_STREET);
    await expect(place).not.toContainText('Seattle');
    await expect(place).toHaveAttribute(
      'title',
      `${LONG_STREET}, Seattle, Washington`,
    );
    const clipped = place.locator('span').first();
    await expect
      .poll(() =>
        clipped.evaluate((node) => {
          const style = getComputedStyle(node);
          return {
            ellipsis: style.textOverflow === 'ellipsis',
            hidden: style.overflow === 'hidden',
            cut: node.scrollWidth > node.clientWidth,
          };
        }),
      )
      .toEqual({ ellipsis: true, hidden: true, cut: true });
    const box = await place.boundingBox();
    expect(box).not.toBeNull();
    expect(box!.x + box!.width).toBeLessThanOrEqual(width);
    const overflow = await page.evaluate(
      () =>
        document.documentElement.scrollWidth -
        document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
  });
}

// A person wants to find the radius control easily and not hit the place link by mistake.
for (const width of [390, 1280]) {
  test(`at ${width} 'Add a radius' is a link like the place and stands apart from it`, async ({
    page,
  }) => {
    test.skip(!tenant.areaSearch, 'v2 tenants only');
    await open(page, width, TOWN);
    const sentence = page
      .getByTestId('search-serving-sentence')
      .filter({ visible: true });
    const place = sentence.getByRole('button', { name: /change location/i });
    const radius = sentence.getByText('Add a radius');
    await expect(radius).toBeVisible({ timeout: SEARCH_NAV_TIMEOUT_MS });
    await expect(radius).toHaveCSS(
      'color',
      await place.evaluate((node) => getComputedStyle(node).color),
    );
    const placeBox = (await place.boundingBox())!;
    const radiusBox = (await radius.boundingBox())!;
    if (radiusBox.y < placeBox.y + placeBox.height) {
      expect(
        radiusBox.x - (placeBox.x + placeBox.width),
      ).toBeGreaterThanOrEqual(6);
    }
  });
}
