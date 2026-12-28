import type { Page } from '@playwright/test';

import {
  expect,
  hasWashingtonV2Data,
  isLocationRequired,
  test,
  v2Url,
} from './helpers';
import { SEARCH_NAV_TIMEOUT_MS } from './timeouts';

/** The find page offers the location button under its search box. */

// A person on the front page wants to set their place right under the search box.
for (const width of [390, 1280]) {
  test(`at ${width} the find page without a place offers 'Add your location' under the box`, async ({
    page,
  }) => {
    test.skip(!hasWashingtonV2Data(), 'needs the Washington v2 data');
    await page.setViewportSize({ width, height: 900 });
    await page.goto(v2Url('find'));
    const input = page.getByTestId('landing-input');
    const button = page.getByTestId('landing-location-change');
    await expect(button).toHaveText('Add your location', {
      timeout: SEARCH_NAV_TIMEOUT_MS,
    });
    const inputBox = (await input.boundingBox())!;
    const buttonBox = (await button.boundingBox())!;
    const gap = buttonBox.y - (inputBox.y + inputBox.height);
    expect(gap).toBeGreaterThanOrEqual(0);
    expect(gap).toBeLessThanOrEqual(64);
  });
}

// A person who searches from the front page wants to see and set the place in the box itself, so that the results are near them.
for (const width of [390, 1280]) {
  test(`at ${width} the home search box has the location line and keeps the picked place`, async ({
    page,
  }) => {
    test.skip(!hasWashingtonV2Data(), 'needs the Washington v2 data');
    await page.setViewportSize({ width, height: 900 });
    await page.goto(v2Url(''));
    const input = page.getByTestId('search-need-input');
    await expect(async () => {
      await page.getByTestId('search-trigger').first().click();
      await expect(input).toBeVisible({ timeout: 3000 });
    }).toPass({ timeout: SEARCH_NAV_TIMEOUT_MS });
    const line = page
      .getByTestId('search-dialog')
      .getByTestId('landing-location');
    const change = line.getByTestId('landing-location-change');
    await expect(change, 'at rest').toHaveText('Add your location');

    await input.fill('foo');
    const option = page
      .getByTestId('search-dialog')
      .getByRole('option')
      .first();
    await expect(option).toBeVisible({ timeout: SEARCH_NAV_TIMEOUT_MS });
    await expect(change, 'with suggestions open').toBeInViewport();
    const lineBox = (await line.boundingBox())!;
    const optionBox = (await option.boundingBox())!;
    expect(
      optionBox.y,
      'suggestions open below the location line',
    ).toBeGreaterThanOrEqual(lineBox.y + lineBox.height - 1);

    await change.click();
    await page.keyboard.type('Tacoma');
    await line
      .getByRole('option', { name: /Tacoma/ })
      .first()
      .click({ timeout: SEARCH_NAV_TIMEOUT_MS });
    await expect(line).toContainText('Near Tacoma');
    await expect(input, 'the typed need stays').toHaveValue('foo');

    await input.click();
    await option.click({ timeout: SEARCH_NAV_TIMEOUT_MS });
    await expect(page).toHaveURL(/\/search\?.*location=Tacoma/, {
      timeout: SEARCH_NAV_TIMEOUT_MS,
    });
  });
}

const TACOMA = { latitude: 47.2529, longitude: -122.4443 };

async function countLocationAsks(page: Page) {
  await page.addInitScript(() => {
    const geo = navigator.geolocation;
    const real = geo.getCurrentPosition.bind(geo);
    geo.getCurrentPosition = (...args) => {
      const seen = window as unknown as { locationAsks?: number };
      seen.locationAsks = (seen.locationAsks ?? 0) + 1;
      real(...args);
    };
  });
  return () =>
    page.evaluate(
      () => (window as unknown as { locationAsks?: number }).locationAsks ?? 0,
    );
}

// A person who wants results near them finds 'Use my location' at the top of the place list, and is never located without picking it.
for (const width of [390, 1280]) {
  test.describe(`place list at ${width}`, () => {
    test.use({
      viewport: { width, height: 900 },
      geolocation: TACOMA,
      permissions: ['geolocation'],
    });

    test('on the find page Use my location is the first row and runs only when picked', async ({
      page,
    }) => {
      test.skip(!hasWashingtonV2Data(), 'needs the Washington v2 data');
      const asks = await countLocationAsks(page);
      await page.goto(v2Url('find'), { waitUntil: 'networkidle' });
      const atLoad = await asks();
      const line = page.getByTestId('landing-location').first();
      const change = line.getByTestId('landing-location-change');
      const first = line.getByRole('option').first();
      const place = line.getByRole('combobox');

      await change.click();
      await expect(first, 'empty box').toHaveText('Use my location', {
        timeout: SEARCH_NAV_TIMEOUT_MS,
      });
      await expect(
        line.getByRole('button', { name: /use my location/i }),
      ).toHaveCount(0);
      await page.keyboard.type('Spokane');
      await expect(first, 'typed text').toHaveText('Use my location');
      await expect(
        line.getByRole('option', { name: /Spokane/ }).first(),
      ).toBeVisible({ timeout: SEARCH_NAV_TIMEOUT_MS });
      await page.keyboard.press('Enter');
      await expect(line).toContainText('Near Spokane');
      expect(await asks(), 'Enter takes the best match').toBe(atLoad);

      await change.click();
      await expect(place).toHaveValue(/Spokane/);
      await expect(first).toBeVisible();
      await page.keyboard.press('Backspace');
      await expect(place).toHaveValue('');
      await page.keyboard.press('Enter');
      if (isLocationRequired()) {
        await expect(place, 'the site asks for a place').toBeVisible();
        await expect(place).toHaveValue('');
        await line.getByTestId('landing-location-cancel').click();
      } else {
        await expect(change, 'an empty box means anywhere').toHaveText(
          'Add your location',
        );
      }
      expect(await asks()).toBe(atLoad);

      await change.click();
      await expect(first).toHaveText('Use my location');
      await page.keyboard.press('ArrowDown');
      await page.keyboard.press('Enter');
      await expect(line).toContainText(/Near .*(Tacoma|984)/, {
        timeout: SEARCH_NAV_TIMEOUT_MS,
      });
      expect(await asks()).toBe(atLoad + 1);
    });

    test('on the results page Use my location is the first row and a pick uses it', async ({
      page,
    }) => {
      test.skip(!hasWashingtonV2Data(), 'needs the Washington v2 data');
      const asks = await countLocationAsks(page);
      await page.goto(
        v2Url('search', {
          query: 'food',
          location: 'Spokane',
          coords: '-117.426,47.6588',
        }),
        { waitUntil: 'networkidle' },
      );
      const atLoad = await asks();
      const change = page
        .getByRole('button', { name: /change location/i })
        .filter({ visible: true })
        .first();
      await expect(async () => {
        if (!(await change.isVisible()))
          await page
            .getByTestId('search-inline-input')
            .click({ timeout: 2000 });
        await change.click({ timeout: 2000 });
      }).toPass({ timeout: SEARCH_NAV_TIMEOUT_MS });
      const row = page.getByTestId('use-my-location-row');
      await expect(row).toHaveText('Use my location');
      await expect(
        page.getByRole('option').filter({ visible: true }).first(),
      ).toHaveText('Use my location');
      await expect(
        page
          .getByRole('button', { name: /use my location/i })
          .filter({ visible: true }),
      ).toHaveCount(0);
      expect(await asks()).toBe(atLoad);
      await row.click();
      await expect(page).toHaveURL(/coords=-122\.4/, {
        timeout: SEARCH_NAV_TIMEOUT_MS,
      });
      expect(await asks()).toBe(atLoad + 1);
    });
  });
}

// A person who opens Change in the home box and backs out keeps the place they saved.
for (const how of ['Escape', 'the close button']) {
  test(`backing out of a place change with ${how} keeps the saved place`, async ({
    page,
  }) => {
    test.skip(!hasWashingtonV2Data(), 'needs the Washington v2 data');
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto(v2Url(''));
    const dialog = page.getByTestId('search-dialog');
    const line = dialog.getByTestId('landing-location');
    const change = line.getByTestId('landing-location-change');
    const open = () =>
      expect(async () => {
        await page.getByTestId('search-trigger').first().click();
        await expect(change).toBeVisible({ timeout: 3000 });
      }).toPass({ timeout: SEARCH_NAV_TIMEOUT_MS });

    await open();
    await change.click();
    await page.keyboard.type('Tacoma');
    await line
      .getByRole('option', { name: /Tacoma/ })
      .first()
      .click({ timeout: SEARCH_NAV_TIMEOUT_MS });
    await expect(line).toContainText('Near Tacoma');

    await change.click();
    await page.keyboard.type('x');
    await expect(
      line.getByRole('option', { name: /Xenia|^x/i }).first(),
    ).toBeVisible({ timeout: SEARCH_NAV_TIMEOUT_MS });
    if (how === 'Escape') {
      await page.keyboard.press('Escape');
      if (await dialog.isVisible()) await page.keyboard.press('Escape');
    } else {
      await dialog.getByRole('button', { name: /close/i }).click();
    }
    await expect(dialog).toBeHidden();
    await page.reload();
    await open();
    await expect(line).toContainText('Near Tacoma');
  });
}
