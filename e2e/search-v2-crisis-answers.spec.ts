import type { Page } from '@playwright/test';

import {
  expect,
  hasV2Places,
  matchesCount,
  matchesEntries,
  openTextSearch,
  pickFromMatches,
  v2Places,
  test,
  waitForPageStabilized,
} from './helpers';
import {
  getCurrentTenant,
  isOrganizationSearchEnabledForCurrentTenant,
} from './fixtures/tenants';
import { SEARCH_NAV_TIMEOUT_MS } from './timeouts';

/** What a person in crisis is asked, and what the page leaves out for them. */

const BEST = /^Best\b/;

const prompt = (page: Page) =>
  page.getByTestId('crisis-prompt').filter({ visible: true });
const card = (page: Page) => page.getByTestId('crisis-card');
const offer = (page: Page) => page.getByTestId('organization-line-only');
const firstResult = (page: Page) => page.getByTestId('resource-link').first();
const ALL = /^All results\b/;
const listsInMenu = async (page: Page) => {
  await waitForPageStabilized(page);
  return matchesEntries(page);
};
const firstThree = async (page: Page) =>
  Promise.all(
    [0, 1, 2].map((at) =>
      page.getByTestId('resource-link').nth(at).getAttribute('href'),
    ),
  );

for (const width of [390, 1280]) {
  test.describe(`at ${width}px`, () => {
    test.beforeEach(async ({ page }) => {
      test.skip(!hasV2Places(), 'needs a v2 site with its places');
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

    // A person in distress whose words match no service says No and still sees numbers to call, not a page that says nothing was found.
    test('No on a text that finds no service shows the crisis lines, not "No results found"', async ({
      page,
    }) => {
      await openTextSearch(page, 'i feel hopeless');
      await expect(prompt(page)).toBeVisible({
        timeout: SEARCH_NAV_TIMEOUT_MS,
      });
      await waitForPageStabilized(page);
      await prompt(page).getByRole('button', { name: 'No' }).click();
      await expect(prompt(page)).toHaveCount(0, {
        timeout: SEARCH_NAV_TIMEOUT_MS,
      });
      await waitForPageStabilized(page);
      const lines = page.getByTestId('search-hotline');
      await expect(
        lines.locator('a[href="tel:988"]'),
        'the 988 line stands where the list is empty',
      ).toBeVisible({ timeout: SEARCH_NAV_TIMEOUT_MS });
      await expect(
        page.getByTestId('no-results-card'),
        "no 'No results found' card",
      ).toHaveCount(0);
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

    // A person in an emergency who types an organization's name is not asked to narrow to one organization, and can still ask for every match.
    test('an ordinary search offers Best and the organization, an emergency offers Best but no organization', async ({
      page,
    }) => {
      const { organization } = getCurrentTenant();
      test.skip(
        !organization || !isOrganizationSearchEnabledForCurrentTenant(),
        'the site has no organization search',
      );
      await openTextSearch(page, organization!.name);
      await expect(offer(page)).toBeVisible({ timeout: SEARCH_NAV_TIMEOUT_MS });
      await expect
        .poll(() => matchesEntries(page), { timeout: SEARCH_NAV_TIMEOUT_MS })
        .toContainEqual(expect.stringMatching(BEST));

      await openTextSearch(page, organization!.name, {
        ...v2Places().city,
        urgency: 'U-0',
      });
      await expect(card(page)).toBeVisible({ timeout: SEARCH_NAV_TIMEOUT_MS });
      await expect(firstResult(page)).toBeVisible({
        timeout: SEARCH_NAV_TIMEOUT_MS,
      });
      await waitForPageStabilized(page);
      await expect(offer(page), "no 'Show only results' offer").toHaveCount(0);
      expect(await listsInMenu(page), 'Best and All in an emergency').toEqual(
        expect.arrayContaining([
          expect.stringMatching(BEST),
          expect.stringMatching(ALL),
        ]),
      );
    });

    // A person in danger sees the same crisis services first and can still ask for every match.
    test('a crisis text offers Best and All results with the same first services', async ({
      page,
    }) => {
      await openTextSearch(page, 'i want to kill myself');
      await expect(card(page)).toBeVisible({ timeout: SEARCH_NAV_TIMEOUT_MS });
      await expect(firstResult(page)).toBeVisible({
        timeout: SEARCH_NAV_TIMEOUT_MS,
      });
      expect(await listsInMenu(page), 'Best and All in a crisis').toEqual(
        expect.arrayContaining([
          expect.stringMatching(BEST),
          expect.stringMatching(ALL),
        ]),
      );
      const best = await matchesCount(page);
      const leading = await firstThree(page);

      await pickFromMatches(page, ALL);
      await expect(page).toHaveURL(/[?&]relevance_cutoff=loose/, {
        timeout: SEARCH_NAV_TIMEOUT_MS,
      });
      await expect
        .poll(() => matchesCount(page), { timeout: SEARCH_NAV_TIMEOUT_MS })
        .toBeGreaterThan(best);
      await expect(card(page)).toBeVisible();
      await expect
        .poll(() => firstThree(page), { timeout: SEARCH_NAV_TIMEOUT_MS })
        .toEqual(leading);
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
      const showMore = question.getByTestId('show-more-options');
      await expect(async () => {
        if (!(await showMore.isVisible())) await toggle.click();
        await showMore.click({ timeout: 2000 });
      }).toPass({ timeout: SEARCH_NAV_TIMEOUT_MS });
      const ownWords = question.getByTestId('other-box');
      await ownWords.fill('I feel unsafe at home');
      await ownWords.press('Enter');
      await expect(prompt(page), 'the danger question is back').toBeVisible({
        timeout: SEARCH_NAV_TIMEOUT_MS,
      });
      expect(new URL(page.url()).searchParams.get('crisis')).toBeNull();
    });

    test.describe('before the page script runs', () => {
      test.use({ javaScriptEnabled: false });

      // A person in trouble who taps Yes or No on a slow phone, before the page is ready, gets their answer taken.
      for (const [name, testId, answer] of [
        ['No', 'crisis-okay', /[?&]crisis=no(&|$)/],
        ['Yes', 'crisis-yes-now', /[?&]crisis=yes(&|$)/],
      ] as const) {
        test(`an early tap on ${name} is not lost`, async ({ page }) => {
          await openTextSearch(page, 'I feel unsafe');
          await page
            .getByTestId(testId)
            .filter({ visible: true })
            .click({ timeout: SEARCH_NAV_TIMEOUT_MS });
          await expect(page).toHaveURL(answer, {
            timeout: SEARCH_NAV_TIMEOUT_MS,
          });
        });
      }
    });

    // An old saved link from the first version of the site still opens on services and help numbers, not on an empty page.
    test('an old link with ai_scenario shows the crisis card and the results', async ({
      page,
    }) => {
      await openTextSearch(page, 'i want to kill myself', {
        ...v2Places().city,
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
      await openTextSearch(page, 'I feel unsafe', {
        ...v2Places().city,
        view: 'map',
      });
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
        ...v2Places().city,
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
