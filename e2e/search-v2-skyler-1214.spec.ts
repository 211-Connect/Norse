import type { Page } from '@playwright/test';

import { baseURL } from '../playwright.config';
import {
  expect,
  expectV2SearchShown,
  isV2SearchEnabled,
  LOCALE,
  sitePath,
  siteUrl,
  test,
} from './helpers';
import { SEARCH_NAV_TIMEOUT_MS } from './timeouts';

const PHONE = { width: 390, height: 844 };
const DESKTOP = { width: 1280, height: 900 };
const RESULTS = {
  query: 'food and rent',
  coords: '-122.33,47.60',
  distance: '10',
};

async function open(page: Page, path: string, params: Record<string, string>) {
  const base = baseURL.endsWith('/') ? baseURL : `${baseURL}/`;
  const url = new URL(`${LOCALE}/${path}`, base);
  for (const [key, value] of Object.entries(params)) {
    url.searchParams.set(key, value);
  }
  await page.goto(url.href, { waitUntil: 'networkidle' });
}

test.skip(!isV2SearchEnabled(), 'v2 search is off on this site');

for (const viewport of [DESKTOP, PHONE]) {
  test.describe(`v2 sign-off fixes at ${viewport.width}px`, () => {
    test.use({ viewport });
    test.setTimeout(120_000);

    test('a card follows the tenant card layout and states the distance once', async ({
      page,
    }) => {
      await open(page, 'search', RESULTS);
      await expectV2SearchShown(page);
      const card = page
        .locator('[data-component-id="address"]')
        .filter({ visible: true, hasText: /\d\s*mi\b/ })
        .first()
        .locator('xpath=ancestor::*[@id][1]');
      const ids = await card
        .locator('[data-component-id]')
        .evaluateAll((items) =>
          items.map((item) => item.getAttribute('data-component-id')),
        );
      const fields = ['resourceName', 'address', 'phone', 'website'];
      expect(ids.filter((id) => fields.includes(id ?? ''))).toEqual(fields);
      await expect(card.locator('[data-component-id="address"]')).toContainText(
        /mi/,
      );
      await expect(
        card.locator('[data-component-id="actionButtons"]'),
      ).not.toContainText(/\d\s*mi\b/);
    });

    test('card buttons stack on a narrow card and keep their labels', async ({
      page,
    }) => {
      await open(page, 'search', RESULTS);
      await expectV2SearchShown(page);
      const buttons = page
        .locator('[data-component-id="actionButtons"] .grid > *')
        .filter({ visible: true });
      await expect(buttons.first()).toBeVisible();
      const cells = await page
        .locator('[data-component-id="actionButtons"] .grid')
        .filter({ visible: true })
        .first()
        .evaluate((grid) =>
          [...grid.children].map((cell) => ({
            top: Math.round(cell.getBoundingClientRect().top),
            cut: [cell, ...cell.querySelectorAll('span')].some(
              (el) => el.clientWidth > 0 && el.scrollWidth > el.clientWidth + 1,
            ),
          })),
        );
      expect(cells.length).toBeGreaterThan(2);
      expect(new Set(cells.map((cell) => cell.top)).size).toBe(
        viewport.width === PHONE.width ? 2 : 1,
      );
      expect(cells.filter((cell) => cell.cut)).toEqual([]);
    });

    test('a virtual card says Virtual once, in blue, and has no Virtual button', async ({
      page,
    }) => {
      await open(page, 'search', { ...RESULTS, query: 'online counseling' });
      await expectV2SearchShown(page);
      const cards = page
        .locator('[data-component-id="actionButtons"]')
        .filter({ visible: true })
        .locator('xpath=..');
      await expect(cards.first()).toBeVisible();
      const virtual = await cards.evaluateAll((items) =>
        items.map((card) => {
          const words = [...card.querySelectorAll('*')].filter(
            (el) => !el.children.length && el.textContent?.trim() === 'Virtual',
          );
          const probe = document.body.appendChild(
            document.createElement('span'),
          );
          probe.className = 'text-primary';
          const brand = getComputedStyle(probe).color;
          probe.remove();
          return {
            count: words.length,
            buttons: card.querySelectorAll('[data-testid="virtual-service"]')
              .length,
            colour: words[0] ? getComputedStyle(words[0]).color : null,
            brand,
          };
        }),
      );
      const shown = virtual.filter((card) => card.count > 0);
      expect(shown.length, 'a virtual card on the page').toBeGreaterThan(0);
      for (const card of shown) {
        expect(card.count).toBe(1);
        expect(card.buttons).toBe(0);
        expect(card.colour, 'Virtual is in the brand blue').toBe(card.brand);
      }
    });

    // 12-18 rule (#1457, #1473): /find asks only for the place; the need
    // question sits on top of the results.
    const question = (page: Page) =>
      page.getByTestId('search-refine-question').filter({ visible: true });

    test('the first question on top of the results has no Back button', async ({
      page,
    }) => {
      await open(page, 'search', RESULTS);
      await expectV2SearchShown(page);
      await expect(question(page)).toBeVisible({
        timeout: SEARCH_NAV_TIMEOUT_MS,
      });
      await expect(page.getByTestId('question-back')).toHaveCount(0);
    });

    test('find with a place goes to the results, which ask the question with no Skip', async ({
      page,
    }) => {
      await open(page, 'find', {
        query: 'food and rent',
        asked: 'location',
        coords: RESULTS.coords,
        distance: RESULTS.distance,
      });
      await page.waitForURL(/\/search/, { timeout: SEARCH_NAV_TIMEOUT_MS });
      expect(page.url()).not.toMatch(/unanswered=|not_needed=/);
      await expect(question(page)).toBeVisible({
        timeout: SEARCH_NAV_TIMEOUT_MS,
      });
      await expect(page.getByTestId('landing-guide')).toHaveCount(0);
      await expect(page.getByTestId('guide-see-results')).toHaveCount(0);
    });

    test('a question on top of the results has no Skip to results button', async ({
      page,
    }) => {
      await open(page, 'search', RESULTS);
      await expectV2SearchShown(page);
      await expect(question(page)).toBeVisible({
        timeout: SEARCH_NAV_TIMEOUT_MS,
      });
      await expect(page.getByTestId('guide-see-results')).toHaveCount(0);
      await expect(page.getByRole('button', { name: /^skip/i })).toHaveCount(0);
    });

    test('a question beside the results starts without the Other box', async ({
      page,
    }) => {
      await open(page, 'search', RESULTS);
      await expectV2SearchShown(page);
      const box = question(page).first();
      await expect(box, 'the need question on top of the results').toBeVisible({
        timeout: SEARCH_NAV_TIMEOUT_MS,
      });
      const toggle = box.getByTestId('refine-toggle');
      await expect(async () => {
        if ((await toggle.getAttribute('aria-expanded')) === 'false') {
          await toggle.click();
        }
        await expect(box.getByTestId('show-more-options')).toBeVisible({
          timeout: 1000,
        });
      }).toPass();
      await expect(box.getByRole('textbox')).toHaveCount(0);
      await box.getByTestId('show-more-options').click();
      await expect(box.getByRole('textbox')).toHaveCount(1);
    });

    test('the focused search box never covers the question', async ({
      page,
    }) => {
      await open(page, 'search', RESULTS);
      await expectV2SearchShown(page);
      const question = page
        .locator('[data-question]')
        .filter({ visible: true })
        .first();
      const input = page.getByTestId('search-inline-input');
      await input.click();
      await expect(input).toBeFocused();
      const form = await page
        .getByTestId('search-inline-input')
        .locator('xpath=ancestor::form[1]')
        .evaluate((el) => {
          const boxes = [...el.querySelectorAll('*')]
            .map((child) => child.getBoundingClientRect())
            .filter((box) => box.width > 0 && box.height > 0);
          return {
            left: Math.min(...boxes.map((box) => box.left)),
            right: Math.max(...boxes.map((box) => box.right)),
            bottom: Math.max(...boxes.map((box) => box.bottom)),
          };
        });
      const box = (await question.boundingBox())!;
      const besideForm = box.x >= form.right || box.x + box.width <= form.left;
      expect(besideForm || box.y >= form.bottom).toBe(true);

      const toggle = page
        .getByTestId('show-more-options')
        .filter({ visible: true });
      // Lucas d2612-1812: the suggestion list of the focused box may cover
      // Show more. Close it first. Text that matches no suggestion closes it.
      await input.fill('zzqxv');
      await expect(page.getByTestId('search-need-suggestions')).toHaveCount(0);
      await expect(toggle).toBeVisible();
      await toggle.click();
      await expect(toggle).toHaveCount(0);
    });

    test('the search box contracts from its open height, never from zero', async ({
      page,
    }) => {
      await open(page, 'search', RESULTS);
      await expectV2SearchShown(page);
      const input = page.getByTestId('search-inline-input');
      await input.click();
      await input.fill(
        'food and rent and housing and more words to wrap the box',
      );
      await page.waitForTimeout(500);
      const heights = await input.evaluate(async (el) => {
        const form = el.closest('form')!;
        const open = form.getBoundingClientRect().height;
        const seen: number[] = [];
        const sample = () => seen.push(form.getBoundingClientRect().height);
        (document.activeElement as HTMLElement).blur();
        for (let frame = 0; frame < 30; frame++) {
          sample();
          await new Promise((resolve) => requestAnimationFrame(resolve));
        }
        return { open, seen };
      });
      expect(Math.min(...heights.seen)).toBeGreaterThan(heights.open / 4);
      expect(heights.seen[0]).toBeGreaterThan(heights.open * 0.9);
    });
  });
}

test.describe('v2 question motion at 1280px', () => {
  test.use({ viewport: DESKTOP });
  test.setTimeout(120_000);

  test('the question never shows in two places while the page loads', async ({
    page,
  }) => {
    await page.addInitScript(() => {
      const frames: number[] = [];
      (
        window as unknown as { __visibleQuestions: number[] }
      ).__visibleQuestions = frames;
      const sample = () => {
        const visible = [
          ...document.querySelectorAll('[data-question]'),
        ].filter((el) => el.getBoundingClientRect().height > 0);
        frames.push(visible.length);
        requestAnimationFrame(sample);
      };
      requestAnimationFrame(sample);
    });
    await open(page, 'search', RESULTS);
    await expectV2SearchShown(page);
    await page.waitForTimeout(1500);
    const frames = await page.evaluate(
      () =>
        (window as unknown as { __visibleQuestions: number[] })
          .__visibleQuestions,
    );
    expect(Math.max(...frames)).toBeLessThanOrEqual(1);
  });

  test('the sticky question header slides under the results bar', async ({
    page,
  }) => {
    await open(page, 'search', RESULTS);
    await expectV2SearchShown(page);
    const covered = await page.evaluate(async () => {
      let node: HTMLElement | null = document.querySelector(
        '[data-component-id="resourceName"]',
      );
      while (
        node &&
        !(
          node.scrollHeight > node.clientHeight + 5 &&
          /auto|scroll/.test(getComputedStyle(node).overflowY)
        )
      )
        node = node.parentElement;
      const bar = document.querySelector('[data-testid="results-bar"]');
      if (!node || !bar) return ['missing'];
      const bad: number[] = [];
      for (let top = 0; top <= 500; top += 10) {
        node.scrollTop = top;
        await new Promise((resolve) => setTimeout(resolve, 40));
        const box = bar.getBoundingClientRect();
        const hit = document.elementFromPoint(
          box.x + box.width / 2,
          box.y + box.height / 2,
        );
        if (!hit || !bar.contains(hit)) bad.push(top);
      }
      return bad;
    });
    expect(covered).toEqual([]);
  });
});

test.describe('v2 question bar motion at 1280', () => {
  test.use({ viewport: { width: 1280, height: 800 } });
  test.setTimeout(120_000);

  async function sample(page: Page) {
    return page.evaluate(async () => {
      const card = () =>
        [
          ...document.querySelectorAll('[data-component-id="resourceName"]'),
        ].find((el) => el.getClientRects().length);
      let scroller: HTMLElement | null = card() as HTMLElement | null;
      while (
        scroller &&
        !(
          scroller.scrollHeight > scroller.clientHeight + 5 &&
          /auto|scroll/.test(getComputedStyle(scroller).overflowY)
        )
      )
        scroller = scroller.parentElement;
      const root = scroller ?? document.documentElement;
      const rail = () =>
        [
          ...document.querySelectorAll(
            'section[aria-label="Refine your search"]',
          ),
        ].find(
          (el) =>
            el.getClientRects().length && el.getBoundingClientRect().left < 300,
        );
      const frames: {
        scroll: number;
        cardTop: number;
        railHeight: number;
        headerOffset: number;
      }[] = [];
      let running = true;
      const tick = () => {
        const c = card();
        const r = rail();
        const header = r?.querySelector('[data-sticky-top]');
        if (c && r && header) {
          frames.push({
            scroll: root.scrollTop,
            cardTop: c.getBoundingClientRect().top,
            railHeight: r.getBoundingClientRect().height,
            headerOffset:
              header.getBoundingClientRect().top -
              r.getBoundingClientRect().top,
          });
        }
        if (running) requestAnimationFrame(tick);
      };
      tick();
      const wait = (ms: number) =>
        new Promise((resolve) => setTimeout(resolve, ms));
      root.scrollTop = 500;
      await wait(1200);
      root.scrollTop = 0;
      await wait(1200);
      running = false;
      return frames;
    });
  }

  test('collapse and expand never move the results against the change', async ({
    page,
  }) => {
    await open(page, 'search', RESULTS);
    await expectV2SearchShown(page);
    await page.waitForTimeout(1500);
    const frames = await sample(page);
    expect(frames.length, 'the question rail was sampled').toBeGreaterThan(0);
    const shifts = frames
      .slice(1)
      .map(
        (frame, i) =>
          frame.cardTop + frame.scroll - (frames[i].cardTop + frames[i].scroll),
      );
    expect(shifts.filter((shift) => Math.abs(shift) > 1)).toEqual([]);
  });
});

test.describe('v2 sign-off fixes on the phone map', () => {
  test.use({ viewport: PHONE });
  test.setTimeout(120_000);

  test('the map view has a menu button', async ({ page }) => {
    await open(page, 'search', RESULTS);
    await expectV2SearchShown(page);
    await page.getByText('Map', { exact: true }).first().click();
    await page.getByTestId('map-menu-button').click();
    const menu = page.getByRole('navigation', { name: 'Mobile primary' });
    await expect(menu).toBeVisible();
    const home = new URL(siteUrl('/')).pathname;
    await menu
      .locator(`a[href="${home}"], a[href="${home.replace(/\/$/, '')}"]`)
      .click();
    await page.waitForURL((url) => sitePath(url.href) === '/');
    await expect(menu).toHaveCount(0);
  });
});
