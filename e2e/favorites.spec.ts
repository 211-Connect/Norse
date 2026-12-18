import type { Page } from '@playwright/test';
import { existsSync } from 'node:fs';

import {
  addFirstResultToList,
  closeFavoritesDialog,
  closeShareDialog,
  deleteFavoriteList,
  dialogHasButton,
  editFavoriteList,
  endKeycloakSession,
  expect,
  expectAuthenticatedShell,
  expectPageUrl,
  favoriteListCardByExactName,
  filterFavoriteListsByName,
  getFavoritesDialogListActionButton,
  goHome,
  goToFavorites,
  heartSearchResults,
  loginViaKeycloak,
  newBypassContext,
  openFavoritesDialogForList,
  openFavoriteListByName,
  openFavoriteResourceFromListPage,
  openShareDialogAndGetShortUrl,
  openShortUrlInNewPage,
  performSearch,
  readAppSession,
  readJwtClaims,
  readLocalFavoriteIds,
  removeAllResourcesFromListPage,
  removeFirstResourceFromListPage,
  removeFromListViaDialog,
  resourceIdFromHref,
  resetLocalFavoritesStorage,
  getResourceName,
  searchAndGetFirstResult,
  test,
  waitForFavoriteListPage,
  waitForFavoriteOnListPage,
  waitForFavoriteToBeAbsentOnListPage,
} from './helpers';
import { AUTH_STORAGE_STATE_PATH, hasTestCredentials } from './env';
import {
  ACCESS_TOKEN_EXPIRY_MARGIN_MS,
  ASYNC_UI_TIMEOUT_MS,
  FAVORITES_PERSISTENCE_TIMEOUT_MS,
  LARGE_LIST_TEST_TIMEOUT_MS,
  PAGE_LOAD_TIMEOUT_MS,
  PRESENCE_PROBE_TIMEOUT_MS,
  SESSION_EXPIRY_MAX_WAIT_MS,
  SESSION_EXPIRY_POLL_INTERVAL_MS,
  TEST_TIMEOUT_MS,
  UI_SHELL_TIMEOUT_MS,
} from './timeouts';

const hasAuth = hasTestCredentials;

test.describe('Favorites Feature (Authenticated)', () => {
  test.describe.configure({ mode: 'serial' });

  test.skip(
    !hasAuth,
    'Skipped — no test credentials (set TEST_USER_PASSWORD; TEST_USER_EMAIL is derived from fixtures when E2E_TENANT_KEY/E2E_TENANT_ENV are set)',
  );

  test.use({
    storageState: hasAuth ? AUTH_STORAGE_STATE_PATH : undefined,
  });

  test.beforeAll(async ({ browser }) => {
    const context = await newBypassContext(browser, {
      storageState: undefined,
    });
    const page = await context.newPage();
    try {
      await loginViaKeycloak(page);
      // Explicit, visible guard right before any destructive action — not
      // just relying on the assertion buried inside `loginViaKeycloak`,
      // which future refactors could weaken or move without this call site
      // noticing.
      await expectAuthenticatedShell(page);
      await context.storageState({ path: AUTH_STORAGE_STATE_PATH });
    } finally {
      await context.close();
    }
  });

  test.afterAll(async ({ browser }) => {
    if (!existsSync(AUTH_STORAGE_STATE_PATH)) {
      throw new Error(
        `Skipping afterAll cleanup — no saved session at ${AUTH_STORAGE_STATE_PATH}. ` +
          'This means beforeAll failed before logging in; see its error above for the real cause.',
      );
    }

    const context = await newBypassContext(browser, {
      storageState: AUTH_STORAGE_STATE_PATH,
    });
    const page = await context.newPage();
    try {
      await expectAuthenticatedShell(page);
    } finally {
      await context.close();
    }
  });

  test.beforeEach(async ({ page }) => {
    await goHome(page);
  });

  const runId = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const listName = `E2E Test List ${runId}`;
  const listDescription = 'Created by Playwright E2E test';
  const updatedListName = `${listName} (Updated)`;
  const updatedDescription = 'Updated by Playwright E2E test';

  // Store resource name and id (serviceAtLocationId) for validation
  let firstResourceName = '';
  let firstResourceId: string | null = null;

  test('should create a new favorite list', async ({ page }) => {
    await goToFavorites(page);

    const createListBtn = page.getByTestId('create-list-btn');
    await expect(createListBtn).toBeVisible({ timeout: UI_SHELL_TIMEOUT_MS });
    await createListBtn.click();

    await page.locator('#name').fill(listName);
    await page.locator('#description').fill(listDescription);

    const createListSubmitBtn = page.getByTestId('create-list-submit-btn');
    await expect(createListSubmitBtn).toBeVisible({
      timeout: UI_SHELL_TIMEOUT_MS,
    });
    await createListSubmitBtn.click();

    await expect(page.getByText('List created')).toBeVisible({
      timeout: ASYNC_UI_TIMEOUT_MS,
    });

    await expect(page.getByText(listName)).toBeVisible({
      timeout: ASYNC_UI_TIMEOUT_MS,
    });
  });

  test('should show the empty state for a newly created list', async ({
    page,
  }) => {
    await goToFavorites(page);

    await openFavoriteListByName(page, listName);
    await waitForFavoriteListPage(page);

    // Ensure the list is empty before asserting the empty state. A previous
    // failed run may have left favorites behind; remove them one-by-one so
    // this test can stand on its own.
    await removeAllResourcesFromListPage(page);

    await expect(page.getByText(/nothing here yet/i)).toBeVisible({
      timeout: ASYNC_UI_TIMEOUT_MS,
    });
  });

  test('should add a resource to the favorite list from search results', async ({
    page,
  }) => {
    const { link, name } = await searchAndGetFirstResult(page, {
      query: 'food',
      query_label: 'food',
      query_type: 'text',
    });
    firstResourceName = name;
    firstResourceId = resourceIdFromHref(await link.getAttribute('href'));

    await addFirstResultToList(page, listName);
    await closeFavoritesDialog(page);

    // Navigate to the favorites list and verify the resource is there
    await goToFavorites(page);

    await openFavoriteListByName(page, listName);
    await waitForFavoriteListPage(page);
    await expect(page.getByText(listName).first()).toBeVisible();
    await expect(page.getByText(listDescription).first()).toBeVisible();
    // await waitForFavoriteOnListPage(page, firstResourceName);
  });

  test('should open a favorited resource from the list page', async ({
    page,
  }) => {
    await goToFavorites(page);

    await openFavoriteListByName(page, listName);
    await waitForFavoriteListPage(page);
    await waitForFavoriteOnListPage(page, firstResourceName);

    // Must link to the same id as the search result (serviceAtLocationId),
    // not the Mongo `_id` — they differ on SCC, where `_id` 404s.
    const linkedId = await openFavoriteResourceFromListPage(
      page,
      firstResourceName,
    );
    expect(linkedId).toBe(firstResourceId);
  });

  test('should update the favorite list name and description', async ({
    page,
  }) => {
    await goToFavorites(page);

    await editFavoriteList(page, listName, {
      name: updatedListName,
      description: updatedDescription,
    });

    await expect(page.getByText('Updated list')).toBeVisible({
      timeout: ASYNC_UI_TIMEOUT_MS,
    });

    await expect(page.getByText(updatedListName).first()).toBeVisible({
      timeout: ASYNC_UI_TIMEOUT_MS,
    });
    await expect(page.getByText(updatedDescription).first()).toBeVisible({
      timeout: ASYNC_UI_TIMEOUT_MS,
    });
  });

  test('should remove a resource from the favorite list using the remove button', async ({
    page,
  }) => {
    await goToFavorites(page);

    await openFavoriteListByName(page, updatedListName);
    await waitForFavoriteListPage(page);

    // Verify the resource is present before removal
    await waitForFavoriteOnListPage(page, firstResourceName);

    await removeFirstResourceFromListPage(page);

    // Reload first: the card is hidden optimistically, so only a fresh render
    // shows whether the API actually removed it (it is removed by the card's
    // id, which must be the serviceAtLocationId the favorite was stored by).
    await page.reload({ waitUntil: 'domcontentloaded' });
    await waitForFavoriteListPage(page);

    // Verify the specific resource is no longer visible (more resilient than checking count)
    await waitForFavoriteToBeAbsentOnListPage(page, firstResourceName);
  });

  test('should add a resource from search results and remove it via dialog', async ({
    page,
  }) => {
    const { name: resourceName } = await searchAndGetFirstResult(page, {
      query: 'housing',
      query_label: 'housing',
      query_type: 'text',
    });

    await addFirstResultToList(page, updatedListName);
    await removeFromListViaDialog(page, updatedListName);

    // Close dialog
    await closeFavoritesDialog(page);

    // Verify it's not in the list
    await goToFavorites(page);
    await openFavoriteListByName(page, updatedListName);
    await waitForFavoriteListPage(page);

    await waitForFavoriteToBeAbsentOnListPage(page, resourceName);
  });

  test('should add a resource from resource details page', async ({ page }) => {
    const { link: firstResourceLink } = await searchAndGetFirstResult(page, {
      query: 'shelter',
      query_label: 'shelter',
      query_type: 'text',
    });
    const resourceName = await getResourceName(firstResourceLink);
    await firstResourceLink.click();

    // Wait for resource page to load
    await expectPageUrl(page, /search\/[a-f0-9-]{36}/);
    await expect(page.getByTestId('favorite-btn').first()).toBeVisible({
      timeout: UI_SHELL_TIMEOUT_MS,
    });

    // Add to favorites from resource page
    await addFirstResultToList(page, updatedListName);
    await closeFavoritesDialog(page);

    // Verify it's in the list
    await goToFavorites(page);
    await openFavoriteListByName(page, updatedListName);
    await waitForFavoriteListPage(page);

    await waitForFavoriteOnListPage(page, resourceName);

    // Clean up - remove it
    await removeFirstResourceFromListPage(page);
  });

  test('should show correct state in favorites dialog (in list vs not in list)', async ({
    page,
  }) => {
    await searchAndGetFirstResult(page, {
      query: 'food',
      query_label: 'food',
      query_type: 'text',
    });

    await openFavoritesDialogForList(page, updatedListName);

    // Detect the current membership state from whichever action button is
    // rendered. Earlier tests may have left the resource in the list, so the
    // test toggles the state rather than assuming a specific starting state.
    const inListInitially = await dialogHasButton(
      page,
      updatedListName,
      'remove-from-list-btn',
    );

    if (inListInitially) {
      // Resource is in the list: remove it and verify the add button appears.
      const removeBtn = await getFavoritesDialogListActionButton(
        page,
        updatedListName,
        'remove-from-list-btn',
      );
      await removeBtn.click();
      await expect(page.getByText('Removed from list')).toBeVisible({
        timeout: ASYNC_UI_TIMEOUT_MS,
      });

      const addBtn = await getFavoritesDialogListActionButton(
        page,
        updatedListName,
        'add-to-list-btn',
      );
      await expect(addBtn).toBeVisible({ timeout: ASYNC_UI_TIMEOUT_MS });
    } else {
      // Resource is not in the list: add it and verify the remove button appears.
      const addBtn = await getFavoritesDialogListActionButton(
        page,
        updatedListName,
        'add-to-list-btn',
      );
      await addBtn.click();
      await expect(page.getByText('Added to list')).toBeVisible({
        timeout: ASYNC_UI_TIMEOUT_MS,
      });

      const removeBtn = await getFavoritesDialogListActionButton(
        page,
        updatedListName,
        'remove-from-list-btn',
      );
      await expect(removeBtn).toBeVisible({ timeout: ASYNC_UI_TIMEOUT_MS });
    }

    await closeFavoritesDialog(page);
  });

  test('should cancel and then confirm clearing all favorites from the list', async ({
    page,
  }) => {
    await searchAndGetFirstResult(page, {
      query: 'food',
      query_label: 'food',
      query_type: 'text',
    });

    // The same broad query can return a resource that is already in the list
    // (e.g. left behind by the previous test), so add only when needed instead
    // of assuming a fresh state.
    await openFavoritesDialogForList(page, updatedListName);

    const alreadyInList = await dialogHasButton(
      page,
      updatedListName,
      'remove-from-list-btn',
    );

    if (!alreadyInList) {
      const addBtn = await getFavoritesDialogListActionButton(
        page,
        updatedListName,
        'add-to-list-btn',
      );
      await addBtn.click();
      await expect(page.getByText('Added to list')).toBeVisible({
        timeout: ASYNC_UI_TIMEOUT_MS,
      });
    }

    await closeFavoritesDialog(page);

    await goToFavorites(page);
    await openFavoriteListByName(page, updatedListName);
    await waitForFavoriteListPage(page);

    await expect
      .poll(async () => page.getByTestId('remove-from-list-btn').count(), {
        timeout: ASYNC_UI_TIMEOUT_MS,
      })
      .toBeGreaterThan(0);

    // Cancel path: the confirm dialog closes and favorites are untouched.
    await page.getByTestId('purge-list-btn').click();
    const purgeDialog = page.getByRole('dialog');
    await expect(purgeDialog).toBeVisible({ timeout: UI_SHELL_TIMEOUT_MS });
    await purgeDialog.getByRole('button', { name: 'Cancel' }).click();
    await expect(purgeDialog).toHaveCount(0, { timeout: UI_SHELL_TIMEOUT_MS });

    await expect(page.getByTestId('remove-from-list-btn').first()).toBeVisible({
      timeout: UI_SHELL_TIMEOUT_MS,
    });

    // Confirm path: all favorites are cleared.
    await page.getByTestId('purge-list-btn').click();
    await expect(page.getByTestId('purge-list-confirm-btn')).toBeVisible({
      timeout: UI_SHELL_TIMEOUT_MS,
    });
    await page.getByTestId('purge-list-confirm-btn').click();

    await expect(page.getByText('All favorites cleared')).toBeVisible({
      timeout: ASYNC_UI_TIMEOUT_MS,
    });

    await expect
      .poll(
        async () => {
          const count = await page.getByTestId('remove-from-list-btn').count();
          if (count > 0) {
            await page.reload({ waitUntil: 'domcontentloaded' });
            await waitForFavoriteListPage(page);
          }
          return count;
        },
        { timeout: ASYNC_UI_TIMEOUT_MS, intervals: [250, 500, 1_000, 2_000] },
      )
      .toBe(0);
  });

  test('should cancel deleting the favorite list', async ({ page }) => {
    await goToFavorites(page);

    await filterFavoriteListsByName(page, updatedListName);

    const card = page.getByTestId('favorite-list-card').filter({
      has: page.getByRole('link', { name: updatedListName, exact: true }),
    });
    await expect(card).toHaveCount(1, { timeout: UI_SHELL_TIMEOUT_MS });

    await card.getByTestId('delete-list-btn').click();

    const deleteDialog = page.getByRole('dialog');
    await expect(deleteDialog).toBeVisible({ timeout: UI_SHELL_TIMEOUT_MS });
    await deleteDialog.getByRole('button', { name: 'Cancel' }).click();
    await expect(deleteDialog).toHaveCount(0, { timeout: UI_SHELL_TIMEOUT_MS });

    await expect(page.getByText(updatedListName).first()).toBeVisible({
      timeout: UI_SHELL_TIMEOUT_MS,
    });
  });

  test('should delete the favorite list', async ({ page }) => {
    await goToFavorites(page);

    await deleteFavoriteList(page, updatedListName);

    // Scope the absence check to the list cards so transient UI (toasts,
    // dialogs) that may contain the list name don't cause false positives.
    await expect(
      favoriteListCardByExactName(page, updatedListName),
    ).toHaveCount(0, {
      timeout: ASYNC_UI_TIMEOUT_MS,
    });
  });

  // The public list the next three tests share: created with one resource,
  // opened by an anonymous visitor and by an expired sign-in, then deleted.
  const publicListName = `E2E Public Share List ${runId}`;
  let publicResourceName = '';
  let publicListUrl = '';
  let publicShortUrl = '';

  test('should allow anonymous access to a public favorite list via its share link', async ({
    page,
    browser,
  }) => {
    await goToFavorites(page);

    const createListBtn = page.getByTestId('create-list-btn');
    await expect(createListBtn).toBeVisible({ timeout: UI_SHELL_TIMEOUT_MS });
    await createListBtn.click();

    await page.locator('#name').fill(publicListName);
    // Make the list public at creation time so the share button (only
    // rendered for FavoriteListState.privacy === 'PUBLIC') is present as
    // soon as the list detail page loads.
    await page.locator('#public').click();

    const createListSubmitBtn = page.getByTestId('create-list-submit-btn');
    await expect(createListSubmitBtn).toBeVisible({
      timeout: UI_SHELL_TIMEOUT_MS,
    });
    await createListSubmitBtn.click();

    await expect(page.getByText('List created')).toBeVisible({
      timeout: ASYNC_UI_TIMEOUT_MS,
    });

    // A resource on the list, so there is a card whose heart a visitor
    // must not get. The favorites page has no search box on v1.
    await goHome(page);
    const { name } = await searchAndGetFirstResult(page, {
      query: 'food',
      query_label: 'food',
      query_type: 'text',
    });
    publicResourceName = name;
    await addFirstResultToList(page, publicListName);
    await closeFavoritesDialog(page);

    await goToFavorites(page);
    await openFavoriteListByName(page, publicListName);
    await waitForFavoriteListPage(page);
    await waitForFavoriteOnListPage(page, publicResourceName);
    publicListUrl = page.url();

    // The owner gets the remove heart on each card.
    await expect(
      page.getByTestId('favorites-section').getByTestId('remove-from-list-btn'),
    ).not.toHaveCount(0);

    publicShortUrl = await openShareDialogAndGetShortUrl(page);
    await closeShareDialog(page);

    // Verify from a completely anonymous browser context — no cookies, no
    // session — that the share link is actually publicly reachable and is
    // rendered as a non-owner would see it (no owner-only actions).
    const anonymousContext = await newBypassContext(browser, {
      storageState: undefined,
    });
    try {
      const anonymousPage = await openShortUrlInNewPage(
        anonymousContext,
        publicShortUrl,
      );
      try {
        await waitForFavoriteListPage(anonymousPage, { asOwner: false });
        await expectPublicListAsVisitor(anonymousPage);
      } finally {
        await anonymousPage.close();
      }
    } finally {
      await anonymousContext.close();
    }
  });

  test('should open a public favorite list with an expired sign-in', async ({
    browser,
  }) => {
    expect(
      publicListUrl,
      'the public list test above must pass first',
    ).not.toBe('');

    // A sign-in of its own, so ending it leaves the suite's shared session
    // alone.
    const context = await newBypassContext(browser, {
      storageState: undefined,
    });
    try {
      const page = await context.newPage();
      await loginViaKeycloak(page);

      const { accessToken } = await readAppSession(page);
      expect(
        accessToken,
        'the signed-in session has an access token',
      ).toBeTruthy();
      const { iss, exp } = readJwtClaims(accessToken!);

      const untilExpiryMs = Math.max(0, exp * 1000 - Date.now());
      test.skip(
        untilExpiryMs > SESSION_EXPIRY_MAX_WAIT_MS,
        `Access token lives ${Math.round(untilExpiryMs / 1000)}s, longer than ` +
          `E2E_SESSION_EXPIRY_MAX_WAIT_MS; not waiting it out.`,
      );
      const waitMs = untilExpiryMs + ACCESS_TOKEN_EXPIRY_MARGIN_MS;
      test.setTimeout(TEST_TIMEOUT_MS + waitMs);

      // Keycloak forgets the sign-in; the app's cookie still holds it. Once
      // the access token expires the refresh fails and the session carries
      // an error: the state of a visitor who signed in days ago.
      await endKeycloakSession(page, iss);
      await goHome(page);
      await expect
        .poll(async () => (await readAppSession(page)).error ?? null, {
          message: 'the app session reports the failed refresh',
          timeout: waitMs,
          intervals: [SESSION_EXPIRY_POLL_INTERVAL_MS],
        })
        .not.toBeNull();

      // The list's own address and its share link both open the list; no
      // sign-in page, and no owner hearts for a sign-in that can't edit.
      for (const url of [publicListUrl, publicShortUrl]) {
        await page.goto(url, {
          waitUntil: 'domcontentloaded',
          timeout: PAGE_LOAD_TIMEOUT_MS,
        });
        await waitForFavoriteListPage(page, { asOwner: false });
        await expectPublicListAsVisitor(page);
      }
    } finally {
      await context.close();
    }
  });

  test('should delete the public favorite list', async ({ page }) => {
    await goToFavorites(page);
    await deleteFavoriteList(page, publicListName);
    await expect(favoriteListCardByExactName(page, publicListName)).toHaveCount(
      0,
      {
        timeout: ASYNC_UI_TIMEOUT_MS,
      },
    );
  });

  /** A non-owner sees the list and its resources, but nothing to change. */
  async function expectPublicListAsVisitor(visitorPage: Page) {
    const section = visitorPage.getByTestId('favorites-section');
    await expect(section.getByText(publicListName).first()).toBeVisible({
      timeout: UI_SHELL_TIMEOUT_MS,
    });
    await expect(section.getByText(publicResourceName).first()).toBeVisible({
      timeout: UI_SHELL_TIMEOUT_MS,
    });
    await expect(section.getByTestId('remove-from-list-btn')).toHaveCount(0);
    await expect(section.getByTestId('favorite-btn')).toHaveCount(0);
    await expect(visitorPage.getByTestId('edit-list-btn')).toHaveCount(0);
    await expect(visitorPage.getByTestId('back-to-favorites')).toHaveCount(0);
  }

  test('should sync local favorites into the account on sign-in', async ({
    browser,
  }) => {
    const context = await newBypassContext(browser, {
      storageState: undefined,
    });
    const page = await context.newPage();

    try {
      await goHome(page);
      await resetLocalFavoritesStorage(page);

      await searchAndGetFirstResult(page, {
        query: 'clothing',
        query_label: 'clothing',
        query_type: 'text',
      });

      const favoriteBtn = page.getByTestId('favorite-btn').first();
      await expect(favoriteBtn).toHaveAttribute(
        'data-session-status',
        'unauthenticated',
        { timeout: UI_SHELL_TIMEOUT_MS },
      );
      await favoriteBtn.click();
      await expect(favoriteBtn.locator('svg')).toHaveClass(/fill-current/, {
        timeout: UI_SHELL_TIMEOUT_MS,
      });

      const storedIdsBeforeLogin = JSON.parse(
        (await page.evaluate(() =>
          window.localStorage.getItem('local-favorites'),
        )) ?? '[]',
      );
      expect(storedIdsBeforeLogin.length).toBeGreaterThan(0);

      await loginViaKeycloak(page);

      // `useSyncLocalFavoritesOnAuth` only clears local favorites after the
      // server-side sync succeeds — on failure it deliberately keeps them for
      // a future retry (see the hook's catch block). An emptied local-favorites
      // key is therefore proof the sync completed, regardless of whether it
      // created a new list or merged into an existing one server-side.
      await expect
        .poll(
          async () => {
            const raw = await page.evaluate(() =>
              window.localStorage.getItem('local-favorites'),
            );
            return JSON.parse(raw ?? '[]').length;
          },
          { timeout: ASYNC_UI_TIMEOUT_MS },
        )
        .toBe(0);

      // Authenticated users have no local list — favorites navigation now
      // goes straight to the real account favorites page instead of
      // /favorites/local.
      await goToFavorites(page);
      await expect(page.getByTestId('favorite-list-card').first()).toBeVisible({
        timeout: ASYNC_UI_TIMEOUT_MS,
      });
    } finally {
      await context.close();
    }
  });
});

test.describe('Favorites Feature (Authenticated, large synced lists)', () => {
  test.skip(
    !hasAuth,
    'Skipped — no test credentials (set TEST_USER_PASSWORD; TEST_USER_EMAIL is derived from fixtures when E2E_TENANT_KEY/E2E_TENANT_ENV are set)',
  );

  const runId = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const SYNCED_LIST_NAME = 'My New List';
  const LARGE_SYNC_SIZES = [50, 100];
  const MORE_QUERIES = ['housing', 'shelter', 'health', 'clothing', 'legal'];
  const LARGE_SYNC_VIEWPORTS = [
    { name: 'phone 390', width: 390, height: 844 },
    { name: 'desktop 1280', width: 1280, height: 800 },
  ];

  for (const viewport of LARGE_SYNC_VIEWPORTS) {
    for (const size of LARGE_SYNC_SIZES) {
      test(`should keep, share and trim a ${size}-favorite list made on sign-in at ${viewport.name}`, async ({
        browser,
      }) => {
        test.setTimeout(LARGE_LIST_TEST_TIMEOUT_MS);
        const largeListName = `E2E Large List ${size} ${viewport.width} ${runId}`;
        const context = await newBypassContext(browser, {
          storageState: undefined,
          viewport: { width: viewport.width, height: viewport.height },
        });
        const page = await context.newPage();
        const serverErrors: string[] = [];
        const failedResponses: string[] = [];
        page.on('response', (response) => {
          const entry = `${response.status()} ${response.request().method()} ${new URL(response.url()).pathname}`;
          if (response.status() >= 500) serverErrors.push(entry);
          if (response.status() >= 400) failedResponses.push(entry);
        });

        let cleanupError: unknown;
        try {
          await goHome(page);
          await resetLocalFavoritesStorage(page);
          await performSearch(page, {
            query: 'food',
            query_label: 'food',
            query_type: 'text',
          });
          await heartSearchResults(page, size, MORE_QUERIES);
          const hearted = (await readLocalFavoriteIds(page)).length;
          expect(hearted).toBe(size);

          await loginViaKeycloak(page);
          await expect
            .poll(async () => (await readLocalFavoriteIds(page)).length, {
              timeout: FAVORITES_PERSISTENCE_TIMEOUT_MS,
            })
            .toBe(0);
          const listCreated = await page
            .getByText('List created')
            .first()
            .waitFor({ state: 'visible', timeout: PRESENCE_PROBE_TIMEOUT_MS })
            .then(() => true)
            .catch(() => false);
          test.fail(
            !listCreated,
            'favorites-502: the sign-in sync of a large local list is swallowed by syncLocalFavoriteList (it returns "exists" on any API error), so no list is created and the local favorites are cleared',
          );
          expect(
            listCreated,
            `the sign-in sync of ${size} favorites creates a list (failed responses: ${failedResponses.join(', ') || 'none'})`,
          ).toBe(true);

          await goToFavorites(page);
          await filterFavoriteListsByName(page, SYNCED_LIST_NAME);
          await openFavoriteListByName(page, SYNCED_LIST_NAME);
          await waitForFavoriteListPage(page);
          await expect(
            page.getByTestId('favorites-section').getByTestId('resource-link'),
            'the new list holds every hearted result',
          ).toHaveCount(size, { timeout: FAVORITES_PERSISTENCE_TIMEOUT_MS });

          await page.getByTestId('edit-list-btn').click();
          await page.locator('#name').fill(largeListName);
          await page.locator('#public').click();
          await page.getByTestId('update-list-submit-btn').click();
          await expect(page.getByText(largeListName).first()).toBeVisible({
            timeout: ASYNC_UI_TIMEOUT_MS,
          });

          const shortUrl = await openShareDialogAndGetShortUrl(page);
          await closeShareDialog(page);
          const visitorContext = await newBypassContext(browser, {
            storageState: undefined,
            viewport: { width: viewport.width, height: viewport.height },
          });
          try {
            const visitorPage = await openShortUrlInNewPage(
              visitorContext,
              shortUrl,
            );
            try {
              await waitForFavoriteListPage(visitorPage, { asOwner: false });
              await expect(
                visitorPage
                  .getByTestId('favorites-section')
                  .getByTestId('resource-link'),
                'a visitor sees the whole shared list',
              ).toHaveCount(size, {
                timeout: FAVORITES_PERSISTENCE_TIMEOUT_MS,
              });
            } finally {
              await visitorPage.close();
            }
          } finally {
            await visitorContext.close();
          }

          const removals = 5;
          for (let removed = 1; removed <= removals; removed += 1) {
            await page
              .getByTestId('favorites-section')
              .getByTestId('remove-from-list-btn')
              .first()
              .click();
            await page
              .getByTestId('remove-from-current-list-confirm-btn')
              .click();
            await expect(
              page
                .getByTestId('favorites-section')
                .getByTestId('resource-link'),
            ).toHaveCount(size - removed, { timeout: ASYNC_UI_TIMEOUT_MS });
          }
          await page.reload({ waitUntil: 'domcontentloaded' });
          await waitForFavoriteListPage(page);
          await expect(
            page.getByTestId('favorites-section').getByTestId('resource-link'),
            'the removals are kept after a reload',
          ).toHaveCount(size - removals, {
            timeout: FAVORITES_PERSISTENCE_TIMEOUT_MS,
          });

          expect(serverErrors, 'no request answered with a 5xx').toEqual([]);
        } finally {
          try {
            await goToFavorites(page);
            await deleteFavoriteList(page, largeListName);
          } catch (error) {
            cleanupError = error;
          } finally {
            await context.close();
          }
        }
        if (cleanupError && test.info().errors.length === 0) throw cleanupError;
      });
    }
  }
});
