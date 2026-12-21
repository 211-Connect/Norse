import { type Page, expect, test } from '@playwright/test';

import { SEARCH_NAV_TIMEOUT_MS } from '../timeouts';
import { newBypassContext } from './e2e-bypass';
import { LOCALE } from './navigation';

/**
 * The end-of-walk check: what the visitor set is still there after a reload,
 * browser Back and Forward, the link in a new browser, and on a phone a switch
 * between List and Map.
 */

const UNSHARED_PARAMS = ['card'];
const COMPARED_TITLES = 3;
const SETTLE_INTERVAL_MS = 1_000;
const PHONE_MAX_WIDTH = 767;

async function visibleTexts(page: Page, testId: string) {
  const texts = await page
    .getByTestId(testId)
    .filter({ visible: true })
    .allInnerTexts();
  return texts.map((text) => text.trim());
}

async function readWalkState(page: Page) {
  const url = new URL(page.url());
  return {
    path: url.pathname,
    params: [...url.searchParams]
      .filter(([key]) => !UNSHARED_PARAMS.includes(key))
      .map(([key, value]) => `${key}=${value}`)
      .sort(),
    searchBar: [
      ...(await visibleTexts(page, 'search-trigger')),
      ...(await page
        .getByTestId('search-inline-input')
        .filter({ visible: true })
        .evaluateAll((boxes) =>
          boxes.map((box) => (box as HTMLTextAreaElement).value.trim()),
        )),
    ],
    crisisCards: (await visibleTexts(page, 'crisis-card')).length,
    location: await page
      .getByRole('button', { name: /^(add my location|change location:)/i })
      .filter({ visible: true })
      .allInnerTexts(),
    questions: await page
      .getByTestId('search-refine-question')
      .filter({ visible: true })
      .evaluateAll((boxes) =>
        boxes.map((box) => box.getAttribute('data-question')),
      ),
    answersBoxes: (await visibleTexts(page, 'answers-box')).length,
    matches: await visibleTexts(page, 'matches-select'),
    titles: (await visibleTexts(page, 'resource-link')).slice(
      0,
      COMPARED_TITLES,
    ),
  };
}

type WalkState = Awaited<ReturnType<typeof readWalkState>>;

const AWAY_PATH = '/search?query=shelter&query_type=text';

async function leaveWithoutReload(page: Page): Promise<string> {
  const from = page.url();
  await page.evaluate((path) => {
    const app = window as unknown as {
      next: { router: { push: (href: string) => void } };
    };
    app.next.router.push(path);
  }, AWAY_PATH);
  await expect(page).not.toHaveURL(from, { timeout: SEARCH_NAV_TIMEOUT_MS });
  await settledWalkState(page);
  return page.url();
}

async function settledWalkState(page: Page): Promise<WalkState> {
  let previous = '';
  await expect
    .poll(
      async () => {
        const current = JSON.stringify(await readWalkState(page));
        const unchanged = current === previous;
        previous = current;
        return unchanged;
      },
      {
        timeout: SEARCH_NAV_TIMEOUT_MS,
        intervals: [SETTLE_INTERVAL_MS],
      },
    )
    .toBe(true);
  return JSON.parse(previous) as WalkState;
}

async function expectWalkState(page: Page, expected: WalkState) {
  await expect
    .poll(() => readWalkState(page), { timeout: SEARCH_NAV_TIMEOUT_MS })
    .toEqual(expected);
}

function expectSomethingToKeep(state: WalkState) {
  expect(state.searchBar, 'the page shows its search bar').not.toEqual([]);
  expect(
    state.titles.length + state.questions.length + state.crisisCards,
    'the page shows results, a question or the crisis card',
  ).toBeGreaterThan(0);
}

export async function expectWalkStateKept(page: Page) {
  const before = await settledWalkState(page);
  expectSomethingToKeep(before);

  await test.step('after a reload', async () => {
    await page.reload();
    await expectWalkState(page, before);
  });

  let away = '';
  await test.step('after leaving and browser Back', async () => {
    away = await leaveWithoutReload(page);
    await page.goBack();
    await expectWalkState(page, before);
  });

  await test.step('after Forward and Back again', async () => {
    await page.goForward();
    await expect(page).toHaveURL(away, { timeout: SEARCH_NAV_TIMEOUT_MS });
    await page.goBack();
    await expectWalkState(page, before);
  });

  await test.step('with the link in a new browser', async () => {
    const context = await newBypassContext(page.context().browser()!, {
      viewport: page.viewportSize(),
      locale: LOCALE,
    });
    try {
      const other = await context.newPage();
      await other.goto(page.url());
      await expectWalkState(other, before);
    } finally {
      await context.close();
    }
  });

  const onPhone = (page.viewportSize()?.width ?? 0) <= PHONE_MAX_WIDTH;
  if (onPhone && before.titles.length > 0) {
    await test.step('after Map and List', async () => {
      const toggle = page.getByTestId('results-view-toggle');
      const shown = toggle.getByRole('button', { pressed: true });
      const other = toggle.getByRole('button', { pressed: false });
      await expect(shown, 'one of Map and List is picked').toHaveCount(1);
      const shownName = await shown.innerText();
      await other.click();
      await expect(shown).not.toHaveText(shownName);
      await toggle.getByRole('button', { pressed: false }).click();
      await expect(shown).toHaveText(shownName);
      await expectWalkState(page, before);
    });
  }
}
