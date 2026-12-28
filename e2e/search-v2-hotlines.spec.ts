import { baseURL } from '../playwright.config';
import { getCurrentTenant } from './fixtures/tenants';
import { expect, LOCALE, test } from './helpers';
import { SEARCH_NAV_TIMEOUT_MS } from './timeouts';

/** The 911, 988 and 211 buttons behind the phone button of the v2 results page. */

const tenant = getCurrentTenant();

for (const width of [390, 1280]) {
  test(`at ${width} the phone panel offers 911, 988 and 211 in their own colors`, async ({
    page,
  }) => {
    test.skip(!tenant.areaSearch, 'v2 tenants only');
    const base = baseURL.endsWith('/') ? baseURL : `${baseURL}/`;
    const url = new URL(`${LOCALE}/search`, base);
    url.searchParams.set('query', tenant.broadQuery);
    url.searchParams.set('query_type', 'text');
    url.searchParams.set('location', 'Seattle');
    url.searchParams.set('coords', '-122.3321,47.6062');
    await page.setViewportSize({ width, height: 900 });
    await page.goto(url.href);
    await page
      .getByTestId('emergency-phone')
      .filter({ visible: true })
      .click({ timeout: SEARCH_NAV_TIMEOUT_MS });

    const colors: string[] = [];
    for (const number of ['911', '988', '211']) {
      const button = page
        .getByTestId(`always-on-${number}-link`)
        .filter({ visible: true });
      await expect(button).toHaveAttribute('href', `tel:${number}`);
      colors.push(
        await button.evaluate((node) => getComputedStyle(node).backgroundColor),
      );
    }
    expect(new Set(colors).size).toBe(3);
    expect(colors[2]).toBe('rgb(255, 255, 255)');
  });
}

for (const width of [390, 1280]) {
  // A person in danger wants to know what 911 and 988 are for before they call, also with a screen reader.
  test(`at ${width} 911, 988 and 211 each carry a description`, async ({
    page,
  }) => {
    test.skip(!tenant.areaSearch, 'v2 tenants only');
    const base = baseURL.endsWith('/') ? baseURL : `${baseURL}/`;
    const url = new URL(`${LOCALE}/search`, base);
    url.searchParams.set('query', tenant.broadQuery);
    url.searchParams.set('query_type', 'text');
    url.searchParams.set('location', 'Seattle');
    url.searchParams.set('coords', '-122.3321,47.6062');
    await page.setViewportSize({ width, height: 900 });
    await page.goto(url.href);
    const phone = page.getByTestId('emergency-phone').filter({ visible: true });
    if (width < 768) await phone.click({ timeout: SEARCH_NAV_TIMEOUT_MS });
    else await phone.hover({ timeout: SEARCH_NAV_TIMEOUT_MS });
    for (const number of ['911', '988', '211']) {
      const link = page
        .getByTestId(`always-on-${number}-link`)
        .filter({ visible: true });
      const help = page
        .getByTestId(`always-on-${number}-help`)
        .filter({ visible: true });
      await expect(help).toHaveText(/\S/);
      const linkBox = (await link.boundingBox())!;
      const helpBox = (await help.boundingBox())!;
      expect(helpBox.y).toBeGreaterThanOrEqual(linkBox.y + linkBox.height - 1);
    }
    for (const [number, text] of [
      ['911', /police, fire or ambulance, now\./],
      ['988', /call or text if you feel unsafe or in emotional crisis\./],
      ['211', /call center/i],
    ] as const) {
      await expect(
        page.getByTestId(`always-on-${number}-help`).filter({ visible: true }),
      ).toHaveText(text);
      await expect(
        page.getByTestId(`always-on-${number}-link`).filter({ visible: true }),
      ).toHaveAccessibleDescription(text);
    }
  });
}
