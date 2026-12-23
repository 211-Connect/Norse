import { getCurrentTenant } from './fixtures/tenants';
import { expect, test, v2Url } from './helpers';
import { SEARCH_NAV_TIMEOUT_MS } from './timeouts';

/** The find page offers the location button under its search box. */

const tenant = getCurrentTenant();

// A person on the front page wants to set their place right under the search box.
for (const width of [390, 1280]) {
  test(`at ${width} the find page without a place offers 'Add your location' under the box`, async ({
    page,
  }) => {
    test.skip(!tenant.areaSearch, 'v2 tenants only');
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
