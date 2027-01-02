import type { Locator, Page } from '@playwright/test';

import { baseURL } from '../playwright.config';
import {
  CLOSED_CARD_WITHOUT_SETTING,
  expect,
  getSearchMap,
  LOCALE,
  siteCardLayout,
  test,
} from './helpers';

/** Skips for tenants without v2. */

const PHONE = { width: 390, height: 844 };
const DESKTOP = { width: 1280, height: 900 };
const RESULTS = {
  query: 'food and rent',
  coords: '-122.33,47.60',
  distance: '10',
};

/** How long a person holds a mouse button during a click. */
const PRESS_MS = 90;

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

const UPRIGHT_TABLET = { width: 834, height: 1112 };

const FIELDS = [
  'description',
  'eligibility',
  'hours',
  'address',
  'phone',
  'website',
  'applicationProcess',
  'categories',
];

function siteCardFields() {
  const shown = (siteCardLayout() ?? CLOSED_CARD_WITHOUT_SETTING).filter((id) =>
    FIELDS.includes(id),
  );
  return { shown, leftOut: FIELDS.filter((id) => !shown.includes(id)) };
}

const fieldsIn = (scope: Locator) =>
  scope.evaluate(
    (root, fields) =>
      [...root.querySelectorAll<HTMLElement>('[data-component-id]')]
        .filter((part) => fields.includes(part.dataset.componentId!))
        .filter((part) => part.getBoundingClientRect().height > 0)
        .sort(
          (a, b) =>
            a.getBoundingClientRect().top - b.getBoundingClientRect().top,
        )
        .map((part) => part.dataset.componentId!),
    FIELDS,
  );

const inOrderOf = (order: string[], seen: string[]) =>
  order.filter((id) => seen.includes(id));

for (const viewport of [DESKTOP, PHONE]) {
  test(`at ${viewport.width} a card shows what the site card layout shows, and More info shows the rest`, async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await page.setViewportSize(viewport);
    await open(page, 'search', RESULTS);
    await skipUnlessV2(page);
    const { shown, leftOut } = siteCardFields();
    const seenClosed = new Set<string>();
    const seenOpened = new Set<string>();
    const cards = page.getByTestId('result-card');
    await expect(cards.first()).toBeVisible();

    for (const index of [0, 1, 2, 3, 4]) {
      const card = cards.nth(index);
      const closed = await fieldsIn(card);
      expect(closed, 'closed card').toEqual(inOrderOf(shown, closed));
      closed.forEach((id) => seenClosed.add(id));

      const toggle = card.locator('[data-card-toggle]');
      if ((await toggle.count()) === 0) continue;
      await toggle.click();
      const details = card.getByTestId('card-details');
      await expect(details).toBeVisible();
      const opened = await fieldsIn(details);
      expect(opened, 'under More info').toEqual(inOrderOf(leftOut, opened));
      opened.forEach((id) => seenOpened.add(id));
    }

    expect([...seenClosed].sort(), 'fields on closed cards').toEqual(
      [...shown].sort(),
    );
    expect([...seenOpened].sort(), 'fields under More info').toEqual(
      [...leftOut].sort(),
    );
    const withDistance = cards
      .filter({
        has: page
          .locator('[data-component-id="address"]')
          .filter({ hasText: /\d\s*mi\b/ }),
      })
      .first();
    await expect(withDistance).toBeVisible();
    await expect(
      withDistance.locator('[data-component-id="actionButtons"]'),
    ).not.toContainText(/\d\s*mi\b/);
  });
}

test('at 834 a tapped pin shows the card layout fields first, then the rest', async ({
  page,
}) => {
  test.setTimeout(120_000);
  await page.setViewportSize(UPRIGHT_TABLET);
  await open(page, 'search', RESULTS);
  await skipUnlessV2(page);
  await page
    .getByTestId('results-view-toggle')
    .getByRole('button', { name: /map/i })
    .click();
  await getSearchMap(page)
    .locator('.custom-marker')
    .first()
    .dispatchEvent('click');
  const card = page.getByTestId('pin-card').getByTestId('result-card');
  await expect(card).toBeVisible();
  const { shown, leftOut } = siteCardFields();
  const seen = await fieldsIn(card);
  expect(seen).toEqual(inOrderOf([...shown, ...leftOut], seen));
  for (const group of [shown, leftOut]) {
    expect(seen.some((id) => group.includes(id))).toBe(group.length > 0);
  }
});

for (const viewport of [DESKTOP, PHONE]) {
  test.describe(`v2 sign-off fixes at ${viewport.width}px`, () => {
    test.use({ viewport });
    test.setTimeout(120_000);

    test('card buttons share one row and keep their labels', async ({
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
              (el) => el.clientWidth > 1 && el.scrollWidth > el.clientWidth + 1,
            ),
          })),
        );
      expect(cells.length).toBe(3);
      expect(new Set(cells.map((cell) => cell.top)).size).toBe(1);
      expect(cells.filter((cell) => cell.cut)).toEqual([]);
    });

    test('a virtual card says Virtual once, in blue, and has no Virtual button', async ({
      page,
    }) => {
      await open(page, 'search', { ...RESULTS, query: 'online counseling' });
      await skipUnlessV2(page);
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

    // A person with a mouse presses a service or the danger card while the
    // search box is still open, and wants that first press to count.
    for (const [query, pressed] of [
      ['food and rent', 'resource-link'],
      ['suicide', 'crisis-card'],
    ]) {
      test(`the first press on ${pressed} counts while the search box is open`, async ({
        page,
      }) => {
        await open(page, 'search', { ...RESULTS, query });
        await skipUnlessV2(page);
        const shown = page.getByTestId(pressed).filter({ visible: true });
        const target = (
          pressed === 'crisis-card' ? shown.getByRole('button') : shown
        ).first();
        await page.getByTestId('search-inline-input').click();
        await page.waitForTimeout(600);
        await target.scrollIntoViewIfNeeded();
        await target.evaluate((element) => {
          element.addEventListener('click', (event) => {
            event.preventDefault();
            element.setAttribute('data-clicked', 'true');
          });
        });
        const box = (await target.boundingBox())!;
        await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
        await page.mouse.down();
        await page.waitForTimeout(PRESS_MS);
        await page.mouse.up();
        await expect(target).toHaveAttribute('data-clicked', 'true');
      });
    }

    test('the search box contracts from its open height, never from zero', async ({
      page,
    }) => {
      await open(page, 'search', RESULTS);
      await skipUnlessV2(page);
      const input = page.getByTestId('search-inline-input');
      const restingHeight = await input.evaluate(
        (el) => el.closest('form')!.getBoundingClientRect().height,
      );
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
      expect(restingHeight).toBeGreaterThan(0);
      expect(Math.min(...heights.seen)).toBeGreaterThanOrEqual(restingHeight);
      expect(heights.seen[0]).toBeGreaterThan(heights.open * 0.9);
    });
  });
}

// A press outside closes the open box. Nothing below the toolbar may move before the release, or the click misses.
test.describe('a press beside the open search box at 1280px', () => {
  test.use({ viewport: DESKTOP });
  test.setTimeout(120_000);

  test('the map card stays under the mouse until the release', async ({
    page,
  }) => {
    await open(page, 'search', {});
    await skipUnlessV2(page);
    const row = page.getByTestId('search-toolbar-row');
    const height = async () => (await row.boundingBox())!.height;
    const restingHeight = await height();
    await page.getByTestId('search-inline-input').click();
    await page.waitForTimeout(500);
    const openHeight = await height();
    expect(openHeight).toBeGreaterThan(restingHeight);

    const card = (await page.getByTestId('map-location-card').boundingBox())!;
    await page.mouse.move(card.x + 4, card.y + card.height / 2);
    await page.mouse.down();
    await page.waitForTimeout(200);
    await expect(page.getByTestId('search-inline-input')).not.toBeFocused();
    expect(await height()).toBe(openHeight);
    await page.mouse.up();
    await expect.poll(height).toBe(restingHeight);
  });
});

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
