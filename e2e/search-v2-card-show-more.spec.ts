import type { Locator, Page } from '@playwright/test';

import { baseURL } from '../playwright.config';
import { getCurrentTenant } from './fixtures/tenants';
import { expect, LOCALE, test } from './helpers';
import { SEARCH_NAV_TIMEOUT_MS } from './timeouts';

/**
 * A v2 result card shows its show-more button only when opening the card
 * reveals something: a cut-off description or details the layout hides. The
 * button sits in the line between the description and the action buttons.
 * Skips for tenants without v2.
 */

const VIEWPORTS = [
  { name: '1280', width: 1280, height: 900 },
  { name: '390', width: 390, height: 844 },
];

const tenant = getCurrentTenant();

async function openSearch(page: Page) {
  const base = baseURL.endsWith('/') ? baseURL : `${baseURL}/`;
  const url = new URL(`${LOCALE}/search`, base);
  url.searchParams.set('query', tenant.broadQuery);
  url.searchParams.set('query_type', 'text');
  url.searchParams.set('location', 'Seattle');
  url.searchParams.set('coords', '-122.3321,47.6062');
  await page.goto(url.href, { waitUntil: 'networkidle' });
  test.skip(
    !(await page.getByTestId('search-inline-input').isVisible()),
    'tenant has no v2 search',
  );
  await expect(page.getByTestId('card-description').first()).toBeVisible({
    timeout: SEARCH_NAV_TIMEOUT_MS,
  });
}

// A person who presses 'Show more' wants to read something that was not on the card before.
for (const viewport of VIEWPORTS) {
  test(`show more appears only when the card has more to show (${viewport.name})`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport);
    await openSearch(page);

    const descriptions = page.getByTestId('card-description');
    const count = await descriptions.count();
    expect(count).toBeGreaterThan(0);

    const tally = { cutWithButton: 0, opened: 0, noButton: 0 };
    for (let i = 0; i < count; i += 1) {
      const description = descriptions.nth(i);
      const cut = await description.evaluate(
        (el) => el.scrollHeight > el.clientHeight + 1,
      );
      const card = description.locator('xpath=ancestor::*[@id][1]');
      const toggle = card.locator('[data-card-toggle]');
      if (cut) {
        await expect(toggle).toHaveCount(1);
        tally.cutWithButton += 1;
        continue;
      }
      if ((await toggle.count()) === 0) {
        tally.noButton += 1;
        continue;
      }
      const before = await card.innerText();
      await toggle.click();
      await expect(card.getByTestId('card-details')).not.toHaveText('');
      const added = (await card.getByTestId('card-details').innerText())
        .split('\n')
        .map((line) => line.trim())
        .filter((line) => line && !before.includes(line));
      expect(added, 'opening the card shows something new').not.toEqual([]);
      tally.opened += 1;
    }
    expect(tally.cutWithButton + tally.opened).toBeGreaterThan(0);
    console.log(`show more tally ${viewport.name} ${JSON.stringify(tally)}`);
  });
}

const DIVIDER_VIEWPORTS = [
  { width: 390, touch: true },
  { width: 768, touch: false },
  { width: 1024, touch: false },
  { width: 1280, touch: false },
  { width: 1440, touch: false },
];

const DIVIDER_CARDS = 6;

type CardState = 'rest' | 'hover' | 'focus' | 'selected';

function measureCard(card: Locator) {
  return card.evaluate((element) => {
    const rect = (node: Element) => node.getBoundingClientRect();
    const overlaps = (a: DOMRect, b: DOMRect) =>
      Math.min(a.right, b.right) - Math.max(a.left, b.left) > 0.5 &&
      Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 0.5;
    const seenRect = (node: Element) => {
      let { left, top, right, bottom } = rect(node);
      for (
        let parent = node.parentElement;
        parent && parent !== element;
        parent = parent.parentElement
      ) {
        if (getComputedStyle(parent).overflow === 'visible') continue;
        const clip = rect(parent);
        left = Math.max(left, clip.left);
        top = Math.max(top, clip.top);
        right = Math.min(right, clip.right);
        bottom = Math.min(bottom, clip.bottom);
      }
      return new DOMRect(
        left,
        top,
        Math.max(right - left, 0),
        Math.max(bottom - top, 0),
      );
    };
    const toggle = element.querySelector('[data-card-toggle]');
    const divider = element.querySelector('[data-testid="card-divider"]');
    const description = element.querySelector(
      '[data-testid="card-description"]',
    );
    const actions = element.querySelector(
      '[data-component-id="actionButtons"] a',
    );
    const covered = toggle
      ? [
          ...(description ? [description] : []),
          ...element.querySelectorAll('a, button'),
        ]
          .filter(
            (node) => node !== toggle && overlaps(rect(toggle), seenRect(node)),
          )
          .map((node) => node.textContent?.trim().slice(0, 40))
      : [];
    const dividerBox = divider && rect(divider);
    const line = divider?.querySelector('[data-orientation="horizontal"]');
    const actionsBlock = element.querySelector(
      '[data-component-id="actionButtons"]',
    );
    const top = rect(element).top;
    return {
      covered,
      hasDivider: Boolean(dividerBox),
      lineSpansCard: Boolean(
        line && dividerBox && rect(line).width >= dividerBox.width - 0.5,
      ),
      secondLine:
        actionsBlock?.previousElementSibling?.getAttribute(
          'data-component-id',
        ) === 'separator',
      labelInDivider:
        !toggle ||
        Boolean(
          dividerBox &&
          rect(toggle).top >= dividerBox.top - 0.5 &&
          rect(toggle).bottom <= dividerBox.bottom + 0.5,
        ),
      dividerBetween: Boolean(
        dividerBox &&
        (!description || dividerBox.top >= rect(description).bottom - 0.5) &&
        (!actions || dividerBox.bottom <= rect(actions).top + 0.5),
      ),
      dividerTop: dividerBox ? Math.round(dividerBox.top - top) : null,
    };
  });
}

for (const { width, touch } of DIVIDER_VIEWPORTS) {
  test.describe(`card divider at ${width}`, () => {
    test.use({
      viewport: { width, height: 900 },
      hasTouch: touch,
      isMobile: touch,
    });

    test('the show-more label sits in the line and covers nothing', async ({
      page,
    }) => {
      await openSearch(page);
      const cards = page
        .getByTestId('card-description')
        .locator('xpath=ancestor::*[@id][1]');
      const count = Math.min(await cards.count(), DIVIDER_CARDS);
      let labels = 0;

      for (let i = 0; i < count; i += 1) {
        const card = cards.nth(i);
        const toggle = card.locator('[data-card-toggle]');
        const hasToggle = (await toggle.count()) > 0;
        labels += Number(hasToggle);
        await page.mouse.move(0, 0);
        const atRest = await measureCard(card);
        const states: CardState[] = ['rest'];
        if (!touch) states.push('hover');
        if (hasToggle) states.push('focus', 'selected');

        for (const state of states) {
          if (state === 'hover') {
            await card.getByTestId('card-description').hover();
          }
          if (state === 'focus') {
            await page.mouse.move(0, 0);
            await toggle.focus();
            await page.keyboard.press('Shift+Tab');
            await page.keyboard.press('Tab');
            await expect(toggle).toBeFocused();
          }
          if (state === 'selected') {
            await toggle.click();
            await expect(toggle).toHaveAttribute('aria-expanded', 'true');
          }
          if (hasToggle && state !== 'selected') {
            const shown = touch || state !== 'rest';
            await expect(toggle).toHaveCSS('opacity', shown ? '1' : '0');
          }
          const seen = await measureCard(card);
          expect.soft(seen, `card ${i + 1}, ${state}`).toMatchObject({
            covered: [],
            hasDivider: true,
            lineSpansCard: true,
            secondLine: false,
            labelInDivider: true,
            dividerBetween: true,
            ...(state === 'selected' ? {} : { dividerTop: atRest.dividerTop }),
          });
          if (state === 'selected') await toggle.click();
        }
      }
      expect(labels).toBeGreaterThan(0);
    });
  });
}

function countedOpens(page: Page) {
  return page.evaluate(() =>
    ((window.dataLayer ?? []) as { event?: string; resourceId?: string }[])
      .filter((entry) => entry.event === 'resource_details_click')
      .map((entry) => entry.resourceId),
  );
}

// The statistics count a person who reads a result, on the card or on its own page.
for (const viewport of VIEWPORTS) {
  test(`an opened card is counted once per opening, a closed one is not (${viewport.name})`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport);
    await openSearch(page);

    const card = page
      .locator('[data-card-toggle]')
      .first()
      .locator('xpath=ancestor::*[@id][1]');
    const href = await card.getByTestId('resource-link').getAttribute('href');
    const resourceId = href?.split('/').filter(Boolean).pop();
    const toggle = card.locator('[data-card-toggle]');
    expect(await countedOpens(page)).toEqual([]);

    await toggle.click();
    await expect(card.getByTestId('card-details')).toBeVisible();
    await expect.poll(() => countedOpens(page)).toEqual([resourceId]);

    await toggle.click();
    await expect(card.getByTestId('card-details')).toHaveCount(0);
    expect(await countedOpens(page)).toEqual([resourceId]);

    await toggle.click();
    await expect
      .poll(() => countedOpens(page))
      .toEqual([resourceId, resourceId]);
  });
}
