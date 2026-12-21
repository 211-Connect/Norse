import { expect, type Locator, type Page } from '@playwright/test';

import { SEARCH_NAV_TIMEOUT_MS } from '../timeouts';
import { LOCALE } from './navigation';
import { siteUrl } from './url';

export const WIDTHS = [390, 1280];
export const TEST_PLACE = 'Tacoma';

export const seattleResultsPath = (query: string) =>
  `/${LOCALE}/search?query=${encodeURIComponent(query)}&query_type=text&location=Seattle&coords=-122.3321,47.6062`;

export const visibleQuestion = (page: Page) =>
  page.getByTestId('search-refine-question').filter({ visible: true });

export const guide = (page: Page) => page.getByTestId('landing-guide');

export const locationHeading = (page: Page) =>
  page.getByRole('heading', { name: 'Where should we look?' });

export const searchParam = (page: Page, name: string) =>
  new URL(page.url()).searchParams.get(name);

export const listParam = (page: Page, name: string) =>
  searchParam(page, name)?.split(',') ?? [];

export async function openResults(page: Page, query: string) {
  await page.goto(siteUrl(seattleResultsPath(query)));
  await expect(page.getByTestId('resource-link').first()).toBeVisible({
    timeout: SEARCH_NAV_TIMEOUT_MS,
  });
}

export async function searchFromFind(page: Page, query: string) {
  await page.goto(siteUrl(`${LOCALE}/find`));
  await expect(async () => {
    await page.getByTestId('landing-input').fill(query);
    await page.getByTestId('landing-submit').click();
    await expect(guide(page)).toBeVisible({ timeout: 5_000 });
  }).toPass({ timeout: SEARCH_NAV_TIMEOUT_MS });
}

export const locationField = (page: Page) =>
  page.getByTestId('location-field').getByRole('combobox');

export async function pickPlaceInGuide(page: Page, place = TEST_PLACE) {
  await expect(locationHeading(page)).toBeVisible({
    timeout: SEARCH_NAV_TIMEOUT_MS,
  });
  await locationField(page).fill(place);
  await guide(page)
    .getByRole('option', { name: new RegExp(place, 'i') })
    .first()
    .click();
  await expect(locationHeading(page)).toHaveCount(0, {
    timeout: SEARCH_NAV_TIMEOUT_MS,
  });
}

export async function expandQuestion(box: Locator) {
  const toggle = box.getByTestId('refine-toggle');
  await expect(async () => {
    if (
      (await toggle.getAttribute('aria-expanded')) === 'false' &&
      (await toggle.isEnabled())
    ) {
      await toggle.click({ timeout: 2_000 });
    }
    await expect(toggle).not.toHaveAttribute('aria-expanded', 'false', {
      timeout: 2_000,
    });
    await expect(answerButtons(box).first()).toBeVisible({ timeout: 2_000 });
  }).toPass({ timeout: SEARCH_NAV_TIMEOUT_MS });
}

export const answerButtons = (box: Locator) =>
  box.getByTestId('option-card').locator('button');

export async function expectQuestionToChange(page: Page, from: string) {
  await expect(
    page.locator(`[data-question="${from}"]`).filter({ visible: true }),
  ).toHaveCount(0, { timeout: SEARCH_NAV_TIMEOUT_MS });
  await expect(
    visibleQuestion(page)
      .or(page.getByTestId('answers-box').filter({ visible: true }))
      .or(page.getByTestId('resource-link'))
      .or(page.getByTestId('no-results-card'))
      .first(),
    'the next question or the results show after the answer',
  ).toBeVisible({ timeout: SEARCH_NAV_TIMEOUT_MS });
}

/** Answers the visible question with its first option and returns its id. */
export async function answerShownQuestion(page: Page): Promise<string> {
  const box = visibleQuestion(page);
  await expandQuestion(box);
  const id = (await box.getAttribute('data-question'))!;
  const current = page
    .locator(`[data-question="${id}"]`)
    .filter({ visible: true });
  const proceed = current.getByTestId('refine-continue');
  if (!(await proceed.isVisible())) await answerButtons(box).first().click();
  await expect(async () => {
    if (await proceed.isVisible()) await proceed.click({ timeout: 2_000 });
    await expect(current).toHaveCount(0, { timeout: 2_000 });
  }).toPass({ timeout: SEARCH_NAV_TIMEOUT_MS });
  return id;
}

export function waitForV2Answer(page: Page, query?: string) {
  return page
    .waitForResponse(
      (response) =>
        response.url().includes('/api/v2-search?') &&
        response.ok() &&
        (query === undefined ||
          (new URL(response.url()).searchParams.get('query') ?? '').includes(
            query,
          )),
      { timeout: SEARCH_NAV_TIMEOUT_MS },
    )
    .then((response) => response.json());
}
