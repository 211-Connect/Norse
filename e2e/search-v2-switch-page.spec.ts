import type { Page } from '@playwright/test';

import {
  closeFilters,
  expect,
  matchesCount,
  matchesEntries,
  openFilterGroups,
  openFilters,
  openTextSearch,
  pickFromMatches,
  SEATTLE,
  test,
  hasWashingtonV2Data,
  v2Url,
  waitForSearchResultsSettled,
} from './helpers';
import { SEARCH_NAV_TIMEOUT_MS } from './timeouts';

/** What a person sees on the v2 results page: blank search, folded places, organizations, towns and failed tabs. */

const WAIT = { timeout: SEARCH_NAV_TIMEOUT_MS };
const PAGE_SIZE = 100;
const PIKE_STREET = {
  location: '400 Broad Street, Seattle, Washington',
  coords: '-122.3493,47.6205',
};

const cards = (page: Page) => page.getByTestId('resource-link');
const sortSelect = (page: Page) =>
  page.locator('#sort-select').filter({ visible: true });
const param = (page: Page, key: string) =>
  new URL(page.url()).searchParams.get(key);

const provider = (title: string) =>
  title
    .split(/ offered (?:by|at) /)
    .at(1)
    ?.trim()
    .charAt(0)
    .toUpperCase();

async function expectProvidersAToZ(page: Page) {
  await expect(async () => {
    const names = (await cards(page).allTextContents())
      .map(provider)
      .filter((name): name is string => Boolean(name));
    expect(new Set(names).size).toBeGreaterThan(1);
    expect(names, 'the provider names are in A to Z order').toEqual(
      [...names].sort(),
    );
  }).toPass(WAIT);
}

async function sortEntries(page: Page) {
  await sortSelect(page).click();
  const entries = await page.getByRole('option').allInnerTexts();
  await page.keyboard.press('Escape');
  return entries.map((entry) => entry.trim());
}

async function pickPlace(page: Page, text: string) {
  await page
    .getByRole('button', { name: /^(Change location|Add your location)/ })
    .filter({ visible: true })
    .first()
    .click();
  const input = page.getByTestId('location-field').getByRole('combobox');
  await input.fill(text);
  await page
    .getByRole('option', { name: new RegExp(`^${text}`) })
    .first()
    .click(WAIT);
  await expect.poll(() => param(page, 'location'), WAIT).toContain(text);
}

test.beforeEach(async ({ page }) => {
  test.skip(!hasWashingtonV2Data(), 'needs the Washington v2 data');
  await page.setViewportSize({ width: 1280, height: 900 });
});

for (const width of [390, 1280]) {
  // A person browsing everything nearby wants to scroll on past the first hundred services, not stop there.
  test(`at ${width} a blank search goes on past its first hundred services`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    const asked: URL[] = [];
    page.on('request', (request) => {
      const url = new URL(request.url());
      if (url.pathname.endsWith('/api/v2-search')) asked.push(url);
    });
    await page.goto(v2Url('search', SEATTLE));
    await expect(cards(page).first()).toBeVisible(WAIT);

    await expect(async () => {
      await cards(page).last().scrollIntoViewIfNeeded({ timeout: 2000 });
      for (const more of await page.getByTestId('load-more').all()) {
        await more.scrollIntoViewIfNeeded({ timeout: 2000 });
      }
      expect(
        await cards(page).count(),
        'a blank search shows services after the 100th',
      ).toBeGreaterThan(PAGE_SIZE);
    }).toPass(WAIT);
    expect(
      asked.map((url) => url.searchParams.get('query')).filter(Boolean),
      'the later services come from a search with no text',
    ).toEqual([]);
    expect(asked.length).toBeGreaterThan(0);
  });
}

// A person browsing a whole area wants the list by provider name, with no 'Most Relevant' that means nothing.
// Only first letters are compared: a card can show a place name while the list is sorted by the organization's name.
test('a blank search of an area is in provider name order', async ({
  page,
}) => {
  await page.goto(v2Url('search', SEATTLE));
  await expect(cards(page).first()).toBeVisible(WAIT);
  await expect(
    sortSelect(page),
    'the blank search is sorted by provider name',
  ).toContainText('Alphabetical by provider name', WAIT);
  expect(await sortEntries(page)).not.toContain('Most Relevant');
  await expectProvidersAToZ(page);
});

// A person who gave an address and typed nothing wants the closest services first.
test('a blank search from an address is nearest first', async ({ page }) => {
  await page.goto(v2Url('search', PIKE_STREET));
  await expect(cards(page).first()).toBeVisible(WAIT);
  await expect(
    sortSelect(page),
    'the blank search from an address is sorted nearest first',
  ).toContainText('Nearest First', WAIT);
  expect(await sortEntries(page)).not.toContain('Most Relevant');
});

// A person comparing places wants the line to say how many more there are, and to see that many.
test('the folded places line names as many places as it opens', async ({
  page,
}) => {
  await openTextSearch(page, 'food bank');
  const line = page
    .getByRole('button', { name: /^Plus \d+ more locations?$/ })
    .first();
  await expect(
    line,
    "a card with other places says 'Plus N more locations'",
  ).toBeVisible(WAIT);
  const count = Number(/\d+/.exec(await line.innerText())![0]);
  const listId = await line.getAttribute('aria-controls');
  await line.click();
  await expect(
    page.locator(`[id="${listId}"]`).getByTestId('fold-row'),
  ).toHaveCount(count);
});

async function showOnlyOrganization(
  page: Page,
  text: string,
  organization: RegExp,
  params: Record<string, string>,
) {
  await openTextSearch(page, text, params);
  const only = page.getByTestId('organization-line-only');
  await expect(
    only,
    "the page offers 'Show only results for' the named organization",
  ).toContainText(organization, WAIT);
  await waitForSearchResultsSettled(page);
  await only.click();
  await expect(page).toHaveURL(/[?&]organization_name=/, WAIT);
  await expect(async () => {
    const names = await cards(page).allTextContents();
    expect(names.length).toBeGreaterThan(0);
    for (const name of names) expect(name).toMatch(organization);
  }).toPass(WAIT);
}

async function expectSearchStaysInYakima(page: Page) {
  await expect(
    page.getByRole('heading', { level: 1 }),
    'the search stays in Yakima, the town of the text',
  ).toContainText('Search results in Yakima', WAIT);
}

// A person who asks for one organization in one town wants only that organization, still in that town.
test('only the organization keeps the town of the text, in name order', async ({
  page,
}) => {
  await showOnlyOrganization(
    page,
    'salvation army yakima',
    /salvation army/i,
    SEATTLE,
  );
  await expectSearchStaysInYakima(page);
  await expect(sortSelect(page)).toContainText(
    'Alphabetical by provider name',
    WAIT,
  );
});

// The same person, who gave an address and named no town, wants the closest of that organization first.
test('only the organization is nearest first with an address', async ({
  page,
}) => {
  await showOnlyOrganization(
    page,
    'northwest harvest',
    /northwest harvest/i,
    PIKE_STREET,
  );
  await expect(sortSelect(page)).toContainText('Nearest First', WAIT);
});

// A person who refused the town in the text and picked another one wants that one, not the refused town again.
test('a new place after a refused town shows the new place', async ({
  page,
}) => {
  await openTextSearch(page, 'food yakima');
  const undo = page.getByTestId('typed-town-undo');
  await expect(undo, "the page lets a person refuse 'Yakima'").toBeVisible(
    WAIT,
  );
  await undo.click();
  await expect(undo).toBeHidden(WAIT);

  await pickPlace(page, 'Tacoma');
  await expect(page.locator('[data-search-result]').first()).toContainText(
    /Tacoma|Pierce|Lakewood|Fife/,
    WAIT,
  );
  await expect(
    page.getByTestId('typed-town-back').filter({ visible: true }),
    'the refused town is only offered, not searched',
  ).toHaveText('Search Yakima instead', WAIT);
});

// A person reading the All list who changes the place wants to stay on All.
test('All stays open after a new place', async ({ page }) => {
  await openTextSearch(page, 'food');
  await expect(cards(page).first()).toBeVisible(WAIT);
  await expect(
    page.getByTestId('matches-select'),
    "the page has the Matches menu that holds 'All results'",
  ).toBeVisible(WAIT);
  expect(await matchesEntries(page), "Matches offers 'All results'").toContain(
    'All results',
  );
  await pickFromMatches(page, /^All results/);
  await expect(page).toHaveURL(/relevance_cutoff=loose/, WAIT);

  await pickPlace(page, 'Tacoma');
  await expect(page.getByTestId('matches-select')).toContainText(
    'All results',
    WAIT,
  );
  expect(param(page, 'relevance_cutoff'), 'All stays open').toBe('loose');
});

// A person who filtered by a condition wants no service that fails the filter, also not one of a named organization.
test('a filter nothing matches also hides the named organization', async ({
  page,
}) => {
  await openTextSearch(page, 'salvation army health', {
    ...SEATTLE,
    'filters[disabilities_&_health_conditions][0]': 'no such condition',
  });
  await waitForSearchResultsSettled(page);
  await expect(
    cards(page),
    'no service of the named organization passes a filter nothing matches',
  ).toHaveCount(0, WAIT);
  await expect(page.getByTestId('clear-filters-prompt')).toBeVisible(WAIT);
});

// A person with a health condition picks it in the filter panel and wants the list to shrink to matches.
test('a disability filter picked in the panel is applied', async ({ page }) => {
  await openTextSearch(page, 'food');
  await expect(cards(page).first()).toBeVisible(WAIT);
  const total = await matchesCount(page);
  await openFilterGroups(page);
  const panel = await openFilters(page);
  const option = panel
    .getByRole('group', { name: /disabilities/i })
    .locator('[role="checkbox"]:enabled')
    .first();
  const countId = await option.getAttribute('aria-describedby');
  const counted = Number(
    (
      await page.locator(`[id="${countId}"] [aria-hidden="true"]`).innerText()
    ).replace(/\D/g, ''),
  );
  expect(counted).toBeGreaterThan(0);
  expect(counted).toBeLessThan(total);
  await option.click();
  await closeFilters(page);
  await expect(page).toHaveURL(/disabilities_/, WAIT);
  await expect
    .poll(() => matchesCount(page), {
      message: 'the list holds as many services as the filter named',
      ...WAIT,
    })
    .toBe(counted);
});

// A person who sees no tabs needs to know they failed to load, and still gets the whole list.
test('tabs that failed say so and leave the list whole', async ({ page }) => {
  await page.route('**/api/v2-search?**', async (route) => {
    const response = await route.fetch();
    const json = await response.json();
    json.notices = [
      ...(json.notices ?? []),
      { code: 'need_tabs_failed', text: 'Need tabs failed.' },
    ];
    return route.fulfill({ response, json });
  });
  await openTextSearch(page, 'food');
  await waitForSearchResultsSettled(page);
  await sortSelect(page).click();
  await page.getByRole('option', { name: 'Nearest First' }).click();
  await expect(page).toHaveURL(/sort=distance/, WAIT);
  await expect(
    page.getByTestId('need-tabs-failed'),
    "the page says 'Some tabs could not load'",
  ).toContainText('Some tabs could not load', WAIT);
  await expect.poll(() => cards(page).count(), WAIT).toBeGreaterThan(1);
  await expect(page.getByText('More results did not load.')).toHaveCount(0);
});

// A person who misspells a town is offered it on one line, and after one press
// sees the town spelled right in the search box. A person saw two offer lines
// and the misspelled word left in the box.
for (const [screen, viewport] of [
  ['phone', { width: 390, height: 844 }],
  ['desktop', { width: 1280, height: 900 }],
] as const) {
  test(`a misspelled town is offered and one press takes it, on a ${screen}`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport);
    await openTextSearch(page, 'food yakma');
    const offer = page
      .getByTestId('typed-town-pick')
      .filter({ visible: true })
      .first();
    await expect(offer, 'the page asks about Yakima').toHaveText(
      'Yakima, WA',
      WAIT,
    );
    expect(param(page, 'location'), 'the place did not change').toContain(
      'Seattle',
    );

    await expect(page.getByTestId('spelling-line')).toHaveCount(0);

    await expect(async () => {
      await offer.click({ timeout: 2000 });
      await expect
        .poll(() => param(page, 'location'), { timeout: 5000 })
        .toContain('Yakima');
    }, 'a press on the offer changes the place').toPass(WAIT);
    await expect.poll(() => param(page, 'query'), WAIT).toBe('food yakima');
    await expect(page.getByTestId('typed-town-pick')).toBeHidden(WAIT);
  });
}

// A person who misspells a town wants to read one whole question. The question
// had no question mark, and in Spanish only the opening one.
for (const [locale, question] of [
  ['en', /^Did you mean\s+Yakima, WA\?$/],
  ['es', /^¿Quiso decir\s+Yakima, WA\?$/],
] as const) {
  test(`the offer of a misspelled town is a whole question in ${locale}`, async ({
    page,
  }) => {
    await page.goto(
      v2Url('search', {
        query: 'food yakma',
        query_type: 'text',
        ...SEATTLE,
      }).replace(/\/en\/search/, `/${locale}/search`),
    );
    await expect(
      page.getByTestId('typed-town-line').filter({ visible: true }),
    ).toHaveText(question, WAIT);
  });
}
