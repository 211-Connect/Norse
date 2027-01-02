import type { Locator, Page } from '@playwright/test';

import { baseURL } from '../playwright.config';
import { getCurrentTenant } from './fixtures/tenants';
import {
  expect,
  getSearchMap,
  hasWashingtonV2Data,
  LOCALE,
  scrollToListEnd,
  test,
  waitForSearchResultsSettled,
} from './helpers';
import {
  PRESENCE_PROBE_TIMEOUT_MS,
  SEARCH_NAV_TIMEOUT_MS,
  UI_SHELL_TIMEOUT_MS,
} from './timeouts';

/**
 * v2 results on a tablet (768 to 1279 px, by width only). Skips for tenants
 * without v2 search.
 */

const tenant = getCurrentTenant();
const UPRIGHT = [768, 834];
const SIDEWAYS = [1024, 1180];
const LANGUAGES = [LOCALE, 'es'];

test.use({ hasTouch: true });

async function openResults(
  page: Page,
  width: number,
  locale = LOCALE,
  place: string | null = 'Seattle, Washington',
) {
  test.skip(!tenant.areaSearch, 'v2 tenants only');
  await page.setViewportSize({ width, height: 900 });
  const base = baseURL.endsWith('/') ? baseURL : `${baseURL}/`;
  const query = new URLSearchParams({
    query: tenant.broadQuery,
    query_type: 'text',
    ...(place && { location: place, coords: '-122.3321,47.6062' }),
  });
  await page.goto(new URL(`${locale}/search?${query}`, base).href, {
    waitUntil: 'domcontentloaded',
  });
  if (place) await waitForSearchResultsSettled(page);
  else await expect(box(page)).toBeVisible({ timeout: SEARCH_NAV_TIMEOUT_MS });
  test.skip(
    !(await page.getByTestId('search-inline-input').isVisible()),
    'tenant has no v2 search',
  );
  if (place) {
    await expect(firstCard(page)).toBeVisible({
      timeout: SEARCH_NAV_TIMEOUT_MS,
    });
  }
  if (place) {
    await expect(visible(page, 'matches-select')).toBeVisible({
      timeout: SEARCH_NAV_TIMEOUT_MS,
    });
  }
}

const box = (page: Page) => page.getByTestId('search-inline-input');
const firstCard = (page: Page) =>
  page
    .getByTestId('resource-link')
    .first()
    .locator('xpath=ancestor::div[@id][1]');
const visible = (page: Page, testId: string) =>
  page.getByTestId(testId).filter({ visible: true });
const results = (page: Page) => page.locator('#search-container');
const viewButton = (page: Page, name: RegExp) =>
  page.getByTestId('results-view-toggle').getByRole('button', { name });
const openMap = (page: Page) =>
  expect(async () => {
    await viewButton(page, /map/i).tap({ timeout: PRESENCE_PROBE_TIMEOUT_MS });
    await expect(getSearchMap(page)).toBeVisible({
      timeout: PRESENCE_PROBE_TIMEOUT_MS,
    });
  }).toPass({ timeout: UI_SHELL_TIMEOUT_MS });
const toolbarButtons = (page: Page): Locator[] => [
  visible(page, 'matches-select'),
  page
    .getByRole('combobox', { name: /sort by|ordenar/i })
    .filter({ visible: true }),
  visible(page, 'toolbar-filter'),
];
const printAndShare = (page: Page): Locator[] => [
  visible(page, 'print-directory-btn'),
  visible(page, 'toolbar-tools').getByRole('button', {
    name: /^(share|compartir)/i,
  }),
];
const placeButton = (page: Page) =>
  page
    .getByRole('button', { name: /^(Change location|Add your location)/ })
    .filter({ visible: true });
const scrollResults = (page: Page, top = 700) =>
  page.evaluate((to) => {
    window.scrollTo(0, to);
    document.querySelector('#search-container')?.scrollTo(0, to);
  }, top);

const locationCard = (page: Page) => visible(page, 'map-location-card');

async function pickTacoma(page: Page) {
  const location = page.getByTestId('location-field');
  await location.getByTestId('search-clear-btn').tap();
  await location.getByRole('combobox').pressSequentially('Tacoma');
  await page
    .getByRole('option', { name: /^Tacoma/ })
    .first()
    .tap();
}

async function expectLeaves(page: Page, exit: Locator) {
  const site = new URL(baseURL).origin;
  await page.context().route(
    (url) => url.origin !== site,
    (route) => route.fulfill({ contentType: 'text/html', body: 'left' }),
  );
  const left = page
    .context()
    .waitForEvent(
      'request',
      (request) =>
        request.isNavigationRequest() && !request.url().startsWith(site),
    );
  await exit.click();
  await left;
  await page.context().unrouteAll({ behavior: 'ignoreErrors' });
}

async function expectWholeInView(page: Page, buttons: Locator[]) {
  const width = page.viewportSize()!.width;
  for (const button of buttons) {
    await expect(button).toBeInViewport({ ratio: 1 });
    const rect = (await button.boundingBox())!;
    expect(rect.x + rect.width).toBeLessThanOrEqual(width);
  }
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(width);
}

for (const width of UPRIGHT) {
  // A person holding a tablet upright wants to read a full-width list, open the
  // map when they need it and come back to the same place in the list.
  test(`upright ${width}: a full-width list, a Map button and the same place on return`, async ({
    page,
  }) => {
    await openResults(page, width);
    expect((await firstCard(page).boundingBox())!.width).toBeGreaterThan(
      width - 60,
    );
    await expect(getSearchMap(page)).toBeHidden();
    await page.evaluate(() => window.scrollTo(0, 600));
    const before = await page.evaluate(() => window.scrollY);
    expect(before).toBeGreaterThan(0);
    await viewButton(page, /map/i).tap();
    await expect(getSearchMap(page)).toBeVisible();
    await viewButton(page, /list/i).tap();
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(before);
  });
}

for (const width of SIDEWAYS) {
  // A person holding a tablet sideways wants wide cards beside the map, with no
  // filter column that takes the room.
  test(`sideways ${width}: list and map side by side, no left column`, async ({
    page,
  }) => {
    await openResults(page, width);
    const card = (await firstCard(page).boundingBox())!;
    expect(card.width).toBeGreaterThanOrEqual(420);
    await expect(getSearchMap(page)).toBeVisible();
    const map = (await getSearchMap(page).boundingBox())!;
    expect(card.x + card.width).toBeLessThanOrEqual(map.x);
    await expect(visible(page, 'filter-column')).toHaveCount(0);
    await expect(page.getByTestId('results-view-toggle')).toBeHidden();
  });
}

for (const width of [...UPRIGHT, ...SIDEWAYS]) {
  for (const locale of LANGUAGES) {
    // A person with a tablet wants every list control whole and in reach, before
    // and after scrolling, while typing too.
    test(`${width} ${locale}: each toolbar button is whole, closed, open and scrolled`, async ({
      page,
    }) => {
      await openResults(page, width, locale);
      const always = toolbarButtons(page);
      await expectWholeInView(page, [...always, ...printAndShare(page)]);
      await box(page).tap();
      await expectWholeInView(page, always);
      await box(page).blur();
      await scrollResults(page);
      await expectWholeInView(page, always);
    });
  }

  // A person in danger on a tablet wants one phone icon that shows 911, 988 and
  // 211 with what each is for, without the buttons opening over the search.
  test(`${width}: the box keeps one phone icon that shows all three lines`, async ({
    page,
  }) => {
    await openResults(page, width);
    await box(page).tap();
    await expect(box(page)).toBeFocused();
    await expect(visible(page, 'always-on-988-link')).toHaveCount(0);
    await visible(page, 'emergency-phone').tap();
    for (const number of ['911', '988', '211']) {
      await expect(visible(page, `always-on-${number}-link`)).toBeVisible();
      await expect(visible(page, `always-on-${number}-help`)).toBeVisible();
    }
  });
}

for (const width of SIDEWAYS) {
  for (const locale of LANGUAGES) {
    // A person changing their town on a sideways tablet taps the town on the map
    // and types it right there, with the search box and their words left alone.
    test(`sideways ${width} ${locale}: the location field opens in the map`, async ({
      page,
    }) => {
      await openResults(page, width, locale);
      const field = page.getByTestId('location-field').getByRole('combobox');
      const fieldOnMap = locationCard(page).getByTestId('location-field');
      await box(page).fill('rent help');
      await box(page).blur();
      await expect
        .poll(async () => (await box(page).boundingBox())!.height)
        .toBe(44);
      const before = (await box(page).boundingBox())!;

      await placeButton(page).tap();
      await expect(field).toBeFocused();
      await expect(fieldOnMap).toBeVisible();
      await expect(box(page)).toHaveValue('rent help');
      expect(await box(page).boundingBox()).toEqual(before);
      await field.press('Escape');
      await expect(field).toBeHidden();

      await placeButton(page).tap();
      await pickTacoma(page);
      await expect(field).toBeHidden({ timeout: SEARCH_NAV_TIMEOUT_MS });
      await expect(box(page)).toHaveValue('rent help');
    });
  }
}

for (const width of UPRIGHT) {
  for (const locale of LANGUAGES) {
    for (const place of ['Seattle, Washington', null]) {
      // A person on an upright tablet finds the town in one place, under the
      // search box, and changes it there without the page moving under them.
      test(`upright ${width} ${locale} ${place ? 'with' : 'without'} a town: the town stands only under the search box`, async ({
        page,
      }) => {
        await openResults(page, width, locale, place);
        const field = page
          .getByTestId('search-serving-sentence')
          .getByTestId('location-field')
          .getByRole('combobox');
        await expect(placeButton(page)).toHaveCount(1);
        await expect(placeButton(page)).toBeInViewport();
        const search = (await box(page).boundingBox())!;
        expect((await placeButton(page).boundingBox())!.y).toBeGreaterThan(
          search.y + search.height,
        );
        const bar = visible(page, 'toolbar-filter');
        const resting = (await bar.boundingBox())!;

        await placeButton(page).tap();
        await expect(field).toBeFocused();
        if (place) {
          const radius = page
            .getByTestId('search-serving-sentence')
            .getByText(/^\+ .*radi/i);
          const typing = (await field.boundingBox())!;
          expect((await radius.boundingBox())!.y).toBeLessThan(
            typing.y + typing.height,
          );
        }
        await field.pressSequentially('Taco');
        const tacoma = page.getByRole('option', { name: /^Tacoma/ }).first();
        await expect(tacoma).toBeVisible();
        expect(await box(page).boundingBox()).toEqual(search);
        expect(await bar.boundingBox()).toEqual(resting);
        if (!place) return;
        await tacoma.tap();
        await expect(field).toBeHidden({ timeout: SEARCH_NAV_TIMEOUT_MS });
        await expect(placeButton(page)).toContainText('Tacoma');
      });
    }

    // A person who is looking at the map on an upright tablet changes the town
    // there and sees the field they are typing in.
    test(`upright ${width} ${locale}: the town can be changed in the Map view`, async ({
      page,
    }) => {
      await openResults(page, width, locale);
      await viewButton(page, /map/i).tap();
      await placeButton(page).tap();
      await expect(
        locationCard(page).getByTestId('location-field').getByRole('combobox'),
      ).toBeFocused();
    });

    // A person on a slow connection changes the town before the map has come.
    test(`upright ${width} ${locale}: the town can be changed while the map still loads`, async ({
      page,
    }) => {
      await openResults(page, width, locale);
      const mapCode = Promise.withResolvers<void>();
      await page.route('**/_next/static/chunks/**', async (route) => {
        await mapCode.promise;
        await route.continue();
      });
      await viewButton(page, /map/i).tap();
      await expect(page.getByTestId('map-area-loading')).toBeVisible();
      await placeButton(page).tap();
      const field = locationCard(page)
        .getByTestId('location-field')
        .getByRole('combobox');
      await expect(field).toBeFocused();
      mapCode.resolve();
      await expect(getSearchMap(page).locator('canvas')).toBeVisible({
        timeout: SEARCH_NAV_TIMEOUT_MS,
      });
      await expect(field).toBeFocused();
    });
  }
}

const spaceUnderResults = (page: Page) =>
  page.getByTestId('search-shell').evaluate((shell) => {
    const after = shell.parentElement!.getBoundingClientRect().bottom;
    return Math.round(after - shell.getBoundingClientRect().bottom);
  });
const layoutOf = async (page: Page) => ({
  list: (await results(page).boundingBox())!,
  map: (await getSearchMap(page).boundingBox())!,
  under: await spaceUnderResults(page),
});
const widths = (from: number, to: number) =>
  Array.from({ length: Math.abs(to - from) / 32 + 1 }, (_, i) =>
    from < to ? from + i * 32 : from - i * 32,
  );

for (const view of ['list', 'map'] as const) {
  for (const scrolled of [false, true]) {
    // A person who makes the window wider, or turns the tablet, gets the same
    // page as after a new load, with no empty space under the results.
    test(`resize in the ${view} view${scrolled ? ', scrolled' : ''}: no empty space under the results`, async ({
      page,
    }) => {
      await openResults(page, 1184);
      const fresh = await layoutOf(page);
      await openResults(page, 768);
      if (view === 'map') await viewButton(page, /map/i).tap();
      if (scrolled) await scrollResults(page);
      for (const width of [...widths(768, 1440), ...widths(1408, 1184)]) {
        await page.setViewportSize({ width, height: 900 });
        if (width >= 1024) {
          await expect.poll(() => spaceUnderResults(page)).toBeLessThan(2);
        }
      }
      await expect.poll(() => layoutOf(page)).toEqual(fresh);
    });
  }
}

for (const locale of LANGUAGES) {
  for (const width of SIDEWAYS) {
    // A person on a sideways tablet reads the cards more than the map, so the
    // list is the wider half.
    test(`sideways ${width} ${locale}: the list is wider than the map`, async ({
      page,
    }) => {
      await openResults(page, width, locale);
      const card = (await firstCard(page).boundingBox())!;
      const map = (await getSearchMap(page).boundingBox())!;
      expect(card.width).toBeGreaterThan(map.width);
      expect(card.x + card.width).toBeLessThanOrEqual(map.x);
    });

    // A person who turns the tablet from upright, with the map open, still sees
    // which town the results are for. The town used to disappear.
    test(`sideways ${width} ${locale}: the location stays above the map after turning from the Map view`, async ({
      page,
    }) => {
      await openResults(page, 834, locale);
      await viewButton(page, /map/i).tap();
      await expect(locationCard(page)).toBeVisible();
      await page.setViewportSize({ width, height: 800 });
      await expect(locationCard(page)).toBeVisible();
      await expect(placeButton(page)).toBeInViewport();
    });
  }

  for (const width of UPRIGHT) {
    // A person who must leave fast has a Safe Exit that works in the list and in
    // the map. The map used to cover it.
    test(`upright ${width} ${locale}: Safe Exit leaves the page from the List and the Map view`, async ({
      page,
    }) => {
      for (const view of [/list/i, /map/i]) {
        await openResults(page, width, locale);
        const exit = page
          .locator('[data-quick-exit]')
          .filter({ visible: true });
        test.skip((await exit.count()) === 0, 'Safe Exit is off on this site');
        await viewButton(page, view).tap();
        await expect(exit).toHaveCount(view.test('map') ? 2 : 1);
        await expectLeaves(page, exit.last());
      }
    });
  }

  for (const width of [390, ...UPRIGHT]) {
    // A person in danger who is looking at the map still has the phone lines.
    test(`map ${width} ${locale}: the phone icon shows all three lines`, async ({
      page,
    }) => {
      await openResults(page, width, locale);
      await viewButton(page, /map/i).tap();
      await visible(page, 'emergency-phone').tap();
      for (const number of ['911', '988', '211']) {
        await expect(visible(page, `always-on-${number}-link`)).toBeVisible();
      }
    });
  }

  // A person on a phone taps a pin and still sees most of the map.
  test(`map 390 ${locale}: a tapped pin keeps the small card`, async ({
    page,
  }) => {
    await openResults(page, 390, locale);
    await openMap(page);
    await getSearchMap(page)
      .locator('.custom-marker')
      .first()
      .dispatchEvent('click');
    const card = page.getByTestId('pin-card');
    await expect(card).toBeVisible({ timeout: SEARCH_NAV_TIMEOUT_MS });
    await expect(card.locator('[data-card-toggle]')).toHaveCount(0);
  });

  for (const width of UPRIGHT) {
    // A person tapping a pin on an upright tablet reads all about that place at
    // the bottom of the map, with no extra press and no list to go back to.
    test(`map ${width} ${locale}: a tapped pin shows its complete card at the bottom`, async ({
      page,
    }) => {
      await openResults(page, width, locale);
      await viewButton(page, /map/i).tap();
      await getSearchMap(page)
        .locator('.custom-marker')
        .first()
        .dispatchEvent('click');
      const card = page.getByTestId('pin-card');
      await expect(card).toBeVisible({ timeout: SEARCH_NAV_TIMEOUT_MS });
      const rect = (await card.boundingBox())!;
      const bar = (await page
        .getByTestId('results-view-toggle')
        .boundingBox())!;
      expect(rect.width).toBeGreaterThan(width - 40);
      expect(rect.y + rect.height).toBeLessThanOrEqual(bar.y);
      expect(bar.y - (rect.y + rect.height)).toBeLessThan(32);
      await expect(card.getByTestId('card-description')).toBeVisible();
      await expect(card.getByTestId('resource-link').first()).toBeInViewport();
      await expect(
        card.getByTestId('card-details'),
        'the details are open at once',
      ).toBeVisible();
      const actions = card.getByTestId('card-actions');
      await expect(actions.locator('a, button')).toHaveCount(2);
      await expect(actions.getByRole('link')).toHaveCount(1);
      await expect(actions.getByTestId('card-share')).toBeVisible();
      await expect
        .poll(() =>
          card
            .locator('.card-clamp')
            .evaluateAll(
              (texts) =>
                texts.filter(
                  (text) => text.scrollHeight > text.clientHeight + 1,
                ).length,
            ),
        )
        .toBe(0);
    });

    // A person at the end of the list can still reach every footer link.
    test(`upright ${width} ${locale}: Jump to top does not cover a footer link`, async ({
      page,
    }) => {
      await openResults(page, width, locale);
      let height = 0;
      await expect
        .poll(
          async () => {
            const before = height;
            height = await page.evaluate(() => {
              window.scrollTo(0, document.documentElement.scrollHeight);
              return document.documentElement.scrollHeight;
            });
            return height === before;
          },
          { intervals: [1_500], timeout: 60_000 },
        )
        .toBe(true);
      const jump = page.getByTestId('jump-to-top');
      await expect(jump).toBeVisible();
      const top = (await jump.boundingBox())!;
      for (const link of await page
        .getByRole('contentinfo')
        .getByRole('link')
        .all()) {
        const rect = (await link.boundingBox())!;
        const overlaps =
          rect.x < top.x + top.width &&
          top.x < rect.x + rect.width &&
          rect.y < top.y + top.height &&
          top.y < rect.y + rect.height;
        expect(overlaps, await link.innerText()).toBe(false);
      }
    });
  }
}

for (const width of [834, 1024]) {
  // A person who wants to print or share the list on a narrow screen finds both
  // in the menu.
  test(`${width}: the menu holds Print and Share`, async ({ page }) => {
    await openResults(page, width);
    await page.getByRole('button', { name: 'Toggle navigation menu' }).tap();
    const menu = page.getByTestId('menu-tools');
    await expect(menu.getByTestId('print-directory-btn')).toBeVisible();
    await expect(menu.getByRole('button', { name: /^share/i })).toBeVisible();
  });
}

for (const width of SIDEWAYS) {
  // A person typing on a sideways tablet wants Sort and Filter to stay, so Print
  // and Share leave the row and do not stack under it.
  test(`sideways ${width}: the open box takes Print and Share out of the toolbar`, async ({
    page,
  }) => {
    await openResults(page, width);
    await box(page).tap();
    await expect(box(page)).toBeFocused();
    await expect(visible(page, 'toolbar-filter')).toBeVisible();
    await expect(visible(page, 'toolbar-tools')).toHaveCount(0);
  });
}

// A person on a phone or a computer keeps the page they know.
test('390 and 1280 keep their own layout', async ({ page }) => {
  await openResults(page, 390);
  await expect(page.getByTestId('results-view-toggle')).toBeVisible();
  await expect(results(page)).toBeVisible();

  await openResults(page, 1280);
  await expect(page.getByTestId('results-view-toggle')).toBeHidden();
  await expect(getSearchMap(page)).toBeVisible();
  await box(page).click();
  await expect(visible(page, 'always-on-988-link')).toBeVisible();
  await expect(visible(page, 'emergency-phone')).toHaveCount(0);
  for (const button of printAndShare(page)) await expect(button).toBeVisible();
});

for (const width of [834, 1024]) {
  // A person who must leave fast on a tablet finds Safe Exit in the header at the
  // top of the page, and never loses it after a scroll.
  test(`${width}: Safe Exit stands in the header and stays in reach`, async ({
    page,
  }) => {
    await openResults(page, width);
    const exit = page.locator('[data-quick-exit]').filter({ visible: true });
    test.skip((await exit.count()) === 0, 'Safe Exit is off on this site');
    await expect(exit).toHaveCount(1);
    const inHeader = page
      .getByRole('banner')
      .locator('[data-quick-exit]')
      .filter({ visible: true });
    await expect(inHeader).toHaveCount(1);
    await scrollResults(page);
    const kept = page.getByTestId(
      width < 1024 ? 'quick-exit-floating' : 'quick-exit-toolbar',
    );
    await expect(kept).toBeInViewport({ ratio: 1 });
  });
}

const sideBySide = async (nodes: Locator[]) => {
  const boxes = await Promise.all(nodes.map(async (n) => n.boundingBox()));
  const middles = boxes.map((b) => b!.y + b!.height / 2);
  return Math.max(...middles) - Math.min(...middles) < 6;
};
const toolbarRow = (page: Page) => page.getByTestId('search-toolbar-row');
const topOf = async (node: Locator) => (await node.boundingBox())!.y;

for (const width of UPRIGHT) {
  for (const locale of LANGUAGES) {
    // A person reading a long list on an upright tablet wants the room for
    // results, with search, help by phone, Matches, Sort and Filter still there.
    test(`upright ${width} ${locale}: a scroll leaves one row with search and the list controls`, async ({
      page,
    }) => {
      await openResults(page, width, locale);
      const banner = page.getByRole('banner');
      const fullHeight = (await toolbarRow(page).boundingBox())!.height;
      await page.evaluate(() => window.scrollTo(0, 900));
      await expect(banner).not.toBeInViewport();
      await expect.poll(() => topOf(toolbarRow(page))).toBeLessThan(1);
      await expect
        .poll(async () => (await toolbarRow(page).boundingBox())!.height)
        .toBeLessThan(70);
      const row = [box(page), ...toolbarButtons(page)];
      await expectWholeInView(page, row);
      expect(await sideBySide(row)).toBe(true);
      await expect(placeButton(page)).toHaveCount(0);
      await page.evaluate(() => window.scrollTo(0, 0));
      await expect(banner).toBeInViewport({ ratio: 1 });
      await expect(placeButton(page)).toHaveCount(1);
      await expect
        .poll(async () => (await toolbarRow(page).boundingBox())!.height)
        .toBe(fullHeight);
    });
  }
}

const headerState = (page: Page) =>
  page.evaluate(() => {
    const row = document.querySelector<HTMLElement>(
      '[data-testid="search-toolbar-row"]',
    )!;
    const { position } = getComputedStyle(row);
    const { top, height } = row.getBoundingClientRect();
    return {
      scrolled: window.scrollY,
      pinned: position === 'fixed' || position === 'sticky',
      top: Math.round(top),
      height: Math.round(height),
      searchBar: Boolean(
        document.querySelector('[data-testid="search-sticky-bar"]'),
      ),
    };
  });

for (const width of UPRIGHT) {
  // A person scrolling on an upright tablet sees the search rows go with the
  // page and then one row, with no pinned stage between the two.
  test(`upright ${width}: the header has two states on scroll, down and up`, async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await openResults(page, width);
    const start = await headerState(page);
    const down = [...Array(22).keys()].map((step) => step * 20);
    const wrong: Awaited<ReturnType<typeof headerState>>[] = [];
    let oneRow = 0;
    for (const scrolled of [...down, ...[...down].reverse()]) {
      await scrollResults(page, scrolled);
      await page.waitForTimeout(150);
      const now = await headerState(page);
      const isFull =
        !now.pinned &&
        now.height === start.height &&
        Math.abs(now.top - (start.top - now.scrolled)) <= 1;
      const isOneRow = now.pinned && now.top === 0 && now.height < 70;
      if (isOneRow) oneRow += 1;
      if (now.searchBar || !(isFull || isOneRow)) wrong.push(now);
    }
    expect(wrong).toEqual([]);
    expect(oneRow).toBeGreaterThan(0);
  });
}

for (const width of SIDEWAYS) {
  for (const locale of LANGUAGES) {
    // A person scrolling on a sideways tablet wants the logo row to leave with
    // the finger, and cards that never jump.
    test(`sideways ${width} ${locale}: the logo row leaves with the scroll and the list does not jump`, async ({
      page,
    }) => {
      await openResults(page, width, locale);
      const banner = page.getByRole('banner');
      const card = firstCard(page);
      const full = (await banner.boundingBox())!.height;
      const start = await topOf(card);
      for (let scrolled = 8; scrolled <= full + 16; scrolled += 8) {
        await scrollList(page, scrolled);
        await expect
          .poll(async () => Math.round(start - (await topOf(card))))
          .toBe(scrolled);
      }
      await expect(banner).not.toBeInViewport();
      await scrollList(page, 0);
      await expect(banner).toBeInViewport({ ratio: 1 });
    });
  }
}

const coveredByJump = (page: Page) =>
  page.evaluate(() => {
    const jump = document.querySelector<HTMLElement>(
      '[data-testid="jump-to-top"]',
    )!;
    const over = jump.getBoundingClientRect();
    return [...document.querySelectorAll<HTMLElement>('button, a[href]')]
      .filter((other) => other !== jump)
      .filter((other) => {
        const rect = other.getBoundingClientRect();
        const x = Math.max(over.left, rect.left);
        const y = Math.max(over.top, rect.top);
        const width = Math.min(over.right, rect.right) - x;
        const height = Math.min(over.bottom, rect.bottom) - y;
        if (width <= 1 || height <= 1) return false;
        jump.style.visibility = 'hidden';
        const hit = document.elementFromPoint(x + width / 2, y + height / 2);
        jump.style.visibility = '';
        return other.contains(hit);
      })
      .map((other) => other.textContent);
  });

for (const width of [...UPRIGHT, ...SIDEWAYS]) {
  // A person who has scrolled a little on a tablet wants the way back to the top,
  // and at the end of the list it hides no button they need.
  test(`${width}: Jump to top is there after a small scroll and covers no button at the end of the list`, async ({
    page,
  }) => {
    await openResults(page, width);
    const jump = page.getByTestId('jump-to-top');
    const scrollTo = (to: number) =>
      page.evaluate((top) => {
        const list = document.querySelector('#search-container')!;
        if (list.scrollHeight > list.clientHeight) list.scrollTop = top;
        else window.scrollTo(0, top);
      }, to);
    await expect(jump).toHaveCount(0);
    await scrollTo(40);
    await expect(jump).toBeInViewport({ ratio: 1 });
    await scrollTo(700);
    await expect(jump).toBeInViewport({ ratio: 1 });
    await scrollToListEnd(page);
    await expect(jump).toBeInViewport({ ratio: 1 });
    await expect.poll(() => coveredByJump(page)).toEqual([]);
    await jump.tap();
    await expect(jump).toHaveCount(0);
    await expect(page.getByRole('banner')).toBeInViewport({ ratio: 1 });
  });
}

// A person on a sideways tablet wants the room for results, so the footer is one
// line.
test('sideways 1024: the footer is one line', async ({ page }) => {
  await openResults(page, 1024);
  const footer = page.getByRole('contentinfo');
  const copyright = (await footer.locator('p').boundingBox())!;
  const links = (await footer.getByRole('navigation').boundingBox())!;
  expect(links.y).toBeLessThan(copyright.y + copyright.height);
});

for (const width of [834, 1024]) {
  // A person typing with the keyboard up wants every suggestion within reach.
  test(`${width}: the suggestions end above the keyboard`, async ({ page }) => {
    await openResults(page, width);
    await box(page).tap();
    await box(page).fill('foo');
    await page.setViewportSize({ width, height: 400 });
    const list = page.getByRole('listbox').filter({ visible: true });
    await expect(list).toBeVisible();
    await expect
      .poll(async () => {
        const rect = (await list.boundingBox())!;
        return rect.y + rect.height;
      })
      .toBeLessThanOrEqual(400);
  });
}

for (const width of [834, 1024]) {
  // A person who must leave fast while the menu is open still has Safe Exit.
  test(`${width}: Safe Exit works with the menu open`, async ({ page }) => {
    await openResults(page, width);
    const exit = page.locator('[data-quick-exit]').filter({ visible: true });
    test.skip((await exit.count()) === 0, 'Safe Exit is off on this site');
    await page.getByRole('button', { name: 'Toggle navigation menu' }).tap();
    await expect(page.getByTestId('menu-tools')).toBeVisible();
    const floating = page.getByTestId('quick-exit-floating');
    await expect(floating).toBeVisible();
    await expectLeaves(page, floating);
  });
}

for (const width of UPRIGHT) {
  // A person who closes a pin card and returns to the list finds the list card
  // as it was, with its way to open the rest.
  test(`${width}: a closed pin card leaves the list card as it was`, async ({
    page,
  }) => {
    await openResults(page, width);
    const toggles = results(page).locator('[data-card-toggle]');
    await expect(toggles.first()).toBeVisible();
    const before = await toggles.count();
    await viewButton(page, /map/i).tap();
    const markers = getSearchMap(page).locator('.custom-marker');
    const card = page.getByTestId('pin-card');
    await expect(markers.first()).toBeVisible();
    for (let at = 0; at < Math.min(await markers.count(), 20); at++) {
      await markers.nth(at).dispatchEvent('click');
      await expect(card).toBeVisible({ timeout: SEARCH_NAV_TIMEOUT_MS });
      await expect(card.getByTestId('pin-card-description')).toHaveCount(0);
      let y = 160;
      await expect(async () => {
        y += 40;
        await getSearchMap(page).click({ position: { x: 40, y } });
        await expect(card).toBeHidden({ timeout: 1000 });
      }, 'a tap beside the pins closes the card').toPass({ intervals: [0] });
    }
    await viewButton(page, /list/i).tap();
    await expect(toggles).toHaveCount(before);
  });
}

// A person who scrolls a little on an upright tablet sees no gap with list text
// showing above the toolbar.
test('834: the toolbar follows a header that has scrolled away', async ({
  page,
}) => {
  await openResults(page, 834);
  await page.evaluate(() => window.scrollTo(0, 100));
  await expect
    .poll(() =>
      page.evaluate(() => {
        const header = document.getElementById('app-header')!;
        const row = document.querySelector(
          '[data-testid="search-toolbar-row"]',
        )!;
        return (
          row.getBoundingClientRect().top -
          Math.max(header.getBoundingClientRect().bottom, 0)
        );
      }),
    )
    .toBeLessThan(2);
});

// A person who looks at the map and comes back finds the toolbar as they left
// it, not laid over the first card.
test('834: a visit to the map does not leave the toolbar over the list', async ({
  page,
}) => {
  await openResults(page, 834);
  await page.evaluate(() => window.scrollTo(0, 40));
  const row = page.getByTestId('search-toolbar-row');
  await expect(row).not.toHaveAttribute('data-compact');
  await viewButton(page, /map/i).tap();
  await viewButton(page, /list/i).tap();
  await expect(results(page)).toBeVisible();
  await page.waitForTimeout(500);
  await expect(row).not.toHaveAttribute('data-compact');
});

const selectedPin = async (page: Page) => {
  const map = page.locator('[data-selected-pixel]');
  await expect(map).toHaveCount(1);
  const [x, y] = (await map.getAttribute('data-selected-pixel'))!
    .split(',')
    .map(Number);
  const box = (await map.boundingBox())!;
  return { x: box.x + x, y: box.y + y };
};

const PIN_IN_SIGHT_PX = 12;

const tapLowestPin = async (page: Page) => {
  const map = getSearchMap(page);
  await expect(map).toHaveAttribute('data-map-ready', 'true', {
    timeout: SEARCH_NAV_TIMEOUT_MS,
  });
  const markers = map.locator('.custom-marker');
  const lowestInMap = await map.evaluate((element, edge) => {
    const box = element.getBoundingClientRect();
    const viewBar = document.querySelector(
      '[data-testid="results-view-toggle"]',
    )!;
    const bottom = Math.min(box.bottom, viewBar.getBoundingClientRect().top);
    const tops = [...element.querySelectorAll('.custom-marker')].map(
      (marker) => {
        const {
          top,
          left,
          right,
          bottom: end,
        } = marker.getBoundingClientRect();
        const isInside =
          left > box.left + edge &&
          right < box.right - edge &&
          top > box.top + edge &&
          end < bottom - edge;
        return isInside ? top : 0;
      },
    );
    return tops.indexOf(Math.max(...tops));
  }, PIN_IN_SIGHT_PX);
  const lowest = markers.nth(lowestInMap);
  const before = (await lowest.boundingBox())!;
  await lowest.dispatchEvent('click');
  return { x: before.x + before.width / 2, y: before.y + before.height / 2 };
};

const expectPinClearOfCard = async (page: Page) => {
  await expect
    .poll(async () => {
      const card = (await page.getByTestId('pin-card').boundingBox())!;
      const pin = await selectedPin(page);
      const isCovered =
        pin.x >= card.x &&
        pin.x <= card.x + card.width &&
        pin.y >= card.y &&
        pin.y <= card.y + card.height;
      const { width, height } = page.viewportSize()!;
      const isOnScreen =
        pin.x > 0 && pin.x < width && pin.y > 0 && pin.y < height;
      return isOnScreen && !isCovered;
    })
    .toBe(true);
};

for (const width of [390, ...UPRIGHT]) {
  // A person who taps a pin reads about it and still sees where it is.
  test(`map ${width}: the tapped pin stays marked and clear of its card`, async ({
    page,
  }) => {
    await openResults(page, width);
    await openMap(page);
    const tapped = await tapLowestPin(page);
    await page.mouse.move(0, 0);
    await expectPinClearOfCard(page);
    if (width < UPRIGHT[0]) {
      await page.waitForTimeout(1000);
      const pin = await selectedPin(page);
      expect(Math.hypot(pin.x - tapped.x, pin.y - tapped.y)).toBeLessThan(8);
    }
  });
}

for (const width of UPRIGHT) {
  // A person who scrolls the card to read the rest still sees their pin and the
  // name of the service.
  test(`map ${width}: a scrolled pin card keeps its pin and title in sight`, async ({
    page,
  }) => {
    await openResults(page, width);
    await openMap(page);
    await tapLowestPin(page);
    const card = page.getByTestId('pin-card');
    await expect(card.getByTestId('card-details')).toBeVisible();
    await expectPinClearOfCard(page);
    const title = card.locator('[data-component-id="resourceName"]');
    await card.evaluate((element) => element.scrollTo(0, element.scrollHeight));
    await expect
      .poll(async () => {
        const top = (await card.boundingBox())!.y;
        return Math.round((await title.boundingBox())!.y - top);
      })
      .toBeLessThan(24);
    await expect(title).toBeInViewport();
  });
}

const moveMap: Record<string, (page: Page) => Promise<void>> = {
  pan: async (page) => {
    const map = (await getSearchMap(page).boundingBox())!;
    const start = { x: map.x + 30, y: map.y + map.height / 2 };
    await page.mouse.move(start.x, start.y);
    await page.mouse.down();
    await page.mouse.move(start.x + 120, start.y - 160, { steps: 12 });
    await page.waitForTimeout(200);
    await page.mouse.up();
  },
  wheel: async (page) => {
    const map = (await getSearchMap(page).boundingBox())!;
    await page.mouse.move(map.x + 30, map.y + map.height / 2);
    await page.mouse.wheel(0, -400);
  },
  'zoom button': (page) =>
    page.getByRole('button', { name: 'Zoom in' }).click(),
};

const cameraOf = async (page: Page) => {
  const map = getSearchMap(page);
  await expect(map).toHaveAttribute('data-map-ready', 'true', {
    timeout: SEARCH_NAV_TIMEOUT_MS,
  });
  return `${await map.getAttribute('data-map-center')} ${await map.getAttribute('data-map-zoom')}`;
};

const selectedPins = (page: Page) => page.locator('[data-selected-pixel]');
const openListCards = (page: Page) =>
  results(page).locator('[data-card-toggle][aria-expanded="true"]');

for (const width of [390, 834]) {
  for (const [way, move] of Object.entries(moveMap)) {
    // A person who reads a pin's card and then looks around the map wants the
    // card out of the way, and the map left where they moved it.
    test(`map ${width}: a ${way} by a person closes the pin card`, async ({
      page,
    }) => {
      await openResults(page, width);
      await openMap(page);
      await tapLowestPin(page);
      await page.mouse.move(0, 0);
      await page.waitForTimeout(1500);
      await expect(page.getByTestId('pin-card')).toBeVisible();
      const before = await cameraOf(page);
      await move(page);
      await expect(page.getByTestId('pin-card')).toHaveCount(0);
      await expect(selectedPins(page)).toHaveCount(0);
      await page.waitForTimeout(1000);
      const left = await cameraOf(page);
      expect(left).not.toBe(before);
      await page.waitForTimeout(1500);
      expect(await cameraOf(page)).toBe(left);
    });
  }
}

for (const [way, move] of Object.entries(moveMap)) {
  // Beside the list a tapped pin opens its card there: the same move closes it.
  test(`1280: a ${way} by a person closes the card a pin opened`, async ({
    page,
  }) => {
    await openResults(page, 1280);
    await tapLowestPin(page);
    await page.mouse.move(0, 0);
    await page.waitForTimeout(1500);
    await expect(openListCards(page)).toHaveCount(1);
    await move(page);
    await expect(openListCards(page)).toHaveCount(0);
    await expect(selectedPins(page)).toHaveCount(0);
    await page.waitForTimeout(1000);
    const left = await cameraOf(page);
    await page.waitForTimeout(1500);
    expect(await cameraOf(page)).toBe(left);
  });
}

// A person reading a card they opened in the list looks at the map around its
// pin: the card they read stays open and its pin stays marked.
test('1280: a pan keeps a card open that was opened in the list', async ({
  page,
}) => {
  await openResults(page, 1280);
  await firstCard(page).locator('[data-card-toggle]').click();
  await expect(openListCards(page)).toHaveCount(1);
  await expect(selectedPins(page)).toHaveCount(1);
  await page.waitForTimeout(1500);
  await moveMap.pan(page);
  await page.waitForTimeout(500);
  await expect(openListCards(page)).toHaveCount(1);
  await expect(selectedPins(page)).toHaveCount(1);
});

// A person taps one pin after the other: each time the pin they tapped is the one
// that is marked, also when its service has more addresses.
test('1280: a tapped pin is the one that lights up', async ({ page }) => {
  test.skip(!hasWashingtonV2Data(), 'needs the Washington v2 data');
  test.slow();
  await openPlace(page, 1280, {
    location: 'Yakima, Washington',
    coords: '-120.5059,46.6021',
  });
  const markers = getSearchMap(page).locator('.custom-marker');
  await cameraOf(page);
  const count = await markers.count();
  expect(count).toBeGreaterThan(10);
  const wrong: string[] = [];
  for (let i = 0; i < count; i++) {
    const marker = markers.nth(i);
    await marker.dispatchEvent('click');
    await page.waitForTimeout(300);
    await cameraOf(page);
    const pin = await selectedPin(page);
    const tapped = (await marker.boundingBox())!;
    const distance = Math.hypot(
      pin.x - tapped.x - tapped.width / 2,
      pin.y - tapped.y - tapped.height / 2,
    );
    if (distance > 4) {
      wrong.push(
        `${await marker.getAttribute('aria-label')}: ${Math.round(distance)} px`,
      );
    }
  }
  expect(wrong).toEqual([]);
});

for (const width of SIDEWAYS) {
  // A person beside the list taps a pin and can tell which one they are reading.
  test(`${width}: the tapped pin stays marked while its card is open`, async ({
    page,
  }) => {
    await openResults(page, width);
    await tapLowestPin(page);
    await page.mouse.move(0, 0);
    await expect(results(page).locator('[aria-expanded="true"]')).toHaveCount(
      1,
    );
    await selectedPin(page);
  });
}

const SEARCHED_PLACES: ({ kind: string } & Record<string, string>)[] = [
  {
    kind: 'a street',
    location: 'Seattle Slew Run, Yakima, Washington 98908',
    coords: '-120.6187,46.6052',
  },
  {
    kind: 'a town',
    location: 'Seattle, Washington',
    coords: '-122.3321,47.6062',
    region: 'place:5363000',
  },
  {
    kind: 'a county',
    location: 'King County, Washington',
    coords: '-121.8,47.49',
    region: 'county:53033',
  },
];

async function openPlace(
  page: Page,
  width: number,
  params: Record<string, string>,
) {
  test.skip(!tenant.areaSearch, 'v2 tenants only');
  await page.setViewportSize({ width, height: 900 });
  const base = baseURL.endsWith('/') ? baseURL : `${baseURL}/`;
  const query = new URLSearchParams({
    query: tenant.broadQuery,
    query_type: 'text',
    ...params,
  });
  await page.goto(new URL(`${LOCALE}/search?${query}`, base).href, {
    waitUntil: 'domcontentloaded',
  });
  await waitForSearchResultsSettled(page);
  if (width < 768) await openMap(page);
}

const sentence = (page: Page) =>
  page.getByTestId('search-serving-sentence').filter({ visible: true });

const wordsBetweenPlaceAndRadius = (page: Page) =>
  sentence(page).evaluate((node) => {
    const place = node.querySelector('[data-place] button')!;
    const radius = node.querySelector('button[role="combobox"]')!;
    const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
    let words = '';
    while (walker.nextNode()) {
      const text = walker.currentNode;
      const parent = text.parentElement!;
      if (parent.closest('button, label, .sr-only')) continue;
      const after =
        place.compareDocumentPosition(text) & Node.DOCUMENT_POSITION_FOLLOWING;
      const before =
        radius.compareDocumentPosition(text) & Node.DOCUMENT_POSITION_PRECEDING;
      if (after && before) words += ` ${text.textContent}`;
    }
    return words;
  });

for (const width of [390, 834, 1280]) {
  for (const { kind, ...params } of SEARCHED_PLACES) {
    // A person reading where the results come from needs a plain word between
    // the blue place and the blue radius, or the two read as one long link.
    test(`${width}: a plain word stands between ${kind} and the radius`, async ({
      page,
    }) => {
      await openPlace(page, width, { ...params, distance: '25' });
      await expect
        .poll(() => wordsBetweenPlaceAndRadius(page), {
          timeout: SEARCH_NAV_TIMEOUT_MS,
        })
        .toMatch(/[a-z]{3,}/i);
    });
  }
}

// A person on a small tablet checks which place was searched, so the place
// gets the room that "Results serving" took.
test('768: the searched place is readable beside the radius', async ({
  page,
}) => {
  await openPlace(page, 768, { ...SEARCHED_PLACES[0], distance: '25' });
  const place = sentence(page).locator('[data-place] button');
  await expect(place).toBeVisible({ timeout: SEARCH_NAV_TIMEOUT_MS });
  await expect
    .poll(async () => (await place.boundingBox())!.width)
    .toBeGreaterThan(200);
  await expect(sentence(page)).toContainText('Results serving');
  expect(
    (await sentence(page).getByText('Results serving').boundingBox())!.width,
  ).toBeLessThanOrEqual(1);
});

for (const width of [390, ...UPRIGHT, ...SIDEWAYS, 1280]) {
  // A person far down the list finds the way back up at the bottom right of
  // the cards, with no bar across the list that takes room from them.
  test(`${width}: Jump to top sits bottom right with no bar behind it`, async ({
    page,
  }) => {
    await openResults(page, width);
    await page.evaluate(() => {
      const list = document.querySelector('#search-container')!;
      if (list.scrollHeight > list.clientHeight) list.scrollTop = 1200;
      else window.scrollTo(0, 1200);
    });
    const jump = page.getByTestId('jump-to-top');
    await expect(jump).toBeInViewport({ ratio: 1 });
    const button = (await jump.boundingBox())!;
    const list = (await results(page).boundingBox())!;
    expect(list.x + list.width - (button.x + button.width)).toBeLessThan(32);
    expect(
      await jump.evaluate((node) => {
        const around = node.parentElement!;
        return {
          height: around.getBoundingClientRect().height,
          fill: getComputedStyle(around).backgroundColor,
        };
      }),
    ).not.toMatchObject({ fill: 'rgb(255, 255, 255)' });
  });
}

for (const width of [...UPRIGHT, ...SIDEWAYS]) {
  // A person who answers a question on a low screen can press Continue; Jump to
  // top stands clear of it.
  test(`${width}: Jump to top stands clear of Continue`, async ({ page }) => {
    await openResults(page, width);
    await page.setViewportSize({ width, height: 500 });
    await page.reload();
    await waitForSearchResultsSettled(page);
    const question = visible(page, 'search-refine-question').first();
    await expect(question).toBeVisible({ timeout: SEARCH_NAV_TIMEOUT_MS });
    const toggle = question.getByTestId('refine-toggle');
    if ((await toggle.getAttribute('aria-expanded')) === 'false') {
      await toggle.tap();
    }
    await question
      .getByTestId('option-card')
      .locator('button[aria-pressed="false"]')
      .first()
      .tap();
    await scrollResults(page, 40);

    const proceed = visible(page, 'refine-continue');
    const jump = page.getByTestId('jump-to-top');
    await expect(proceed).toBeInViewport({ ratio: 1 });
    await expect(jump).toBeInViewport({ ratio: 1 });
    await expect
      .poll(async () => {
        const button = (await jump.boundingBox())!;
        const answer = (await proceed.boundingBox())!;
        return (
          answer.y + answer.height <= button.y ||
          answer.y >= button.y + button.height
        );
      })
      .toBe(true);
  });
}

for (const width of [...SIDEWAYS, 1280]) {
  // A person who taps a result beside Jump to top opens the result; the empty
  // room around the button lets the tap through.
  test(`${width}: the room beside Jump to top lets a tap through`, async ({
    page,
  }) => {
    await openResults(page, width);
    await scrollResults(page, 1200);
    const jump = page.getByTestId('jump-to-top');
    await expect(jump).toBeInViewport({ ratio: 1 });
    expect(
      await jump.evaluate((node) => {
        const { x, y, height } = node.getBoundingClientRect();
        const beside = document.elementFromPoint(x - 40, y + height / 2);
        return beside === node.parentElement;
      }),
    ).toBe(false);
  });
}

const safeExits = (page: Page) =>
  page.locator('[data-quick-exit]').filter({ visible: true });

const scrollList = (page: Page, top: number) =>
  results(page).evaluate((list, to) => {
    list.scrollTop = to;
  }, top);

for (const width of SIDEWAYS) {
  // A person scrolling on a sideways tablet gets the whole screen for results,
  // and Safe Exit moves into the bar that stays.
  test(`sideways ${width}: the header leaves and Safe Exit takes the place of Print and Share`, async ({
    page,
  }) => {
    await openResults(page, width);
    test.skip((await safeExits(page).count()) === 0, 'Safe Exit is off');
    for (const button of printAndShare(page)) {
      await expect(button).toBeInViewport({ ratio: 1 });
    }
    await scrollList(page, 600);
    await expect(page.getByRole('banner')).not.toBeInViewport();
    await expect(safeExits(page)).toHaveCount(1);
    await expect(safeExits(page)).toBeInViewport({ ratio: 1 });
    await expect(visible(page, 'print-directory-btn')).toHaveCount(0);
    await scrollList(page, 0);
    await expect(page.getByRole('banner')).toBeInViewport({ ratio: 1 });
    for (const button of printAndShare(page)) {
      await expect(button).toBeInViewport({ ratio: 1 });
    }
    await scrollList(page, 600);
    const inToolbar = page.getByTestId('quick-exit-toolbar');
    await expect(inToolbar).toBeVisible();
    await expectLeaves(page, inToolbar);
  });

  // A person on a sideways tablet sees the map without the legend over it, and
  // opens the legend when they want it.
  test(`sideways ${width}: the map legend starts hidden and opens`, async ({
    page,
  }) => {
    await openResults(page, width);
    const legend = page.getByTestId('map-legend');
    const opener = page.getByRole('button', { name: 'Map legend' });
    await expect(opener).toBeVisible({ timeout: SEARCH_NAV_TIMEOUT_MS });
    await expect(legend).toBeHidden();
    await opener.tap();
    await expect(legend).toBeVisible();
  });
}

const OVERLAYS = [
  {
    name: 'the filters',
    open: (page: Page) => visible(page, 'toolbar-filter').tap(),
    panel: (page: Page) => page.getByRole('dialog'),
  },
  {
    name: 'Matches',
    open: (page: Page) => visible(page, 'matches-select').tap(),
    panel: (page: Page) => page.getByRole('listbox'),
  },
];

for (const width of [834, 1024]) {
  for (const overlay of OVERLAYS) {
    // A person who must leave fast with a panel open finds one Safe Exit, at
    // the top right where it always is, and not one that looks like the way
    // out of the panel.
    test(`${width}: with ${overlay.name} open, one Safe Exit stays top right`, async ({
      page,
    }) => {
      await openResults(page, width);
      test.skip((await safeExits(page).count()) === 0, 'Safe Exit is off');
      const usual = (await safeExits(page).boundingBox())!;
      await overlay.open(page);
      await expect(overlay.panel(page)).toBeVisible();
      await expect(safeExits(page)).toHaveCount(1);
      const now = (await safeExits(page).boundingBox())!;
      expect(
        Math.abs(now.x + now.width - (usual.x + usual.width)),
      ).toBeLessThan(8);
      expect(Math.abs(now.y - usual.y)).toBeLessThan(8);
      await expectLeaves(page, safeExits(page));
    });
  }
}

const UPRIGHT_SCREENS = [
  { width: 768, height: 1024 },
  { width: 834, height: 1112 },
];
const PRESSES = 10;

const pinMarkOf = (page: Page, index: number) =>
  getSearchMap(page).evaluate((map, at) => {
    const frame = map.getBoundingClientRect();
    const pin = map
      .querySelectorAll('.custom-marker')
      [at].getBoundingClientRect();
    const selected = document.querySelectorAll('[data-selected-pixel]');
    const [x, y] = (
      selected[0]?.getAttribute('data-selected-pixel') ?? 'NaN,NaN'
    )
      .split(',')
      .map(Number);
    const covering = [...document.querySelectorAll('[data-map-control]')]
      .map((control) => control.getBoundingClientRect())
      .filter(
        (box) =>
          box.width > box.height &&
          box.top + box.height / 2 < frame.top + frame.height / 2,
      );
    const freeTop = Math.max(frame.top, ...covering.map((box) => box.bottom));
    const card = map.querySelector('.pin-card-popup-result');
    const freeBottom = card?.getBoundingClientRect().top ?? frame.bottom;
    const pinX = pin.x + pin.width / 2;
    const pinY = pin.y + pin.height / 2;
    return {
      marks: selected.length,
      fromPin: Math.round(Math.hypot(frame.x + x - pinX, frame.y + y - pinY)),
      offAcross: Math.round(Math.abs(pinX - (frame.left + frame.width / 2))),
      offDown: Math.round(Math.abs(pinY - (freeTop + freeBottom) / 2)),
    };
  }, index);

const pinsInReach = (page: Page) =>
  getSearchMap(page).evaluate((map) =>
    [...map.querySelectorAll('.custom-marker')].flatMap((marker, index) => {
      const box = marker.getBoundingClientRect();
      const x = box.x + box.width / 2;
      const y = box.y + box.height / 2;
      const hit = document.elementFromPoint(x, y);
      return hit?.classList.contains('maplibregl-canvas')
        ? [{ index, x, y }]
        : [];
    }),
  );

for (const { width, height } of UPRIGHT_SCREENS) {
  // A person goes through the pins one after the other, without closing a card in
  // between: each press marks that pin and brings it to the middle of the map.
  test(`map ${width}x${height}: a press from pin to pin marks the new pin and centers it`, async ({
    page,
  }, testInfo) => {
    test.slow();
    await openResults(page, width);
    await page.setViewportSize({ width, height });
    await openMap(page);
    const pressed: number[] = [];
    const wrong: string[] = [];
    for (let press = 1; press <= PRESSES; press++) {
      await cameraOf(page);
      const inReach = (await pinsInReach(page)).filter(
        (pin) => pin.index !== pressed.at(-1),
      );
      const target =
        inReach.find((pin) => !pressed.includes(pin.index)) ?? inReach[0];
      expect(target, `a pin to press at press ${press}`).toBeTruthy();
      pressed.push(target.index);
      await page.touchscreen.tap(target.x, target.y);
      await page.waitForTimeout(1500);
      await cameraOf(page);
      const mark = await pinMarkOf(page, target.index);
      await page.screenshot({
        path: testInfo.outputPath(`press-${press}.png`),
      });
      if (
        mark.marks !== 1 ||
        !(mark.fromPin <= 4) ||
        mark.offAcross > 12 ||
        mark.offDown > 24
      ) {
        wrong.push(`press ${press}: ${JSON.stringify(mark)}`);
      }
    }
    expect(wrong).toEqual([]);
  });
}
