import { expect, type Page } from '@playwright/test';

import { SEARCH_NAV_TIMEOUT_MS, UI_SHELL_TIMEOUT_MS } from '../timeouts';

/** Picks the first option of the question above the results. */
export async function answerResultsQuestion(page: Page) {
  const question = page
    .getByTestId('search-refine-question')
    .filter({ visible: true })
    .first();
  const asked = await question
    .waitFor({ timeout: SEARCH_NAV_TIMEOUT_MS })
    .then(() => true)
    .catch(() => false);
  if (!asked) return false;

  const option = question.getByTestId('option-card').first();
  const expand = question.getByTestId('refine-expand');
  await expect(async () => {
    if (!(await option.isVisible())) await expand.click({ timeout: 2000 });
    await expect(option).toBeVisible({ timeout: 2000 });
  }).toPass({ timeout: UI_SHELL_TIMEOUT_MS });
  await option.getByRole('button').first().click();
  const proceed = page.getByTestId('refine-continue');
  if (await proceed.isVisible()) await proceed.click();
  await expect(page).toHaveURL(/[?&]needs=/, {
    timeout: SEARCH_NAV_TIMEOUT_MS,
  });
  return true;
}
