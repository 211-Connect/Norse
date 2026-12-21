import type { Locator, Page } from '@playwright/test';

import { baseURL } from '../playwright.config';
import {
  expandQuestion,
  expect,
  isV2SearchEnabled,
  LOCALE,
  openResults,
  test,
  waitForSearchResultsSettled,
} from './helpers';
import { SEARCH_NAV_TIMEOUT_MS } from './timeouts';

/** After Continue on a scrolled question, the next question's top is in view. */

test.skip(!isV2SearchEnabled(), 'This site runs v1 search');

const nav = { timeout: SEARCH_NAV_TIMEOUT_MS };

for (const viewport of [
  { width: 390, height: 844 },
  { width: 1280, height: 800 },
]) {
  test.describe(`question scroll at ${viewport.width}px`, () => {
    test.use({ viewport });

    test('Continue on a scrolled question scrolls to the next question top', async ({
      page,
    }) => {
      await openResults(page, 'food and rent');
      const question = page
        .getByTestId('search-refine-question')
        .filter({ visible: true });
      await expect(question).toBeVisible({ timeout: SEARCH_NAV_TIMEOUT_MS });
      const firstId = await question.getAttribute('data-question');
      await expandQuestion(question);
      const option = question
        .getByTestId('option-card')
        .locator('button[aria-pressed="false"]')
        .first();
      await expect(option).toBeVisible(nav);
      await option.click();
      await page.evaluate(() => window.scrollTo(0, 400));
      await expandQuestion(question);
      const proceed = question.getByTestId('refine-continue');
      await expect(proceed).toBeVisible(nav);
      await proceed.click();
      await expect(question).not.toHaveAttribute('data-question', firstId!, {
        timeout: SEARCH_NAV_TIMEOUT_MS,
      });
      await expect
        .poll(
          async () =>
            (await question.evaluate((el) => el.getBoundingClientRect().top)) >=
            -1,
          { timeout: 5000 },
        )
        .toBe(true);
    });
  });
}

test.describe('question at 390px', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('one question, and the first result starts in the first screen', async ({
    page,
  }) => {
    await openResults(page, 'food and rent');
    await expect(
      page.getByTestId('search-refine-question').filter({ visible: true }),
    ).toHaveCount(1, { timeout: SEARCH_NAV_TIMEOUT_MS });
    await expect(page.getByTestId('result-rank').first()).toBeInViewport();
  });
});

{
  test.describe('question place at 1280px', () => {
    test.use({ viewport: { width: 1280, height: 800 } });

    test('one question in the results column; scrolling past it moves nothing', async ({
      page,
    }) => {
      await openResults(page, 'food and rent');
      const question = page
        .getByTestId('search-refine-question')
        .filter({ visible: true });
      await expect(question).toHaveCount(1, { timeout: SEARCH_NAV_TIMEOUT_MS });
      const firstCard = page.getByTestId('result-rank').first();
      await expect(firstCard).toBeInViewport();
      await expect(
        page.locator('#filter-panel').getByTestId('search-refine-question'),
      ).toHaveCount(0);

      const cardTop = () =>
        firstCard.evaluate((el) => {
          let scroller = el.parentElement;
          while (
            scroller &&
            !/auto|scroll/.test(getComputedStyle(scroller).overflowY)
          )
            scroller = scroller.parentElement;
          return el.getBoundingClientRect().top + (scroller?.scrollTop ?? 0);
        });
      const before = await cardTop();

      await question.evaluate((card) => {
        let scroller = card.parentElement;
        while (
          scroller &&
          !/auto|scroll/.test(getComputedStyle(scroller).overflowY)
        )
          scroller = scroller.parentElement;
        scroller?.scrollBy(0, card.getBoundingClientRect().bottom + 200);
      });

      await expect(
        page.locator('#search-container').getByTestId('search-refine-question'),
      ).toHaveCount(1);
      expect(await cardTop()).toBe(before);
    });
  });
}

for (const viewport of [
  { width: 390, height: 844 },
  { width: 1280, height: 800 },
]) {
  test.describe(`question scrolled past at ${viewport.width}px`, () => {
    test.use({ viewport });

    test('2.20 it never covers the first result, then stays as one row', async ({
      page,
    }) => {
      await openResults(page, 'food');
      const question = page
        .getByTestId('search-refine-question')
        .filter({ visible: true });
      await expect(question).toBeVisible({ timeout: SEARCH_NAV_TIMEOUT_MS });
      await expect(page.getByTestId('result-rank').first()).toBeVisible(nav);
      const card = (await question.boundingBox())!;
      const first = (await page
        .getByTestId('result-rank')
        .first()
        .boundingBox())!;
      expect(card.y + card.height).toBeLessThanOrEqual(first.y + 1);

      const pinned = page.locator('[data-pinned]');
      await expect(async () => {
        await page.mouse.move(viewport.width / 4, viewport.height - 100);
        await page.mouse.wheel(0, 900);
        await expect(pinned).toBeVisible({ timeout: 1_000 });
      }).toPass({ timeout: SEARCH_NAV_TIMEOUT_MS });
      await page.mouse.wheel(0, 3000);
      await expect(pinned).toBeInViewport();

      await expect
        .poll(() =>
          pinned
            .getByRole('group')
            .first()
            .evaluate((group) => {
              const frame = group.getBoundingClientRect();
              return [...group.querySelectorAll('button[aria-pressed]')].filter(
                (button) => {
                  const box = button.getBoundingClientRect();
                  const inRow = box.top < frame.bottom - 1;
                  return (
                    inRow &&
                    (box.bottom > frame.bottom + 1 ||
                      box.right > frame.right + 1)
                  );
                },
              ).length;
            }),
        )
        .toBe(0);
    });
  });
}

function searchUrl(query: string): string {
  const base = baseURL.endsWith('/') ? baseURL : `${baseURL}/`;
  const url = new URL(`${LOCALE}/search`, base);
  url.searchParams.set('query', query);
  url.searchParams.set('query_type', 'text');
  url.searchParams.set('location', 'Seattle');
  url.searchParams.set('coords', '-122.3321,47.6062');
  return url.href;
}


const PIN_VIEWPORTS = [
  { width: 1280, height: 800 },
  { width: 390, height: 844 },
];
const SCROLL_STEP_PX = 800;
const PINNED_PROBE_MS = 1_000;
const LIST_SCROLL_X_RATIO = 0.25;
const ROW_CENTRE_TOLERANCE_PX = 8;
const ONE_ROW_MAX_BUTTON_HEIGHTS = 2;
const CHIP_HEIGHT_TOLERANCE_PX = 1;
const CENTRE_TOLERANCE_PX = 3;

async function pinTheQuestion(
  page: Page,
  query: string,
  tickFirstAnswer = false,
): Promise<Locator> {
  await page.goto(searchUrl(query), { waitUntil: 'domcontentloaded' });
  await waitForSearchResultsSettled(page);
  const question = page
    .getByTestId('search-refine-question')
    .filter({ visible: true });
  await expect(question).toBeVisible({ timeout: SEARCH_NAV_TIMEOUT_MS });
  await expect(question).toHaveAttribute('data-question', /^area:/);
  if (tickFirstAnswer) {
    const option = question
      .getByTestId('option-card')
      .locator('button[aria-pressed="false"]')
      .first();
    await expect(async () => {
      if (!(await option.isVisible()))
        await question.getByTestId('refine-toggle').click();
      await option.click({ timeout: PINNED_PROBE_MS });
    }).toPass({ timeout: SEARCH_NAV_TIMEOUT_MS });
  }
  return scrollUntilPinned(page);
}

async function scrollUntilPinned(page: Page): Promise<Locator> {
  const pinned = page.locator('[data-pinned]');
  const size = page.viewportSize()!;
  await expect(async () => {
    await page.mouse.move(size.width * LIST_SCROLL_X_RATIO, size.height - 100);
    await page.mouse.wheel(0, SCROLL_STEP_PX);
    await expect(pinned).toBeVisible({ timeout: PINNED_PROBE_MS });
  }).toPass({ timeout: SEARCH_NAV_TIMEOUT_MS });
  return pinned;
}

for (const viewport of PIN_VIEWPORTS) {
  test.describe(`pinned need question at ${viewport.width}px`, () => {
    test.use({ viewport });

    for (const query of ['food', 'food and rent']) {
      test(`2.20 "${query}": the pinned bar is one row with its expand hint and an enabled Continue`, async ({
        page,
      }) => {
        const pinned = await pinTheQuestion(page, query, true);
        const rows = await pinned.evaluate((bar) => {
          const frame = bar.getBoundingClientRect();
          const buttons = [...bar.querySelectorAll('button')]
            .filter((button) => !button.closest('[inert]'))
            .map((button) => button.getBoundingClientRect())
            .filter((box) => box.height > 0);
          return {
            barHeight: frame.height,
            count: buttons.length,
            outside: buttons.filter((box) => {
              const centre = box.top + box.height / 2;
              return centre < frame.top || centre > frame.bottom;
            }).length,
            tallest: Math.max(...buttons.map((box) => box.height)),
            centres: buttons.map((box) => box.top + box.height / 2),
          };
        });
        expect(rows.count, 'the pinned bar has buttons').toBeGreaterThan(0);
        expect(rows.outside, 'buttons outside the bar').toBe(0);
        expect(
          Math.max(...rows.centres) - Math.min(...rows.centres),
          'button centres sit on one line',
        ).toBeLessThanOrEqual(ROW_CENTRE_TOLERANCE_PX);
        expect(
          rows.barHeight,
          'bar height against the tallest button',
        ).toBeLessThan(rows.tallest * ONE_ROW_MAX_BUTTON_HEIGHTS);
        await expect(pinned.getByTestId('refine-expand')).toBeVisible();
        const proceed = pinned.getByTestId('refine-continue');
        if (await proceed.count()) await expect(proceed).toBeEnabled();
      });
    }

    test('a wheel over the pinned bar scrolls the list up', async ({
      page,
    }) => {
      test.skip(viewport.width < 768, 'A phone scrolls by touch');
      const pinned = await pinTheQuestion(page, 'food');
      const list = page.locator('#search-container');
      await expect
        .poll(() => list.evaluate((el) => el.scrollTop), {
          message: 'the list is scrolled down before the wheel over the bar',
        })
        .toBeGreaterThan(0);
      const scrolledDown = await list.evaluate((el) => el.scrollTop);
      const bar = (await pinned.boundingBox())!;
      await page.mouse.move(bar.x + bar.width / 2, bar.y + bar.height / 2);
      await page.mouse.wheel(0, -SCROLL_STEP_PX);
      await expect
        .poll(() => list.evaluate((el) => el.scrollTop), {
          message: 'the list scrolled up under a wheel over the pinned bar',
        })
        .toBeLessThan(scrolledDown);
    });

    test('5c the +N chip is a button as tall as the answers and opens the question', async ({
      page,
    }) => {
      const pinned = await pinTheQuestion(page, 'food', true);
      const chip = pinned.getByTestId('refine-more-count');
      test.skip(
        (await chip.count()) === 0,
        'every answer fits in the pinned row at this width',
      );
      await expect(chip).toHaveJSProperty('tagName', 'BUTTON');
      const answer = pinned
        .getByTestId('option-card')
        .filter({ visible: true })
        .first();
      const chipBox = (await chip.boundingBox())!;
      const answerBox = (await answer.boundingBox())!;
      expect(
        Math.abs(chipBox.height - answerBox.height),
        'chip height against the answer height',
      ).toBeLessThanOrEqual(CHIP_HEIGHT_TOLERANCE_PX);
      const radius = (node: Locator) =>
        node.evaluate((el) => getComputedStyle(el).borderTopLeftRadius);
      expect(await radius(chip), 'chip corner radius').toBe(
        await radius(answer),
      );
      await chip.click();
      await expect(pinned.getByTestId('refine-toggle')).toHaveAttribute(
        'aria-expanded',
        'true',
      );
    });
  });
}

const optionCards = (scope: Locator) => scope.getByTestId('option-card');
const visibleCount = (scope: Locator) =>
  scope.evaluate(
    (root) =>
      [
        ...root.querySelectorAll<HTMLElement>('[data-testid="option-card"]'),
      ].filter((card) => !card.inert).length,
  );
const chipNumber = async (scope: Locator) => {
  const chip = scope.getByTestId('refine-more-count');
  if ((await chip.count()) === 0) return 0;
  return Number((await chip.innerText()).replace(/\D/g, ''));
};

for (const viewport of PIN_VIEWPORTS) {
  test.describe(`question card and chips at ${viewport.width}px`, () => {
    test.use({ viewport });

    test('the +N chip counts every hidden answer, Show more included, and holds while scrolling', async ({
      page,
    }) => {
      await page.goto(searchUrl('food'), { waitUntil: 'domcontentloaded' });
      await waitForSearchResultsSettled(page);
      const question = page
        .getByTestId('search-refine-question')
        .filter({ visible: true });
      await expect(question).toHaveAttribute('data-question', /^area:/, {
        timeout: SEARCH_NAV_TIMEOUT_MS,
      });
      const underShowMore = Number(
        (await question.getByTestId('show-more-options').innerText()).replace(
          /\D/g,
          '',
        ),
      );
      expect(underShowMore, 'answers under Show more').toBeGreaterThan(0);
      const answerTotal = (await optionCards(question).count()) + underShowMore;

      const pinned = await pinTheQuestion(page, 'food');
      const visible = await visibleCount(pinned);
      expect(visible, 'the pinned row shows an answer').toBeGreaterThan(0);
      const chip = await chipNumber(pinned);
      expect(chip, 'chip = all answers - answers in the row').toBe(
        answerTotal - visible,
      );

      await page.mouse.wheel(0, SCROLL_STEP_PX);
      await page.mouse.wheel(0, -SCROLL_STEP_PX / 2);
      await expect
        .poll(() => chipNumber(pinned), {
          message: 'the chip number holds while the list scrolls',
        })
        .toBe(chip);
    });

    test('the +N chip is as tall as the answers before the question is pinned', async ({
      page,
    }) => {
      await page.goto(searchUrl('help'), { waitUntil: 'domcontentloaded' });
      await waitForSearchResultsSettled(page);
      const question = page
        .getByTestId('search-refine-question')
        .filter({ visible: true });
      await expect(question).toBeVisible({ timeout: SEARCH_NAV_TIMEOUT_MS });
      await expect(question.getByTestId('option-card').first()).toBeVisible();
      const chip = question.getByTestId('refine-more-count');
      await expect(chip).toBeVisible({ timeout: SEARCH_NAV_TIMEOUT_MS });
      const chipBox = (await chip.boundingBox())!;
      const answerBox = (await optionCards(question)
        .filter({ visible: true })
        .first()
        .boundingBox())!;
      expect(
        Math.abs(chipBox.height - answerBox.height),
        'chip height against the answer height',
      ).toBeLessThanOrEqual(CHIP_HEIGHT_TOLERANCE_PX);
    });

    test('the pinned row starts with the picked answer and shows it', async ({
      page,
    }) => {
      await page.goto(searchUrl('food'), { waitUntil: 'domcontentloaded' });
      await waitForSearchResultsSettled(page);
      const question = page
        .getByTestId('search-refine-question')
        .filter({ visible: true });
      await expect(question).toHaveAttribute('data-question', /^area:/, {
        timeout: SEARCH_NAV_TIMEOUT_MS,
      });
      const last = optionCards(question).last().locator('button');
      await last.click();
      const pinned = await scrollUntilPinned(page);
      const first = pinned
        .getByTestId('option-card')
        .filter({ visible: true })
        .first();
      await expect(first.locator('button')).toHaveAttribute(
        'aria-pressed',
        'true',
      );
    });

    test('the pinned row leaves no free space that the next answer would fit in', async ({
      page,
    }) => {
      test.skip(viewport.width < 768, 'A phone row holds one answer');
      const pinned = await pinTheQuestion(page, 'food');
      const room = await pinned.evaluate((bar) => {
        const row = bar.querySelector<HTMLElement>('[role="group"]')!;
        const cards = [
          ...row.querySelectorAll<HTMLElement>('[data-testid="option-card"]'),
        ];
        const shown = cards.filter((card) => !card.inert);
        const next = cards.find((card) => card.inert);
        if (!next) return null;
        const free =
          row.getBoundingClientRect().right -
          shown[shown.length - 1].getBoundingClientRect().right;
        return { free, next: next.getBoundingClientRect().width };
      });
      test.skip(room === null, 'every answer shows in the row');
      expect(
        room!.next,
        'next answer width against the free space',
      ).toBeGreaterThan(room!.free);
    });

    test('the urgency answers stay centred in the bar when the list scrolls', async ({
      page,
    }) => {
      const url = new URL(searchUrl('food'));
      url.searchParams.set('query_type', 'hybrid');
      url.searchParams.set('needs', 'N-FOD-01');
      url.searchParams.set(
        'not_needed',
        'N-FOD-06,N-FOD-04,N-FOD-03,N-FOD-02,N-FOD-05',
      );
      url.searchParams.set('urgency', 'U-1');
      await page.goto(url.href, { waitUntil: 'domcontentloaded' });
      await waitForSearchResultsSettled(page);
      const bar = page
        .getByTestId('search-refine-question')
        .filter({ visible: true });
      await expect(bar).toHaveAttribute('data-question', 'urgency_ask', {
        timeout: SEARCH_NAV_TIMEOUT_MS,
      });
      const offset = () =>
        bar.evaluate((el) => {
          const box = el.getBoundingClientRect();
          const first = el
            .querySelector<HTMLElement>('[data-testid="option-card"]')!
            .getBoundingClientRect();
          return first.top + first.height / 2 - (box.top + box.height / 2);
        });
      if (viewport.width >= 768) {
        expect(Math.abs(await offset()), 'at rest').toBeLessThanOrEqual(
          CENTRE_TOLERANCE_PX,
        );
      }
      const pinned = await scrollUntilPinned(page);
      await expect(pinned).toHaveAttribute('data-pinned', 'true');
      expect(Math.abs(await offset()), 'pinned').toBeLessThanOrEqual(
        CENTRE_TOLERANCE_PX,
      );
    });

    test('the urgency answers sit whole inside the row that holds them, at rest and pinned', async ({
      page,
    }) => {
      const url = new URL(searchUrl('food'));
      url.searchParams.set('query_type', 'hybrid');
      url.searchParams.set('needs', 'N-FOD-01');
      url.searchParams.set(
        'not_needed',
        'N-FOD-06,N-FOD-04,N-FOD-03,N-FOD-02,N-FOD-05',
      );
      url.searchParams.set('urgency', 'U-1');
      await page.goto(url.href, { waitUntil: 'domcontentloaded' });
      await waitForSearchResultsSettled(page);
      const bar = page
        .getByTestId('search-refine-question')
        .filter({ visible: true });
      await expect(bar).toHaveAttribute('data-question', 'urgency_ask', {
        timeout: SEARCH_NAV_TIMEOUT_MS,
      });
      const cutOff = () =>
        bar.evaluate((el) => {
          const shown = [
            ...el.querySelectorAll<HTMLElement>('[data-testid="option-card"]'),
          ].filter((card) => !card.closest('[inert]') && card.offsetParent);
          return shown.map((card) => {
            const box = card.getBoundingClientRect();
            let node = card.parentElement;
            while (
              node &&
              node !== el &&
              getComputedStyle(node).overflowY === 'visible'
            )
              node = node.parentElement;
            const frame =
              node && node !== el ? node.getBoundingClientRect() : null;
            return frame
              ? Math.max(box.bottom - frame.bottom, frame.top - box.top)
              : 0;
          });
        });
      const atRest = await cutOff();
      expect(atRest.length, 'answers shown at rest').toBeGreaterThan(0);
      for (const overflow of atRest)
        expect(
          overflow,
          'px an answer sticks out of its clipping row',
        ).toBeLessThanOrEqual(0.5);
      const pinned = await scrollUntilPinned(page);
      await expect(pinned).toHaveAttribute('data-pinned', 'true');
      const whenPinned = await cutOff();
      expect(whenPinned.length, 'answers shown when pinned').toBeGreaterThan(0);
      for (const overflow of whenPinned)
        expect(
          overflow,
          'px an answer sticks out when pinned',
        ).toBeLessThanOrEqual(0.5);
    });

    test('the last result is fully visible below the question', async ({
      page,
    }) => {
      await page.goto(searchUrl('food'), { waitUntil: 'domcontentloaded' });
      await waitForSearchResultsSettled(page);
      await expect(
        page.getByTestId('search-refine-question').filter({ visible: true }),
      ).toBeVisible({ timeout: SEARCH_NAV_TIMEOUT_MS });
      const lastRank = page.getByTestId('result-rank').last();
      await lastRank.scrollIntoViewIfNeeded();
      await page.evaluate(() => {
        const list = document.getElementById('search-container');
        if (list && list.scrollHeight > list.clientHeight)
          list.scrollTop = list.scrollHeight;
        window.scrollTo(0, document.documentElement.scrollHeight);
      });
      const gap = await lastRank.evaluate((rank) => {
        const card = rank.closest('article, li') ?? rank.parentElement!;
        let box = card.getBoundingClientRect();
        let node: HTMLElement | null = card.parentElement;
        while (node && !/auto|scroll/.test(getComputedStyle(node).overflowY))
          node = node.parentElement;
        const frame = node
          ? node.getBoundingClientRect().bottom
          : window.innerHeight;
        const covering = document.elementFromPoint(
          box.left + 20,
          Math.min(box.bottom, frame) - 4,
        );
        return { bottom: box.bottom, frame, covered: !card.contains(covering) };
      });
      expect(gap.bottom, 'result bottom edge').toBeLessThanOrEqual(gap.frame);
      expect(gap.covered, 'something covers the result bottom').toBe(false);
    });
  });
}
