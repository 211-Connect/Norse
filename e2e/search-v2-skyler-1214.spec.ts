import type { Page } from '@playwright/test';

import { baseURL } from '../playwright.config';
import { expect, LOCALE, test } from './helpers';
import { SEARCH_NAV_TIMEOUT_MS } from './timeouts';

/** Skips for tenants without v2. */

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

const skipUnlessV2 = async (page: Page) =>
  test.skip(
    !(await page.getByTestId('search-inline-input').isVisible()),
    'tenant has no v2 search',
  );

for (const viewport of [DESKTOP, PHONE]) {
  test.describe(`v2 sign-off fixes at ${viewport.width}px`, () => {
    test.use({ viewport });
    test.setTimeout(120_000);

    test('a card follows the tenant card layout and states the distance once', async ({
      page,
    }) => {
      await open(page, 'search', RESULTS);
      await skipUnlessV2(page);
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
      await skipUnlessV2(page);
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

    test('a virtual card says Virtual once', async ({ page }) => {
      await open(page, 'search', { ...RESULTS, query: 'online counseling' });
      await skipUnlessV2(page);
      const cards = page
        .locator('[data-component-id="actionButtons"]')
        .filter({ visible: true })
        .locator('xpath=..');
      await expect(cards.first()).toBeVisible();
      const counts = await cards.evaluateAll((items) =>
        items.map(
          (card) =>
            [...card.querySelectorAll('*')].filter(
              (el) =>
                !el.children.length && el.textContent?.trim() === 'Virtual',
            ).length,
        ),
      );
      expect(Math.max(...counts)).toBe(1);
    });

    test('find: payoff line, back on the first question, Skip to results keeps the question', async ({
      page,
    }) => {
      await open(page, 'find', { query: 'food and rent' });
      const back = page.getByTestId('question-back');
      test.skip(!(await back.isVisible()), 'tenant has no v2 search');
      await expect(page.getByTestId('find-payoff')).toBeVisible();
      await expect(back).toBeEnabled();
      await back.click();
      await expect(page.getByTestId('landing-input')).toBeFocused();

      await open(page, 'find', { query: 'food and rent', asked: 'location' });
      const results = page.getByTestId('guide-see-results');
      await expect(results).toHaveText('Skip to results');
      const heading = page.locator('#guide-question');
      await expect(heading).toBeVisible({ timeout: SEARCH_NAV_TIMEOUT_MS });
      const asked = await heading.innerText();
      await results.click();
      await page.waitForURL(/\/search/, { timeout: SEARCH_NAV_TIMEOUT_MS });
      await expect(
        page
          .getByRole('heading', { name: asked })
          .filter({ visible: true })
          .first(),
      ).toBeVisible({ timeout: SEARCH_NAV_TIMEOUT_MS });
    });

    test('find: Skip to results sends no skip and the results page asks the question', async ({
      page,
    }) => {
      await open(page, 'find', { query: 'food and rent', asked: 'location' });
      const results = page.getByTestId('guide-see-results');
      await expect(results).toBeVisible({ timeout: SEARCH_NAV_TIMEOUT_MS });
      await expect(results).toHaveText('Skip to results');
      const heading = page.locator('#guide-question');
      await expect(heading).toBeVisible({ timeout: SEARCH_NAV_TIMEOUT_MS });
      const asked = await heading.innerText();
      await results.click();
      await page.waitForURL(/\/search/, { timeout: SEARCH_NAV_TIMEOUT_MS });
      expect(page.url()).not.toMatch(/unanswered=|not_needed=/);
      await expect(
        page
          .getByRole('heading', { name: asked })
          .filter({ visible: true })
          .first(),
      ).toBeVisible({ timeout: SEARCH_NAV_TIMEOUT_MS });
    });

    test('results-page guide: Skip to results sends unanswered and the question never returns', async ({
      page,
    }) => {
      test.skip(viewport.width > 600, 'the refine guide is the phone sheet');
      await open(page, 'search', { ...RESULTS, refine: '1' });
      await skipUnlessV2(page);
      const skip = page.getByTestId('guide-see-results');
      await expect(skip).toBeVisible({ timeout: SEARCH_NAV_TIMEOUT_MS });
      const heading = page.locator('#guide-question');
      await expect(heading).toBeVisible();
      const asked = await heading.innerText();
      await skip.click();
      await expect(page).toHaveURL(/unanswered=/, {
        timeout: SEARCH_NAV_TIMEOUT_MS,
      });
      await page.reload({ waitUntil: 'networkidle' });
      await expect(
        page.getByRole('heading', { name: asked }).filter({ visible: true }),
      ).toHaveCount(0);
    });

    test('a question beside the results starts without the Other box', async ({
      page,
    }) => {
      await open(page, 'search', {
        ...RESULTS,
        unanswered: 'N-FOD-01,N-FOD-02,N-FOD-03,N-FOD-04,N-FOD-05,N-FOD-06',
      });
      await skipUnlessV2(page);
      const box = page
        .locator('[data-question^="broaden:"]')
        .filter({ visible: true })
        .first();
      test.skip(!(await box.isVisible()), 'no broadening question');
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
      await skipUnlessV2(page);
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
      await toggle.click();
      await expect(toggle).toHaveCount(0);
    });

    test('the search box contracts from its open height, never from zero', async ({
      page,
    }) => {
      await open(page, 'search', RESULTS);
      await skipUnlessV2(page);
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
    await skipUnlessV2(page);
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
    await skipUnlessV2(page);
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

  test('a question that arrives in the left column animates in', async ({
    page,
  }) => {
    await open(page, 'search', RESULTS);
    await skipUnlessV2(page);
    await page.evaluate(() => {
      const names: Record<string, string[]> = {};
      (window as unknown as { __railIn: typeof names }).__railIn = names;
      new MutationObserver(() => {
        for (const el of document.querySelectorAll('[data-question]')) {
          const id = el.getAttribute('data-question')!;
          if (el.getBoundingClientRect().x > 340) continue;
          names[id] ??= [];
          for (const animation of el.getAnimations())
            names[id].push((animation as CSSAnimation).animationName);
        }
      }).observe(document.body, { childList: true, subtree: true });
    });
    const first = page
      .locator('[data-question]')
      .filter({ visible: true })
      .first();
    await first.getByText('Money for Food').click();
    await page.getByTestId('refine-continue').first().click();
    await page.waitForTimeout(3000);
    const seen = await page.evaluate(
      () =>
        (window as unknown as { __railIn: Record<string, string[]> }).__railIn,
    );
    const arrived = Object.values(seen);
    test.skip(arrived.length === 0, 'no question arrived in the left column');
    expect(arrived.flat()).toContain('question-expand');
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
    await skipUnlessV2(page);
    await page.waitForTimeout(1500);
    const frames = await sample(page);
    test.skip(frames.length === 0, 'no question in the left column');
    const shifts = frames
      .slice(1)
      .map(
        (frame, i) =>
          frame.cardTop + frame.scroll - (frames[i].cardTop + frames[i].scroll),
      );
    expect(shifts.filter((shift) => Math.abs(shift) > 1)).toEqual([]);
  });

  test('the left column question grows smoothly with no gap above it', async ({
    page,
  }) => {
    await open(page, 'search', RESULTS);
    await skipUnlessV2(page);
    await page.waitForTimeout(1500);
    const frames = await sample(page);
    test.skip(frames.length === 0, 'no question in the left column');
    expect(frames.filter((frame) => frame.headerOffset !== 0)).toEqual([]);
    const final = Math.max(...frames.map((frame) => frame.railHeight));
    const growing = frames.filter(
      (frame) => frame.railHeight > 48 && frame.railHeight < final - 4,
    );
    expect(growing.length).toBeGreaterThan(6);
  });
});

test.describe('v2 sign-off fixes on the phone map', () => {
  test.use({ viewport: PHONE });
  test.setTimeout(120_000);

  test('the map view has a menu button', async ({ page }) => {
    await open(page, 'search', RESULTS);
    await skipUnlessV2(page);
    await page.getByText('Map', { exact: true }).first().click();
    await page.getByTestId('map-menu-button').click();
    const menu = page.getByRole('navigation', { name: 'Mobile primary' });
    await expect(menu).toBeVisible();
    await menu.locator('a[href="/"]').click();
    await page.waitForURL((url) => !url.pathname.endsWith('/search'));
    await expect(menu).toHaveCount(0);
  });
});
