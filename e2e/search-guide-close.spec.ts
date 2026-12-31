import type { Page } from '@playwright/test';

import { expect, isV2SearchEnabled, test } from './helpers';
import { hasWashingtonV2Data, SEATTLE, v2Url } from './helpers/v2-results';
import { SEARCH_NAV_TIMEOUT_MS } from './timeouts';

const VIEWPORTS = [
  { name: 'desktop 1280', width: 1280, height: 800 },
  { name: 'phone 390', width: 390, height: 844 },
];

test.describe('Search guide close button', () => {
  test.skip(() => !isV2SearchEnabled(), 'v2 search is off on this site');

  for (const viewport of VIEWPORTS) {
    test(`receives the mouse click and closes the guide at ${viewport.name}`, async ({
      page,
    }) => {
      await page.setViewportSize({
        width: viewport.width,
        height: viewport.height,
      });
      await page.goto('/find');
      await page.getByTestId('landing-input').click();

      const close = page.getByTestId('guide-close');
      await expect(close).toBeVisible();

      const box = await close.boundingBox();
      if (!box) throw new Error('guide-close has no bounding box');
      const x = box.x + box.width / 2;
      const y = box.y + box.height / 2;

      const hitTestId = await page.evaluate(
        ({ px, py }) =>
          document
            .elementFromPoint(px, py)
            ?.closest('[data-testid]')
            ?.getAttribute('data-testid') ?? null,
        { px: x, py: y },
      );
      expect(hitTestId).toBe('guide-close');

      await page.mouse.click(x, y);
      await expect(close).toBeHidden();
    });
  }
});

const URGENCY_QUESTION = {
  id: 'e2e-urgency',
  type: 'urgency',
  placement: 'before_results',
  stem: 'How soon do you need help?',
  options: [{ label: 'This week', value: 'U-1', parameter: 'urgency' }],
  multi_select: false,
  allow_other: false,
  none_of_these: false,
};

async function answerWithQuestions(page: Page, questions: unknown[]) {
  await page.route('**/api/v2-search?**', async (route) => {
    const response = await route.fetch();
    const json = await response.json();
    json.clarification = { ...json.clarification, questions };
    await route.fulfill({ response, json });
  });
}

const openGuidePage = (page: Page, params: Record<string, string> = {}) =>
  page.goto(v2Url('find', { query: 'food', ...params }));

const guide = (page: Page) => page.getByTestId('landing-guide');

/**
 * A person who is guided to help sees one step at a time: the place, then a
 * question, or a note that nothing fits, and the results when nothing is left to ask.
 */
test.describe('Search guide steps', () => {
  test.skip(() => !hasWashingtonV2Data(), 'needs the Washington v2 data');
  test.setTimeout(120_000);

  test('without a place it asks for the place', async ({ page }) => {
    await answerWithQuestions(page, [URGENCY_QUESTION]);
    await openGuidePage(page);
    await expect(guide(page)).toHaveAttribute('data-step', 'location', {
      timeout: SEARCH_NAV_TIMEOUT_MS,
    });
    await expect(
      guide(page).getByRole('heading', { name: 'Where should we look?' }),
    ).toBeVisible();
    await expect(page.getByTestId('guide-question-box')).toHaveCount(0);
  });

  test('with a place it asks the question', async ({ page }) => {
    await answerWithQuestions(page, [URGENCY_QUESTION]);
    await openGuidePage(page, SEATTLE);
    await expect(guide(page)).toHaveAttribute('data-step', 'question', {
      timeout: SEARCH_NAV_TIMEOUT_MS,
    });
    await expect(
      page.getByTestId('guide-question-box').getByRole('heading'),
    ).toHaveText(URGENCY_QUESTION.stem);
    await expect(
      page.getByRole('heading', { name: 'Where should we look?' }),
    ).toHaveCount(0);
  });

  test('when nothing fits it says so', async ({ page }) => {
    await answerWithQuestions(page, []);
    await openGuidePage(page, { ...SEATTLE, not_needed: 'N-HOU' });
    await expect(page.getByTestId('refine-nothing-fits')).toBeVisible({
      timeout: SEARCH_NAV_TIMEOUT_MS,
    });
    await expect(guide(page)).toHaveAttribute('data-step', 'loading');
    await expect(page.getByTestId('guide-question-box')).toHaveCount(0);
  });

  test('while the search has not answered it shows loading', async ({
    page,
  }) => {
    await page.route('**/api/v2-search?**', () => {});
    await openGuidePage(page, SEATTLE);
    await expect(guide(page)).toHaveAttribute('data-step', 'loading', {
      timeout: SEARCH_NAV_TIMEOUT_MS,
    });
    await expect(page.getByTestId('guide-loading')).not.toBeEmpty();
    await expect(page.getByTestId('guide-step-body')).toHaveCount(0);
  });

  test('with nothing left to ask it goes to the results', async ({ page }) => {
    await answerWithQuestions(page, []);
    await openGuidePage(page, SEATTLE);
    await page.waitForURL(/\/search\?/, { timeout: SEARCH_NAV_TIMEOUT_MS });
    await expect(page.getByTestId('landing-guide')).toHaveCount(0);
  });

  test('Skip to results leaves the question', async ({ page }) => {
    await answerWithQuestions(page, [URGENCY_QUESTION]);
    await openGuidePage(page, SEATTLE);
    await page
      .getByTestId('guide-see-results')
      .click({ timeout: SEARCH_NAV_TIMEOUT_MS });
    await page.waitForURL(/\/search\?/, { timeout: SEARCH_NAV_TIMEOUT_MS });
  });

  for (const leave of ['guide-close', 'guide-back-to-search']) {
    test(`${leave} leaves the guide beside the results`, async ({ page }) => {
      await page.goto(v2Url('search', { query: 'food', refine: '1' }));
      const dialog = page.getByTestId('search-dialog');
      await expect(dialog).toHaveAttribute('data-step', 'location', {
        timeout: SEARCH_NAV_TIMEOUT_MS,
      });
      await dialog.getByTestId(leave).click();
      await expect(dialog).toBeHidden();
      await expect(page).not.toHaveURL(/[?&]refine=/);
    });
  }
});
