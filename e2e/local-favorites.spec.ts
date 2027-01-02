import { type Page } from '@playwright/test';

import {
  expect,
  expectPageUrl,
  goHome,
  getResourceName,
  goToLocalFavorites,
  performSearch,
  resetLocalFavoritesStorage,
  searchAndGetFirstResult,
  test,
} from './helpers';
import { ASYNC_UI_TIMEOUT_MS, UI_SHELL_TIMEOUT_MS } from './timeouts';

/**
 * Favorites the search result at `index` in the currently rendered results
 * list (search must already have been performed) and returns its name.
 */
async function addSearchResultAtIndexToLocalFavorites(
  page: Page,
  index: number,
) {
  const favoriteBtn = page.getByTestId('favorite-btn').nth(index);
  const resourceLink = page.getByTestId('resource-link').nth(index);

  await expect(favoriteBtn).toBeVisible({ timeout: UI_SHELL_TIMEOUT_MS });
  await expect(favoriteBtn).toHaveAttribute(
    'data-session-status',
    'unauthenticated',
    {
      timeout: UI_SHELL_TIMEOUT_MS,
    },
  );

  const resourceName = await getResourceName(resourceLink);

  await favoriteBtn.click();

  await expect(favoriteBtn.locator('svg')).toHaveClass(/fill-current/, {
    timeout: UI_SHELL_TIMEOUT_MS,
  });

  return { resourceName };
}

async function addFirstSearchResultToLocalFavorites(
  page: Page,
  query: string,
  queryLabel: string,
) {
  await searchAndGetFirstResult(page, {
    query,
    query_label: queryLabel,
    query_type: 'text',
  });

  return addSearchResultAtIndexToLocalFavorites(page, 0);
}

/**
 * Navigates to the local favorites page and asserts `resourceName` is
 * listed there.
 */
async function expectResourceInLocalFavorites(
  page: Page,
  resourceName: string,
) {
  await goToLocalFavorites(page);

  await expect(page.getByText(resourceName).first()).toBeVisible({
    timeout: ASYNC_UI_TIMEOUT_MS,
  });
}

/**
 * Polls the local favorites page's `remove-from-list-btn` count until it's
 * empty (`toBe: 0`) or has at least one entry (`toBe: 'non-empty'`).
 */
async function expectLocalFavoritesButtonCount(
  page: Page,
  toBe: 0 | 'non-empty',
) {
  const poll = expect.poll(
    async () => page.getByTestId('remove-from-list-btn').count(),
    { timeout: ASYNC_UI_TIMEOUT_MS },
  );

  if (toBe === 0) {
    await poll.toBe(0);
  } else {
    await poll.toBeGreaterThan(0);
  }
}

test.describe('Favorites Feature (Anonymous Local List)', () => {
  test.beforeEach(async ({ page, context }) => {
    await context.clearCookies();
    await goHome(page);
    await resetLocalFavoritesStorage(page);
  });

  test('should route anonymous favorites navigation to local favorites page', async ({
    page,
  }) => {
    await goToLocalFavorites(page);
    await expectPageUrl(page, /favorites\/local\/?(?:\?|$)/);
    await expect(page.getByTestId('create-list-btn')).toHaveCount(0);
  });

  test('should show the empty state when there are no local favorites', async ({
    page,
  }) => {
    await goToLocalFavorites(page);

    await expect(page.getByTestId('purge-local-list-btn')).toHaveCount(0);
    await expect(page.getByText('No saved resources yet')).toBeVisible({
      timeout: UI_SHELL_TIMEOUT_MS,
    });
  });

  test('should show local favorites as dots on the map', async ({ page }) => {
    await searchAndGetFirstResult(page, {
      query: 'food',
      query_label: 'food',
      query_type: 'text',
    });
    // Several, as one result alone may have no location.
    for (const index of [0, 1, 2]) {
      await addSearchResultAtIndexToLocalFavorites(page, index);
    }

    await goToLocalFavorites(page);

    const map = page.locator('#map-container');
    await expect(map.getByTestId('map-result-dot').first()).toBeVisible({
      timeout: ASYNC_UI_TIMEOUT_MS,
    });
    await expect(map.locator('.maplibregl-marker svg')).toHaveCount(0);
  });

  test('should add a resource from search results to local favorites', async ({
    page,
  }) => {
    const { resourceName } = await addFirstSearchResultToLocalFavorites(
      page,
      'food',
      'food',
    );

    await expectResourceInLocalFavorites(page, resourceName);

    await expect(page.getByTestId('purge-local-list-btn')).toBeVisible({
      timeout: UI_SHELL_TIMEOUT_MS,
    });
  });

  test('should remove a local favorite from local favorites page', async ({
    page,
  }) => {
    const { resourceName } = await addFirstSearchResultToLocalFavorites(
      page,
      'housing',
      'housing',
    );

    await expectResourceInLocalFavorites(page, resourceName);

    await page.getByTestId('remove-from-list-btn').first().click();
    await page.getByTestId('remove-from-current-list-confirm-btn').click();

    await expect(page.getByText(resourceName)).toHaveCount(0, {
      timeout: ASYNC_UI_TIMEOUT_MS,
    });
  });

  test('should keep a local favorite when the remove confirmation is cancelled', async ({
    page,
  }) => {
    const { resourceName } = await addFirstSearchResultToLocalFavorites(
      page,
      'shelter',
      'shelter',
    );

    await expectResourceInLocalFavorites(page, resourceName);

    await page.getByTestId('remove-from-list-btn').first().click();

    const removeDialog = page.getByRole('dialog');
    await expect(removeDialog).toBeVisible({ timeout: UI_SHELL_TIMEOUT_MS });
    await removeDialog.getByRole('button', { name: 'Cancel' }).click();
    await expect(removeDialog).toHaveCount(0, { timeout: UI_SHELL_TIMEOUT_MS });

    await expect(page.getByText(resourceName).first()).toBeVisible({
      timeout: UI_SHELL_TIMEOUT_MS,
    });
  });

  test('should purge all local favorites from local favorites page', async ({
    page,
  }) => {
    // Favorite two distinct results from a single result set. Using two
    // separate queries here previously could return the same pinned
    // resource as the first result for both, in which case the second
    // "favorite" click would toggle it back off instead of adding a second
    // favorite, leaving only one favorite behind.
    await performSearch(page, {
      query: 'food',
      query_label: 'food',
      query_type: 'text',
    });
    await addSearchResultAtIndexToLocalFavorites(page, 0);
    await addSearchResultAtIndexToLocalFavorites(page, 1);

    await goToLocalFavorites(page);

    await expectLocalFavoritesButtonCount(page, 'non-empty');

    await expect(page.getByTestId('purge-local-list-btn')).toBeVisible({
      timeout: UI_SHELL_TIMEOUT_MS,
    });

    // Cancel path: the confirm dialog closes and favorites are untouched.
    await page.getByTestId('purge-local-list-btn').click();
    const purgeDialog = page.getByRole('dialog');
    await expect(purgeDialog).toBeVisible({ timeout: UI_SHELL_TIMEOUT_MS });
    await purgeDialog.getByRole('button', { name: 'Cancel' }).click();
    await expect(purgeDialog).toHaveCount(0, { timeout: UI_SHELL_TIMEOUT_MS });

    await expectLocalFavoritesButtonCount(page, 'non-empty');

    // Confirm path: all favorites are cleared.
    await page.getByTestId('purge-local-list-btn').click();

    await expect(page.getByTestId('purge-list-confirm-btn')).toBeVisible({
      timeout: UI_SHELL_TIMEOUT_MS,
    });
    await page.getByTestId('purge-list-confirm-btn').click();

    await expectLocalFavoritesButtonCount(page, 0);

    await expect(page.getByTestId('purge-local-list-btn')).toHaveCount(0);
  });

  test('should add and remove a local favorite from resource details page', async ({
    page,
  }) => {
    const { link: resourceLink } = await searchAndGetFirstResult(page, {
      query: 'shelter',
      query_label: 'shelter',
      query_type: 'text',
    });
    await resourceLink.click();

    await expectPageUrl(page, /search\/[a-f0-9-]{36}/);

    const favoriteBtn = page.getByTestId('favorite-btn').first();
    await expect(favoriteBtn).toHaveAttribute(
      'data-session-status',
      'unauthenticated',
      {
        timeout: UI_SHELL_TIMEOUT_MS,
      },
    );

    await favoriteBtn.click();

    // Local (unauthenticated) favoriting toggles synchronously via localStorage
    // and reflects on the button's Heart icon fill — assert the "added" state
    // before toggling again, rather than firing two clicks back-to-back with
    // no signal between them (previously timing-fragile / ambiguous intent).
    await expect(favoriteBtn.locator('svg')).toHaveClass(/fill-current/, {
      timeout: UI_SHELL_TIMEOUT_MS,
    });

    await favoriteBtn.click();

    await expect(favoriteBtn.locator('svg')).not.toHaveClass(/fill-current/, {
      timeout: UI_SHELL_TIMEOUT_MS,
    });

    await goToLocalFavorites(page);

    await expectLocalFavoritesButtonCount(page, 0);
  });

  test('should persist local favorites after reload and in a new tab', async ({
    page,
    context,
  }) => {
    const { resourceName } = await addFirstSearchResultToLocalFavorites(
      page,
      'food',
      'food',
    );

    await expectResourceInLocalFavorites(page, resourceName);

    await page.reload({ waitUntil: 'domcontentloaded' });

    await expect(page.getByText(resourceName).first()).toBeVisible({
      timeout: ASYNC_UI_TIMEOUT_MS,
    });

    const secondPage = await context.newPage();
    try {
      await goHome(secondPage);
      await expectResourceInLocalFavorites(secondPage, resourceName);
    } finally {
      await secondPage.close();
    }
  });
});

for (const width of [390, 1280]) {
  test.describe(`Saved heart at ${width}px`, () => {
    test.use({ viewport: { width, height: 900 } });

    test('says that the resource is saved', async ({ page }) => {
      await goHome(page);
      await resetLocalFavoritesStorage(page);
      await searchAndGetFirstResult(page, {
        query: 'food',
        query_label: 'food',
        query_type: 'text',
      });
      const heart = page.getByTestId('favorite-btn').first();
      await expect(heart).toHaveAccessibleName(/^Favorite /);
      await expect(heart).not.toHaveAttribute('aria-pressed');

      await heart.click();
      await expect(heart).toHaveAccessibleName(/^Remove from list /);
      await expect(heart).not.toHaveAttribute('aria-pressed');

      await heart.click();
      await expect(heart).toHaveAccessibleName(/^Favorite /);
    });
  });
}

const STORAGE_KEY = 'local-favorites';
const SENT_IDS = ['e2e-saved-1', 'e2e-saved-2'];
const ADDED_DURING_SYNC = 'e2e-saved-3';

async function holdFirstSync(page: Page) {
  const sent: string[][] = [];
  let answerFirstSync = () => {};
  const firstSyncAnswered = new Promise<void>((resolve) => {
    answerFirstSync = resolve;
  });

  await page.context().route('**/*', async (route) => {
    const request = route.request();
    const body = request.postData() ?? '';
    if (!request.headers()['next-action'] || !body.includes('e2e-saved-')) {
      return route.fallback();
    }
    const args = JSON.parse(body);
    const isSync = args.length === 2;
    if (!isSync) {
      return route.fallback();
    }
    sent.push(args[0]);
    if (sent.length === 1) await firstSyncAnswered;
    await route.fulfill({
      contentType: 'text/x-component',
      body: '0:{"a":"$@1","f":"","b":"development"}\n1:"exists"\n',
    });
  });
  await page.context().route('**/api/auth/session', (route) =>
    route.fulfill({
      json: {
        user: { name: 'E2E' },
        expires: new Date(Date.now() + 3_600_000).toISOString(),
      },
    }),
  );

  return { sent, answerFirstSync: () => answerFirstSync() };
}

async function signInFromAnotherTab(page: Page) {
  const otherTab = await page.context().newPage();
  await otherTab.goto(page.url());
  const store = (key: string, value: unknown) =>
    otherTab.evaluate(
      ([k, v]) => window.localStorage.setItem(k, v),
      [key, JSON.stringify(value)],
    );

  await store(STORAGE_KEY, SENT_IDS);
  await store('nextauth.message', {
    event: 'session',
    data: { trigger: 'getSession' },
  });

  return { otherTab, store };
}

function storedFavorites(page: Page) {
  return page.evaluate(
    (key) => JSON.parse(window.localStorage.getItem(key) ?? '[]'),
    STORAGE_KEY,
  );
}

test.describe('Favorites sync after sign-in', () => {
  test('keeps a favorite added during the sync and sends it once, in the next sync', async ({
    page,
  }) => {
    const { sent, answerFirstSync } = await holdFirstSync(page);
    await goHome(page);
    const { store } = await signInFromAnotherTab(page);
    await expect
      .poll(() => sent.length, { timeout: ASYNC_UI_TIMEOUT_MS })
      .toBe(1);

    await store(STORAGE_KEY, [...SENT_IDS, ADDED_DURING_SYNC]);
    answerFirstSync();

    await expect
      .poll(() => storedFavorites(page), { timeout: ASYNC_UI_TIMEOUT_MS })
      .toEqual([]);
    expect(sent).toEqual([SENT_IDS, [ADDED_DURING_SYNC]]);
  });

  test('sends the saved favorites once when the person changes page during the sync', async ({
    page,
  }) => {
    const { sent, answerFirstSync } = await holdFirstSync(page);
    await goHome(page);
    await page.goto(`${page.url().replace(/\/$/, '')}/favorites/local`);
    await signInFromAnotherTab(page);
    await expect
      .poll(() => sent.length, { timeout: ASYNC_UI_TIMEOUT_MS })
      .toBe(1);

    await page.getByTestId('back-to-home').click();
    await expect(page.getByTestId('back-to-home')).toHaveCount(0);
    answerFirstSync();

    await expect
      .poll(() => storedFavorites(page), { timeout: ASYNC_UI_TIMEOUT_MS })
      .toEqual([]);
    expect(sent).toEqual([SENT_IDS]);
  });

  test('sends the saved favorites once when two signed-in tabs sync at the same time', async ({
    page,
  }) => {
    const { sent, answerFirstSync } = await holdFirstSync(page);
    await goHome(page);
    const { otherTab } = await signInFromAnotherTab(page);
    await expect
      .poll(() => sent.length, { timeout: ASYNC_UI_TIMEOUT_MS })
      .toBe(1);

    await page.evaluate(() =>
      window.localStorage.setItem(
        'nextauth.message',
        JSON.stringify({
          event: 'session',
          data: { trigger: 'getSession' },
          timestamp: Date.now(),
        }),
      ),
    );
    await expect
      .poll(
        () =>
          otherTab.evaluate(
            async () => (await navigator.locks.query()).pending?.length,
          ),
        { timeout: ASYNC_UI_TIMEOUT_MS },
      )
      .toBeGreaterThan(0);
    answerFirstSync();

    await expect
      .poll(
        () =>
          otherTab.evaluate(async () => {
            const { held, pending } = await navigator.locks.query();
            return (held?.length ?? 0) + (pending?.length ?? 0);
          }),
        { timeout: ASYNC_UI_TIMEOUT_MS },
      )
      .toBe(0);
    expect(await storedFavorites(page)).toEqual([]);
    expect(sent).toEqual([SENT_IDS]);
  });
});
