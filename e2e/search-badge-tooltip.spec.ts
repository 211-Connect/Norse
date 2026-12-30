import type { Locator, Page } from '@playwright/test';

import { baseURL } from '../playwright.config';
import { getCurrentTenantKey, V2_API_SITES } from './fixtures/tenants';
import {
  expect,
  LOCALE,
  siteTooltipBadge,
  test,
  waitForSearchResultsSettled,
} from './helpers';
import { UI_SHELL_TIMEOUT_MS } from './timeouts';

const LONG_SCROLL_PX = 800;
const MAX_GAP_PX = 24;

async function openBadge(page: Page, label: string): Promise<Locator> {
  const base = baseURL.endsWith('/') ? baseURL : `${baseURL}/`;
  const url = new URL(`${LOCALE}/search`, base);
  url.searchParams.set('query', label);
  url.searchParams.set('query_type', 'text');
  const town = V2_API_SITES.find((site) => site.key === getCurrentTenantKey())
    ?.towns[0];
  if (town?.coords) {
    url.searchParams.set('location', town.label);
    url.searchParams.set('coords', town.coords.join(','));
  }
  await page.goto(url.href);
  await waitForSearchResultsSettled(page);
  const badges = page.locator(
    `#search-container [id] span:has(> span:text-is(${JSON.stringify(label)}))`,
  );
  test.skip(
    (await badges.count()) === 0,
    'no result of this search carries the badge',
  );
  const badge = badges.last();
  await expect(badge).toBeVisible({ timeout: UI_SHELL_TIMEOUT_MS });
  const scrolled = await badge.evaluate((element) => {
    element.scrollIntoView({ block: 'center' });
    let total = window.scrollY;
    for (let box = element.parentElement; box; box = box.parentElement) {
      if (box !== document.documentElement) total += box.scrollTop;
    }
    return total;
  });
  test.skip(
    scrolled < LONG_SCROLL_PX,
    'no badge sits a long scroll down these results',
  );
  return badge;
}

async function measureBubble(page: Page, text: string) {
  return page.evaluate((text) => {
    for (const element of document.querySelectorAll('body *')) {
      const holdsText = [...element.childNodes].some(
        (node) => node.nodeType === Node.TEXT_NODE && node.textContent === text,
      );
      const box = element.getBoundingClientRect();
      if (!holdsText || box.width <= 4 || box.height <= 4) continue;
      (element as HTMLElement).style.pointerEvents = 'auto';
      const atCenter = document.elementFromPoint(
        box.x + box.width / 2,
        box.y + box.height / 2,
      );
      return {
        left: box.left,
        right: box.right,
        bottom: box.bottom,
        onTop: element.contains(atCenter),
      };
    }
    return null;
  }, text);
}

async function expectBubbleAtBadge(page: Page, badge: Locator, text: string) {
  await expect
    .poll(
      async () => {
        const bubble = await measureBubble(page, text);
        const box = await badge.boundingBox();
        if (!bubble || !box) return 'no tooltip on the screen';
        const gap = box.y - bubble.bottom;
        if (gap < -1 || gap > MAX_GAP_PX) {
          return gap < 0
            ? `tooltip is ${Math.round(-gap)} px too low`
            : `tooltip is ${Math.round(gap)} px above the badge`;
        }
        if (bubble.right < box.x || bubble.left > box.x + box.width) {
          return 'tooltip is beside the badge';
        }
        return bubble.onTop ? 'at the badge' : 'tooltip is covered';
      },
      { message: 'the explanation shows directly above the badge' },
    )
    .toBe('at the badge');
}

/**
 * A person reads what a badge such as "Waiver" means, far down the results, so
 * the explanation must show at the badge. It drew one scroll length too low.
 */
test.describe('badge explanation after a long scroll', () => {
  const config = () => siteTooltipBadge();

  test.beforeEach(() => {
    test.skip(!config(), 'this site configures no badge with a tooltip');
  });

  test('shows above the badge under the mouse on a computer', async ({
    page,
  }) => {
    const { label, tooltip } = config()!;
    const badge = await openBadge(page, label);
    await badge.hover();
    await expectBubbleAtBadge(page, badge, tooltip);
  });

  test.describe('on a phone', () => {
    test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

    test('shows above the tapped badge', async ({ page }) => {
      const { label, tooltip } = config()!;
      const badge = await openBadge(page, label);
      await badge.tap();
      await expectBubbleAtBadge(page, badge, tooltip);
    });
  });
});
