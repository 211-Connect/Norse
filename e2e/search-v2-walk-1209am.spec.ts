import type { Page } from '@playwright/test';
import { baseURL } from '../playwright.config';
import { getCurrentTenant } from './fixtures/tenants';
import { expect, LOCALE, test, waitForSearchResultsSettled } from './helpers';

/** Walk notes 12-09 am: rank numbers, jump to top, filter chevrons, 911/988 help, first page. */

const tenant = getCurrentTenant();

const SCROLLER_JS = `(() => {
  let el = document.querySelector('[data-testid="result-rank"]');
  while (el && el !== document.body) {
    const overflowY = getComputedStyle(el).overflowY;
    if (/(auto|scroll)/.test(overflowY) && el.scrollHeight > el.clientHeight) return el;
    el = el.parentElement;
  }
  return document.scrollingElement;
})()`;

async function scrollResultsTo(page: Page, top: number) {
  await page.evaluate(
    ([js, y]) => {
      (eval(js as string) as Element).scrollTo(0, y as number);
    },
    [SCROLLER_JS, top],
  );
}

async function resultsScrollTop(page: Page) {
  return page.evaluate((js) => (eval(js) as Element).scrollTop, SCROLLER_JS);
}

function searchUrl(page?: number): string {
  const base = baseURL.endsWith('/') ? baseURL : `${baseURL}/`;
  const url = new URL(`${LOCALE}/search`, base);
  url.searchParams.set('query', tenant.broadQuery);
  url.searchParams.set('query_type', 'text');
  url.searchParams.set('location', 'Seattle');
  url.searchParams.set('coords', '-122.3321,47.6062');
  if (page) url.searchParams.set('page', String(page));
  return url.href;
}

test.describe('v2 results: walk notes 12-09', () => {
  test.skip(!tenant.areaSearch, 'Needs a tenant with v2 search');

  test('cards are numbered from 1 and the numbers continue on the next page', async ({
    page,
  }) => {
    await page.goto(searchUrl());
    await waitForSearchResultsSettled(page);
    const ranks = page.getByTestId('result-rank');
    await expect(ranks.first()).toHaveText(/^1$/);
    const onFirstPage = await ranks.count();

    await page.goto(searchUrl(2));
    await waitForSearchResultsSettled(page);
    const first = await page.getByTestId('result-rank').first().innerText();
    expect(Number.parseInt(first, 10)).toBeGreaterThan(onFirstPage);
  });

  test('Jump to top floats once the first result leaves view and scrolls to the top', async ({
    page,
  }) => {
    await page.goto(searchUrl());
    await waitForSearchResultsSettled(page);
    const jump = page.getByTestId('jump-to-top');
    await expect(jump).toHaveCount(0);
    await expect(async () => {
      await scrollResultsTo(page, 1500);
      await expect(jump).toBeVisible({ timeout: 1000 });
    }).toPass();
    await jump.click();
    await expect.poll(() => resultsScrollTop(page)).toBe(0);
  });

  test('Jump to top stays tappable above the List/Map toggle on a phone', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(searchUrl());
    await waitForSearchResultsSettled(page);
    const jump = page.getByTestId('jump-to-top');
    await expect(async () => {
      await scrollResultsTo(page, 1500);
      await expect(jump).toBeVisible({ timeout: 1000 });
    }).toPass();
    const hits = await page.evaluate(() =>
      ['jump-to-top', 'results-view-toggle'].map((id) => {
        const el = document.querySelector(`[data-testid="${id}"]`);
        if (!el) return false;
        const box = el.getBoundingClientRect();
        const top = document.elementFromPoint(
          box.left + box.width / 2,
          box.top + box.height / 2,
        );
        return !!top && el.contains(top);
      }),
    );
    expect(hits).toEqual([true, true]);
  });

  test('desktop loads the next page by itself at the end of the list, with no Load more button', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto(searchUrl());
    await waitForSearchResultsSettled(page);
    const loadMore = page.getByTestId('load-more');
    await expect(loadMore).toBeAttached();
    await expect(loadMore.getByRole('button')).toBeHidden();
    const cards = page.getByTestId('resource-link');
    const before = await cards.count();
    await loadMore.scrollIntoViewIfNeeded();
    await expect.poll(() => cards.count()).toBeGreaterThan(before);
    await expect(loadMore.getByRole('button')).toBeHidden();
  });

  test('phone keeps Load more, loads only on click, and Jump to top never covers it', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(searchUrl());
    await waitForSearchResultsSettled(page);
    const cards = page.getByTestId('resource-link');
    const before = await cards.count();
    const button = page.getByTestId('load-more').getByRole('button');
    await button.scrollIntoViewIfNeeded();
    await page.waitForTimeout(1500);
    expect(await cards.count()).toBe(before);
    await expect(async () => {
      await scrollResultsTo(page, 1500);
      await expect(page.getByTestId('jump-to-top')).toBeVisible({
        timeout: 1000,
      });
    }).toPass();
    await button.scrollIntoViewIfNeeded();
    await expect(async () => {
      const covered = await page.evaluate(() => {
        const el = document.querySelector(
          '[data-testid="load-more"] button',
        )!;
        const box = el.getBoundingClientRect();
        const top = document.elementFromPoint(
          box.left + box.width / 2,
          box.top + box.height / 2,
        );
        return !top || !el.contains(top);
      });
      expect(covered).toBe(false);
    }).toPass({ timeout: 5000 });
    await button.click();
    await expect.poll(() => cards.count()).toBeGreaterThan(before);
  });

  test('first page returns from a later page', async ({ page }) => {
    await page.goto(searchUrl(2));
    await waitForSearchResultsSettled(page);
    await page
      .getByRole('link', { name: /first page/i })
      .first()
      .click();
    await expect(page).not.toHaveURL(/page=[2-9]/);
  });

  for (const [width, label] of [
    [1280, 'desktop'],
    [390, 'phone'],
  ] as const) {
    test(`911 and 988 carry one plain line of help on hover and focus (${label})`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 800 });
      await page.goto(searchUrl());
      await waitForSearchResultsSettled(page);
      for (const [number, text] of [
        ['911', /911: police, fire or ambulance, now\./],
        [
          '988',
          /988: call or text if you feel unsafe or in emotional crisis\./,
        ],
      ] as const) {
        const link = page.getByTestId(`always-on-${number}-link`);
        const help = page.getByTestId(`always-on-${number}-help`);
        await expect(help).toBeHidden();
        if (width < 768) continue;
        await expect(async () => {
          await page.mouse.move(0, 0);
          await link.hover();
          await expect(help).toBeVisible({ timeout: 1500 });
        }).toPass({ timeout: 20_000 });
        await expect(help).toHaveText(text);
        const linkBox = (await link.boundingBox())!;
        let helpBox = (await help.boundingBox())!;
        await expect(async () => {
          helpBox = (await help.boundingBox())!;
          expect(helpBox.y + helpBox.height).toBeLessThanOrEqual(linkBox.y);
        }).toPass({ timeout: 5_000 });
        const unclipped = await page.evaluate(
          ({ id, box }) => {
            const el = document.querySelector(`[data-testid="${id}"]`)!;
            const inset = 3;
            const points = [
              [box.x + inset, box.y + inset],
              [box.x + box.width - inset, box.y + inset],
              [box.x + inset, box.y + box.height - inset],
              [box.x + box.width - inset, box.y + box.height - inset],
              [box.x + box.width / 2, box.y + box.height / 2],
            ];
            return points.every(([x, y]) => {
              const hit = document.elementFromPoint(x, y);
              return !!hit && el.contains(hit);
            });
          },
          { id: `always-on-${number}-help`, box: helpBox },
        );
        expect(unclipped).toBe(true);
        await page.mouse.move(0, 0, { steps: 5 });
        await expect(help).toBeHidden();
        await link.focus();
        await expect(help).toBeVisible();
        await expect(help).toHaveText(text);
        const describedText = await link.evaluate((el) => {
          const id = el.getAttribute('aria-describedby');
          return id ? (document.getElementById(id)?.textContent ?? '') : '';
        });
        expect(describedText).toMatch(text);
        await link.blur();
        await expect(help).toBeHidden();
      }
    });
  }

  test('12-16 no left column: desktop filters sit behind Filter', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto(searchUrl());
    await waitForSearchResultsSettled(page);
    await expect(page.getByTestId('filter-group-toggle')).toHaveCount(0);
    await page.getByRole('button', { name: /^filter$/i }).click();
    await expect(
      page.locator('button[role=checkbox]:visible').first(),
    ).toBeAttached();
  });
});
