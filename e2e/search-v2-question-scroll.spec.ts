import type { Locator, Page } from '@playwright/test';

import { baseURL } from '../playwright.config';
import { getCurrentTenant } from './fixtures/tenants';
import { expect, LOCALE, test, waitForSearchResultsSettled } from './helpers';
import { SEARCH_NAV_TIMEOUT_MS } from './timeouts';

/** After Continue on a scrolled question, the next question's top is in view. */

const tenant = getCurrentTenant();

function searchUrl(query: string): string {
  const base = baseURL.endsWith('/') ? baseURL : `${baseURL}/`;
  const url = new URL(`${LOCALE}/search`, base);
  url.searchParams.set('query', query);
  url.searchParams.set('query_type', 'text');
  url.searchParams.set('location', 'Seattle');
  url.searchParams.set('coords', '-122.3321,47.6062');
  return url.href;
}

for (const viewport of [
  { width: 390, height: 844 },
  { width: 1280, height: 800 },
]) {
  test.describe(`question scroll at ${viewport.width}px`, () => {
    test.skip(!tenant.areaSearch, 'Needs a tenant with v2 search');
    test.use({ viewport });

    test('Continue on a scrolled question scrolls to the next question top', async ({
      page,
    }) => {
      await page.goto(searchUrl('homeless'));
      const question = page.getByTestId('search-refine-question');
      await expect(question).toBeVisible({ timeout: SEARCH_NAV_TIMEOUT_MS });
      const multiOption = question.locator('button[aria-pressed]');
      for (let step = 0; step < 4; step++) {
        if ((await multiOption.count()) > 0) break;
        const current = await question.getAttribute('data-question');
        const single = question
          .getByTestId('option-card')
          .locator('button')
          .first();
        if (!(await single.isVisible())) {
          await question.getByTestId('refine-toggle').click();
        }
        await expect(async () => {
          await single.click({ timeout: 2000 });
          await expect(question).not.toHaveAttribute(
            'data-question',
            current!,
            { timeout: 5000 },
          );
        }).toPass({ timeout: SEARCH_NAV_TIMEOUT_MS });
      }
      await expect(multiOption.first()).toBeAttached({
        timeout: SEARCH_NAV_TIMEOUT_MS,
      });
      const firstId = await question.getAttribute('data-question');
      const toggle = question.getByTestId('refine-toggle');
      const option = question
        .getByTestId('option-card')
        .locator('button[aria-pressed="false"]')
        .first();
      await expect(async () => {
        if (!(await option.isVisible())) await toggle.click();
        await expect(option).toBeVisible({ timeout: 2000 });
      }).toPass();
      await option.click();
      await page.evaluate(() => window.scrollTo(0, 400));
      await page.waitForTimeout(300);
      const proceed = page.getByTestId('refine-continue');
      if (!(await proceed.isVisible())) await toggle.click();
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
  test.skip(!tenant.areaSearch, 'Needs a tenant with v2 search');
  test.use({ viewport: { width: 390, height: 844 } });

  test('one question, and the first result starts in the first screen', async ({
    page,
  }) => {
    await page.goto(searchUrl('food and rent'), { waitUntil: 'networkidle' });
    await expect(
      page.getByTestId('search-refine-question').filter({ visible: true }),
    ).toHaveCount(1, { timeout: SEARCH_NAV_TIMEOUT_MS });
    await expect(page.getByTestId('result-rank').first()).toBeInViewport();
  });
});

{
  test.describe('question place at 1280px', () => {
    test.skip(!tenant.areaSearch, 'Needs a tenant with v2 search');
    test.use({ viewport: { width: 1280, height: 800 } });

    test('one question in the results column; scrolling past it moves nothing', async ({
      page,
    }) => {
      await page.goto(searchUrl('food and rent'), {
        waitUntil: 'networkidle',
      });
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

const PIN_VIEWPORTS = [
  { width: 1280, height: 800 },
  { width: 390, height: 844 },
];
const SCROLL_STEP_PX = 800;
const PINNED_PROBE_MS = 1_000;
const LIST_SCROLL_X_RATIO = 0.25;
const ROW_CENTRE_TOLERANCE_PX = 8;
const ONE_ROW_MAX_BUTTON_HEIGHTS = 2;
const ANSWER_BUTTON_HEIGHT_PX = 32;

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
    test.skip(!tenant.areaSearch, 'Needs a tenant with v2 search');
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
      expect(chipBox.height, 'chip height').toBeCloseTo(
        ANSWER_BUTTON_HEIGHT_PX,
        0,
      );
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
