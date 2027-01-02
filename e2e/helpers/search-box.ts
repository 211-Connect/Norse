import { expect, type Page } from '@playwright/test';

import { SEARCH_NAV_TIMEOUT_MS } from '../timeouts';

const LIST_APPEARS_MS = 5_000;

export async function openSearchBox(page: Page) {
  const input = page.getByTestId('search-inline-input');
  await expect(async () => {
    await input.blur();
    await input.click();
    await expect(
      page.getByTestId('search-need-suggestions').getByRole('listbox'),
    ).toBeVisible({ timeout: LIST_APPEARS_MS });
  }).toPass({ timeout: SEARCH_NAV_TIMEOUT_MS });
  return input;
}
