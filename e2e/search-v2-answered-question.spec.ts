import type { Page } from '@playwright/test';

import {
  answerButtons,
  expandQuestion,
  expect,
  expectKnownProductFault,
  expectQuestionToChange,
  expectWalkStateKept,
  guide,
  isLocationRequiredLive,
  isV2SearchEnabled,
  listParam,
  LOCALE,
  locationField,
  locationHeading,
  openResults,
  pickPlaceInGuide,
  searchFromFind,
  searchParam,
  siteUrl,
  test,
  visibleQuestion,
  waitForSearchResultsSettled,
  waitForV2Answer,
  WIDTHS,
} from './helpers';
import { getCurrentTenant } from './fixtures/tenants';
import { SEARCH_NAV_TIMEOUT_MS } from './timeouts';

/** v2 questions: which one comes, what each answer does, and that it stays answered. */

const nav = { timeout: SEARCH_NAV_TIMEOUT_MS };

const guideOptions = (page: Page) =>
  guide(page).getByRole('group').locator('button[aria-pressed]');

async function findQuestionSent(page: Page, query: string) {
  await searchFromFind(page, query);
  const answer = waitForV2Answer(page, query);
  await pickPlaceInGuide(page);
  const [sent] = (await answer).clarification.questions;
  expect(sent, 'the answer sends a question').toBeDefined();
  expect(sent.options.length, 'the question has options').toBeGreaterThan(0);
  await expect(guide(page).getByRole('group')).toBeVisible(nav);
  return sent;
}

type Sent = {
  id: string;
  options: { label: string; value: string }[];
};

const valueShown = (question: Sent, text: string) =>
  [...question.options]
    .sort((a, b) => b.label.length - a.label.length)
    .find((option) => text.trim().startsWith(option.label))?.value;

const answerWithUrgency = (page: Page): Promise<Sent[]> =>
  page
    .waitForResponse(
      (response) =>
        response.url().includes('/api/v2-search?') &&
        response.url().includes('urgency=') &&
        response.ok(),
      nav,
    )
    .then(async (response) => (await response.json()).clarification.questions);

async function broadenAfterThisWeek(page: Page): Promise<Sent> {
  const question = visibleQuestion(page);
  const answer = answerWithUrgency(page);
  await question.getByRole('button', { name: 'This week' }).click();
  await expect(question).toHaveAttribute('data-question', /^broaden:/, nav);
  const id = await question.getAttribute('data-question');
  const sent = (await answer).find((candidate) => candidate.id === id);
  expect(sent, 'the answer sends the broadening question').toBeDefined();
  return sent!;
}

const resultHrefs = (page: Page) =>
  page
    .getByTestId('resource-link')
    .evaluateAll((links) => links.map((link) => link.getAttribute('href')));

async function toFindQuestion(page: Page, query: string) {
  await searchFromFind(page, query);
  await pickPlaceInGuide(page);
  await expect(guide(page).getByRole('group')).toBeVisible(nav);
}

test.describe('v2 questions', () => {
  test.skip(!isV2SearchEnabled(), 'This site runs v1 search');
  test.setTimeout(150_000);

  for (const width of WIDTHS) {
    test.describe(`at ${width}px`, () => {
      test.use({ viewport: { width, height: 844 } });

      test('2.1 with no saved place the location question comes first, then the need question', async ({
        page,
      }) => {
        await searchFromFind(page, 'food');
        await expect(locationHeading(page)).toBeVisible(nav);
        await expect(guide(page).getByRole('group')).toHaveCount(0);
        const answer = waitForV2Answer(page, 'food');
        await pickPlaceInGuide(page);
        const [sent] = (await answer).clarification.questions;
        expect(sent.id, 'the food question, not the start one').not.toBe(
          'start',
        );
        await expect(guide(page).getByRole('group')).toContainText(
          sent.options[0].label,
          nav,
        );
      });

      test('2.5 Everywhere in the location question starts the search at once', async ({
        page,
      }) => {
        await searchFromFind(page, 'food');
        await locationField(page).fill('Every');
        await guide(page).getByRole('option', { name: 'Everywhere' }).click();
        await expect(page).toHaveURL(/\/search\?/, nav);
        await expect(page.getByTestId('resource-link').first()).toBeVisible(
          nav,
        );
        await expect(visibleQuestion(page)).toHaveCount(1, nav);
      });

      test('2.6 a tick hides None of these and Skip to results, and untick brings them back', async ({
        page,
      }) => {
        await toFindQuestion(page, 'food');
        const none = guide(page).getByTestId('guide-none-of-these');
        const skip = guide(page).getByTestId('guide-see-results');
        const showMore = guide(page).getByRole('button', {
          name: /^show more/i,
        });
        const first = guideOptions(page).first();
        await first.click();
        await expect(none).toHaveCount(0);
        await expect(skip).toBeHidden();
        await expect(guide(page).getByTestId('guide-continue')).toBeVisible();
        await expect(showMore).toBeVisible();
        await first.click();
        await expect(none).toBeVisible();
        await expect(skip).toBeVisible();
      });

      test('2.10 None of these marks the question answered for good', async ({
        page,
      }) => {
        await openResults(page, 'food');
        const question = visibleQuestion(page);
        await expect(question).toBeVisible(nav);
        const id = (await question.getAttribute('data-question'))!;
        await question.getByTestId('refine-none').click();
        await expectQuestionToChange(page, id);
        await expect
          .poll(() => listParam(page, 'not_needed').length, nav)
          .toBeGreaterThan(0);
        await page.reload();
        await expect(page.getByTestId('resource-link').first()).toBeVisible(
          nav,
        );
        await expect(page.locator(`[data-question="${id}"]`)).toHaveCount(0);
        await page.goBack();
        await waitForSearchResultsSettled(page);
        await expect(page.getByTestId('resource-link').first()).toBeVisible(
          nav,
        );
        await expect(
          page.locator(`[data-question="${id}"]`).filter({ visible: true }),
        ).toHaveCount(0);
      });

      test('2.11 Skip to results keeps the question, with no Skip on the results page', async ({
        page,
      }) => {
        await toFindQuestion(page, 'food');
        await guide(page).getByTestId('guide-see-results').click();
        await expect(page).toHaveURL(/\/search\?/, nav);
        await expect(visibleQuestion(page)).toBeVisible(nav);
        await expect(page.getByRole('button', { name: /^skip/i })).toHaveCount(
          0,
        );
      });

      test('2.24 text typed in Other on /find answers that question', async ({
        page,
      }) => {
        const sent = await findQuestionSent(page, 'food');
        const heading = guide(page)
          .getByTestId('guide-question-box')
          .getByRole('heading');
        await expect(heading).toBeVisible(nav);
        const asked = (await heading.innerText()).trim();
        const answer = waitForV2Answer(page, 'halal meals');
        const box = guide(page).getByTestId('other-box');
        await guide(page)
          .getByRole('button', { name: /^show more/i })
          .click();
        await box.fill('halal meals');
        await box.press('Enter');
        const next = (await answer).clarification.questions;
        expect(
          next.map((question: { id: string }) => question.id),
          `the question ${sent.id} is answered`,
        ).not.toContain(sent.id);
        await expect(heading).not.toHaveText(asked, nav);
        await page.reload();
        await expect(guide(page).getByRole('group')).toBeVisible(nav);
        await expect(heading).not.toHaveText(asked);
      });

      test('2.24 text typed in Other beside the results answers that question', async ({
        page,
      }) => {
        await openResults(page, 'food');
        const question = visibleQuestion(page);
        await expect(question).toBeVisible(nav);
        const id = (await question.getAttribute('data-question'))!;
        await question.getByTestId('show-more-options').click();
        await question.getByTestId('other-box').fill('halal meals');
        const request = page.waitForRequest(
          (r) =>
            r.url().includes('/api/v2-search?') &&
            (new URL(r.url()).searchParams.get('query') ?? '').includes(
              'halal meals',
            ),
          nav,
        );
        await question.getByTestId('other-box').press('Enter');
        await request;
        await expectQuestionToChange(page, id);
        await expect
          .poll(() => searchParam(page, 'query'), nav)
          .toContain('halal meals');
        await page.reload();
        await expect(page.getByTestId('resource-link').first()).toBeVisible(
          nav,
        );
        await expect(page.locator(`[data-question="${id}"]`)).toHaveCount(0);
      });

      test('2.3 a topic link shows results with no question', async ({
        page,
      }) => {
        test.skip(width !== 1280, 'One width is enough');
        await page.goto(
          siteUrl(`${LOCALE}/search?query=BD-1800.2000&query_type=taxonomy`),
        );
        await expect(page.getByTestId('resource-link').first()).toBeVisible(
          nav,
        );
        await expect(guide(page)).toHaveCount(0);
        await expect(visibleQuestion(page)).toHaveCount(0);
      });
    });
  }

  test.describe('at 1280px only', () => {
    test.use({ viewport: { width: 1280, height: 900 } });

    test('2.1 the question on screen is the one the /api/v2-search answer sends', async ({
      page,
    }) => {
      const sent = await findQuestionSent(page, 'food');
      await guide(page)
        .getByRole('button', { name: /^show more/i })
        .click();
      for (const option of sent.options) {
        await expect(guide(page).getByRole('group')).toContainText(
          option.label,
        );
      }
    });

    test('2.2 a saved place is not asked again', async ({ page }) => {
      await toFindQuestion(page, 'food');
      await searchFromFind(page, 'food');
      await expect(guide(page).getByRole('group')).toBeVisible(nav);
      await expect(locationHeading(page)).toHaveCount(0);
    });

    for (const name of ['United Way', 'Goodwill', 'Salvation Army']) {
      test(`2.3 ${name}: a named organization shows results first; only a site that requires a place asks for one`, async ({
        page,
      }) => {
        await page.goto(siteUrl(`${LOCALE}/find`));
        await page.getByTestId('landing-input').fill(name);
        await page.getByTestId('landing-submit').click();
        if (isLocationRequiredLive()) {
          await pickPlaceInGuide(page, getCurrentTenant().testLocation);
        }
        await expect(page).toHaveURL(/\/search\?/, nav);
        await expect(locationHeading(page)).toHaveCount(0);
        await expect(page.getByTestId('resource-link').first()).toBeVisible(
          nav,
        );
        await expect(guide(page)).toHaveCount(0);
        await expectKnownProductFault(
          () =>
            expect(visibleQuestion(page)).toHaveAttribute(
              'data-question',
              /^broaden:/,
              nav,
            ),
          '2.3-org-start-question: a named organization gets the start need question beside; plan 2.3 allows only a broadening question',
          /Received[^\n]*"start"/,
        );
      });
    }

    test('2.8 every ticked need is kept after Show more', async ({ page }) => {
      const asked = waitForV2Answer(page, 'food');
      await openResults(page, 'food');
      const [sent] = (await asked).clarification.questions;
      const count: number = sent.options.length;
      expect(count, 'the question has more than 3 options').toBeGreaterThan(3);
      const question = visibleQuestion(page);
      await question.getByTestId('show-more-options').click();
      await expect(question.getByTestId('show-more-options')).toHaveCount(0);
      const options = question.locator('button[aria-pressed]');
      await expect(options).toHaveCount(count, nav);
      for (let i = 0; i < count; i++) await options.nth(i).click();
      const answer = waitForV2Answer(page);
      await question.getByTestId('refine-continue').click();
      await answer;
      await expect.poll(() => listParam(page, 'needs').length, nav).toBe(count);
    });

    test('2.8 two ticked needs are both in the link and the search call', async ({
      page,
    }) => {
      await openResults(page, 'food');
      const question = visibleQuestion(page);
      const options = question.locator('button[aria-pressed]');
      await options.nth(0).click();
      await options.nth(1).click();
      const request = page.waitForRequest(
        (r) =>
          r.url().includes('/api/v2-search?') && r.url().includes('needs='),
        nav,
      );
      await question.getByTestId('refine-continue').click();
      const sent = new URL((await request).url()).searchParams
        .get('needs')!
        .split(',');
      expect(sent).toHaveLength(2);
      await expect.poll(() => listParam(page, 'needs'), nav).toEqual(sent);
    });

    test('2.12 text in Other joins the search', async ({ page }) => {
      await openResults(page, 'food');
      await waitForSearchResultsSettled(page);
      const before = JSON.stringify(await resultHrefs(page));
      const question = visibleQuestion(page);
      await question.getByTestId('show-more-options').click();
      const request = page.waitForRequest(
        (r) => r.url().includes('/api/v2-search?') && r.url().includes('halal'),
        nav,
      );
      await question.getByTestId('other-box').fill('halal meals');
      await question.getByTestId('other-box').press('Enter');
      await request;
      await expect
        .poll(() => searchParam(page, 'query'), nav)
        .toContain('halal meals');
      await expect
        .poll(async () => {
          const hrefs = await resultHrefs(page);
          return hrefs.length > 0 && JSON.stringify(hrefs) !== before;
        }, nav)
        .toBe(true);
    });

    test('2.13 and 2.15 urgency comes first, then broadening with the guess ticked; both stay beside', async ({
      page,
    }) => {
      await openResults(page, 'rent');
      const question = visibleQuestion(page);
      await expect(question).toHaveAttribute(
        'data-question',
        'urgency_ask',
        nav,
      );
      await expect(page.getByTestId('result-rank').first()).toBeInViewport();
      const broaden = await broadenAfterThisWeek(page);
      await expect(page.getByTestId('result-rank').first()).toBeInViewport();
      const ticked = question.locator('button[aria-pressed="true"]');
      await expect(ticked).toHaveCount(1);
      const guess = valueShown(broaden, await ticked.innerText());
      expect(guess, 'the ticked answer is one the API sends').toBeDefined();
      await question.getByTestId('refine-continue').click();
      await expect.poll(() => listParam(page, 'needs'), nav).toEqual([guess]);
      await page.reload();
      await expect(page.getByTestId('resource-link').first()).toBeVisible(nav);
      await expect(page.locator('[data-question="urgency_ask"]')).toHaveCount(
        0,
      );
    });

    test('2.14 unticking the guess and ticking another keeps only the new one', async ({
      page,
    }) => {
      await openResults(page, 'rent');
      const question = visibleQuestion(page);
      const broaden = await broadenAfterThisWeek(page);
      await expandQuestion(question);
      const guess = question.locator('button[aria-pressed="true"]');
      const other = answerButtons(question)
        .and(question.locator('[aria-pressed="false"]'))
        .first();
      const otherName = await other.innerText();
      await guess.click();
      await question.getByRole('button', { name: otherName }).click();
      const picked = valueShown(broaden, otherName);
      expect(picked, 'the new answer is one the API sends').toBeDefined();
      await question.getByTestId('refine-continue').click();
      await expect.poll(() => listParam(page, 'needs'), nav).toEqual([picked]);
      await expect
        .poll(() => listParam(page, 'not_needed').length, nav)
        .toBeGreaterThan(0);
    });

    test('2.16 the guessed urgency is ticked on screen', async ({ page }) => {
      const asked = waitForV2Answer(page, 'diapers');
      await openResults(page, 'i need diapers today');
      const [sent] = (await asked).clarification.questions;
      const today = (sent as Sent).options.find(({ value }) => value === 'U-1');
      expect(today, 'the API offers Today').toBeDefined();
      const question = visibleQuestion(page);
      await expect(question).toHaveAttribute(
        'data-question',
        'urgency_confirm',
        nav,
      );
      await expect(
        question.getByRole('button', { name: today!.label, exact: true }),
      ).toHaveAttribute('aria-pressed', 'true');
    });

    test('2.22 the info button lists every answer with its description', async ({
      page,
    }) => {
      const sent = await findQuestionSent(page, 'food');
      await guide(page).getByTestId('answers-info').click();
      const popover = page.getByTestId('answers-info-popover');
      for (const option of sent.options) {
        await expect(popover).toContainText(option.label);
        if (option.description)
          await expect(popover).toContainText(option.description);
      }
    });

    test('2.23 a vague search gets two blocking questions, one after the other', async ({
      page,
    }) => {
      await searchFromFind(page, 'stuff');
      await expect(locationHeading(page)).toBeVisible(nav);
      await expect(guide(page).getByRole('group')).toHaveCount(0);
      const answer = waitForV2Answer(page, 'stuff');
      await pickPlaceInGuide(page);
      const [sent] = (await answer).clarification.questions;
      expect(sent.id, 'the need question').toBe('start');
      await expect(guide(page).getByRole('group')).toContainText(
        sent.options[0].label,
        nav,
      );
    });

    test('a question on /find survives reload, Back, Forward and the link', async ({
      page,
    }) => {
      await toFindQuestion(page, 'food');
      await expectWalkStateKept(page);
    });
  });
});
