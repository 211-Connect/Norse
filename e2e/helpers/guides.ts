import {
  type Download,
  type Locator,
  type Page,
  expect,
} from '@playwright/test';
import { readFile } from 'node:fs/promises';

import {
  GUIDE_MAKE_TIMEOUT_MS,
  PAGE_LOAD_TIMEOUT_MS,
  PRESENCE_PROBE_TIMEOUT_MS,
  UI_SHELL_TIMEOUT_MS,
} from '../timeouts';

/** Opens `/en/guides` (plus `query`) and waits for its guide cards. */
export async function gotoGuidesPage(page: Page, query = '') {
  const response = await page.goto(`/en/guides${query}`, {
    timeout: PAGE_LOAD_TIMEOUT_MS,
    waitUntil: 'load',
  });
  expect(response?.status(), '/en/guides should render').toBe(200);
  await expect(page.getByTestId('guide-card').first()).toBeVisible({
    timeout: UI_SHELL_TIMEOUT_MS,
  });
}

/** The guide dialog. */
export function getGuideDialog(page: Page): Locator {
  return page.getByTestId('guide-dialog');
}

/**
 * Clicks a guide card until its dialog opens: a click that lands before the
 * page hydrates does nothing.
 */
export async function openGuideFromCard(page: Page, card: Locator) {
  await expect(async () => {
    await card.click();
    await expect(getGuideDialog(page)).toBeVisible({
      timeout: PRESENCE_PROBE_TIMEOUT_MS,
    });
  }).toPass({ timeout: UI_SHELL_TIMEOUT_MS });
}

/** Picks the dialog's first listed area and returns its region id. */
export async function chooseFirstGuideArea(page: Page): Promise<string> {
  const trigger = getGuideDialog(page).getByTestId('guide-area');
  await trigger.click();
  await page.getByRole('option').first().click();
  await expect(trigger).not.toHaveAttribute('data-area', '');
  return (await trigger.getAttribute('data-area')) ?? '';
}

/**
 * Runs `start` (a click that makes a guide) and waits for the PDF download
 * and the dialog's "ready" state. Fails with the dialog's message if making
 * the guide fails, e.g. no services in the area.
 */
export async function makeGuideAndDownload(
  page: Page,
  start: () => Promise<void>,
): Promise<{ download: Download; places: number }> {
  const dialog = getGuideDialog(page);
  const downloaded = page.waitForEvent('download', {
    timeout: GUIDE_MAKE_TIMEOUT_MS,
  });
  await start();
  const outcome = dialog
    .getByTestId('guide-ready')
    .or(dialog.getByTestId('guide-error'));
  await expect(outcome).toBeVisible({ timeout: GUIDE_MAKE_TIMEOUT_MS });
  const error = dialog.getByTestId('guide-error');
  if (await error.isVisible()) {
    throw new Error(`Making the guide failed: ${await error.textContent()}`);
  }
  const download = await downloaded;
  const places = Number(
    await dialog.getByTestId('guide-ready').getAttribute('data-places'),
  );
  return { download, places };
}

/** Whether a download is a PDF: a `.pdf` name and the `%PDF-` header. */
export async function expectPdfDownload(download: Download) {
  expect(download.suggestedFilename()).toMatch(/\.pdf$/);
  const path = await download.path();
  const bytes = await readFile(path);
  expect(bytes.subarray(0, 5).toString('latin1')).toBe('%PDF-');
}
