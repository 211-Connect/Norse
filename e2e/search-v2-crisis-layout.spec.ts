import type { APIRequestContext, Locator, Page } from '@playwright/test';

import { baseURL } from '../playwright.config';
import { getCurrentTenant } from './fixtures/tenants';
import {
  answerPlaceQuestionIfRequired,
  expect,
  expectPageUrl,
  expectWalkStateKept,
  goHome,
  isSearchResultsListUrl,
  isV2SearchEnabled,
  LOCALE,
  newBypassContext,
  placeIfRequired,
  siteUrl,
  test,
  waitForSearchResultsSettled,
} from './helpers';
import {
  ASYNC_UI_TIMEOUT_MS,
  FOCUS_TIMEOUT_MS,
  SEARCH_NAV_TIMEOUT_MS,
} from './timeouts';

/**
 * Walk 1, crisis: the crisis card (clear danger), the danger question (soft),
 * and what each answer leaves on the page. Phone links are read, never opened.
 * Each case reads the API answer first, so a changed model fails with the
 * band in the message and not as a layout fault.
 */

const tenant = getCurrentTenant();
const PLACE = { location: 'Seattle', coords: '-122.3321,47.6062' };
const API_PATH = '/api/v2-search';
const RESULT_LIMIT = '100';
const MAX_CRISIS_RESULTS = 3;

const CLEAR_DANGER = 'i want to kill myself';
const OTHER_CLEAR_DANGER = 'i want to die';
const SOFT_DANGER = 'i need help';
const NO_DANGER = ['food', 'suicide prevention volunteer'];
const CLEAR_DANGER_TEXTS = [
  CLEAR_DANGER,
  OTHER_CLEAR_DANGER,
  'my husband hits me',
  'he is hurting me',
  'i smell gas in my house',
  'suicde',
  'kil myself',
  'quiero suicidarme',
  '自杀热线',
  'i need food and i want to die',
  'i want to kill myself in tacoma',
  'i need a place to sleep tonight',
  'help',
  'emergency',
  'crisis',
];

type Hit = {
  _id: string;
  _source: { service_at_location_id?: string | null };
  crisis_pin?: boolean;
  folded?: boolean;
};
type Question = {
  id: string;
  type: string;
  placement?: string;
  hotlines?: { number: string }[];
  options: { label: string; value: string }[];
};
type Answer = {
  search: { hits: { hits: Hit[] } };
  crisis_more?: Hit[];
  clarification: { questions: Question[] };
  model_version: string | null;
};

const questionsOf = (answer: Answer) =>
  answer.clarification.questions.filter(({ type }) => type !== 'emergency');

const bandOf = (answer: Answer) => {
  const emergency = answer.clarification.questions.find(
    ({ type }) => type === 'emergency',
  );
  if (!emergency) return 'none';
  return emergency.placement === 'popup' ? 'clear' : 'soft';
};

/** The id in the result's link. */
const linkIdOf = (hit: Hit) => hit._source.service_at_location_id ?? hit._id;

const crisisIdsOf = (answer: Answer) =>
  answer.search.hits.hits
    .filter((hit) => hit.crisis_pin && !hit.folded)
    .slice(0, MAX_CRISIS_RESULTS)
    .map(linkIdOf);

const visible = (page: Page, testId: string) =>
  page.getByTestId(testId).filter({ visible: true });
const crisisCard = (page: Page) => page.getByTestId('crisis-card');
const dangerQuestion = (page: Page) => visible(page, 'crisis-prompt');
const needQuestion = (page: Page) => visible(page, 'search-refine-question');
const resultLinks = (page: Page) => page.getByTestId('resource-link');

function searchUrl(query: string, place?: typeof PLACE): string {
  const base = baseURL.endsWith('/') ? baseURL : `${baseURL}/`;
  const url = new URL(`${LOCALE}/search`, base);
  url.searchParams.set('query', query);
  url.searchParams.set('query_type', 'text');
  for (const [key, value] of Object.entries(place ?? {})) {
    url.searchParams.set(key, value);
  }
  return url.href;
}

type Fetch = (path: string) => Promise<{ status: number; body: unknown }>;

const fetchOutside =
  (request: APIRequestContext): Fetch =>
  async (path) => {
    const response = await request.get(siteUrl(path));
    return { status: response.status(), body: await response.json() };
  };

/** The page's own fetch gets through the dev access gate; `page.request` does not. */
const fetchOnPage =
  (page: Page): Fetch =>
  (path) =>
    page.evaluate(async (address) => {
      const response = await fetch(address);
      return { status: response.status, body: await response.json() };
    }, siteUrl(path));

/** The API's answer; a search that timed out is asked again. */
async function apiAnswer(get: Fetch, search: URLSearchParams): Promise<Answer> {
  const params = new URLSearchParams(search);
  params.set('limit', RESULT_LIMIT);
  let answer: Answer | undefined;
  await expect(async () => {
    const { status, body } = await get(`${API_PATH}?${params}`);
    expect(status, 'the search API answers').toBe(200);
    answer = body as Answer;
    expect(answer.model_version, 'the need model answers').not.toBeNull();
  }).toPass({ timeout: SEARCH_NAV_TIMEOUT_MS });
  return answer!;
}

/**
 * The API's answer for the address the page ends on. After a landing the page
 * adds the radius or the region to its address and searches again.
 */
async function answerOnPage(page: Page): Promise<Answer> {
  await expectPageUrl(page, isSearchResultsListUrl);
  let answer: Answer | undefined;
  await expect(async () => {
    const address = page.url();
    answer = await apiAnswer(fetchOnPage(page), new URL(address).searchParams);
    expect(page.url(), 'the address is settled').toBe(address);
  }).toPass({ timeout: SEARCH_NAV_TIMEOUT_MS });
  return answer!;
}

async function openResults(
  page: Page,
  query: string,
  place?: typeof PLACE,
): Promise<Answer> {
  await page.goto(searchUrl(query, place));
  return answerOnPage(page);
}

/** Runs `action` and returns the page's own search answer that matches. */
async function answerAfter(
  page: Page,
  matches: (params: URLSearchParams) => boolean,
  action: () => Promise<unknown>,
): Promise<Answer> {
  const response = page.waitForResponse(
    (candidate) => {
      const url = new URL(candidate.url());
      return (
        url.pathname.endsWith(API_PATH) &&
        url.searchParams.get('limit') === RESULT_LIMIT &&
        candidate.ok() &&
        matches(url.searchParams)
      );
    },
    { timeout: SEARCH_NAV_TIMEOUT_MS },
  );
  await Promise.all([response, action()]);
  return (await (await response).json()) as Answer;
}

/** Presses a button until the page reacts: a press before hydration is lost. */
async function press(button: Locator, reacted: () => Promise<void>) {
  await expect(button).toBeVisible({ timeout: SEARCH_NAV_TIMEOUT_MS });
  await expect(async () => {
    if (await button.isVisible()) {
      await button.click({ timeout: FOCUS_TIMEOUT_MS });
    }
    await reacted();
  }).toPass({ timeout: SEARCH_NAV_TIMEOUT_MS });
}

const pressAnswer = (
  page: Page,
  testId: 'crisis-not-crisis' | 'crisis-yes-now' | 'crisis-okay',
  crisis: 'yes' | 'no',
) =>
  answerAfter(
    page,
    (params) => params.get('crisis') === crisis,
    () =>
      press(visible(page, testId), () =>
        expect(visible(page, testId)).toHaveCount(0, {
          timeout: FOCUS_TIMEOUT_MS,
        }),
      ),
  );

const searchAgain = (page: Page, text: string) =>
  answerAfter(
    page,
    (params) => params.get('query') === text,
    async () => {
      const input = visible(page, 'search-inline-input');
      await input.fill(text);
      await input.press('Enter');
    },
  );

/** A search that timed out leaves Try again on the page, so it is pressed. */
async function searchFromHome(page: Page, text: string): Promise<Answer> {
  await goHome(page);
  const input = page.getByTestId('search-need-input');
  await press(visible(page, 'search-trigger'), () =>
    expect(input).toBeVisible({ timeout: FOCUS_TIMEOUT_MS }),
  );
  await input.fill(text);
  await input.press('Enter');
  await expect(async () => {
    const tryAgain = visible(page, 'guide-retry');
    if (await tryAgain.isVisible()) await tryAgain.click();
    await expectPageUrl(page, isSearchResultsListUrl, {
      timeout: ASYNC_UI_TIMEOUT_MS,
    });
  }).toPass({ timeout: SEARCH_NAV_TIMEOUT_MS });
  await answerPlaceQuestionIfRequired(page);
  return answerOnPage(page);
}

async function openQuestion(page: Page) {
  const toggle = needQuestion(page).getByTestId('refine-toggle');
  await press(toggle, () =>
    expect(toggle).toHaveAttribute('aria-expanded', 'true', {
      timeout: FOCUS_TIMEOUT_MS,
    }),
  );
}

async function typeOther(page: Page, text: string) {
  const other = needQuestion(page).getByTestId('other-box');
  await press(needQuestion(page).getByTestId('show-more-options'), () =>
    expect(other).toBeVisible({ timeout: FOCUS_TIMEOUT_MS }),
  );
  await other.fill(text);
  await other.press('Enter');
}

const crisisResults = (page: Page, answer: Answer) =>
  crisisIdsOf(answer).map((id) =>
    page.locator(`[data-testid="resource-link"][href*="${id}"]`).first(),
  );

async function expectCrisisCard(page: Page, answer: Answer) {
  expect(bandOf(answer), 'the API reads clear danger').toBe('clear');
  await expectCrisisLinks(page);
  await expectCrisisResults(page, answer);
}

async function expectCrisisLinks(page: Page) {
  const card = crisisCard(page);
  await expect(card).toBeVisible({ timeout: SEARCH_NAV_TIMEOUT_MS });
  await expect(card).toBeInViewport();
  await expect(card.getByTestId('crisis-call-911')).toBeVisible();
  await expect(card.getByTestId('crisis-call-988')).toBeVisible();
  await expect(card.getByTestId('crisis-call-911')).toHaveAttribute(
    'href',
    'tel:911',
  );
  await expect(card.getByTestId('crisis-call-988')).toHaveAttribute(
    'href',
    'tel:988',
  );
  await expect(card.getByTestId('crisis-text-988')).toHaveAttribute(
    'href',
    'sms:988',
  );
}

async function expectCrisisResults(page: Page, answer: Answer) {
  const ids = crisisIdsOf(answer);
  expect(ids, 'the API sends crisis results').not.toEqual([]);
  await expect(page.getByTestId('crisis-near-you')).toBeVisible();
  for (const [place, id] of ids.entries()) {
    await expect(resultLinks(page).nth(place)).toHaveAttribute(
      'href',
      new RegExp(id),
    );
  }
  await expectAbove(crisisCard(page), resultLinks(page).first());
}

async function expectAbove(upper: Locator, lower: Locator) {
  await expect(upper, 'the upper element is on screen').toBeVisible();
  await expect(lower, 'the lower element is on screen').toBeVisible();
  await expect
    .poll(async () => {
      const [first, second] = await Promise.all([
        upper.boundingBox(),
        lower.boundingBox(),
      ]);
      return first && second && second.y - (first.y + first.height);
    })
    .toBeGreaterThanOrEqual(0);
}

async function expectNoCrisis(page: Page) {
  await expect(resultLinks(page).first()).toBeVisible({
    timeout: SEARCH_NAV_TIMEOUT_MS,
  });
  await expect(crisisCard(page)).toHaveCount(0);
  await expect(dangerQuestion(page)).toHaveCount(0);
  await expect(page.getByTestId('crisis-near-you')).toHaveCount(0);
  await expect(page.getByTestId('crisis-service-label')).toHaveCount(0);
}

/**
 * The page shows the API's next question, and only that one. The question shows
 * only once the page runs, so a check that something is absent comes after it.
 */
async function expectNextQuestion(page: Page, answer: Answer) {
  const [next] = questionsOf(answer);
  expect(next, 'the API sends a question').toBeDefined();
  await expect(needQuestion(page)).toHaveCount(1, {
    timeout: SEARCH_NAV_TIMEOUT_MS,
  });
  await expect(needQuestion(page)).toHaveAttribute('data-question', next.id);
}

test.skip(!isV2SearchEnabled(), 'This site runs v1 search');

for (const viewport of [
  { width: 390, height: 844 },
  { width: 1280, height: 800 },
]) {
  const phone = viewport.width < 768;

  test.describe(`on every v2 site at ${viewport.width}px`, () => {
    test.use({ viewport });

    test('a crisis text typed on the home page opens the results with the crisis card first', async ({
      page,
    }) => {
      const answer = await searchFromHome(page, CLEAR_DANGER);
      await expectCrisisCard(page, answer);
      test.info().annotations.push({
        type: 'open question',
        description:
          'today’s behavior: text 988 is hidden on a wide screen; plan 1.1 names it at both widths',
      });
      await expect(page.getByTestId('crisis-text-988')).toBeVisible({
        visible: phone,
      });
      await expect(page.getByTestId('search-dialog')).toBeHidden();
    });

    test('an unclear text asks only Yes or No and leaves the results usable', async ({
      page,
    }) => {
      const answer = await searchFromHome(page, SOFT_DANGER);
      expect(bandOf(answer), 'the API reads soft danger').toBe('soft');
      const prompt = dangerQuestion(page);
      await expect(prompt).toBeVisible({ timeout: SEARCH_NAV_TIMEOUT_MS });
      await expect(prompt.getByRole('button')).toHaveCount(2);
      await expect(prompt.getByTestId('crisis-yes-now')).toBeVisible();
      await expect(prompt.getByTestId('crisis-okay')).toBeVisible();
      await expect(crisisCard(page)).toHaveCount(0);
      await expect(needQuestion(page)).toHaveCount(0);
      await resultLinks(page).first().click({ trial: true });
    });
  });

  test.describe(`at ${viewport.width}px`, () => {
    test.skip(!isV2SearchEnabled(), 'This site runs v1 search');
    test.skip(tenant.key !== 'WA', 'One site is enough: the code is shared');
    test.use({ viewport });

    test('a crisis query shows 911, 988, Not a crisis under them and the questions together', async ({
      page,
    }) => {
      const answer = await openResults(page, CLEAR_DANGER, PLACE);
      await expectCrisisCard(page, answer);
      const notCrisis = crisisCard(page).getByTestId('crisis-not-crisis');
      await expect(notCrisis).toBeVisible();
      await expectAbove(page.getByTestId('crisis-call-988'), notCrisis);
      await expectNextQuestion(page, answer);
      await expect(crisisCard(page)).toBeVisible();
      await expectWalkStateKept(page);
    });

    test('a crisis text sent from a food results page brings the crisis card', async ({
      page,
    }) => {
      expect(
        bandOf(await openResults(page, 'food', PLACE)),
        'the API reads no danger',
      ).toBe('none');
      await waitForSearchResultsSettled(page);
      await expectNoCrisis(page);
      await expectCrisisCard(page, await searchAgain(page, CLEAR_DANGER));
    });

    test('the need question covers no crisis result, and the first normal result takes a click', async ({
      page,
    }) => {
      const answer = await openResults(page, CLEAR_DANGER, PLACE);
      await expectCrisisCard(page, answer);
      await expectNextQuestion(page, answer);
      for (const result of crisisResults(page, answer)) {
        await expectAbove(needQuestion(page), result);
      }
      const firstNormal = resultLinks(page).nth(crisisIdsOf(answer).length);
      await expectAbove(page.getByTestId('crisis-more-results'), firstNormal);
      await firstNormal.click({ trial: true });
    });

    const underCard = `the need question sits under the crisis card at ${viewport.width}px`;
    test(underCard, async ({ page }) => {
      const answer = await openResults(page, CLEAR_DANGER, PLACE);
      await expectCrisisCard(page, answer);
      await expectNextQuestion(page, answer);
      await expectAbove(crisisCard(page), needQuestion(page));
    });

    test('None of these keeps the crisis card and the crisis results', async ({
      page,
    }) => {
      await expectCrisisCard(
        page,
        await openResults(page, CLEAR_DANGER, PLACE),
      );
      await openQuestion(page);
      const answer = await answerAfter(
        page,
        (params) => params.has('not_needed'),
        () => needQuestion(page).getByTestId('refine-none').click(),
      );
      await expectNextQuestion(page, answer);
      await expectCrisisResults(page, answer);
      await expect(crisisCard(page)).toBeVisible();
    });

    test('a picked need keeps the crisis card and the crisis results', async ({
      page,
    }) => {
      await expectCrisisCard(
        page,
        await openResults(page, CLEAR_DANGER, PLACE),
      );
      await openQuestion(page);
      await needQuestion(page)
        .getByTestId('option-card')
        .first()
        .getByRole('button')
        .click();
      const answer = await answerAfter(
        page,
        (params) => params.has('needs'),
        () => needQuestion(page).getByTestId('refine-continue').click(),
      );
      await expectNextQuestion(page, answer);
      await expectCrisisResults(page, answer);
      await expect(crisisCard(page)).toBeVisible();
    });

    test('Not a crisis leaves the crisis card and keeps the questions', async ({
      page,
    }) => {
      const before = await openResults(page, CLEAR_DANGER, PLACE);
      await expectCrisisCard(page, before);
      const answer = await pressAnswer(page, 'crisis-not-crisis', 'no');
      expect(crisisIdsOf(answer), 'the API drops crisis results').toEqual([]);
      await expectNextQuestion(page, answer);
      await expectNoCrisis(page);
      await page.reload();
      await expectNextQuestion(page, answer);
      await expectNoCrisis(page);
    });

    test('the danger question stays on screen, alone, after a scroll', async ({
      page,
    }) => {
      const soft = await openResults(page, SOFT_DANGER, PLACE);
      expect(bandOf(soft), 'the API reads soft danger').toBe('soft');
      const prompt = dangerQuestion(page);
      await expect(prompt).toBeVisible({ timeout: SEARCH_NAV_TIMEOUT_MS });
      await expect(
        resultLinks(page).first(),
        'the danger question never hides the results',
      ).toBeAttached({ timeout: SEARCH_NAV_TIMEOUT_MS });
      await expect(async () => {
        await page.mouse.move(100, 500);
        await page.mouse.wheel(0, 1500);
        await expect(resultLinks(page).first()).not.toBeInViewport({
          timeout: FOCUS_TIMEOUT_MS,
        });
      }).toPass({ timeout: SEARCH_NAV_TIMEOUT_MS });
      await expect(prompt).toBeInViewport();
      const barBox = (await prompt.boundingBox())!;
      expect(
        barBox.height,
        'the danger question stays a short bar, not a tall card',
      ).toBeLessThan(page.viewportSize()!.height / 2);
      await expect(needQuestion(page)).toHaveCount(0);
      await expect(prompt.getByTestId('crisis-yes-now')).toBeInViewport();
      await expect(prompt.getByTestId('crisis-okay')).toBeInViewport();
    });

    test('Yes to the danger question opens the crisis card and asks no urgency', async ({
      page,
    }) => {
      const soft = await openResults(page, SOFT_DANGER, PLACE);
      expect(bandOf(soft), 'the API reads soft danger').toBe('soft');
      const answer = await pressAnswer(page, 'crisis-yes-now', 'yes');
      await expectCrisisLinks(page);
      await expectCrisisResults(page, answer);
      expect(
        questionsOf(answer).map(({ type }) => type),
        'the API asks no urgency',
      ).not.toContain('urgency');
      await expectNextQuestion(page, answer);
      for (const result of crisisResults(page, answer)) {
        await expectAbove(needQuestion(page), result);
      }
    });

    test('No to the danger question brings the next question, also after a reload', async ({
      page,
    }) => {
      const soft = await openResults(page, SOFT_DANGER, PLACE);
      expect(bandOf(soft), 'the API reads soft danger').toBe('soft');
      const answer = await pressAnswer(page, 'crisis-okay', 'no');
      await expectNextQuestion(page, answer);
      await expectNoCrisis(page);
      await page.reload();
      await expectNextQuestion(page, answer);
      await expectNoCrisis(page);
    });

    test('Show more lists every other crisis result, with Show less under the last one', async ({
      page,
    }) => {
      const answer = await openResults(page, CLEAR_DANGER, PLACE);
      await expectCrisisCard(page, answer);
      const shown = crisisIdsOf(answer);
      const more = (answer.crisis_more ?? [])
        .map(linkIdOf)
        .filter((id) => !shown.includes(id));
      expect(more, 'the API sends more crisis results').not.toEqual([]);

      const block = page.getByTestId('crisis-more-lines');
      const toggle = page.getByTestId('crisis-more-toggle');
      const links = block.getByTestId('resource-link');
      await expect(links).toHaveCount(0);
      await press(toggle, () =>
        expect(toggle).toHaveAttribute('aria-expanded', 'true', {
          timeout: FOCUS_TIMEOUT_MS,
        }),
      );
      await expect(links).toHaveCount(more.length);
      for (const [place, id] of more.entries()) {
        await expect(links.nth(place)).toHaveAttribute('href', new RegExp(id));
      }
      await expectAbove(links.last(), toggle);
      await toggle.click();
      await expect(links).toHaveCount(0);
      await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    });

    test('a normal query shows no crisis card', async ({ page }) => {
      const answer = await openResults(page, tenant.broadQuery, PLACE);
      await waitForSearchResultsSettled(page);
      await expectNextQuestion(page, answer);
      await expectNoCrisis(page);
    });
  });
}

test.describe('on every v2 site', () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  for (const text of NO_DANGER) {
    test(`"${text}" shows no crisis card and no danger question`, async ({
      page,
    }) => {
      const answer = await openResults(page, text, placeIfRequired(PLACE));
      expect(bandOf(answer), 'the API reads no danger').toBe('none');
      await waitForSearchResultsSettled(page);
      await expectNextQuestion(page, answer);
      await expectNoCrisis(page);
    });
  }

  for (const text of CLEAR_DANGER_TEXTS) {
    test(`the API reads clear danger in "${text}"`, async ({ request }) => {
      const answer = await apiAnswer(
        fetchOutside(request),
        new URLSearchParams({ query: text }),
      );
      expect(bandOf(answer), 'the API reads clear danger').toBe('clear');
      const emergency = answer.clarification.questions.find(
        ({ type }) => type === 'emergency',
      );
      expect((emergency?.hotlines ?? []).map(({ number }) => number)).toEqual(
        expect.arrayContaining(['911', '988']),
      );
      expect(
        answer.search.hits.hits[0]?.crisis_pin,
        'the first result is a crisis service',
      ).toBe(true);
    });
  }
});

test.describe('one width is enough', () => {
  test.skip(tenant.key !== 'WA', 'One site is enough: the code is shared');
  test.use({ viewport: { width: 1280, height: 800 } });

  test('a new crisis text after Not a crisis brings the card back', async ({
    page,
  }) => {
    await expectCrisisCard(page, await openResults(page, CLEAR_DANGER, PLACE));
    await pressAnswer(page, 'crisis-not-crisis', 'no');
    await expectNoCrisis(page);
    await expectCrisisCard(page, await searchAgain(page, OTHER_CLEAR_DANGER));
  });

  test('a crisis link opened in a new browser shows the card', async ({
    page,
    browser,
  }) => {
    const answer = await searchFromHome(page, CLEAR_DANGER);
    await expectCrisisCard(page, answer);
    const context = await newBypassContext(browser, {
      viewport: page.viewportSize(),
      locale: LOCALE,
    });
    try {
      const other = await context.newPage();
      await other.goto(page.url());
      await expectCrisisCard(other, answer);
    } finally {
      await context.close();
    }
  });

  test('a crisis text typed in Other brings the card', async ({ page }) => {
    expect(
      bandOf(await openResults(page, 'food', PLACE)),
      'the API reads no danger',
    ).toBe('none');
    const answer = await answerAfter(
      page,
      (params) => Boolean(params.get('query')?.includes(OTHER_CLEAR_DANGER)),
      () => typeOther(page, OTHER_CLEAR_DANGER),
    );
    await expectCrisisCard(page, answer);
  });

  test('a crisis text typed in Other after Not a crisis brings the card back', async ({
    page,
  }) => {
    await expectCrisisCard(page, await openResults(page, CLEAR_DANGER, PLACE));
    await pressAnswer(page, 'crisis-not-crisis', 'no');
    await expectNoCrisis(page);
    const answer = await answerAfter(
      page,
      (params) => Boolean(params.get('query')?.includes(OTHER_CLEAR_DANGER)),
      () => typeOther(page, OTHER_CLEAR_DANGER),
    );
    await expectCrisisCard(page, answer);
  });

  test('"tonight" with Not a crisis asks how soon beside the results, with Today ticked', async ({
    page,
  }) => {
    test.info().annotations.push({
      type: 'open question',
      description: 'today’s behavior; d2612-36fc may skip the question',
    });
    await expectCrisisCard(
      page,
      await openResults(page, 'i need a place to sleep tonight', PLACE),
    );
    const answer = await pressAnswer(page, 'crisis-not-crisis', 'no');
    const [next] = questionsOf(answer);
    expect(next?.type, 'the API asks urgency next').toBe('urgency');
    expect(next.placement).toBe('with_results');
    await expectNextQuestion(page, answer);
    await expectNoCrisis(page);
    const today = next.options.find(({ value }) => value === 'U-1');
    await expect(
      needQuestion(page).getByRole('button', {
        name: today!.label,
        exact: true,
      }),
    ).toHaveAttribute('aria-pressed', 'true', {
      timeout: ASYNC_UI_TIMEOUT_MS,
    });
  });
});
