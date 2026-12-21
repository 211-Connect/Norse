import type { Page } from '@playwright/test';

import { baseURL } from '../playwright.config';
import { getCurrentTenant } from './fixtures/tenants';
import { expect, LOCALE, test } from './helpers';
import { SEARCH_NAV_TIMEOUT_MS } from './timeouts';

/**
 * A v2 result card shows its show-more button only when opening the card
 * reveals something: a cut-off description or details the layout hides.
 * Skips for tenants without v2.
 */

const VIEWPORTS = [
  { name: '1280', width: 1280, height: 900 },
  { name: '390', width: 390, height: 844 },
];

const tenant = getCurrentTenant();

async function openSearch(page: Page) {
  const base = baseURL.endsWith('/') ? baseURL : `${baseURL}/`;
  const url = new URL(`${LOCALE}/search`, base);
  url.searchParams.set('query', tenant.broadQuery);
  url.searchParams.set('query_type', 'text');
  url.searchParams.set('location', 'Seattle');
  url.searchParams.set('coords', '-122.3321,47.6062');
  await page.goto(url.href, { waitUntil: 'networkidle' });
  test.skip(
    !(await page.getByTestId('search-inline-input').isVisible()),
    'tenant has no v2 search',
  );
  await expect(page.getByTestId('card-description').first()).toBeVisible({
    timeout: SEARCH_NAV_TIMEOUT_MS,
  });
}

for (const viewport of VIEWPORTS) {
  test(`show more appears only when the card has more to show (${viewport.name})`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport);
    await openSearch(page);

    const descriptions = page.getByTestId('card-description');
    const count = await descriptions.count();
    expect(count).toBeGreaterThan(0);

    const tally = { cutWithButton: 0, opened: 0, noButton: 0 };
    for (let i = 0; i < count; i += 1) {
      const description = descriptions.nth(i);
      const cut = await description.evaluate(
        (el) => el.scrollHeight > el.clientHeight + 1,
      );
      const card = description.locator('xpath=ancestor::*[@id][1]');
      const toggle = card.locator('[data-card-toggle]');
      if (cut) {
        await expect(toggle).toHaveCount(1);
        tally.cutWithButton += 1;
        continue;
      }
      if ((await toggle.count()) === 0) {
        tally.noButton += 1;
        continue;
      }
      await toggle.click();
      await expect(card.getByTestId('card-details')).not.toBeEmpty();
      await expect(card.getByTestId('card-details')).not.toHaveText('');
      tally.opened += 1;
    }
    expect(tally.cutWithButton + tally.opened + tally.noButton).toBe(count);
    expect(tally.cutWithButton + tally.opened).toBeGreaterThan(0);
  });
}
