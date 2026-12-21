import type { Page } from '@playwright/test';

import { baseURL } from '../playwright.config';
import {
  expect,
  guide,
  isLocationRequiredLive,
  isV2SearchEnabled,
  LOCALE,
  locationField,
  locationHeading,
  test,
} from './helpers';
import { SEARCH_NAV_TIMEOUT_MS } from './timeouts';

/** Skips on sites that run v1 search. */

test.skip(!isV2SearchEnabled(), 'This site runs v1 search');

async function openFind(page: Page, query: string) {
  const base = baseURL.endsWith('/') ? baseURL : `${baseURL}/`;
  const url = new URL(`${LOCALE}/find`, base);
  url.searchParams.set('query', query);
  await page.goto(url.href);
}

for (const width of [390, 1280]) {
  test.describe(`location question skip at ${width}px`, () => {
    test.use({ viewport: { width, height: 844 } });
    test.setTimeout(120_000);

    test('one label, goes straight to results, location is not asked again', async ({
      page,
    }) => {
      test.skip(
        isLocationRequiredLive(),
        'a site that requires a place has no Skip to results: the test below checks that',
      );
      await openFind(page, 'food and rent');
      await expect(locationHeading(page)).toBeVisible({
        timeout: SEARCH_NAV_TIMEOUT_MS,
      });
      await expect(
        page.getByRole('button', { name: /skip|not now/i }),
      ).toHaveCount(1);
      const skip = page.getByTestId('guide-see-results');
      await expect(skip).toHaveText('Skip to results');
      await skip.click();
      await page.waitForURL(/\/search\?.*asked=location/, {
        timeout: SEARCH_NAV_TIMEOUT_MS,
      });
      await expect(page.locator('#search-results-heading')).toBeVisible({
        timeout: SEARCH_NAV_TIMEOUT_MS,
      });
      await expect(page.getByTestId('resource-link').first()).toBeVisible({
        timeout: SEARCH_NAV_TIMEOUT_MS,
      });
      await expect(locationHeading(page)).toHaveCount(0);
    });

    for (const typed of ['Tacoma', '98101', '400 Broad St Seattle']) {
      test(`2.4 a picked suggestion for ${typed} sets the place and goes on`, async ({
        page,
      }) => {
        await openFind(page, 'food');
        await expect(locationHeading(page)).toBeVisible({
          timeout: SEARCH_NAV_TIMEOUT_MS,
        });
        await locationField(page).fill(typed);
        const option = page.getByRole('option').filter({ visible: true });
        await expect(option.first()).toContainText(typed.split(' ')[0]!, {
          timeout: SEARCH_NAV_TIMEOUT_MS,
        });
        await option.first().click();
        await expect(locationHeading(page)).toHaveCount(0, {
          timeout: SEARCH_NAV_TIMEOUT_MS,
        });
        await expect(
          guide(page)
            .getByRole('group')
            .or(page.getByTestId('resource-link'))
            .first(),
        ).toBeVisible({ timeout: SEARCH_NAV_TIMEOUT_MS });
        await expect(page).toHaveURL(/[?&]coords=/, {
          timeout: SEARCH_NAV_TIMEOUT_MS,
        });
      });
    }

    test('a site that requires a location offers no Skip to results', async ({
      page,
    }) => {
      test.skip(
        !isLocationRequiredLive(),
        'this site does not require a location',
      );
      await openFind(page, 'food and rent');
      await expect(locationHeading(page)).toBeVisible({
        timeout: SEARCH_NAV_TIMEOUT_MS,
      });
      await expect(page.getByTestId('guide-see-results')).toHaveCount(0);
    });
  });
}

test.describe('location question suggestions', () => {
  test.use({ viewport: { width: 1280, height: 844 } });
  test.setTimeout(150_000);

  for (const typed of ['Tacoma', '98101', '400 Broad St Seattle']) {
    test(`2.4 ${typed} gets the same suggestions as the results-page box`, async ({
      page,
    }) => {
      const suggestions = async () => {
        const options = page.getByRole('option').filter({ visible: true });
        await expect(options.first()).toContainText(typed.split(' ')[0]!, {
          timeout: SEARCH_NAV_TIMEOUT_MS,
        });
        return (await options.allInnerTexts())
          .map((text) => text.trim())
          .filter((text) => text !== 'Everywhere')
          .slice(0, 3);
      };
      await openFind(page, 'food');
      await locationField(page).fill(typed);
      const inQuestion = await suggestions();

      await page.goto(
        `${baseURL.replace(/\/$/, '')}/${LOCALE}/search?query=food&query_type=text`,
      );
      await page
        .getByRole('button', { name: 'Add your location' })
        .first()
        .click();
      await page
        .getByRole('combobox')
        .filter({ visible: true })
        .last()
        .fill(typed);
      await expect.poll(suggestions).toEqual(inQuestion);
    });
  }
});
