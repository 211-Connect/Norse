import type { Page } from '@playwright/test';

import { baseURL } from '../playwright.config';
import { expect, getSearchMap, LOCALE, test } from './helpers';
import { SEARCH_NAV_TIMEOUT_MS, UI_SHELL_TIMEOUT_MS } from './timeouts';

const VIEWPORTS = [
  { width: 1280, height: 800 },
  { width: 390, height: 844 },
];
const BARE_SPOT_GAP_PX = 60;
const FAR_SPOT_PX = 150;
const PAGE_MARGIN_PX = 60;
const RESTING_READ_INTERVAL_MS = 300;
const RESTING_READS = 3;

function searchUrl(): string {
  const base = baseURL.endsWith('/') ? baseURL : `${baseURL}/`;
  const url = new URL(`${LOCALE}/search`, base);
  url.searchParams.set('query', 'food');
  url.searchParams.set('query_type', 'text');
  url.searchParams.set('location', 'Seattle, Washington, United States');
  url.searchParams.set('coords', '-122.330286,47.603243');
  url.searchParams.set('region', 'place:5363000');
  url.searchParams.set('sllc', '1');
  return url.href;
}

async function waitForMapToRest(page: Page) {
  const firstPin = getSearchMap(page).getByTestId('map-point').first();
  let previous = '';
  let restingReads = 0;
  await expect
    .poll(
      async () => {
        const box = await firstPin.boundingBox();
        const current = JSON.stringify(box);
        restingReads = current === previous ? restingReads + 1 : 0;
        previous = current;
        return restingReads;
      },
      { intervals: [RESTING_READ_INTERVAL_MS], timeout: SEARCH_NAV_TIMEOUT_MS },
    )
    .toBeGreaterThanOrEqual(RESTING_READS);
}

async function openMap(page: Page) {
  await page.goto(searchUrl(), { waitUntil: 'domcontentloaded' });
  if (page.viewportSize()!.width < 768) {
    const button = page
      .getByTestId('results-view-toggle')
      .getByRole('button', { name: 'Map' });
    await expect(async () => {
      await button.click();
      await expect(button).toHaveAttribute('aria-pressed', 'true', {
        timeout: 3000,
      });
    }).toPass({ timeout: UI_SHELL_TIMEOUT_MS });
  }
  await expect(getSearchMap(page).getByTestId('map-point').first()).toBeVisible(
    { timeout: SEARCH_NAV_TIMEOUT_MS },
  );
  await expect(getSearchMap(page)).toHaveAttribute('data-fit-count', /[1-9]/);
  await expect(page.getByTestId('map-area-loading')).toHaveAttribute(
    'data-shown',
    'false',
  );
  await waitForMapToRest(page);
}

async function bareSpots(page: Page) {
  const spots = await getSearchMap(page).evaluate((map, gap) => {
    const box = map.getBoundingClientRect();
    const circles = [...map.querySelectorAll('[data-testid="map-point"]')].map(
      (point) => point.getBoundingClientRect(),
    );
    const free: { x: number; y: number }[] = [];
    for (let row = 0.8; row > 0.25; row -= 0.1) {
      for (let column = 0.2; column < 0.8; column += 0.1) {
        const x = box.x + box.width * column;
        const y = box.y + box.height * row;
        const isFree = circles.every(
          (circle) => Math.hypot(circle.x - x, circle.y - y) > gap,
        );
        if (isFree && document.elementFromPoint(x, y)?.tagName === 'CANVAS')
          free.push({ x, y });
      }
    }
    return free;
  }, BARE_SPOT_GAP_PX);
  expect(spots.length, 'bare map spots').toBeGreaterThan(1);
  const first = spots[0];
  const second = spots.find(
    (spot) => Math.hypot(spot.x - first.x, spot.y - first.y) > FAR_SPOT_PX,
  )!;
  return { first, second };
}

for (const viewport of VIEWPORTS) {
  test.describe(`location bubble at ${viewport.width}px`, () => {
    test.use({ viewport });

    test('a second click elsewhere on the map closes the bubble', async ({
      page,
    }) => {
      await openMap(page);
      const bubble = page.getByTestId('location-bubble');
      const { first, second } = await bareSpots(page);
      await page.mouse.click(first.x, first.y);
      await expect(bubble).toHaveCount(1);
      await page.mouse.click(second.x, second.y);
      await expect(bubble).toHaveCount(0);
    });

    test('a click on the page outside the map closes the bubble', async ({
      page,
    }) => {
      test.skip(viewport.width < 768, 'No page beside the map on the Map tab');
      await openMap(page);
      const bubble = page.getByTestId('location-bubble');
      const box = (await getSearchMap(page).boundingBox())!;
      await page.mouse.click(box.x + box.width * 0.5, box.y + box.height * 0.3);
      await expect(bubble).toHaveCount(1);
      await page.mouse.click(box.x - PAGE_MARGIN_PX, box.y + 200);
      await expect(bubble).toHaveCount(0);
    });

    test('a click on the bubble sets the place', async ({ page }) => {
      await openMap(page);
      const bubble = page.getByTestId('location-bubble');
      const { first } = await bareSpots(page);
      const before = page.url();
      await page.mouse.click(first.x, first.y);
      await bubble.click();
      await expect(bubble).toHaveCount(0);
      const placeChanged = expect.poll(() => page.url()).not.toBe(before);
      const noAddressToast = expect(
        page.getByText('No address found there'),
      ).toBeVisible();
      await Promise.any([placeChanged, noAddressToast]);
    });

    test('a click on a pin closes the bubble and still opens the pin on a phone', async ({
      page,
    }) => {
      await openMap(page);
      const bubble = page.getByTestId('location-bubble');
      const { first } = await bareSpots(page);
      await page.mouse.click(first.x, first.y);
      await expect(bubble).toHaveCount(1);
      const pin = await getSearchMap(page).evaluate((map) => {
        const box = map.getBoundingClientRect();
        for (const point of map.querySelectorAll(
          '[data-testid="map-point"][data-resources="1"]',
        )) {
          const rect = point.getBoundingClientRect();
          const x = rect.x + rect.width / 2;
          const y = rect.y + rect.height / 2;
          const isInside =
            x > box.x && x < box.right && y > box.y && y < box.bottom;
          if (isInside && document.elementFromPoint(x, y)?.tagName === 'CANVAS')
            return { x, y };
        }
        return null;
      });
      expect(pin, 'a clickable pin').not.toBeNull();
      await page.mouse.click(pin!.x, pin!.y);
      await expect(bubble).toHaveCount(0);
      if (viewport.width < 768)
        await expect(page.getByTestId('pin-card')).toBeVisible();
    });
  });
}

const AUTO_CLOSE_WAIT_MS = 8000;
const HOLD_MS = 7000;

for (const viewport of VIEWPORTS) {
  test.describe(`location bubble timer and close button at ${viewport.width}px`, () => {
    test.use({ viewport });

    test('the bubble closes by itself after a few seconds', async ({
      page,
    }) => {
      await openMap(page);
      const bubble = page.getByTestId('location-bubble');
      const { first } = await bareSpots(page);
      await page.mouse.click(first.x, first.y);
      await expect(bubble).toHaveCount(1);
      await expect(bubble).toHaveCount(0, { timeout: AUTO_CLOSE_WAIT_MS });
    });

    test('the bubble stays open while the pointer or focus is on it', async ({
      page,
    }) => {
      test.skip(viewport.width < 768, 'No hover on a phone');
      await openMap(page);
      const bubble = page.getByTestId('location-bubble');
      const { first } = await bareSpots(page);
      await page.mouse.click(first.x, first.y);
      await bubble.hover();
      await page.waitForTimeout(HOLD_MS);
      await expect(bubble).toHaveCount(1);
      await page.mouse.move(first.x, first.y + 200);
      await expect(bubble).toHaveCount(0, { timeout: AUTO_CLOSE_WAIT_MS });
    });

    test('the bubble stays open while it has keyboard focus', async ({
      page,
    }) => {
      await openMap(page);
      const bubble = page.getByTestId('location-bubble');
      const { first } = await bareSpots(page);
      await page.mouse.click(first.x, first.y);
      await bubble.focus();
      await page.waitForTimeout(HOLD_MS);
      await expect(bubble).toHaveCount(1);
    });

    test('the x button closes the bubble and does not set the place', async ({
      page,
    }) => {
      await openMap(page);
      const bubble = page.getByTestId('location-bubble');
      const { first } = await bareSpots(page);
      const before = page.url();
      await page.mouse.click(first.x, first.y);
      const close = page.getByRole('button', { name: 'Close' });
      const box = (await close.boundingBox())!;
      expect(box.width).toBeGreaterThanOrEqual(44);
      expect(box.height).toBeGreaterThanOrEqual(44);
      expect(box.x).toBeGreaterThan((await bubble.boundingBox())!.x);
      await close.click();
      await expect(bubble).toHaveCount(0);
      expect(page.url()).toBe(before);
    });
  });
}
