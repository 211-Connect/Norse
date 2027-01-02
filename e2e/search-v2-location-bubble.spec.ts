import type { Page } from '@playwright/test';

import { baseURL } from '../playwright.config';
import {
  expect,
  getSearchMap,
  isV2SearchEnabled,
  LOCALE,
  test,
} from './helpers';
import { SEARCH_NAV_TIMEOUT_MS, UI_SHELL_TIMEOUT_MS } from './timeouts';

const VIEWPORTS = [
  { width: 1280, height: 800 },
  { width: 390, height: 844 },
];
const BARE_SPOT_GAP_PX = 60;
const RESTING_READ_INTERVAL_MS = 300;
const RESTING_READS = 3;

test.skip(() => !isV2SearchEnabled(), 'v2 search is off on this site');

function searchUrl(query = 'food'): string {
  const base = baseURL.endsWith('/') ? baseURL : `${baseURL}/`;
  const url = new URL(`${LOCALE}/search`, base);
  url.searchParams.set('query', query);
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

async function openMap(page: Page, query?: string) {
  await page.goto(searchUrl(query), { waitUntil: 'domcontentloaded' });
  if (page.viewportSize()!.width < 1024) {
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
  expect(spots.length, 'bare map spots').toBeGreaterThan(0);
  return spots;
}

async function bareSpot(page: Page) {
  return (await bareSpots(page))[0];
}

for (const viewport of VIEWPORTS) {
  test.describe(`location bubble at ${viewport.width}px`, () => {
    test.use({ viewport });

    test('a click on a pin closes the bubble and still opens the pin on a phone', async ({
      page,
    }) => {
      await openMap(page);
      const bubble = page.getByTestId('location-bubble');
      const first = await bareSpot(page);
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
      const first = await bareSpot(page);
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
      const first = await bareSpot(page);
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
      const first = await bareSpot(page);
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
      const first = await bareSpot(page);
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

const GLIDE_WATCH_MS = 900;
const MIN_GLIDE_FRAMES = 3;

/** Every place the bubble's dot is drawn from now on, one per animation frame. */
async function watchDot(page: Page) {
  await page.evaluate((watchMs) => {
    const seen: { x: number; y: number }[] = [];
    (window as any).__dotFrames = seen;
    const end = performance.now() + watchMs;
    const record = () => {
      const dot = document.querySelector('[data-testid="location-dot"]');
      if (dot) {
        const { x, y, width, height } = dot.getBoundingClientRect();
        seen.push({ x: x + width / 2, y: y + height / 2 });
      }
      if (performance.now() < end) requestAnimationFrame(record);
    };
    requestAnimationFrame(record);
  }, GLIDE_WATCH_MS);
}

const dotFrames = (page: Page) =>
  page.evaluate(
    () => (window as any).__dotFrames as { x: number; y: number }[],
  );

for (const viewport of VIEWPORTS) {
  test.describe(`location bubble move and hover at ${viewport.width}px`, () => {
    test.use({ viewport });

    test('a second map click glides the bubble to the new spot, never jumps', async ({
      page,
    }) => {
      await openMap(page);
      const bubble = page.getByTestId('location-bubble');
      const spots = await bareSpots(page);
      const first = spots[0];
      const second = spots[spots.length - 1];
      expect(
        Math.hypot(second.x - first.x, second.y - first.y),
        'two far apart bare spots',
      ).toBeGreaterThan(100);
      await page.mouse.click(first.x, first.y);
      await expect(bubble).toHaveCount(1);
      await page.waitForTimeout(400);

      await watchDot(page);
      await page.mouse.click(second.x, second.y);
      await page.waitForTimeout(GLIDE_WATCH_MS);
      await expect(bubble).toHaveCount(1);

      const frames = await dotFrames(page);
      const total = Math.hypot(second.x - first.x, second.y - first.y);
      const between = frames.filter((frame) => {
        const travelled = Math.hypot(frame.x - first.x, frame.y - first.y);
        const left = Math.hypot(frame.x - second.x, frame.y - second.y);
        return travelled > total * 0.1 && left > total * 0.1;
      });
      expect(
        between.length,
        'frames between the two spots',
      ).toBeGreaterThanOrEqual(MIN_GLIDE_FRAMES);
      const last = frames[frames.length - 1];
      expect(Math.hypot(last.x - second.x, last.y - second.y)).toBeLessThan(
        total * 0.05,
      );
    });

    test('the Add your location button and its x never turn transparent on hover', async ({
      page,
    }) => {
      test.skip(viewport.width < 768, 'No hover on a phone');
      await openMap(page);
      const spot = await bareSpot(page);
      await page.mouse.click(spot.x, spot.y);
      for (const control of [
        page.getByTestId('location-bubble'),
        page.getByTestId('location-bubble-close'),
      ]) {
        await control.hover();
        await page.waitForTimeout(300);
        const alpha = await control.evaluate((element) => {
          const color = getComputedStyle(element).backgroundColor;
          const slash = color.match(/\/\s*([\d.]+)(%?)\s*\)$/);
          if (slash) return Number(slash[1]) / (slash[2] ? 100 : 1);
          const comma = color.match(/rgba\([^)]*,\s*([\d.]+)\)$/);
          return comma ? Number(comma[1]) : 1;
        });
        expect(alpha).toBe(1);
      }
    });
  });
}

test.describe('location bubble on an upright tablet', () => {
  test.use({ viewport: { width: 834, height: 1112 } });

  // A person who taps the bare map gets the location offer beside the dot, not
  // a bar across the bottom.
  test('the location offer stays beside its dot', async ({ page }) => {
    await openMap(page);
    const first = await bareSpot(page);
    await page.mouse.click(first.x, first.y);
    const offer = page.locator('.maplibregl-popup', {
      has: page.getByTestId('location-bubble'),
    });
    await expect(offer).toBeVisible();
    const dot = (await page.getByTestId('location-dot').boundingBox())!;
    const bubble = (await offer.boundingBox())!;
    expect(bubble.width).toBeLessThan(834 / 2);
    expect(Math.abs(bubble.y + bubble.height - dot.y)).toBeLessThan(80);
  });
});

for (const viewport of [...VIEWPORTS, { width: 834, height: 1112 }]) {
  test.describe(`a tapped place at ${viewport.width}px`, () => {
    test.use({ viewport });

    // A person who typed a town and then taps a place on the map wants what is near the tap.
    test('wins over the town in the words', async ({ page }) => {
      await openMap(page, 'food seattle');
      const spot = await bareSpot(page);
      await page.mouse.click(spot.x, spot.y);
      await page.getByTestId('location-bubble').click();
      await expect
        .poll(() => new URL(page.url()).searchParams.get('town'), {
          timeout: SEARCH_NAV_TIMEOUT_MS,
        })
        .toBe('off');
    });
  });
}
