import { expect, test, v2Url, hasWashingtonV2Data } from './helpers';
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
