import type { Locator, Page } from '@playwright/test';

import { baseURL } from '../playwright.config';
import { getCurrentTenant } from './fixtures/tenants';
import {
  expect,
  getSearchMap,
  LOCALE,
  test,
  waitForSearchResultsSettled,
} from './helpers';
import { SEARCH_NAV_TIMEOUT_MS, UI_SHELL_TIMEOUT_MS } from './timeouts';

/**
 * Gaps Lucas named on 2026-12-18, each measured, not guessed:
 * (1) a pinned question is one row, (2) the "Add your location" bubble closes
 * on a second map click, (3) the Matches number holds when the control is used,
 * (6) the place line over the map is always in view.
 */

const tenant = getCurrentTenant();
const SEATTLE = {
  location: 'Seattle, Washington, United States',
  coords: '-122.330286,47.603243',
  region: 'place:5363000',
  sllc: '1',
};
const VIEWPORTS = [
  { width: 1280, height: 800 },
  { width: 390, height: 844 },
];
const ROW_CENTRE_TOLERANCE_PX = 8;
const ONE_ROW_MAX_BUTTON_HEIGHTS = 2;
const BUBBLE_SPOT_GAP_PX = 60;
const SCROLL_STEP_PX = 400;
const FAST_SCROLL_PX = 3000;
const LIST_SCROLL_X_RATIO = 0.25;
const WHEEL_SETTLE_MS = 150;
const BAR_SETTLE_MS = 400;

function searchUrl(
  query: string,
  extra: Record<string, string> = SEATTLE,
): string {
  const base = baseURL.endsWith('/') ? baseURL : `${baseURL}/`;
  const url = new URL(`${LOCALE}/search`, base);
  url.searchParams.set('query', query);
  url.searchParams.set('query_type', 'text');
  for (const [key, value] of Object.entries(extra)) {
    url.searchParams.set(key, value);
  }
  return url.href;
}

async function wheel(page: Page, dy: number) {
  const size = page.viewportSize()!;
  await page.mouse.move(size.width * LIST_SCROLL_X_RATIO, size.height - 100);
  await page.mouse.wheel(0, dy);
  await page.waitForTimeout(WHEEL_SETTLE_MS);
}

async function showMapTab(page: Page) {
  if (page.viewportSize()!.width >= 768) return;
  const toggle = page.getByTestId('results-view-toggle');
  await expect(toggle).toBeVisible({ timeout: UI_SHELL_TIMEOUT_MS });
  const button = toggle.getByRole('button', { name: 'Map' });
  await expect(async () => {
    await button.click();
    await expect(button).toHaveAttribute('aria-pressed', 'true', {
      timeout: 3000,
    });
  }).toPass({ timeout: UI_SHELL_TIMEOUT_MS });
}

async function openMap(page: Page, query: string) {
  await page.goto(searchUrl(query), { waitUntil: 'domcontentloaded' });
  await showMapTab(page);
  await expect(getSearchMap(page)).toHaveAttribute('data-map-bounds', /,/, {
    timeout: SEARCH_NAV_TIMEOUT_MS,
  });
}

const QUESTION_CASES = [
  { query: 'food', kind: 'need question', red: true },
  { query: 'food and rent', kind: 'need question', red: true },
  { query: 'veteran housing', kind: 'urgency question', red: false },
  {
    query: 'emergency shelter tonight',
    kind: 'broadening question',
    red: false,
  },
  { query: 'help', kind: 'crisis question', red: false },
];

for (const viewport of VIEWPORTS) {
  test.describe(`gap 1: pinned question is one row at ${viewport.width}px`, () => {
    test.skip(!tenant.areaSearch, 'Needs a tenant with v2 search');
    test.use({ viewport });

    for (const { query, kind, red } of QUESTION_CASES) {
      test(`2.20 / 11.5 ${kind} ("${query}") pinned takes one row`, async ({
        page,
      }) => {
        await page.goto(searchUrl(query), { waitUntil: 'domcontentloaded' });
        await waitForSearchResultsSettled(page);
        const question = page
          .getByTestId('search-refine-question')
          .filter({ visible: true });
        await expect(question).toBeVisible({ timeout: SEARCH_NAV_TIMEOUT_MS });
        const pinned = page.locator('[data-pinned]');
        await expect(async () => {
          await wheel(page, SCROLL_STEP_PX * 2);
          await expect(pinned).toBeVisible({ timeout: 1_000 });
        }).toPass({ timeout: SEARCH_NAV_TIMEOUT_MS });
        await wheel(page, FAST_SCROLL_PX);
        await expect(pinned).toBeInViewport();

        test.fail(
          red,
          'Fault: a pinned need question wraps its answers onto a second row (94px at 1280, 86px at 390; one row is about 52px)',
        );
        const rows = await pinned.evaluate((bar) => {
          const frame = bar.getBoundingClientRect();
          const buttons = [...bar.querySelectorAll('button')]
            .map((button) => button.getBoundingClientRect())
            .filter((box) => {
              const centre = box.top + box.height / 2;
              return (
                box.height > 0 && centre > frame.top && centre < frame.bottom
              );
            });
          return {
            barHeight: frame.height,
            tallestButton: Math.max(...buttons.map((box) => box.height)),
            centres: buttons.map((box) => box.top + box.height / 2),
          };
        });
        const spread = Math.max(...rows.centres) - Math.min(...rows.centres);
        expect(spread, 'button centres sit on one line').toBeLessThanOrEqual(
          ROW_CENTRE_TOLERANCE_PX,
        );
        expect(
          rows.barHeight,
          'bar height against the tallest answer button',
        ).toBeLessThan(rows.tallestButton * ONE_ROW_MAX_BUTTON_HEIGHTS);
      });
    }
  });
}

for (const viewport of VIEWPORTS) {
  test.describe(`gap 2: the location bubble closes at ${viewport.width}px`, () => {
    test.skip(!tenant.areaSearch, 'Needs a tenant with v2 search');
    test.use({ viewport });

    test('4.11 a second click elsewhere on the map closes the bubble', async ({
      page,
    }) => {
      await openMap(page, 'food');
      const bubble = page.getByTestId('location-bubble');
      const spots = await getSearchMap(page).evaluate((map, gap) => {
        const box = map.getBoundingClientRect();
        const circles = [
          ...map.querySelectorAll('[data-testid="map-point"]'),
        ].map((point) => point.getBoundingClientRect());
        const free: { x: number; y: number }[] = [];
        for (let row = 0.8; row > 0.25; row -= 0.1) {
          for (let column = 0.2; column < 0.8; column += 0.1) {
            const x = box.x + box.width * column;
            const y = box.y + box.height * row;
            const isFree = circles.every(
              (circle) => Math.hypot(circle.x - x, circle.y - y) > gap,
            );
            if (isFree && document.elementFromPoint(x, y)?.tagName === 'CANVAS')
              free.push({ x, y });
          }
        }
        return free;
      }, BUBBLE_SPOT_GAP_PX);
      expect(spots.length, 'bare map spots').toBeGreaterThan(1);
      const first = spots[0];
      const second = spots.find(
        (spot) => Math.hypot(spot.x - first.x, spot.y - first.y) > 150,
      )!;

      await page.mouse.click(first.x, first.y);
      await expect(bubble).toHaveCount(1);
      await page.mouse.click(second.x, second.y);
      test.fail(
        true,
        'Fault: a second click on the map moves the bubble to the new spot instead of closing it',
      );
      await expect(bubble, 'bubble after a second click').toHaveCount(0);
    });

    test('4.11 a click on the page outside the map closes the bubble', async ({
      page,
    }) => {
      test.skip(viewport.width < 768, 'No page beside the map on the Map tab');
      await openMap(page, 'food');
      const bubble = page.getByTestId('location-bubble');
      const box = (await getSearchMap(page).boundingBox())!;
      await page.mouse.click(box.x + box.width * 0.5, box.y + box.height * 0.3);
      await expect(bubble).toHaveCount(1);
      await page.mouse.click(box.x - 60, box.y + 200);
      test.fail(
        true,
        'Fault: a click on bare page space beside the map leaves the bubble open (a click on a result link closes it)',
      );
      await expect(bubble, 'bubble after a click on bare page').toHaveCount(0);
    });
  });
}

test.describe('gap 3: the Matches number holds when the control is used', () => {
  test.skip(!tenant.areaSearch, 'Needs a tenant with v2 search');

  for (const viewport of VIEWPORTS) {
    test(`5.3c number is the same before, open, closed and after picking All results at ${viewport.width}px`, async ({
      page,
    }) => {
      await page.setViewportSize(viewport);
      await page.goto(
        searchUrl('food and rent', { ...SEATTLE, needs: 'N-FOD-01,N-HOU-02' }),
        { waitUntil: 'domcontentloaded' },
      );
      const control = page
        .getByTestId('matches-select')
        .filter({ visible: true });
      await expect(control).toBeVisible({ timeout: SEARCH_NAV_TIMEOUT_MS });
      const combobox = control.getByRole('combobox');
      const readNumber = async () =>
        Number(
          /[:·] ?([\d,]+)/
            .exec((await control.innerText()).replace(/\s+/g, ' '))![1]
            .replaceAll(',', ''),
        );
      const before = await readNumber();
      expect(before).toBeGreaterThan(0);

      await combobox.click();
      await expect(page.getByRole('option').first()).toBeVisible();
      expect(await readNumber(), 'number while open').toBe(before);
      await page.keyboard.press('Escape');
      await expect(page.getByRole('option')).toHaveCount(0);
      expect(await readNumber(), 'number after closing').toBe(before);

      await combobox.click();
      await page.getByRole('option', { name: /^All results/ }).click();
      await page.waitForTimeout(BAR_SETTLE_MS);
      expect(await readNumber(), 'number after picking All results').toBe(
        before,
      );
    });
  }
});

async function expectBarInView(page: Page, step: string) {
  const bar = page.getByTestId('map-location-card').filter({ visible: true });
  await expect(bar, `${step}: place line exists`).toHaveCount(1, {
    timeout: SEARCH_NAV_TIMEOUT_MS,
  });
  const state = await bar.evaluate((el) => {
    const box = el.getBoundingClientRect();
    const hit = document.elementFromPoint(
      box.x + box.width / 2,
      box.y + box.height / 2,
    );
    return {
      height: box.height,
      inViewport:
        box.top >= 0 &&
        box.bottom <= window.innerHeight &&
        box.left >= 0 &&
        box.right <= window.innerWidth,
      uncovered: !!hit && (el === hit || el.contains(hit)),
    };
  });
  expect(state.height, `${step}: height`).toBeGreaterThan(0);
  expect(state.inViewport, `${step}: in the viewport`).toBe(true);
  expect(state.uncovered, `${step}: not covered by another element`).toBe(true);
}

async function settle(page: Page) {
  if (page.viewportSize()!.width >= 768) {
    await waitForSearchResultsSettled(page);
    return;
  }
  await expect(page.getByTestId('results-view-toggle')).toBeVisible({
    timeout: UI_SHELL_TIMEOUT_MS,
  });
}

async function scrollPastQuestion(page: Page) {
  const pinned: Locator = page.locator('[data-pinned]');
  await expect(async () => {
    await wheel(page, SCROLL_STEP_PX * 2);
    await expect(pinned).toBeVisible({ timeout: 1_000 });
  }).toPass({ timeout: SEARCH_NAV_TIMEOUT_MS });
}

for (const viewport of VIEWPORTS) {
  const isPhone = viewport.width < 768;
  test.describe(`gap 6: the place line is always in view at ${viewport.width}px`, () => {
    test.skip(!tenant.areaSearch, 'Needs a tenant with v2 search');
    test.use({ viewport });

    test('11.8 load, scrolls, popup, new search, resize and Back keep the place line in view', async ({
      page,
    }) => {
      const check = async (step: string) => {
        if (isPhone) await showMapTab(page);
        await expectBarInView(page, step);
        if (isPhone) await page.getByRole('button', { name: 'List' }).click();
      };
      await page.goto(searchUrl('food'), { waitUntil: 'domcontentloaded' });
      await settle(page);
      await check('page load');

      for (let step = 0; step < 4; step++) await wheel(page, SCROLL_STEP_PX);
      await check('after slow scroll down');
      await wheel(page, FAST_SCROLL_PX);
      await check('after fast scroll down');
      await wheel(page, -FAST_SCROLL_PX * 2);
      await check('after scrolling back up');

      await page.getByTestId('search-inline-input').first().click();
      await page.waitForTimeout(BAR_SETTLE_MS);
      await page.keyboard.press('Escape');
      await page.waitForTimeout(BAR_SETTLE_MS);
      await check('after the search popup closes');

      await page.setViewportSize({
        width: viewport.width + 40,
        height: viewport.height - 100,
      });
      await page.waitForTimeout(BAR_SETTLE_MS);
      await check('after a resize');
      await page.setViewportSize(viewport);

      await page.goto(searchUrl('housing'), { waitUntil: 'domcontentloaded' });
      await settle(page);
      await check('after a new search');
      await page.goBack({ waitUntil: 'domcontentloaded' });
      await settle(page);
      await check('after Back');
    });

    test('11.8 a pinned question and an open question keep the place line in view', async ({
      page,
    }) => {
      await page.goto(searchUrl('food'), { waitUntil: 'domcontentloaded' });
      await settle(page);
      if (!isPhone) await expectBarInView(page, 'question open');
      await scrollPastQuestion(page);
      if (isPhone) await showMapTab(page);
      await expectBarInView(page, 'question pinned as a slim bar');
    });
  });
}

async function reachAnswerableQuestion(page: Page, query: string) {
  await page.goto(searchUrl(query), { waitUntil: 'domcontentloaded' });
  await settle(page);
  const question = page
    .getByTestId('search-refine-question')
    .filter({ visible: true });
  await expect(question).toBeVisible({ timeout: SEARCH_NAV_TIMEOUT_MS });
  if ((await question.getAttribute('data-question')) === 'urgency_ask') {
    await question.getByRole('button', { name: 'Today' }).click();
    await expect(question).not.toHaveAttribute('data-question', 'urgency_ask', {
      timeout: SEARCH_NAV_TIMEOUT_MS,
    });
  }
  return question;
}

async function pickFirstAnswer(question: Locator) {
  const option = question
    .getByTestId('option-card')
    .locator('button[aria-pressed="false"]')
    .first();
  const isCollapsed = await option.evaluate((el) => !!el.closest('[inert]'));
  if (isCollapsed) await question.getByTestId('refine-toggle').click();
  await option.click();
}

for (const viewport of VIEWPORTS) {
  test.describe(`gap 5: the question card and its pinned chip at ${viewport.width}px`, () => {
    test.skip(!tenant.areaSearch, 'Needs a tenant with v2 search');
    test.use({ viewport });

    test('5a Show more stays after an answer is ticked', async ({ page }) => {
      const question = await reachAnswerableQuestion(page, 'food');
      const showMore = question.getByRole('button', { name: /^Show more/ });
      await expect(
        showMore,
        'needs a question with hidden options',
      ).toBeVisible();
      await pickFirstAnswer(question);
      test.fail(
        true,
        'Fault: after one answer is ticked the Show more button is gone, so the hidden options cannot be reached',
      );
      await expect(showMore).toBeVisible();
    });

    test('5b the pinned +N chip looks like the answer buttons', async ({
      page,
    }) => {
      const question = await reachAnswerableQuestion(page, 'veteran housing');
      await pickFirstAnswer(question);
      await scrollPastQuestion(page);
      const pinned = page.locator('[data-pinned]');
      const chip = pinned.getByTestId('refine-more-count');
      await expect(chip, 'needs a pinned bar with a +N chip').toBeVisible();
      const read = (el: Element) => {
        const style = getComputedStyle(el);
        return {
          ...Object.fromEntries(
            [
              'fontSize',
              'fontWeight',
              'borderRadius',
              'paddingLeft',
              'paddingRight',
              'borderTopWidth',
            ].map((key) => [key, style[key as keyof CSSStyleDeclaration]]),
          ),
          height: el.getBoundingClientRect().height,
        };
      };
      const chipStyle = await chip.evaluate(read);
      const sibling = pinned.locator('button[aria-pressed]').first();
      const siblingStyle = await sibling.evaluate(read);
      test.fail(
        true,
        'Fault: the +N chip is plain bold text (no radius, no padding, 20px high); the answer buttons are 32px high with a 6px radius',
      );
      expect(chipStyle).toEqual(siblingStyle);
    });

    test('5c +N counts every option that is not on screen', async ({
      page,
    }) => {
      const question = await reachAnswerableQuestion(page, 'food');
      const showMore = question.getByRole('button', { name: /^Show more/ });
      if (await showMore.count()) await showMore.click();
      const total = await question
        .getByTestId('option-card')
        .locator('button[aria-pressed]')
        .count();
      await pickFirstAnswer(question);
      await scrollPastQuestion(page);
      const pinned = page.locator('[data-pinned]');
      const shown = await pinned.locator('button[aria-pressed]').count();
      const chip = pinned.getByTestId('refine-more-count');
      const number = (await chip.count())
        ? Number((await chip.innerText()).replace(/\D/g, ''))
        : 0;
      test.fail(
        true,
        'Fault: the +N chip does not equal total options minus options shown (+3 next to all 6 shown at 1280, +5 at 390); it must be one true number',
      );
      expect(number, `+N against ${total} options and ${shown} shown`).toBe(
        total - shown,
      );
    });

    test('5c2 +N never counts an option that is already in the row', async ({
      page,
    }) => {
      const question = await reachAnswerableQuestion(page, 'veteran housing');
      const total = await question
        .getByTestId('option-card')
        .locator('button[aria-pressed]')
        .count();
      await pickFirstAnswer(question);
      await scrollPastQuestion(page);
      const pinned = page.locator('[data-pinned]');
      const shown = await pinned.locator('button[aria-pressed]').count();
      const chip = pinned.getByTestId('refine-more-count');
      const number = (await chip.count())
        ? Number((await chip.innerText()).replace(/\D/g, ''))
        : 0;
      test.fail(
        true,
        'Fault: the +N chip says +4 although the pinned row already shows every answer (5 buttons, 3 in the card)',
      );
      expect(number, `+N against ${total} options and ${shown} shown`).toBe(
        total - shown,
      );
    });
  });
}
