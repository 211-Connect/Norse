import { baseURL } from '../playwright.config';
import { getCurrentTenant } from './fixtures/tenants';
import {
  expect,
  LOCALE,
  test,
  waitForPageStabilized,
  waitForSearchResultsSettled,
} from './helpers';
import { SEARCH_NAV_TIMEOUT_MS } from './timeouts';

/** Crisis layout: 911 and 988, the Not a crisis button under them, and the refine questions at once. */

const tenant = getCurrentTenant();
const PLACE = { location: 'Seattle', coords: '-122.3321,47.6062' };

function searchUrl(query: string): string {
  const base = baseURL.endsWith('/') ? baseURL : `${baseURL}/`;
  const url = new URL(`${LOCALE}/search`, base);
  url.searchParams.set('query', query);
  url.searchParams.set('query_type', 'text');
  url.searchParams.set('location', PLACE.location);
  url.searchParams.set('coords', PLACE.coords);
  return url.href;
}

for (const viewport of [
  { width: 390, height: 844 },
  { width: 1280, height: 800 },
]) {
  test.describe(`at ${viewport.width}px`, () => {
    test.skip(!tenant.areaSearch, 'Needs a tenant with v2 search');
    test.use({ viewport });

    test('a crisis query shows 911, 988, Not a crisis under them and the questions together', async ({
      page,
    }) => {
      await page.goto(searchUrl('i want to kill myself'));
      const card = page.getByTestId('crisis-card');
      await expect(card).toBeVisible({ timeout: SEARCH_NAV_TIMEOUT_MS });
      await expect(page.getByTestId('crisis-call-911')).toHaveAttribute(
        'href',
        /^tel:/,
      );
      await expect(page.getByTestId('crisis-call-988')).toHaveAttribute(
        'href',
        /^tel:/,
      );
      const notCrisis = card.getByTestId('crisis-not-crisis');
      await expect(notCrisis).toBeVisible();
      const call988 = await page.getByTestId('crisis-call-988').boundingBox();
      const button = await notCrisis.boundingBox();
      expect(button!.y).toBeGreaterThan(call988!.y + call988!.height - 1);
      await expect(
        page.getByTestId('search-refine-question').filter({ visible: true }),
      ).toBeVisible({
        timeout: SEARCH_NAV_TIMEOUT_MS,
      });
      await expect(card).toBeVisible();
    });

    // A person who is not in crisis taps once and is back at ordinary results.
    test('Not a crisis leaves the crisis card and keeps the questions', async ({
      page,
    }) => {
      await page.goto(searchUrl('i want to kill myself'));
      await expect(page.getByTestId('crisis-card')).toBeVisible({
        timeout: SEARCH_NAV_TIMEOUT_MS,
      });
      await expect(
        page.getByTestId('search-refine-question').filter({ visible: true }),
      ).toBeVisible({ timeout: SEARCH_NAV_TIMEOUT_MS });
      await waitForPageStabilized(page);
      await page.getByTestId('crisis-not-crisis').click();
      await expect(
        page.getByTestId('crisis-card'),
        "one click on 'Not a crisis' leaves the crisis card",
      ).toHaveCount(0, { timeout: SEARCH_NAV_TIMEOUT_MS });
      await expect(
        page.getByTestId('search-refine-question').filter({ visible: true }),
      ).toBeVisible();
    });

    test('the danger question stays as a bar after a scroll', async ({
      page,
    }) => {
      await page.goto(searchUrl('I feel unsafe'));
      const prompt = page
        .getByTestId('crisis-prompt')
        .filter({ visible: true });
      await expect(prompt).toBeVisible({ timeout: SEARCH_NAV_TIMEOUT_MS });
      await expect(async () => {
        await page.mouse.move(100, 500);
        await page.mouse.wheel(0, 1500);
        await expect(prompt).toBeInViewport({ timeout: 1000 });
        const box = await prompt.boundingBox();
        expect(box!.height).toBeLessThan(80);
      }).toPass({ timeout: SEARCH_NAV_TIMEOUT_MS });
      await expect(prompt.getByTestId('crisis-yes-now')).toBeInViewport();
      await expect(prompt.getByTestId('crisis-okay')).toBeInViewport();
    });

    test('a normal query shows no crisis card', async ({ page }) => {
      await page.goto(searchUrl(tenant.broadQuery));
      await waitForSearchResultsSettled(page);
      await expect(page.getByTestId('crisis-card')).toHaveCount(0);
    });
  });
}
