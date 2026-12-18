import { baseURL } from '../playwright.config';
import { getCurrentTenant } from './fixtures/tenants';
import { expect, LOCALE, test, waitForSearchResultsSettled } from './helpers';
import { SEARCH_NAV_TIMEOUT_MS } from './timeouts';

/**
 * The location line shows two blue values: the place and the radius. They
 * must read as two things: separate elements, boxes that do not touch, and a
 * separator in the line's text.
 */

const tenant = getCurrentTenant();
const POINT = { location: 'Seattle, Washington', coords: '-122.3321,47.6062' };

function searchUrl(): string {
  const base = baseURL.endsWith('/') ? baseURL : `${baseURL}/`;
  const url = new URL(`${LOCALE}/search`, base);
  url.searchParams.set('query', tenant.broadQuery);
  url.searchParams.set('query_type', 'text');
  url.searchParams.set('location', POINT.location);
  url.searchParams.set('coords', POINT.coords);
  return url.href;
}

for (const viewport of [
  { name: '390', width: 390, height: 844 },
  { name: '1280', width: 1280, height: 900 },
]) {
  test(`place and radius stay apart at ${viewport.name}`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await page.goto(searchUrl(), { waitUntil: 'domcontentloaded' });
    await waitForSearchResultsSettled(page);

    const line = page.getByTestId('search-serving-sentence');
    const place = line.getByRole('button', { name: /^Change location/ });
    const radius = line.locator('#distance-select-trigger');
    await expect(place).toBeVisible({ timeout: SEARCH_NAV_TIMEOUT_MS });
    await expect(radius).toBeVisible();

    expect(
      await place.evaluate((el, r) => el === r, await radius.elementHandle()),
    ).toBe(false);
    const placeBox = (await place.boundingBox())!;
    const radiusBox = (await radius.boundingBox())!;
    const sameRow = Math.abs(placeBox.y - radiusBox.y) < placeBox.height / 2;
    const touches = sameRow
      ? radiusBox.x - (placeBox.x + placeBox.width) < 4
      : false;
    expect(touches, 'place and radius boxes touch').toBe(false);

    const text = (await line.textContent()) ?? '';
    const shownPlace = (await place.textContent())?.trim() ?? '';
    const afterPlace = text.slice(text.indexOf(shownPlace) + shownPlace.length);
    expect(afterPlace, 'separator after the place').toMatch(/^\s/);
    expect(text, 'space after "Radius:"').toMatch(/Radius:\s/);
  });
}
