import type { Locator } from '@playwright/test';

import {
  expandQuestion,
  expect,
  expectKnownProductFault,
  isV2SearchEnabled,
  openResults,
  test,
} from './helpers';
import { SEARCH_NAV_TIMEOUT_MS } from './timeouts';

/** After Continue on a scrolled question, the next question's top is in view. */

test.skip(!isV2SearchEnabled(), 'This site runs v1 search');

const nav = { timeout: SEARCH_NAV_TIMEOUT_MS };

const scrolledAmount = (target: Locator) =>
  target.evaluate((el) => {
    let scroller: HTMLElement | null = el.parentElement;
    while (
      scroller &&
      !/auto|scroll/.test(getComputedStyle(scroller).overflowY)
    )
      scroller = scroller.parentElement;
    return Math.max(scrollY, scroller?.scrollTop ?? 0);
  });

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
      await page.mouse.move(viewport.width / 4, viewport.height / 2);
      await page.mouse.wheel(0, 400);
      await expect
        .poll(() => scrolledAmount(question), {
          message: 'the page scrolled before Continue',
          ...nav,
        })
        .toBeGreaterThan(0);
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
          nav,
        )
        .toBe(true);
      expect(
        await question.evaluate((el) => el.getBoundingClientRect().top),
        'the next question top is in the first half of the screen',
      ).toBeLessThan(viewport.height / 2);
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

      expect(
        await question.evaluate((el) => {
          let scroller: HTMLElement | null = el.parentElement;
          while (
            scroller &&
            !/auto|scroll/.test(getComputedStyle(scroller).overflowY)
          )
            scroller = scroller.parentElement;
          return scroller?.scrollTop ?? 0;
        }),
        'the results column scrolled past the question',
      ).toBeGreaterThan(0);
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
      const clearOfFirstResult = () =>
        expect
          .poll(async () => {
            const card = await question.boundingBox();
            const first = await page
              .getByTestId('result-rank')
              .first()
              .boundingBox();
            return card && first && first.y - (card.y + card.height);
          })
          .toBeGreaterThanOrEqual(-1);
      await clearOfFirstResult();

      const pinned = page.locator('[data-pinned]');
      await expect(async () => {
        await page.mouse.move(viewport.width / 4, viewport.height - 100);
        await page.mouse.wheel(0, 900);
        await expect(pinned).toBeVisible({ timeout: 1_000 });
      }).toPass({ timeout: SEARCH_NAV_TIMEOUT_MS });
      await page.mouse.wheel(0, 100_000);
      await expect(pinned).toBeInViewport();
      await expect(
        pinned.locator('button[aria-pressed]').first(),
      ).toBeVisible();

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

      await expandQuestion(pinned);
      await expect(pinned).toBeInViewport();
      expect(
        await pinned.evaluate(
          (root) =>
            [root, ...root.querySelectorAll('*')].filter(
              (node) =>
                /auto|scroll/.test(getComputedStyle(node).overflowY) &&
                node.scrollHeight > node.clientHeight + 1,
            ).length,
        ),
        'the whole question shows, with no scroll inside',
      ).toBe(0);

      await expect(async () => {
        await page.mouse.move(viewport.width / 4, viewport.height - 100);
        await page.mouse.wheel(0, -200_000);
        await expect(pinned).toHaveCount(0, { timeout: 1_000 });
      }).toPass({ timeout: SEARCH_NAV_TIMEOUT_MS });
      await clearOfFirstResult();
    });

    test('a wheel over the pinned bar scrolls the list', async ({ page }) => {
      test.skip(viewport.width < 768, 'A phone scrolls by touch');
      await openResults(page, 'food');
      const pinned = page.locator('[data-pinned]');
      await expect(async () => {
        await page.mouse.move(viewport.width / 4, viewport.height - 100);
        await page.mouse.wheel(0, 100_000);
        await expect(pinned).toBeVisible({ timeout: 1_000 });
      }).toPass({ timeout: SEARCH_NAV_TIMEOUT_MS });
      const list = page.locator('#search-container');
      const scrolledDown = await list.evaluate((el) => el.scrollTop);
      expect(scrolledDown, 'the list is scrolled down').toBeGreaterThan(0);
      const bar = (await pinned.boundingBox())!;
      await page.mouse.move(bar.x + bar.width / 2, bar.y + bar.height / 2);
      await page.mouse.wheel(0, -2_000);
      await expectKnownProductFault(
        () =>
          expect
            .poll(() => list.evaluate((el) => el.scrollTop), {
              message: 'the list scrolled up under a wheel over the pinned bar',
              timeout: 2_000,
            })
            .toBeLessThan(scrolledDown),
        'a wheel over the pinned question bar does not scroll the list (the bar is position: fixed, so the wheel goes to the page, not the list)',
        /the list scrolled up under a wheel over the pinned bar/,
      );
    });

    test('5c the +N chip is a button as tall as the answers and opens the question', async ({
      page,
    }) => {
      await openResults(page, 'food');
      const question = page
        .getByTestId('search-refine-question')
        .filter({ visible: true });
      await expect(question).toBeVisible({ timeout: SEARCH_NAV_TIMEOUT_MS });
      const option = question
        .getByTestId('option-card')
        .locator('button[aria-pressed="false"]')
        .first();
      await expect(async () => {
        if (!(await option.isVisible()))
          await question.getByTestId('refine-toggle').click();
        await option.click({ timeout: 1_000 });
      }).toPass({ timeout: SEARCH_NAV_TIMEOUT_MS });
      const pinned = page.locator('[data-pinned]');
      await expect(async () => {
        await page.mouse.move(viewport.width / 4, viewport.height - 100);
        await page.mouse.wheel(0, 900);
        await expect(pinned).toBeVisible({ timeout: 1_000 });
      }).toPass({ timeout: SEARCH_NAV_TIMEOUT_MS });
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
      const answerBox = (await answer.locator('button').first().boundingBox())!;
      expect(chipBox.height, 'chip height').toBeCloseTo(answerBox.height, 0);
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
