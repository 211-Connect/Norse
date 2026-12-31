import type { Locator, Page } from '@playwright/test';

import { baseURL } from '../playwright.config';
import {
  getCurrentTenant,
  isOrganizationSearchEnabledForCurrentTenant,
} from './fixtures/tenants';
import {
  expect,
  getSearchMap,
  getFilterContainer,
  isLocationRequired,
  LOCALE,
  test,
} from './helpers';
import {
  AUTOCOMPLETE_TIMEOUT_MS,
  KEYBOARD_UI_STABILITY_MS,
  SEARCH_NAV_TIMEOUT_MS,
  UI_SHELL_TIMEOUT_MS,
} from './timeouts';

/**
 * The suggestion list of the v2 search box: on the results page (a second
 * search shows the same list as the home page) and its groups. Skips for
 * tenants without v2 search.
 */

const tenant = getCurrentTenant();
const PHONE = { width: 390, height: 844 };
const DESKTOP = { width: 1280, height: 900 };
const OPTIONS_PER_GROUP = 3;

async function openResults(
  page: Page,
  topic: Record<string, string> = { query: tenant.broadQuery },
) {
  const base = baseURL.endsWith('/') ? baseURL : `${baseURL}/`;
  const url = new URL(`${LOCALE}/search`, base);
  for (const [key, value] of Object.entries(topic)) {
    url.searchParams.set(key, value);
  }
  url.searchParams.set('coords', '-122.33,47.60');
  url.searchParams.set('distance', '10');
  await page.goto(url.href, { waitUntil: 'networkidle' });
  test.skip(
    !(await page.getByTestId('search-inline-input').isVisible()),
    'tenant has no v2 search',
  );
}

async function openLanding(page: Page) {
  const base = baseURL.endsWith('/') ? baseURL : `${baseURL}/`;
  await page.goto(new URL(`${LOCALE}/find`, base).href, {
    waitUntil: 'networkidle',
  });
  test.skip(
    !(await page.getByTestId('landing-input').isVisible()),
    'tenant has no v2 search',
  );
}

const suggestionList = (page: Page) =>
  page.getByTestId('search-need-suggestions').getByRole('listbox');
const groupsOf = (list: Locator) => list.getByRole('group');
const optionsOf = (group: Locator) =>
  group.locator('[role=option]:not([data-more-row])');
const moreRowsOf = (list: Locator) => list.locator('[data-more-row]');
const showMoreControls = (page: Page) =>
  page.getByTestId('search-need-suggestions-more');
const visibleCallLinks = (page: Page) =>
  page.getByTestId('always-on-911-link').filter({ visible: true });
const isGray = ([red, green, blue]: number[]) =>
  Math.abs(red - green) <= 30 && Math.abs(green - blue) <= 30;
const channelsOf = (element: Locator) =>
  element.evaluate((node) =>
    getComputedStyle(node.querySelector('span') ?? node)
      .color.match(/\d+/g)!
      .slice(0, 3)
      .map(Number),
  );

async function settledTop(locator: Locator) {
  let previous = Number.NaN;
  await expect
    .poll(
      async () => {
        const current = (await locator.boundingBox())!.y;
        const stable = current === previous;
        previous = current;
        return stable;
      },
      { intervals: [250] },
    )
    .toBe(true);
  return previous;
}

async function settledBox(locator: Locator) {
  let previous = '';
  await expect
    .poll(
      async () => {
        const current = JSON.stringify(await locator.boundingBox());
        const stable = current === previous;
        previous = current;
        return stable;
      },
      { intervals: [250] },
    )
    .toBe(true);
  return (await locator.boundingBox())!;
}

async function settledScrollTop(list: Locator) {
  let previous = -1;
  await expect
    .poll(
      async () => {
        const current = await list.evaluate((el) => el.scrollTop);
        const stable = current === previous;
        previous = current;
        return stable;
      },
      { intervals: [150] },
    )
    .toBe(true);
}

async function expectCappedGroups(list: Locator) {
  const groups = groupsOf(list);
  await expect(groups.first()).toBeVisible({
    timeout: AUTOCOMPLETE_TIMEOUT_MS,
  });
  for (const group of await groups.all()) {
    expect(await optionsOf(group).count()).toBeLessThanOrEqual(
      OPTIONS_PER_GROUP,
    );
  }
}

for (const viewport of [DESKTOP, PHONE]) {
  test.describe(`v2 results page suggestions at ${viewport.width}px`, () => {
    test.use({ viewport, hasTouch: viewport === PHONE });

    test('a second search shows the suggestion list under the box', async ({
      page,
    }) => {
      await openResults(page);
      const input = page.getByTestId('search-inline-input');
      await expect(page.locator('[data-search-result]').first()).toBeVisible({
        timeout: SEARCH_NAV_TIMEOUT_MS,
      });
      await input.click();
      await input.fill(tenant.broadQuery.slice(0, 4));

      const list = suggestionList(page);
      await expect(list).toBeVisible({ timeout: AUTOCOMPLETE_TIMEOUT_MS });
      await expect(list.getByRole('option').first()).toBeVisible();
    });

    test('the list opens over the page and moves no result', async ({
      page,
    }) => {
      await openResults(page);
      const result = page.getByTestId('resource-link').first();
      await expect(result).toBeVisible({ timeout: SEARCH_NAV_TIMEOUT_MS });
      const input = page.getByTestId('search-inline-input');
      await input.click();
      const before = await settledTop(result);
      await input.fill(tenant.broadQuery.slice(0, 4));
      await expect(suggestionList(page)).toBeVisible({
        timeout: AUTOCOMPLETE_TIMEOUT_MS,
      });
      expect(
        Math.abs((await result.boundingBox())!.y - before),
      ).toBeLessThanOrEqual(1);
    });

    test('a pick on a topic link drops the old topic and keeps the place', async ({
      page,
    }) => {
      await openResults(page, { taxonomy: 'BD-1800.2000' });
      const input = page.getByTestId('search-inline-input');
      await input.click();
      await input.fill(tenant.broadQuery.slice(0, 4));
      const option = suggestionList(page).getByRole('option').first();
      await expect(option).toBeVisible({ timeout: AUTOCOMPLETE_TIMEOUT_MS });
      await option.click();

      await expect
        .poll(() => new URL(page.url()).searchParams.get('query'), {
          timeout: SEARCH_NAV_TIMEOUT_MS,
        })
        .not.toBeNull();
      const picked = new URL(page.url()).searchParams;
      expect(picked.get('taxonomy')).toBeNull();
      expect(picked.get('coords')).toBe('-122.33,47.6');
      expect(picked.get('distance')).toBe('10');
    });

    // A person typing wants the call buttons at hand and the list below the box, not over the place line on a phone.
    test('the call buttons stay clear of the box and the list opens directly below it', async ({
      page,
    }) => {
      await openResults(page);
      await expect(page.locator('[data-search-result]').first()).toBeVisible({
        timeout: SEARCH_NAV_TIMEOUT_MS,
      });
      const input = page.getByTestId('search-inline-input');
      await input.click();
      await input.fill(tenant.broadQuery.slice(0, 4));
      const list = suggestionList(page);
      await expect(list).toBeVisible({ timeout: AUTOCOMPLETE_TIMEOUT_MS });
      const calls = visibleCallLinks(page);
      await expect(calls.first()).toBeVisible();

      const inputBox = await settledBox(input);
      for (const call of await calls.all()) {
        const callBox = (await call.boundingBox())!;
        if (page.viewportSize()!.width < 768) {
          expect(callBox.y + callBox.height).toBeLessThanOrEqual(
            inputBox.y + 1,
          );
        } else {
          expect(callBox.x).toBeGreaterThanOrEqual(inputBox.x + inputBox.width);
          expect(callBox.y).toBeLessThan(inputBox.y + inputBox.height);
        }
      }
      const listBox = await settledBox(list);
      const above =
        page.viewportSize()!.width < 768
          ? await settledBox(
              page
                .getByTestId('search-serving-sentence')
                .filter({ visible: true }),
            )
          : inputBox;
      const gap = listBox.y - (above.y + above.height);
      expect(gap).toBeGreaterThanOrEqual(0);
      expect(gap).toBeLessThanOrEqual(12);
    });

    test('scrolling the suggestion list keeps the box open and focused', async ({
      page,
    }) => {
      await openResults(page);
      await expect(page.locator('[data-search-result]').first()).toBeVisible({
        timeout: SEARCH_NAV_TIMEOUT_MS,
      });
      const input = page.getByTestId('search-inline-input');
      await input.click();
      await input.fill(tenant.broadQuery.slice(0, 2));
      const list = suggestionList(page);
      await expect(list).toBeVisible({ timeout: AUTOCOMPLETE_TIMEOUT_MS });
      const more = showMoreControls(page);
      while (await more.count()) {
        const options = await list.getByRole('option').count();
        const controls = await more.count();
        await more.first().click();
        await expect
          .poll(() => list.getByRole('option').count())
          .toBeGreaterThan(options);
        await expect.poll(() => more.count()).toBeLessThan(controls);
      }
      await expect
        .poll(() => list.evaluate((el) => el.scrollHeight - el.clientHeight))
        .toBeGreaterThan(0);

      const openHeight = (await settledBox(input)).height;
      const range = await list.evaluate(
        (el) => el.scrollHeight - el.clientHeight,
      );
      await list.hover();
      for (const delta of [range / 2, range, -range / 2, -range]) {
        await page.mouse.wheel(0, delta);
        await settledScrollTop(list);
      }

      await expect(input).toBeFocused();
      await expect(list).toBeVisible();
      expect((await input.boundingBox())!.height).toBeGreaterThanOrEqual(
        openHeight - 1,
      );
    });

    test('a picked suggestion opens its results and closes the list', async ({
      page,
    }) => {
      await openResults(page);
      const input = page.getByTestId('search-inline-input');
      await input.click();
      await input.fill(tenant.broadQuery.slice(0, 4));
      const list = suggestionList(page);
      const first = list.getByRole('option').first();
      await expect(first).toBeVisible({ timeout: AUTOCOMPLETE_TIMEOUT_MS });
      const before = page.url();
      await first.click();
      await expect(list).toBeHidden({ timeout: SEARCH_NAV_TIMEOUT_MS });
      await expect.poll(() => page.url()).not.toBe(before);
    });

    test('Enter with no highlighted suggestion still runs the typed search', async ({
      page,
    }) => {
      await openResults(page);
      const input = page.getByTestId('search-inline-input');
      await input.click();
      await input.fill('zzqxv unmatched words');
      await input.press('Enter');
      await expect
        .poll(() => new URL(page.url()).searchParams.get('query'), {
          timeout: SEARCH_NAV_TIMEOUT_MS,
        })
        .toBe('zzqxv unmatched words');
    });
  });
}

test.describe('v2 suggestion groups at 1280px', () => {
  test.use({ viewport: DESKTOP });

  test('each group shows at most 3 options and every group header is in view', async ({
    page,
  }) => {
    await openLanding(page);
    await page.getByTestId('landing-input').fill(tenant.broadQuery);
    const list = suggestionList(page);
    await expect(list).toBeVisible({ timeout: AUTOCOMPLETE_TIMEOUT_MS });
    await expectCappedGroups(list);

    const groups = await groupsOf(list).all();
    for (const group of groups) {
      const headerId = await group.getAttribute('aria-labelledby');
      if (!headerId) continue;
      await expect(page.locator(`[id="${headerId}"]`)).toBeInViewport();
    }
  });

  test('each group with more options ends with its own gray Show more row, and a click lists more of that group in place', async ({
    page,
  }) => {
    await openLanding(page);
    await page.getByTestId('landing-input').fill(tenant.broadQuery);
    const list = suggestionList(page);
    await expect(list).toBeVisible({ timeout: AUTOCOMPLETE_TIMEOUT_MS });
    await expectCappedGroups(list);
    const rows = moreRowsOf(list);
    const hasMore = await showMoreControls(page)
      .first()
      .waitFor({ state: 'visible', timeout: AUTOCOMPLETE_TIMEOUT_MS })
      .then(
        () => true,
        () => false,
      );
    test.skip(!hasMore, 'no group has more than 3 suggestions here');

    await expect(rows.first()).toBeVisible();
    const group = groupsOf(list)
      .filter({ has: page.locator('[data-more-row]') })
      .first();
    const row = group.locator('[data-more-row]');
    await expect(row).toHaveCount(1);
    const headerId = (await group.getAttribute('aria-labelledby'))!;
    const sameGroup = page.locator(
      `[role="group"][aria-labelledby="${headerId}"]`,
    );
    const lastOption = optionsOf(group).last();
    expect(isGray(await channelsOf(row))).toBe(true);
    const rowBox = (await row.boundingBox())!;
    const lastBox = (await lastOption.boundingBox())!;
    expect(Math.abs(rowBox.x - lastBox.x)).toBeLessThanOrEqual(1);
    expect(Math.abs(rowBox.height - lastBox.height)).toBeLessThanOrEqual(2);
    expect(rowBox.y).toBeGreaterThanOrEqual(lastBox.y + lastBox.height - 1);

    const shownBefore = await optionsOf(group).allTextContents();
    await row.click();
    await expect
      .poll(() => optionsOf(sameGroup).count())
      .toBeGreaterThan(shownBefore.length);
    await expect(sameGroup.locator('[data-more-row]')).toHaveCount(0);
    const shownAfter = await optionsOf(sameGroup).allTextContents();
    expect(shownAfter.slice(0, shownBefore.length)).toEqual(shownBefore);
  });

  test.describe('organizations', () => {
    test.skip(
      !isOrganizationSearchEnabledForCurrentTenant(),
      'Organization search is not enabled for this tenant (e2e/fixtures/tenants.ts)',
    );

    // A person who types an organization's name can find it in the suggestions.
    test('a typed organization name lists it in the last group, after the other groups', async ({
      page,
    }) => {
      const organization = tenant.organization!;
      await openLanding(page);
      await page.getByTestId('landing-input').fill(organization.name);
      const list = suggestionList(page);
      await expect(list).toBeVisible({ timeout: AUTOCOMPLETE_TIMEOUT_MS });
      const match = list
        .getByRole('option')
        .filter({ hasText: organization.name });
      await expect(match.first()).toBeVisible();
      const groups = await groupsOf(list).all();
      const last = groups[groups.length - 1];
      await expect(
        optionsOf(last).filter({ hasText: organization.name }).first(),
      ).toBeVisible();
      if (groups.length > 1) await expectCappedGroups(list);
    });

    // Fails 2026-12-24 (Norse ac7337924, Norse-API bc6fc22d): an organization cannot be picked from the suggestions. Also fails on development; cause not examined.
    test('picking an organization on the results page scopes the search to it', async ({
      page,
    }) => {
      const organization = tenant.organization!;
      await page.setViewportSize(DESKTOP);
      await openResults(page);
      const input = page.getByTestId('search-inline-input');
      await input.click();
      await input.fill(organization.name);
      const option = suggestionList(page)
        .getByRole('option')
        .filter({ hasText: organization.name })
        .first();
      await expect(option).toBeVisible({ timeout: UI_SHELL_TIMEOUT_MS });
      await option.click();
      await expect
        .poll(() => new URL(page.url()).searchParams.get('organization_id'), {
          timeout: SEARCH_NAV_TIMEOUT_MS,
        })
        .toBeTruthy();
    });
  });
});

test.describe('v2 results page suggestions on a site that requires a place', () => {
  test.use({ viewport: DESKTOP });

  test('picking a suggestion with no place asks where to look and shows no results', async ({
    page,
  }) => {
    test.skip(!isLocationRequired(), 'the site does not require a place');
    const base = baseURL.endsWith('/') ? baseURL : `${baseURL}/`;
    const url = new URL(`${LOCALE}/search`, base);
    url.searchParams.set('query', tenant.broadQuery);
    await page.goto(url.href, { waitUntil: 'networkidle' });
    const input = page.getByTestId('search-inline-input');
    test.skip(!(await input.isVisible()), 'tenant has no v2 search');
    await input.click();
    await input.fill(tenant.broadQuery.slice(0, 4));
    const first = suggestionList(page).getByRole('option').first();
    await expect(first).toBeVisible({ timeout: AUTOCOMPLETE_TIMEOUT_MS });
    await first.click();
    await expect(page.getByText('Where should we look?')).toBeVisible({
      timeout: SEARCH_NAV_TIMEOUT_MS,
    });
    await expect(page.getByTestId('resource-link')).toHaveCount(0);
  });
});

for (const viewport of [PHONE, DESKTOP]) {
  test.describe(`v2 place prompt after a suggestion pick at ${viewport.width}px`, () => {
    test.use({ viewport });

    test('a click back on the search box keeps the place prompt open and the text editable', async ({
      page,
    }) => {
      test.skip(!isLocationRequired(), 'the site does not require a place');
      const base = baseURL.endsWith('/') ? baseURL : `${baseURL}/`;
      const url = new URL(`${LOCALE}/search`, base);
      url.searchParams.set('query', tenant.broadQuery);
      await page.goto(url.href, { waitUntil: 'networkidle' });
      const input = page.getByTestId('search-inline-input');
      test.skip(!(await input.isVisible()), 'tenant has no v2 search');
      await input.click();
      await input.fill(tenant.broadQuery.slice(0, 4));
      const first = suggestionList(page).getByRole('option').first();
      await expect(first).toBeVisible({ timeout: AUTOCOMPLETE_TIMEOUT_MS });
      await first.click();
      const placeBoxes = page.getByTestId('location-field').filter({
        visible: true,
      });
      await expect(page.getByText('Where should we look?')).toBeVisible({
        timeout: SEARCH_NAV_TIMEOUT_MS,
      });
      await expect(placeBoxes).not.toHaveCount(0);
      const promptBoxes = await placeBoxes.count();
      const pickedText = await input.inputValue();
      expect(pickedText).not.toBe('');

      await input.click();

      await expect(input).toBeFocused();
      await expect(input).toHaveValue(pickedText);
      await expect(placeBoxes).toHaveCount(promptBoxes, {
        timeout: KEYBOARD_UI_STABILITY_MS,
      });
      await input.evaluate((node: HTMLTextAreaElement) =>
        node.setSelectionRange(node.value.length, node.value.length),
      );
      await input.pressSequentially('x');
      await expect(input).toHaveValue(`${pickedText}x`);
      await expect(placeBoxes).toHaveCount(promptBoxes);
    });
  });
}

const SETTLED_ICON_PX = 12;

test.describe('v2 search box icon before the styles load', () => {
  test.use({ viewport: DESKTOP });

  test('the submit icon is no larger than its settled size in the first frame', async ({
    page,
  }) => {
    await page.route(/\.css(\?|$)/, (route) => route.abort());
    const base = baseURL.endsWith('/') ? baseURL : `${baseURL}/`;
    const url = new URL(`${LOCALE}/search`, base);
    url.searchParams.set('query', tenant.broadQuery);
    url.searchParams.set('coords', '-122.33,47.60');
    url.searchParams.set('distance', '10');
    await page.goto(url.href, { waitUntil: 'domcontentloaded' });
    const icon = page
      .getByTestId('results-search-submit')
      .locator('svg')
      .first();
    await icon
      .waitFor({ state: 'attached', timeout: SEARCH_NAV_TIMEOUT_MS })
      .catch(() => undefined);
    test.skip(!(await icon.count()), 'tenant has no v2 search');
    const size = await icon.evaluate((node) => {
      const { width, height } = node.getBoundingClientRect();
      return { width, height };
    });
    expect(size.width).toBeLessThanOrEqual(SETTLED_ICON_PX);
    expect(size.height).toBeLessThanOrEqual(SETTLED_ICON_PX);
  });
});

const COLLAPSED_BOX_MAX_PX = 44;
const ANIMATION_WINDOW_MS = 700;

const visibleCards = (page: Page) =>
  page.locator('[data-search-result] [id]:visible');

const searchInput = (page: Page) => page.getByTestId('search-inline-input');

async function openExpandedBox(page: Page, { map = false } = {}) {
  await openResults(page);
  await expect(page.locator('[data-search-result]').first()).toBeVisible({
    timeout: SEARCH_NAV_TIMEOUT_MS,
  });
  if (map && page.viewportSize()!.width < 768) {
    const mapButton = page
      .getByTestId('results-view-toggle')
      .getByRole('button', { name: 'Map' });
    await mapButton.click();
    await expect(mapButton).toHaveAttribute('aria-pressed', 'true');
  }
  if (map) {
    await expect(getSearchMap(page)).toBeVisible({
      timeout: SEARCH_NAV_TIMEOUT_MS,
    });
  }
  await searchInput(page).click();
  await searchInput(page).fill(tenant.broadQuery.slice(0, 2));
  await expect(suggestionList(page)).toBeVisible({
    timeout: AUTOCOMPLETE_TIMEOUT_MS,
  });
  await expect(searchInput(page)).toBeFocused();
}

async function expectExpanded(page: Page) {
  await expect(searchInput(page)).toBeFocused();
  await expect(suggestionList(page)).toBeVisible();
  await expect
    .poll(async () => (await settledBox(searchInput(page))).height)
    .toBeGreaterThan(COLLAPSED_BOX_MAX_PX);
}

async function expectCollapsed(page: Page) {
  await expect(suggestionList(page)).toBeHidden();
  await expect(searchInput(page)).not.toBeFocused();
  await expect
    .poll(async () => (await settledBox(searchInput(page))).height)
    .toBeLessThan(COLLAPSED_BOX_MAX_PX);
}

async function recordPanelOpacity(page: Page, run: () => Promise<void>) {
  await page.evaluate(() => {
    const frames: Array<number | null> = [];
    (window as any).__panelFrames = frames;
    (window as any).__panelRecording = true;
    const effectiveOpacity = () => {
      let node = document.querySelector(
        '[data-testid="search-need-suggestions"] [role="listbox"]',
      );
      if (!node) return null;
      let opacity = 1;
      for (; node; node = node.parentElement) {
        opacity *= Number(getComputedStyle(node).opacity);
      }
      return opacity;
    };
    const tick = () => {
      frames.push(effectiveOpacity());
      if ((window as any).__panelRecording) requestAnimationFrame(tick);
    };
    tick();
  });
  await run();
  await page.waitForTimeout(ANIMATION_WINDOW_MS);
  return page.evaluate(() => {
    (window as any).__panelRecording = false;
    return (window as any).__panelFrames as Array<number | null>;
  });
}

const inBetween = (frames: Array<number | null>) =>
  frames.filter((value) => value !== null && value > 0.02 && value < 0.98);

const OUTSIDE_ACTIONS: Array<{
  name: string;
  map: boolean;
  act: (page: Page) => Promise<void>;
}> = [
  {
    name: 'a wheel over the map',
    map: true,
    act: async (page) => {
      const box = (await getSearchMap(page).boundingBox())!;
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await page.mouse.wheel(0, -120);
    },
  },
  {
    name: 'a drag on the map',
    map: true,
    act: async (page) => {
      const box = (await getSearchMap(page).boundingBox())!;
      const startX = box.x + box.width / 2;
      const startY = box.y + box.height / 2;
      await page.mouse.move(startX, startY);
      await page.mouse.down();
      await page.mouse.move(startX + 60, startY + 40, { steps: 8 });
      await page.mouse.up();
    },
  },
  {
    name: 'a scroll of the results list',
    map: false,
    act: async (page) => {
      const box = (await visibleCards(page).first().boundingBox())!;
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await page.mouse.wheel(0, 400);
    },
  },
  {
    name: 'a click on a result card',
    map: false,
    act: async (page) => {
      const listBottom =
        (await suggestionList(page).boundingBox())!.y +
        (await suggestionList(page).boundingBox())!.height;
      for (const card of await visibleCards(page).all()) {
        const box = (await card.boundingBox())!;
        if (box.y > listBottom + 8) {
          return page.mouse.click(box.x + 4, box.y + 4);
        }
      }
      throw new Error('no result card below the suggestion list');
    },
  },
];

for (const viewport of [DESKTOP, PHONE]) {
  test.describe(`v2 results page search box and suggestions collapse at ${viewport.width}px`, () => {
    test.use({ viewport, hasTouch: viewport === PHONE });

    test('typing opens the box with its suggestion list', async ({ page }) => {
      await openExpandedBox(page);
      await expectExpanded(page);
    });

    test('scrolling inside the suggestion list keeps the box expanded and the call link', async ({
      page,
    }) => {
      await openExpandedBox(page);
      const list = suggestionList(page);
      await list.evaluate((el) => {
        el.style.maxHeight = '80px';
      });
      await expect
        .poll(() => list.evaluate((el) => el.scrollHeight - el.clientHeight))
        .toBeGreaterThan(0);
      await list.hover();
      await page.mouse.wheel(0, 200);
      await settledScrollTop(list);
      expect(await list.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
      await expectExpanded(page);
      await expect(visibleCallLinks(page).first()).toBeVisible();
    });

    for (const outside of OUTSIDE_ACTIONS) {
      test(`${outside.name} closes the list, the box and shrinks the header`, async ({
        page,
      }) => {
        test.skip(
          outside.map && viewport === PHONE,
          'the phone Map view has no search box (checked below)',
        );
        await openExpandedBox(page, { map: outside.map });
        await outside.act(page);
        await expectCollapsed(page);
      });
    }

    test('the phone Map view has no search box, so the box and the map are never open together', async ({
      page,
    }) => {
      test.skip(viewport !== PHONE, 'phone only');
      await openResults(page);
      const mapButton = page
        .getByTestId('results-view-toggle')
        .getByRole('button', { name: 'Map' });
      await mapButton.click();
      await expect(mapButton).toHaveAttribute('aria-pressed', 'true');
      await expect(searchInput(page)).toBeHidden();
    });

    test('the suggestion list fades in when it opens', async ({ page }) => {
      await openResults(page);
      await searchInput(page).click();
      const frames = await recordPanelOpacity(page, () =>
        searchInput(page).fill(tenant.broadQuery.slice(0, 2)),
      );
      expect(inBetween(frames).length).toBeGreaterThan(0);
      expect(frames.at(-1)).toBeGreaterThan(0.98);
    });

    test('the suggestion list fades out when it closes', async ({ page }) => {
      await openExpandedBox(page);
      await page.waitForTimeout(ANIMATION_WINDOW_MS);
      const scrollResults = OUTSIDE_ACTIONS.find((action) =>
        action.name.includes('results list'),
      )!;
      const frames = await recordPanelOpacity(page, () =>
        scrollResults.act(page),
      );
      expect(inBetween(frames).length).toBeGreaterThan(0);
      expect(frames.at(-1)).toBeNull();
    });
  });
}

const SUBMIT_BOX_VIEWPORTS = [
  { width: 390, height: 844 },
  { width: 768, height: 900 },
  { width: 1280, height: 900 },
  { width: 1490, height: 900 },
];
const BOX_EDGE_TOLERANCE_PX = 0.5;

for (const viewport of SUBMIT_BOX_VIEWPORTS) {
  test.describe(`v2 results page search box submit button at ${viewport.width}px`, () => {
    test.use({ viewport });

    const submitInsideInput = async (page: Page) => {
      const gap = await page.evaluate(() => {
        const input = document.querySelector<HTMLElement>(
          '[data-testid="search-inline-input"]',
        );
        const submit = document.querySelector<HTMLElement>(
          '[data-testid="results-search-submit"]',
        );
        if (!input || !submit) return null;
        const box = input.getBoundingClientRect();
        const button = submit.getBoundingClientRect();
        return {
          top: button.top - box.top,
          bottom: box.bottom - button.bottom,
          left: button.left - box.left,
          right: box.right - button.right,
        };
      });
      expect(gap).not.toBeNull();
      for (const side of Object.values(gap!)) {
        expect(side).toBeGreaterThanOrEqual(-BOX_EDGE_TOLERANCE_PX);
      }
    };

    test('the submit button lies inside the input at rest, while focused, and when only the button has focus', async ({
      page,
    }) => {
      await openResults(page);
      await expect(page.locator('[data-search-result]').first()).toBeVisible({
        timeout: SEARCH_NAV_TIMEOUT_MS,
      });
      await submitInsideInput(page);

      const input = searchInput(page);
      await input.focus();
      await page.waitForTimeout(ANIMATION_WINDOW_MS);
      await submitInsideInput(page);

      await page.keyboard.press('Tab');
      await expect(page.getByTestId('results-search-submit')).toBeFocused();
      await page.waitForTimeout(ANIMATION_WINDOW_MS);
      await submitInsideInput(page);
    });

    test('the submit button lies inside the input in every frame of the focus animation', async ({
      page,
    }) => {
      await openResults(page);
      await expect(page.locator('[data-search-result]').first()).toBeVisible({
        timeout: SEARCH_NAV_TIMEOUT_MS,
      });
      await page.evaluate(() => {
        const input = document.querySelector<HTMLElement>(
          '[data-testid="search-inline-input"]',
        )!;
        const submit = document.querySelector<HTMLElement>(
          '[data-testid="results-search-submit"]',
        )!;
        const worst = { top: Infinity };
        (window as unknown as { __worstTop: typeof worst }).__worstTop = worst;
        const tick = () => {
          worst.top = Math.min(
            worst.top,
            submit.getBoundingClientRect().top -
              input.getBoundingClientRect().top,
          );
          requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      });
      await searchInput(page).focus();
      await page.waitForTimeout(ANIMATION_WINDOW_MS);
      const worstTop = await page.evaluate(
        () =>
          (window as unknown as { __worstTop: { top: number } }).__worstTop.top,
      );
      expect(worstTop).toBeGreaterThanOrEqual(-BOX_EDGE_TOLERANCE_PX);
    });
  });
}

// A person who picks a suggestion is done typing and wants the box out of the way of the results.
for (const [how, viewport] of [
  ['slow click', DESKTOP],
  ['quick click', DESKTOP],
  ['the keyboard', DESKTOP],
  ['a tap', PHONE],
] as const) {
  test.describe(`v2 results suggestion picked by ${how}`, () => {
    test.use({ viewport, hasTouch: viewport === PHONE });

    test(`the box closes after ${how}`, async ({ page }) => {
      await openResults(page);
      const box = page.getByTestId('search-inline-input');
      await box.click();
      await box.fill('mental heal');
      const option = suggestionList(page)
        .getByRole('option', { name: /Mental Health Screening/ })
        .first();
      await expect(option).toBeVisible({ timeout: AUTOCOMPLETE_TIMEOUT_MS });
      await settledBox(option);
      if (how === 'the keyboard') {
        for (let step = 0; step < 12; step += 1) {
          if ((await option.getAttribute('aria-selected')) === 'true') break;
          await box.press('ArrowDown');
        }
        await box.press('Enter');
      } else if (how === 'a tap') await option.tap();
      else {
        await option.hover();
        await page.mouse.down();
        if (how === 'slow click') await page.waitForTimeout(500);
        await page.mouse.up();
      }
      await expect(box).not.toBeFocused();
    });
  });
}

// A person who types in the results box wants 911 and 988 at hand without the box jumping down.
for (const width of [1280, 1440]) {
  test(`at ${width} the help numbers open beside the box and the box stays put`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    await openResults(page);
    const box = page.getByTestId('search-inline-input');
    const filter = page.getByTestId('toolbar-filter').filter({ visible: true });
    const tools = page.getByTestId('toolbar-tools');
    await expect(tools).toBeVisible();
    const closed = await settledBox(box);
    await box.click();
    const call = visibleCallLinks(page);
    await expect(call).toBeVisible();
    const open = await settledBox(box);
    const help = await settledBox(call);
    expect(open.y, 'the box keeps its top').toBe(closed.y);
    expect(help.x, 'the numbers are right of the box').toBeGreaterThanOrEqual(
      open.x + open.width,
    );
    expect(help.y, 'on the same row').toBeLessThan(open.y + open.height);
    if ((await filter.count()) > 0)
      await expect(filter).toBeInViewport({ ratio: 1 });
    await expect(page.getByTestId('matches-select')).toBeInViewport({
      ratio: 1,
    });
    if (width < 1440) await expect(tools).not.toBeInViewport();
    else await expect(tools).toBeInViewport({ ratio: 1 });
    await page.mouse.click(width - 40, 500);
    await expect(tools).toBeVisible();
  });
}

const middle = (box: { y: number; height: number }) => box.y + box.height / 2;

// A person with the results box open finds Matches, Sort and Filter in place, and Print and Share either beside them or gone, never on a row of their own.
for (const width of [768, 834, 1280, 1440]) {
  test(`at ${width} Print and Share never take a second row while the box is open`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    await openResults(page);
    const tools = page.getByTestId('toolbar-tools');
    const matches = page
      .getByTestId('matches-select')
      .filter({ visible: true });
    await expect(tools).toBeVisible();
    await page.getByTestId('search-inline-input').click();
    if (width >= 1280)
      await expect(visibleCallLinks(page).first()).toBeVisible();
    const row = middle(await settledBox(matches));
    if (await tools.isVisible()) {
      const box = await settledBox(tools);
      const clipped = await tools.evaluate(
        (node) =>
          node.getBoundingClientRect().top >=
          node.parentElement!.getBoundingClientRect().bottom,
      );
      expect(
        clipped || Math.abs(middle(box) - row) < 3,
        'beside Matches or gone',
      ).toBe(true);
    }
    await page.mouse.click(width - 40, 500);
    await expect(tools).toBeInViewport();
  });
}

// A person sees what 211 is before they call it.
for (const width of [390, 1280]) {
  test(`at ${width} the 211 chip says what it is before the number`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    await openResults(page);
    await page.getByTestId('search-inline-input').click();
    await expect(
      page.getByTestId('always-on-211-link').filter({ visible: true }).first(),
    ).toHaveText('Call center: 211', { useInnerText: true });
  });
}

// A person reads the help numbers and the tools as one row.
for (const width of [1280, 1440]) {
  test(`at ${width} the help numbers stand on the middle line of the tools`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    await openResults(page);
    await page.getByTestId('search-inline-input').click();
    const matches = await settledBox(
      page.getByTestId('matches-select').filter({ visible: true }),
    );
    for (const number of ['911', '988', '211']) {
      const chip = page
        .getByTestId(`always-on-${number}-link`)
        .filter({ visible: true })
        .first();
      const box = await settledBox(chip);
      expect(Math.abs(middle(box) - middle(matches)), number).toBeLessThan(3);
    }
  });
}

// A person who goes from the box to Filter gets the filters on the first click.
for (const width of [1024, 1280]) {
  test(`at ${width} the first click on Filter works with the box focused`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    await openResults(page);
    await page.getByTestId('search-inline-input').click();
    if (width >= 1280)
      await expect(visibleCallLinks(page).first()).toBeVisible();
    const filter = page.getByTestId('toolbar-filter').filter({ visible: true });
    await settledBox(filter);
    await filter.click();
    await expect(getFilterContainer(page)).toBeVisible();
    await expect(page.getByTestId('search-inline-input')).not.toBeFocused();
  });
}

// A person who types a very long need keeps the tools on one row.
test('at 1280 a long query leaves the tools on one row', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await openResults(page);
  const bar = page.getByTestId('results-bar').filter({ visible: true });
  await page.getByTestId('search-inline-input').click();
  const before = await settledBox(bar);
  await page.getByTestId('search-inline-input').fill('food '.repeat(100));
  await expect(
    page
      .getByRole('status')
      .filter({ hasText: /characters|long/i })
      .first(),
  ).toBeVisible();
  const after = await settledBox(bar);
  expect(after.height).toBeLessThanOrEqual(before.height + 1);
});

// A person who reads Spanish, with longer labels, also never gets Print and Share on a row of their own.
for (const width of [768, 1024, 1366]) {
  test(`at ${width} in Spanish Print and Share never drop below Matches`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    const url = new URL(`es/search`, baseURL);
    url.searchParams.set('query', tenant.broadQuery);
    url.searchParams.set('coords', '-122.33,47.60');
    url.searchParams.set('distance', '10');
    await page.goto(url.href, { waitUntil: 'networkidle' });
    const tools = page.getByTestId('toolbar-tools');
    const matches = page
      .getByTestId('matches-select')
      .filter({ visible: true });
    await expect(tools).toBeVisible();
    await page.getByTestId('search-inline-input').click();
    if (width >= 1280)
      await expect(visibleCallLinks(page).first()).toBeVisible();
    const row = middle(await settledBox(matches));
    const clipped = await tools.evaluate(
      (node) =>
        node.getBoundingClientRect().top >=
        node.parentElement!.getBoundingClientRect().bottom,
    );
    const box = await settledBox(tools);
    expect(clipped || Math.abs(middle(box) - row) < 3).toBe(true);
  });
}

// A person who types the whole name of a long topic wants to see it and pick it.
test('the whole name of a long topic is suggested and a pick searches it', async ({
  page,
}) => {
  const { label, code } = tenant.taxonomy;
  test.skip(
    label.split(/\s+/).length <= 3,
    'the topic name of this tenant has 3 words or fewer',
  );
  await openResults(page);
  const box = searchInput(page);
  await box.click();
  await box.fill(label.toLowerCase());
  const option = suggestionList(page)
    .getByRole('option', { name: label })
    .first();
  await expect(option).toBeVisible({ timeout: AUTOCOMPLETE_TIMEOUT_MS });
  await option.click();
  await expect
    .poll(() => new URL(page.url()).searchParams.get('query'), {
      timeout: SEARCH_NAV_TIMEOUT_MS,
    })
    .toBe(code);
});

// A person who works with taxonomy codes wants to read the whole code beside a
// topic. A long code ended in dots.
for (const viewport of [PHONE, DESKTOP]) {
  test(`no code in the suggestions is cut off at ${viewport.width}px`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport);
    await openResults(page);
    const box = searchInput(page);
    await box.click();
    await box.fill('rent help');
    const codes = suggestionList(page).getByText(/^[A-Z]{1,2}-\d{4}/);
    await expect(codes.first()).toBeVisible({
      timeout: AUTOCOMPLETE_TIMEOUT_MS,
    });
    expect(
      Math.max(
        ...(await codes.allInnerTexts()).map((code) => code.trim().length),
      ),
      'a long code is in the list',
    ).toBeGreaterThan(12);
    expect(
      await codes.evaluateAll((nodes) =>
        nodes
          .filter((node) => node.scrollWidth > node.clientWidth)
          .map((node) => node.textContent),
      ),
      'codes that do not fit',
    ).toEqual([]);
  });
}

// A person who writes what happened to them wants no list of names in the way.
for (const sentence of [
  'my husband hits me',
  'i need help paying my rent this month',
]) {
  test(`no suggestion list shows for "${sentence}"`, async ({ page }) => {
    await openResults(page);
    const box = searchInput(page);
    await box.click();
    await box.fill('');
    const answered = page
      .waitForResponse(
        (response) => !!response.request().postData()?.includes(sentence),
        { timeout: AUTOCOMPLETE_TIMEOUT_MS },
      )
      .then((response) => response.finished())
      .catch(() => null);
    await box.fill(sentence);
    await page.evaluate(() => {
      const seen = window as unknown as { __listShown: boolean };
      const look = () => {
        if (document.querySelector('[data-testid="search-need-suggestions"]')) {
          seen.__listShown = true;
        }
      };
      look();
      new MutationObserver(look).observe(document.body, {
        childList: true,
        subtree: true,
      });
    });
    await answered;
    await page.waitForTimeout(KEYBOARD_UI_STABILITY_MS);
    expect(
      await page.evaluate(
        () => (window as unknown as { __listShown?: boolean }).__listShown,
      ),
    ).toBeFalsy();
  });
}
