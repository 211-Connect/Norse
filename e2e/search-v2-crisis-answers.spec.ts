import type { Page } from '@playwright/test';

import {
  expect,
  hasWashingtonV2Data,
  matchesEntries,
  openTextSearch,
  SEATTLE,
  test,
  waitForPageStabilized,
} from './helpers';
import { SEARCH_NAV_TIMEOUT_MS } from './timeouts';

/** What a person in crisis is asked, and what the page leaves out for them. */

const NAMED_ORGANIZATION = 'Northwest Harvest';
const BEST = /^Best\b/;

const prompt = (page: Page) =>
  page.getByTestId('crisis-prompt').filter({ visible: true });
const card = (page: Page) => page.getByTestId('crisis-card');
const offer = (page: Page) => page.getByTestId('organization-line-only');
const firstResult = (page: Page) => page.getByTestId('resource-link').first();

async function openBeforeScriptsRun(page: Page, query: string) {
  let release = () => {};
  const released = new Promise<void>((resolve) => (release = resolve));
  await page.route('**/_next/**/*.js*', async (route) => {
    await released;
    await route.continue().catch(() => {});
  });
  await openTextSearch(page, query, SEATTLE, { waitUntil: 'commit' });
  return release;
}
const listsInMenu = async (page: Page) => {
  await waitForPageStabilized(page);
  return (await page
    .getByTestId('matches-select')
    .getByRole('combobox')
    .count())
    ? matchesEntries(page)
    : [];
};

for (const width of [390, 1280]) {
  test.describe(`at ${width}px`, () => {
    test.beforeEach(async ({ page }) => {
      test.skip(!hasWashingtonV2Data(), 'needs the Washington v2 data');
      await page.setViewportSize({ width, height: 900 });
    });

    // A person who may be in danger gets one question with two plain answers, not a list of choices to read.
    test('the danger question has only Yes and No, and Yes shows 911 and 988', async ({
      page,
    }) => {
      await openTextSearch(page, 'I feel unsafe');
      await expect(prompt(page)).toBeVisible({
        timeout: SEARCH_NAV_TIMEOUT_MS,
      });
      await expect(firstResult(page)).toBeVisible({
        timeout: SEARCH_NAV_TIMEOUT_MS,
      });
      await expect(
        prompt(page).getByRole('button'),
        'the danger question offers exactly two answers',
      ).toHaveText(['Yes', 'No']);
      await expect(
        page.getByRole('button', {
          name: /^(today|this week|later|planning ahead)$/i,
        }),
        'no list of how-soon choices beside the danger question',
      ).toHaveCount(0);
      await waitForPageStabilized(page);
      await prompt(page).getByRole('button', { name: 'Yes' }).click();
      await expect(card(page)).toBeVisible({ timeout: SEARCH_NAV_TIMEOUT_MS });
      await expect(page.getByTestId('crisis-call-911')).toHaveAttribute(
        'href',
        'tel:911',
      );
      await expect(page.getByTestId('crisis-call-988')).toHaveAttribute(
        'href',
        'tel:988',
      );
    });

    // A person who is not in danger says No and the question goes away, with no emergency card.
    test('No removes the danger question and shows no crisis card', async ({
      page,
    }) => {
      await openTextSearch(page, 'I feel unsafe');
      await expect(firstResult(page)).toBeVisible({
        timeout: SEARCH_NAV_TIMEOUT_MS,
      });
      await waitForPageStabilized(page);
      await prompt(page).getByRole('button', { name: 'No' }).click();
      await expect(prompt(page)).toHaveCount(0, {
        timeout: SEARCH_NAV_TIMEOUT_MS,
      });
      await waitForPageStabilized(page);
      await expect(card(page)).toHaveCount(0);
      await expect(firstResult(page)).toBeVisible();
    });

    // A person in danger on a slow phone taps Yes the moment they see it, and the tap counts.
    test('Yes tapped before the page script runs shows 911 and 988', async ({
      page,
    }) => {
      const release = await openBeforeScriptsRun(page, 'I feel unsafe');
      const yes = prompt(page).getByRole('button', { name: 'Yes' });
      await yes.click({ timeout: SEARCH_NAV_TIMEOUT_MS });
      release();
      await expect(
        card(page),
        'the early Yes is followed: the crisis card opens',
      ).toBeVisible({ timeout: SEARCH_NAV_TIMEOUT_MS });
      await expect(page.getByTestId('crisis-call-911')).toHaveAttribute(
        'href',
        'tel:911',
      );
      await expect(page.getByTestId('crisis-call-988')).toHaveAttribute(
        'href',
        'tel:988',
      );
    });

    // A person on a slow phone who is not in danger taps No the moment they see it, and is not asked again.
    test('No tapped before the page script runs removes the danger question', async ({
      page,
    }) => {
      const release = await openBeforeScriptsRun(page, 'I feel unsafe');
      const no = prompt(page).getByRole('button', { name: 'No' });
      await no.click({ timeout: SEARCH_NAV_TIMEOUT_MS });
      release();
      await expect(
        page,
        'the early No is followed: the answer is in the address',
      ).toHaveURL(/[?&]crisis=no/, { timeout: SEARCH_NAV_TIMEOUT_MS });
      await expect(firstResult(page)).toBeVisible({
        timeout: SEARCH_NAV_TIMEOUT_MS,
      });
      await expect(prompt(page)).toHaveCount(0);
      await expect(card(page)).toHaveCount(0);
    });

    // A person who said it was not a crisis is believed: the site tells the search so, in words the search still understands.
    test("'Not a crisis' tells the search crisis=no", async ({ page }) => {
      await openTextSearch(page, 'i want to kill myself');
      await expect(card(page)).toBeVisible({ timeout: SEARCH_NAV_TIMEOUT_MS });
      await expect(firstResult(page)).toBeVisible({
        timeout: SEARCH_NAV_TIMEOUT_MS,
      });
      await expect(
        page.getByTestId('search-refine-question').filter({ visible: true }),
      ).toBeVisible({ timeout: SEARCH_NAV_TIMEOUT_MS });
      const answered = page.waitForResponse(
        (response) => {
          const url = new URL(response.url());
          return (
            url.pathname.endsWith('/api/v2-search') &&
            url.searchParams.has('crisis')
          );
        },
        { timeout: SEARCH_NAV_TIMEOUT_MS },
      );
      await waitForPageStabilized(page);
      await card(page).getByTestId('crisis-not-crisis').click();
      const response = await answered;
      expect(
        new URL(response.url()).searchParams.get('crisis'),
        "the word sent for 'Not a crisis'",
      ).toBe('no');
      expect(response.status()).toBe(200);
      const body = await response.json();
      expect(
        (body.notices ?? []).map((notice: { code: string }) => notice.code),
        'the search knows the word',
      ).not.toContain('old_parameter');
    });

    // A person in an emergency who types an organization's name is not sent to sort result lists or to narrow to one organization.
    test('an ordinary search offers Best and the organization, an emergency offers neither', async ({
      page,
    }) => {
      await openTextSearch(page, NAMED_ORGANIZATION);
      await expect(offer(page)).toBeVisible({ timeout: SEARCH_NAV_TIMEOUT_MS });
      await expect
        .poll(() => matchesEntries(page), { timeout: SEARCH_NAV_TIMEOUT_MS })
        .toContainEqual(expect.stringMatching(BEST));

      await openTextSearch(page, NAMED_ORGANIZATION, {
        ...SEATTLE,
        urgency: 'U-0',
      });
      await expect(card(page)).toBeVisible({ timeout: SEARCH_NAV_TIMEOUT_MS });
      await expect(firstResult(page)).toBeVisible({
        timeout: SEARCH_NAV_TIMEOUT_MS,
      });
      await waitForPageStabilized(page);
      await expect(offer(page), "no 'Show only results' offer").toHaveCount(0);
      expect(
        await listsInMenu(page),
        'no Best list in an emergency',
      ).not.toContainEqual(expect.stringMatching(BEST));
    });

    // A person whose words show a crisis gets no result lists to choose between before they answer.
    test('a crisis text offers no Best list', async ({ page }) => {
      await openTextSearch(page, 'i want to kill myself');
      await expect(card(page)).toBeVisible({ timeout: SEARCH_NAV_TIMEOUT_MS });
      await expect(firstResult(page)).toBeVisible({
        timeout: SEARCH_NAV_TIMEOUT_MS,
      });
      expect(
        await listsInMenu(page),
        'no Best list in a crisis',
      ).not.toContainEqual(expect.stringMatching(BEST));
    });

    // A person who said No and then writes something new that sounds unsafe is asked again.
    test('after a No, a new text with a softer danger sign brings the danger question back', async ({
      page,
    }) => {
      await openTextSearch(page, 'I feel unsafe');
      await expect(firstResult(page)).toBeVisible({
        timeout: SEARCH_NAV_TIMEOUT_MS,
      });
      await waitForPageStabilized(page);
      await prompt(page).getByRole('button', { name: 'No' }).click();
      await expect(prompt(page)).toHaveCount(0, {
        timeout: SEARCH_NAV_TIMEOUT_MS,
      });
      await waitForPageStabilized(page);
      const question = page
        .getByTestId('search-refine-question')
        .filter({ visible: true });
      const toggle = question.getByTestId('refine-toggle');
      await expect(toggle).toBeVisible({ timeout: SEARCH_NAV_TIMEOUT_MS });
      if ((await toggle.getAttribute('aria-expanded')) === 'false')
        await toggle.click();
      await question.getByTestId('show-more-options').click();
      const ownWords = question.getByTestId('other-box');
      await ownWords.fill('I feel unsafe at home');
      await ownWords.press('Enter');
      await expect(prompt(page), 'the danger question is back').toBeVisible({
        timeout: SEARCH_NAV_TIMEOUT_MS,
      });
      expect(new URL(page.url()).searchParams.get('crisis')).toBeNull();
    });

    // An old saved link from the first version of the site still opens on services and help numbers, not on an empty page.
    test('an old link with ai_scenario shows the crisis card and the results', async ({
      page,
    }) => {
      await openTextSearch(page, 'i want to kill myself', {
        ...SEATTLE,
        ai_scenario: 'clarify_low_info',
      });
      await expect(card(page)).toBeVisible({ timeout: SEARCH_NAV_TIMEOUT_MS });
      await expect(firstResult(page)).toBeVisible({
        timeout: SEARCH_NAV_TIMEOUT_MS,
      });
    });

    // A person who answers Yes on a map link sees the help numbers, and the map does not cover them.
    test('Yes on a map link shows 911 and 988, not the map', async ({
      page,
    }) => {
      await openTextSearch(page, 'I feel unsafe', { ...SEATTLE, view: 'map' });
      await expect(prompt(page)).toBeVisible({
        timeout: SEARCH_NAV_TIMEOUT_MS,
      });
      await expect(firstResult(page)).toBeVisible({
        timeout: SEARCH_NAV_TIMEOUT_MS,
      });
      await waitForPageStabilized(page);
      await prompt(page).getByRole('button', { name: 'Yes' }).click();
      await expect(card(page)).toBeVisible({ timeout: SEARCH_NAV_TIMEOUT_MS });
      await waitForPageStabilized(page);
      await expect(page.getByTestId('crisis-call-911')).toBeVisible();
      await expect(page.getByTestId('crisis-call-988')).toBeVisible();
      await expect(page.getByTestId('map-search-bar')).toHaveCount(0);
    });

    // A person who opens a shared map link in a crisis sees the help numbers first; on a phone the map would cover them.
    test('a map link shows the crisis card until the person says it is not a crisis', async ({
      page,
    }) => {
      await openTextSearch(page, 'i want to kill myself', {
        ...SEATTLE,
        view: 'map',
      });
      await expect(card(page)).toBeVisible({ timeout: SEARCH_NAV_TIMEOUT_MS });
      await expect(page.getByTestId('emergency-phone')).toBeVisible();
      await expect(firstResult(page)).toBeVisible({
        timeout: SEARCH_NAV_TIMEOUT_MS,
      });
      await expect(page.getByTestId('results-view-toggle')).toBeHidden();
      await waitForPageStabilized(page);
      await card(page).getByTestId('crisis-not-crisis').click();
      await expect(card(page)).toHaveCount(0, {
        timeout: SEARCH_NAV_TIMEOUT_MS,
      });
      await expect(page.getByTestId('map-search-bar')).toBeVisible({
        visible: width < 768,
        timeout: SEARCH_NAV_TIMEOUT_MS,
      });
    });
  });
}
