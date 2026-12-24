import {
  expect,
  openTextSearch,
  SEATTLE,
  test,
  hasWashingtonV2Data,
} from './helpers';
import { SEARCH_NAV_TIMEOUT_MS } from './timeouts';

/** A text that names an organization offers only that organization. */

const ORGANIZATION = 'Northwest Harvest';
const ITS_WORDS = ORGANIZATION.split(' ').join('[^a-z0-9]+');
const NAMED = new RegExp(ITS_WORDS, 'i');
const OFFER = new RegExp(`^Show only results for .*${ITS_WORDS}`, 'i');

// A partner wants to see only their organization, to check that its listings are live.
for (const width of [390, 1280]) {
  test(`at ${width} 'Show only results for' filters to the organization and back`, async ({
    page,
  }) => {
    test.skip(!hasWashingtonV2Data(), 'needs the Washington v2 data');
    await page.setViewportSize({ width, height: 900 });
    await openTextSearch(page, ORGANIZATION);
    const only = page.getByTestId('organization-line-only');
    await expect(only).toHaveText(OFFER, {
      timeout: SEARCH_NAV_TIMEOUT_MS,
    });

    await only.click();
    await expect(page).toHaveURL(/[?&]organization_name=/, {
      timeout: SEARCH_NAV_TIMEOUT_MS,
    });
    const titles = page.getByTestId('resource-link');
    await expect(async () => {
      const names = await titles.allTextContents();
      expect(names.length).toBeGreaterThan(0);
      for (const name of names) expect(name).toMatch(NAMED);
    }).toPass({ timeout: SEARCH_NAV_TIMEOUT_MS });

    await page.getByTestId('organization-line-all').click();
    await expect(page).not.toHaveURL(/organization_name=/, {
      timeout: SEARCH_NAV_TIMEOUT_MS,
    });
    await expect(only).toHaveText(OFFER, { timeout: SEARCH_NAV_TIMEOUT_MS });
  });
}

// A person who shares or types an organization's name loosely still gets its services.
for (const written of [
  `${ORGANIZATION}'s`,
  `${ORGANIZATION}s`,
  `${ORGANIZATION.replace(' ', '-')}.`,
]) {
  test(`the organization filter reads '${written}' as the organization`, async ({
    page,
  }) => {
    test.skip(!hasWashingtonV2Data(), 'needs the Washington v2 data');
    await page.setViewportSize({ width: 1280, height: 900 });
    await openTextSearch(page, 'food', {
      ...SEATTLE,
      organization_name: written,
    });
    const titles = page.getByTestId('resource-link');
    await expect(async () => {
      const names = await titles.allTextContents();
      expect(names.length).toBeGreaterThan(0);
      for (const name of names) expect(name).toMatch(NAMED);
    }).toPass({ timeout: SEARCH_NAV_TIMEOUT_MS });
  });
}
