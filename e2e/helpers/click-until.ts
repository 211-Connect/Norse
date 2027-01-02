import { expect, type Locator } from '@playwright/test';

import { PRESENCE_PROBE_TIMEOUT_MS, SEARCH_NAV_TIMEOUT_MS } from '../timeouts';

/** Presses a button of a page that the server drew, until the page answers the press. */
export async function clickUntil(
  button: Locator,
  answered: () => Promise<boolean>,
) {
  await expect(async () => {
    if (await answered()) return;
    await button.click({ timeout: PRESENCE_PROBE_TIMEOUT_MS });
    await expect
      .poll(answered, { timeout: PRESENCE_PROBE_TIMEOUT_MS })
      .toBe(true);
  }).toPass({ timeout: SEARCH_NAV_TIMEOUT_MS });
}
