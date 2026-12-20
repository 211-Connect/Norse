import type { Locator, Page } from '@playwright/test';

import { baseURL } from '../playwright.config';
import {
  expect,
  getSearchMap,
  isV2SearchEnabled,
  LOCALE,
  test,
  waitForSearchResultsSettled,
  chooseView,
} from './helpers';
import { SEARCH_NAV_TIMEOUT_MS, UI_SHELL_TIMEOUT_MS } from './timeouts';

/**
 * Gaps Lucas named on 2026-12-18, each measured, not guessed:
 * (1) a pinned question is one row, (2) the "Add your location" bubble closes
 * on a second map click, (3) the Matches number holds when the control is used,
 * (6) the place line over the map is always in view.
 */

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
const PINNED_PROBE_MS = 1_000;
const RESTING_POLL_MS = 250;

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
  await page.evaluate(
    () =>
      new Promise<void>((done) =>
        requestAnimationFrame(() => requestAnimationFrame(() => done())),
      ),
  );
}

async function waitForRestingView(page: Page) {
  const map = getSearchMap(page);
  let last: string | null = null;
  await expect
    .poll(
      async () => {
        const now = await map.getAttribute('data-map-bounds');
        const resting = now !== null && now === last;
        last = now;
        return resting;
      },
      { intervals: [RESTING_POLL_MS], timeout: SEARCH_NAV_TIMEOUT_MS },
    )
    .toBe(true);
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

async function openBubble(page: Page): Promise<Locator> {
  const bubble = page.getByTestId('location-bubble');
  const spots = await findBareMapSpots(page);
  expect(spots.length, 'bare map spots').toBeGreaterThan(0);
  const box = (await getSearchMap(page).boundingBox())!;
  const centre = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  const [nearest] = [...spots].sort(
    (a, b) =>
      Math.hypot(a.x - centre.x, a.y - centre.y) -
      Math.hypot(b.x - centre.x, b.y - centre.y),
  );
  await page.mouse.click(nearest.x, nearest.y);
  await expect(bubble).toHaveCount(1);
  return bubble;
}

async function findBareMapSpots(page: Page) {
  let spots: { x: number; y: number }[] = [];
  await expect(async () => {
    spots = await scanBareMapSpots(page);
    expect(spots.length, 'bare map spots').toBeGreaterThan(0);
  }).toPass({ timeout: UI_SHELL_TIMEOUT_MS });
  return spots;
}

async function scanBareMapSpots(page: Page) {
  return getSearchMap(page).evaluate((map, gap) => {
    const box = map.getBoundingClientRect();
    const circles = [...map.querySelectorAll('[data-testid="map-point"]')].map(
      (point) => point.getBoundingClientRect(),
    );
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
}

async function findBarePageSpot(page: Page) {
  return getSearchMap(page).evaluate((map) => {
    const box = map.getBoundingClientRect();
    const interactive =
      'a, button, input, select, textarea, [role], li, article, [tabindex]';
    for (
      let y = box.top + 20;
      y < Math.min(box.bottom, window.innerHeight) - 20;
      y += 20
    ) {
      for (let x = box.left - 4; x > 4; x -= 8) {
        const hit = document.elementFromPoint(x, y);
        if (
          hit &&
          !map.contains(hit) &&
          !hit.closest(interactive) &&
          !hit.textContent?.trim()
        )
          return { x, y };
      }
    }
    return null;
  });
}

const QUESTION_CASES = [
  { query: 'food', kind: 'need question', id: /^area:/, red: true },
  { query: 'food and rent', kind: 'need question', id: /^area:/, red: true },
  {
    query: 'veteran housing',
    kind: 'urgency question',
    id: /^urgency_ask$/,
    red: false,
  },
  {
    query: 'emergency shelter tonight',
    kind: 'broadening question',
    id: /^broaden:/,
    red: false,
  },
  { query: 'help', kind: 'crisis question', id: /^start$/, red: false },
];

for (const viewport of VIEWPORTS) {
  test.describe(`gap 1: pinned question is one row at ${viewport.width}px`, () => {
    test.skip(!isV2SearchEnabled(), 'v2 search is off on this site');
    test.use({ viewport });

    for (const { query, kind, id, red } of QUESTION_CASES) {
      test(`2.20 / 11.5 ${kind} ("${query}") pinned takes one row`, async ({
        page,
      }) => {
        await page.goto(searchUrl(query), { waitUntil: 'domcontentloaded' });
        await waitForSearchResultsSettled(page);
        const question = page
          .getByTestId('search-refine-question')
          .filter({ visible: true });
        await expect(question).toBeVisible({ timeout: SEARCH_NAV_TIMEOUT_MS });
        await expect(question, `the page asked a ${kind}`).toHaveAttribute(
          'data-question',
          id,
        );
        const pinned = page.locator('[data-pinned]');
        await expect(async () => {
          await wheel(page, SCROLL_STEP_PX * 2);
          await expect(pinned).toBeVisible({ timeout: PINNED_PROBE_MS });
        }).toPass({ timeout: SEARCH_NAV_TIMEOUT_MS });
        await wheel(page, FAST_SCROLL_PX);
        await expect(pinned).toBeInViewport();
        await expect(
          pinned.locator('[data-question]'),
          `the pinned bar is the ${kind}`,
        ).toHaveAttribute('data-question', id);

        test.fail(
          red,
          'Fault: a pinned need question wraps its answers onto a second row (94px at 1280, 86px at 390; one row is about 52px)',
        );
        const rows = await pinned.evaluate((bar) => {
          const frame = bar.getBoundingClientRect();
          const buttons = [...bar.querySelectorAll('button')]
            .filter((button) => !button.closest('[inert]'))
            .map((button) => button.getBoundingClientRect())
            .filter((box) => box.height > 0);
          return {
            barHeight: frame.height,
            buttonCount: buttons.length,
            outside: buttons.filter((box) => {
              const centre = box.top + box.height / 2;
              return centre < frame.top || centre > frame.bottom;
            }).length,
            tallestButton: Math.max(...buttons.map((box) => box.height)),
            centres: buttons.map((box) => box.top + box.height / 2),
          };
        });
        expect(rows.buttonCount, 'the pinned bar has buttons').toBeGreaterThan(
          0,
        );
        expect(rows.outside, 'usable buttons that sit outside the bar').toBe(0);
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
    test.skip(!isV2SearchEnabled(), 'v2 search is off on this site');
    test.use({ viewport });

    test('4.11 a second click elsewhere on the map moves the bubble to the new spot', async ({
      page,
    }) => {
      await openMap(page, 'food');
      const bubble = page.getByTestId('location-bubble');
      const spots = await findBareMapSpots(page);
      expect(spots.length, 'bare map spots').toBeGreaterThan(1);
      const first = spots[0];
      const second = spots.find(
        (spot) => Math.hypot(spot.x - first.x, spot.y - first.y) > 150,
      )!;

      await page.mouse.click(first.x, first.y);
      await expect(bubble).toHaveCount(1);
      const before = (await bubble.boundingBox())!;
      await page.mouse.click(second.x, second.y);
      // Decision d2612-ae28: a second click moves the bubble, it does not close it.
      await expect(bubble, 'bubble after a second click').toHaveCount(1);
      await expect
        .poll(
          async () => {
            const after = await bubble.boundingBox();
            return after
              ? Math.hypot(after.x - before.x, after.y - before.y)
              : 0;
          },
          { message: 'distance the bubble moved after a second click' },
        )
        .toBeGreaterThan(50);
    });

    test('4.11 a click beside the map, on bare page space, closes the bubble', async ({
      page,
    }) => {
      test.skip(viewport.width < 768, 'No page beside the map on the Map tab');
      await openMap(page, 'food');
      const bubble = page.getByTestId('location-bubble');
      const spot = await findBarePageSpot(page);
      expect(spot, 'a bare page spot beside the map').not.toBeNull();
      const box = (await getSearchMap(page).boundingBox())!;
      await page.mouse.click(box.x + box.width * 0.5, box.y + box.height * 0.3);
      await expect(bubble).toHaveCount(1);
      await page.mouse.click(spot!.x, spot!.y);
      test.fail(
        true,
        'Fault: a click on bare page space beside the map leaves the bubble open (a click on a result link closes it)',
      );
      await expect(bubble, 'bubble after a click on bare page').toHaveCount(0);
    });

    test('4.11 panning the map closes the bubble', async ({ page }) => {
      await openMap(page, 'food');
      const bubble = await openBubble(page);
      const box = (await getSearchMap(page).boundingBox())!;
      const from = { x: box.x + box.width * 0.5, y: box.y + box.height * 0.6 };
      await page.mouse.move(from.x, from.y);
      await page.mouse.down();
      await page.mouse.move(from.x + 120, from.y + 40, { steps: 8 });
      await page.mouse.up();
      await expect(bubble, 'bubble after a pan').toHaveCount(0);
    });

    test('4.11 zooming the map closes the bubble', async ({ page }) => {
      await openMap(page, 'food');
      const bubble = await openBubble(page);
      const map = getSearchMap(page);
      const zoomBefore = Number(await map.getAttribute('data-zoom'));
      const box = (await map.boundingBox())!;
      await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.6);
      await page.mouse.wheel(0, -600);
      await expect
        .poll(async () => Number(await map.getAttribute('data-zoom')))
        .toBeGreaterThan(zoomBefore);
      await expect(bubble, 'bubble after a zoom').toHaveCount(0);
    });

    test('4.11 the bubble button sets the place to the clicked spot', async ({
      page,
    }) => {
      await openMap(page, 'food');
      const bubble = await openBubble(page);
      await waitForRestingView(page);
      const before = new URL(page.url()).searchParams.get('coords');
      await bubble.click();
      await expect(bubble).toHaveCount(0);
      await expect
        .poll(() => new URL(page.url()).searchParams.get('coords'), {
          timeout: SEARCH_NAV_TIMEOUT_MS,
        })
        .not.toBe(before);
      const [lng, lat] = new URL(page.url()).searchParams
        .get('coords')!
        .split(',')
        .map(Number);
      expect(Number.isFinite(lng) && Number.isFinite(lat)).toBe(true);
    });
  });
}

test.describe('gap 3: the Matches number holds when the control is used', () => {
  test.skip(!isV2SearchEnabled(), 'v2 search is off on this site');

  for (const viewport of VIEWPORTS) {
    test(`5.3c number is the same before, open, closed and after another option and back to All results at ${viewport.width}px`, async ({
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
      await chooseView(page, 'All results');
      const before = await readNumber();
      expect(before).toBeGreaterThan(0);

      await combobox.click();
      await expect(page.getByRole('option').first()).toBeVisible();
      expect(await readNumber(), 'number while open').toBe(before);
      const names = (await page.getByRole('option').allInnerTexts()).map(
        (text) => text.replace(/\s+/g, ' ').trim(),
      );
      expect(names.length, 'two or more options').toBeGreaterThan(1);
      await page.keyboard.press('Escape');
      await expect(page.getByRole('option')).toHaveCount(0);
      expect(await readNumber(), 'number after closing').toBe(before);

      const pick = async (name: string) => {
        await combobox.click();
        await page
          .getByRole('option')
          .filter({ hasText: name })
          .first()
          .click();
        await expect(page.getByRole('option')).toHaveCount(0);
        const label = name
          .replace(/\s*\(\d[\d,]*\)$/, '')
          .replace(/[:·]? ?[\d,]+$/, '')
          .trim();
        await expect(control, `the control shows "${label}"`).toContainText(
          label,
        );
      };
      const allResults = names.find((name) => /^All results/.test(name))!;
      const other = names.find((name) => !/^All results/.test(name))!;
      expect(allResults, 'an All results option').toBeTruthy();
      await pick(other);
      await pick(allResults);
      await expect
        .poll(readNumber, {
          message: 'number after returning to All results',
          timeout: SEARCH_NAV_TIMEOUT_MS,
        })
        .toBe(before);
    });
  }
});

async function expectBarInView(page: Page, step: string) {
  const bar = page.getByTestId('map-location-card').filter({ visible: true });
  await expect(bar, `${step}: place line exists`).toHaveCount(1, {
    timeout: SEARCH_NAV_TIMEOUT_MS,
  });
  await expect(bar, `${step}: place line text`).toContainText(
    /Results serving/,
  );
  await waitForRestingView(page);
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

async function expectBarHidden(page: Page, step: string) {
  await expect(
    page.getByTestId('map-location-card').filter({ visible: true }),
    `${step}: no place line on the List tab`,
  ).toHaveCount(0);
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
  test.describe(`gap 6: the place line is in view, hidden on the phone List tab, at ${viewport.width}px`, () => {
    test.skip(!isV2SearchEnabled(), 'v2 search is off on this site');
    test.use({
      viewport,
      isMobile: isPhone,
      hasTouch: isPhone,
    });

    test('11.8 load, scrolls, popup, new search, resize and Back keep the place line in view', async ({
      page,
    }) => {
      const check = async (step: string) => {
        if (isPhone) {
          await expectBarHidden(page, step);
          await showMapTab(page);
        }
        await expectBarInView(page, step);
        if (isPhone) {
          await page
            .getByTestId('results-view-toggle')
            .getByRole('button', { name: 'List' })
            .click();
          await expectBarHidden(page, step);
        }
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

      const input = page.getByTestId('search-inline-input').first();
      await input.click();
      await expect(input).toBeFocused();
      await page.keyboard.press('Escape');
      await check('after the search popup closes');

      await page.setViewportSize({
        width: viewport.width + 40,
        height: viewport.height - 100,
      });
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
      if (isPhone) await expectBarHidden(page, 'question open');
      else await expectBarInView(page, 'question open');
      await scrollPastQuestion(page);
      if (isPhone) {
        await expectBarHidden(page, 'question pinned as a slim bar');
        await showMapTab(page);
      }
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
    test.skip(!isV2SearchEnabled(), 'v2 search is off on this site');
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

    test("5c (today's rule) +N counts every option that is not on screen", async ({
      page,
    }) => {
      const question = await reachAnswerableQuestion(page, 'food');
      const showMore = question.getByRole('button', { name: /^Show more/ });
      await expect(showMore, 'needs hidden options').toBeVisible();
      await showMore.click();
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

    test("5c2 (today's rule) +N never counts an option that is already in the row", async ({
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
