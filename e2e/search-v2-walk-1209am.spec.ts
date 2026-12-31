import type { Page } from '@playwright/test';
import { baseURL } from '../playwright.config';
import { getCurrentTenant } from './fixtures/tenants';
import { expect, LOCALE, test, waitForSearchResultsSettled } from './helpers';
import { SEARCH_NAV_TIMEOUT_MS } from './timeouts';

/** Walk notes 12-09 am: rank numbers, jump to top, filter chevrons, 911/988 help, load more. */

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

  // A person on a computer wants the button low, so that it covers less of the results.
  test('Jump to top stands 12 px above the footer on a computer', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto(searchUrl());
    await waitForSearchResultsSettled(page);
    const jump = page.getByTestId('jump-to-top');
    await expect(async () => {
      await scrollResultsTo(page, 1500);
      await expect(jump).toBeVisible({ timeout: 1000 });
    }).toPass();
    await expect
      .poll(async () => {
        const button = (await jump.boundingBox())!;
        const footer = (await page.locator('footer').last().boundingBox())!;
        return Math.round(footer.y - (button.y + button.height));
      })
      .toBe(12);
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

  // A person who goes past the first page still finds the first services above.
  // A link with ?page=2 has no control back to page 1 (v2 has no pager).
  for (const width of [390, 1280]) {
    test(`loading more keeps the first results at ${width}`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 844 });
      await page.goto(searchUrl());
      await waitForSearchResultsSettled(page);
      const ranks = page.getByTestId('result-rank');
      await expect(ranks.first()).toHaveText(/^1$/);
      const loaded = await ranks.count();

      await expect(async () => {
        if (width < 640) {
          await page.getByRole('button', { name: 'Load more' }).click();
        } else {
          await page.getByTestId('load-more').scrollIntoViewIfNeeded();
        }
        expect(await ranks.count()).toBeGreaterThan(loaded);
      }).toPass({ timeout: SEARCH_NAV_TIMEOUT_MS * 2 });
      await expect(ranks.first()).toHaveText(/^1$/);
      await expect(page).not.toHaveURL(/page=[2-9]/);
    });
  }

  for (const [width, label] of [
    [1280, 'desktop'],
    [390, 'phone'],
  ] as const) {
    // A person in danger wants to know what 911 and 988 are for before they call.
    test(`911 and 988 carry one plain line of help on hover and focus (${label})`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 800 });
      await page.goto(new URL(`${LOCALE}/find`, baseURL).href);
      for (const [number, text] of [
        ['911', /911: police, fire or ambulance, now\./],
        [
          '988',
          /988: call or text if you feel unsafe or in emotional crisis\./,
        ],
      ] as const) {
        const link = page
          .getByTestId(`always-on-${number}-link`)
          .filter({ visible: true });
        const help = page
          .getByTestId(`always-on-${number}-help`)
          .filter({ visible: true });
        await expect(link).toBeVisible();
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
    await expect(
      page.getByTestId('filter-group-toggle').filter({ visible: true }),
    ).toHaveCount(0);
    await page.getByRole('button', { name: /^filter$/i }).click();
    await expect(
      page.locator('button[role=checkbox]:visible').first(),
    ).toBeAttached();
  });
});
