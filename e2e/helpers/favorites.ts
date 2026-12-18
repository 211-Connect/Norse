import { type Page, expect } from '@playwright/test';

import {
  ASYNC_UI_TIMEOUT_MS,
  FAVORITES_PERSISTENCE_TIMEOUT_MS,
  SEARCH_NAV_TIMEOUT_MS,
  UI_SHELL_TIMEOUT_MS,
  expectVisibleEventually,
} from '../timeouts';
import { isVisible } from './internal';
import { goHome } from './navigation';
import { isV2SearchEnabled } from './live-config';
import {
  expectNextResultsOffered,
  loadNextResults,
  performSearch,
} from './search';
import { expectPageUrl } from './url';

/**
 * The header's favorites button, visible. Below the desktop width it sits in
 * the navigation sheet, so the sheet is opened first.
 */
async function openFavoritesNavButton(page: Page) {
  const favoritesButton = page.locator('[data-testid="favorites-btn"]:visible');
  if (!(await isVisible(favoritesButton))) {
    await page.getByRole('button', { name: 'Toggle navigation menu' }).click();
  }
  await expect(favoritesButton).toBeVisible({ timeout: UI_SHELL_TIMEOUT_MS });
  return favoritesButton;
}

export async function goToFavorites(page: Page) {
  // In client-side routing, URL can update without a new document "load".
  // Assert URL state directly and fail fast if auth gating opens a modal instead.
  const favoritesButton = await openFavoritesNavButton(page);
  const authPrompt = page.getByRole('dialog', { name: /sign in required/i });

  await favoritesButton.click();

  await expect
    .poll(
      async () => {
        if (await isVisible(authPrompt)) return 'auth-required';

        return page.url().includes('/favorites') ? 'favorites' : 'pending';
      },
      {
        timeout: SEARCH_NAV_TIMEOUT_MS,
        message:
          'Expected favorites navigation, but the app either stayed put or opened the auth prompt.',
      },
    )
    .not.toBe('pending');

  if (await isVisible(authPrompt)) {
    throw new Error(
      'Favorites navigation was blocked by the "Sign in required" dialog. Ensure loginViaKeycloak() finishes with an authenticated app session before calling goToFavorites().',
    );
  }

  await expectPageUrl(page, (url) => url.pathname.includes('/favorites'));
  await expect(page.getByTestId('create-list-btn')).toBeVisible({
    timeout: UI_SHELL_TIMEOUT_MS,
  });
}

export async function resetLocalFavoritesStorage(page: Page) {
  await page.evaluate(() => {
    window.localStorage.removeItem('local-favorites');
  });
}

export async function goToLocalFavorites(page: Page) {
  const favoritesButton = await openFavoritesNavButton(page);
  const authPrompt = page.getByRole('dialog', { name: /sign in required/i });

  await favoritesButton.click();

  await expect
    .poll(
      async () => {
        if (await isVisible(authPrompt)) return 'auth-required';
        return page.url().includes('/favorites/local')
          ? 'local-favorites'
          : 'pending';
      },
      {
        timeout: SEARCH_NAV_TIMEOUT_MS,
        message:
          'Expected anonymous favorites navigation to local favorites page.',
      },
    )
    .not.toBe('pending');

  if (await isVisible(authPrompt)) {
    throw new Error(
      'Anonymous favorites navigation was blocked by the "Sign in required" dialog.',
    );
  }

  await expectPageUrl(page, (url) => url.pathname.includes('/favorites/local'));
  await expect(page.getByTestId('back-to-home')).toBeVisible({
    timeout: UI_SHELL_TIMEOUT_MS,
  });
}

/**
 * Favorites list-detail URL id. The list id comes from the Norse API; observed
 * as a dash-delimited hex string. Kept permissive (`{24,36}`) to tolerate both
 * the short form seen in some environments and full 36-char UUIDs — tighten
 * once the canonical format is confirmed against a live run. See e2e/AGENTS.md.
 */
const FAVORITES_LIST_URL_RE = /favorites\/[a-f0-9-]{24,36}/;

/**
 * Wait until the browser is on a favorites list-detail page and its content
 * is rendered. Single source of truth for the list-page contract (previously
 * split across two near-identical helpers).
 *
 * `back-to-favorites` (`favorites-section.tsx`) is owner-only chrome — it's
 * only rendered when `favoriteList.viewingAsOwner` is true, which is never
 * the case for an anonymous visitor following a public list's share link.
 * Pass `{ asOwner: false }` for that scenario so the wait targets
 * `favorites-section` (always rendered, regardless of viewer) instead of
 * `back-to-favorites` (would time out forever for a non-owner).
 */
export async function waitForFavoriteListPage(
  page: Page,
  { asOwner = true }: { asOwner?: boolean } = {},
) {
  await expectPageUrl(page, FAVORITES_LIST_URL_RE);
  await page
    .getByTestId(asOwner ? 'back-to-favorites' : 'favorites-section')
    .waitFor({ state: 'visible', timeout: UI_SHELL_TIMEOUT_MS });
}

/**
 * The favorites detail page is server-rendered and can briefly lag behind a
 * just-completed add/remove mutation. Reload until the requested favorite is
 * actually rendered on the page.
 */
export async function waitForFavoriteOnListPage(
  page: Page,
  resourceName: string,
) {
  await expect
    .poll(
      async () => {
        const emptyStateVisible = await page
          .getByText(/nothing here yet/i)
          .isVisible()
          .catch(() => false);
        const resourceVisible = await page
          .getByText(resourceName)
          .first()
          .isVisible()
          .catch(() => false);

        if (!resourceVisible) {
          await page.reload({ waitUntil: 'domcontentloaded' });
          await waitForFavoriteListPage(page);
        }

        return {
          emptyStateVisible,
          resourceVisible,
        };
      },
      {
        timeout: FAVORITES_PERSISTENCE_TIMEOUT_MS,
        intervals: [250, 500, 1_000, 2_000],
      },
    )
    .toEqual({
      emptyStateVisible: false,
      resourceVisible: true,
    });
}

/**
 * The inverse of `waitForFavoriteOnListPage`: after a remove mutation, reload
 * the server-rendered list page until the favorite is no longer present.
 */
export async function waitForFavoriteToBeAbsentOnListPage(
  page: Page,
  resourceName: string,
) {
  await expect
    .poll(
      async () => {
        const matches = await page.getByText(resourceName).count();
        if (matches > 0) {
          await page.reload({ waitUntil: 'domcontentloaded' });
          await waitForFavoriteListPage(page);
        }
        return matches;
      },
      {
        timeout: FAVORITES_PERSISTENCE_TIMEOUT_MS,
        intervals: [250, 500, 1_000, 2_000],
      },
    )
    .toBe(0);
}

/** The resource id a `/search/<id>` href points at (locale prefix, query and trailing slash ignored). */
export function resourceIdFromHref(href: string | null): string | null {
  return href?.match(/\/search\/([^/?#]+)/)?.[1] ?? null;
}

/**
 * Opens a favorite from the list page by its card link and asserts the
 * resource page loads. The link must carry the serviceAtLocationId (a UUID,
 * like search-result links) — on tenants whose Mongo `_id` is an ObjectId
 * (e.g. SCC), linking by `_id` lands on a 404.
 */
export async function openFavoriteResourceFromListPage(
  page: Page,
  resourceName: string,
) {
  const link = page
    .getByTestId('resource-link')
    .filter({ hasText: resourceName })
    .first();
  await expect(link).toBeVisible({ timeout: UI_SHELL_TIMEOUT_MS });
  const resourceId = resourceIdFromHref(await link.getAttribute('href'));

  await link.click();

  await expectPageUrl(page, /\/search\/[a-f0-9-]{36}\/?(?:[?#]|$)/);
  await expect(page.getByTestId('favorite-btn').first()).toBeVisible({
    timeout: UI_SHELL_TIMEOUT_MS,
  });

  return resourceId;
}

export function favoriteListCardByExactName(page: Page, listName: string) {
  return page.getByTestId('favorite-list-card').filter({
    has: page.getByRole('link', { name: listName, exact: true }),
  });
}

export async function deleteFavoriteList(
  page: Page,
  listName: string,
): Promise<void> {
  await filterFavoriteListsByName(page, listName);

  const card = favoriteListCardByExactName(page, listName);
  await expect(card).toHaveCount(1, { timeout: UI_SHELL_TIMEOUT_MS });

  const deleteListBtn = card.getByTestId('delete-list-btn');
  await deleteListBtn.waitFor({
    state: 'visible',
    timeout: UI_SHELL_TIMEOUT_MS,
  });
  await deleteListBtn.click();

  const deleteListConfirmBtn = page.getByTestId('delete-list-confirm-btn');
  await deleteListConfirmBtn.waitFor({
    state: 'visible',
    timeout: UI_SHELL_TIMEOUT_MS,
  });
  await deleteListConfirmBtn.click();
}

export async function editFavoriteList(
  page: Page,
  currentListName: string,
  { name, description }: { name: string; description: string },
): Promise<void> {
  await filterFavoriteListsByName(page, currentListName);

  const card = favoriteListCardByExactName(page, currentListName);
  await expect(card).toHaveCount(1, { timeout: UI_SHELL_TIMEOUT_MS });

  const editListBtn = card.getByTestId('edit-list-btn');
  await editListBtn.waitFor({ state: 'visible', timeout: UI_SHELL_TIMEOUT_MS });
  await editListBtn.click();

  const nameInput = page.locator('#name');
  await expect(nameInput).toBeVisible({ timeout: UI_SHELL_TIMEOUT_MS });
  await nameInput.fill(name);

  const descInput = page.locator('#description');
  await descInput.fill(description);

  const updateListSubmitBtn = page.getByTestId('update-list-submit-btn');
  await expect(updateListSubmitBtn).toBeVisible({
    timeout: UI_SHELL_TIMEOUT_MS,
  });
  await updateListSubmitBtn.click();
}

export async function waitForFavoritesDialogReady(page: Page) {
  await expect(page.getByTestId('favorites-loading-skeleton')).not.toBeVisible({
    timeout: ASYNC_UI_TIMEOUT_MS,
  });
  await expect(page.getByTestId('favorites-list-loaded')).toBeAttached({
    timeout: ASYNC_UI_TIMEOUT_MS,
  });
  await expect(page.getByTestId('favorites-search-input')).toBeVisible({
    timeout: UI_SHELL_TIMEOUT_MS,
  });
}

/**
 * On the /favorites listing page, filter the lists by name so the target list
 * is guaranteed to be on screen. This makes tests resilient to accumulated
 * leftover lists that would otherwise push the target onto another page or
 * below the fold.
 */
export async function filterFavoriteListsByName(page: Page, listName: string) {
  const searchInput = page.getByTestId('list-search-input');
  await expect(searchInput).toBeVisible({ timeout: UI_SHELL_TIMEOUT_MS });
  await searchInput.fill(listName);

  // The filter is debounced and then re-fetched server-side. Wait for the
  // debounced router push to land in the URL before clicking the list link.
  // Otherwise the pending `/favorites?search=...` update can race with the
  // `/favorites/:id` navigation and leave us on the listing page.
  await expect
    .poll(
      async () => {
        try {
          return new URL(page.url()).searchParams.get('search');
        } catch {
          return null;
        }
      },
      { timeout: ASYNC_UI_TIMEOUT_MS },
    )
    .toBe(listName);

  // The filter is debounced and then re-fetched server-side. The server-side
  // search index can briefly lag behind a just-completed rename, so reload and
  // re-filter until the target card appears.
  await expect
    .poll(
      async () => {
        const card = favoriteListCardByExactName(page, listName);
        const visible = await card.isVisible().catch(() => false);
        if (!visible) {
          await page.reload({ waitUntil: 'domcontentloaded' });
          const reloadedSearchInput = page.getByTestId('list-search-input');
          await expect(reloadedSearchInput).toBeVisible({
            timeout: UI_SHELL_TIMEOUT_MS,
          });
          await reloadedSearchInput.fill(listName);
        }
        return visible;
      },
      {
        timeout: ASYNC_UI_TIMEOUT_MS,
        intervals: [250, 500, 1_000, 2_000],
      },
    )
    .toBe(true);
}

/**
 * Open a favorite list from the /favorites listing page by filtering to it
 * first, then clicking its title link.
 */
export async function openFavoriteListByName(page: Page, listName: string) {
  await filterFavoriteListsByName(page, listName);

  const card = favoriteListCardByExactName(page, listName);
  await card.waitFor({ state: 'visible', timeout: UI_SHELL_TIMEOUT_MS });
  await card.getByRole('link', { name: listName, exact: true }).click();
}

export async function filterFavoritesDialogLists(page: Page, listName: string) {
  const searchBar = page.getByTestId('favorites-search-input');
  await expect(searchBar).toBeVisible({ timeout: UI_SHELL_TIMEOUT_MS });
  await searchBar.fill(listName);
  await expect(page.getByTestId('favorites-loading-skeleton')).not.toBeVisible({
    timeout: ASYNC_UI_TIMEOUT_MS,
  });
  await expectVisibleEventually(page.getByText(listName).first(), {
    timeout: ASYNC_UI_TIMEOUT_MS,
  });
}

export async function dialogHasButton(
  page: Page,
  listName: string,
  testId: 'add-to-list-btn' | 'remove-from-list-btn',
): Promise<boolean> {
  const dialog = page.getByRole('dialog', { name: /manage favorites/i });
  const row = dialog.getByTestId('favorites-list-row').filter({
    has: page.getByRole('link', { name: listName, exact: true }),
  });
  return (await row.getByTestId(testId).count()) > 0;
}

export async function getFavoritesDialogListActionButton(
  page: Page,
  listName: string,
  testId: 'add-to-list-btn' | 'remove-from-list-btn',
) {
  const dialog = page.getByRole('dialog', { name: /manage favorites/i });
  const row = dialog.getByTestId('favorites-list-row').filter({
    has: page.getByRole('link', { name: listName, exact: true }),
  });
  await expect(row).toBeVisible({ timeout: ASYNC_UI_TIMEOUT_MS });

  const button = row.getByTestId(testId);
  await expect(button).toBeVisible({ timeout: UI_SHELL_TIMEOUT_MS });
  return button;
}

export async function closeFavoritesDialog(page: Page) {
  await page.getByRole('button', { name: 'Close' }).click();
  await expect(
    page.getByRole('dialog', { name: /manage favorites/i }),
  ).toHaveCount(0, { timeout: ASYNC_UI_TIMEOUT_MS });
}

/**
 * Opens the favorites dialog from the page's first `favorite-btn` (search
 * result card or resource-detail page — same testid either way) and filters
 * it to `listName`. Shared setup for the add/remove-via-dialog flows below.
 */
export async function openFavoritesDialogForList(page: Page, listName: string) {
  const favoriteBtn = page.getByTestId('favorite-btn').first();
  await expect(favoriteBtn).toBeVisible({ timeout: UI_SHELL_TIMEOUT_MS });
  await favoriteBtn.click();

  await waitForFavoritesDialogReady(page);
  await filterFavoritesDialogLists(page, listName);
}

/**
 * Opens the favorites dialog on the first result, adds it to `listName`, and
 * asserts the "Added to list" confirmation. Leaves the dialog open.
 */
export async function addFirstResultToList(page: Page, listName: string) {
  await openFavoritesDialogForList(page, listName);

  const addBtn = await getFavoritesDialogListActionButton(
    page,
    listName,
    'add-to-list-btn',
  );
  await addBtn.click();

  await expect(page.getByText('Added to list')).toBeVisible({
    timeout: ASYNC_UI_TIMEOUT_MS,
  });
}

/**
 * Removes the current dialog's item from `listName` via the "Remove from
 * list" action and asserts the "Removed from list" confirmation. Assumes the
 * favorites dialog is already open and filtered to `listName`.
 */
export async function removeFromListViaDialog(page: Page, listName: string) {
  const removeBtn = await getFavoritesDialogListActionButton(
    page,
    listName,
    'remove-from-list-btn',
  );
  await removeBtn.click();

  await expect(page.getByText('Removed from list')).toBeVisible({
    timeout: ASYNC_UI_TIMEOUT_MS,
  });
}

/**
 * On a favorites list-detail page, removes every listed resource one-by-one
 * until the list is empty. Use to make empty-state assertions resilient when a
 * previous run left leftover favorites behind.
 */
export async function removeAllResourcesFromListPage(page: Page) {
  await expect
    .poll(
      async () => {
        const count = await page.getByTestId('remove-from-list-btn').count();
        if (count > 0) {
          await removeFirstResourceFromListPage(page);
          await page.reload({ waitUntil: 'domcontentloaded' });
          await waitForFavoriteListPage(page);
        }
        return count;
      },
      {
        timeout: FAVORITES_PERSISTENCE_TIMEOUT_MS,
        intervals: [250, 500, 1_000, 2_000, 4_000],
      },
    )
    .toBe(0);
}

/**
 * On a favorites list-detail page (not the dialog), removes the first listed
 * resource via its inline remove button + confirm, and asserts the "Removed
 * from list" confirmation.
 */
export async function removeFirstResourceFromListPage(page: Page) {
  const removeTrigger = page.getByTestId('remove-from-list-btn').first();
  await expect(removeTrigger).toBeVisible({ timeout: UI_SHELL_TIMEOUT_MS });
  await removeTrigger.click();

  const removeConfirmBtn = page.getByTestId(
    'remove-from-current-list-confirm-btn',
  );
  await expect(removeConfirmBtn).toBeVisible({ timeout: UI_SHELL_TIMEOUT_MS });
  await removeConfirmBtn.click();

  await expect(page.getByText('Removed from list')).toBeVisible({
    timeout: ASYNC_UI_TIMEOUT_MS,
  });
}

/**
 * Anonymous (local) favoriting: hearts the top `count` search results, waits
 * for each heart to fill, and returns their names in result order.
 */
export async function favoriteTopResultsLocally(page: Page, count: number) {
  const names: string[] = [];
  for (let i = 0; i < count; i += 1) {
    const button = page.getByTestId('favorite-btn').nth(i);
    await expect(button).toHaveAttribute(
      'data-session-status',
      'unauthenticated',
      { timeout: UI_SHELL_TIMEOUT_MS },
    );
    names.push(
      (
        (await page.getByTestId('resource-link').nth(i).textContent()) ?? ''
      ).trim(),
    );
    await button.click();
    await expect(button.locator('svg')).toHaveClass(/fill-current/, {
      timeout: UI_SHELL_TIMEOUT_MS,
    });
  }
  return names;
}

/** Asserts the local favorites page lists exactly `names`. */
export async function expectLocalFavorites(page: Page, names: string[]) {
  await expect(page.getByTestId('resource-link')).toHaveCount(names.length, {
    timeout: ASYNC_UI_TIMEOUT_MS,
  });
  for (const name of names) {
    await expect(
      page.getByTestId('resource-link').filter({ hasText: name }).first(),
    ).toBeVisible();
  }
}

/**
 * The most favorites an anonymous visitor can keep (`MAX_LOCAL_FAVORITES` in
 * `use-local-favorites.ts`). A heart past it is ignored by the app.
 */
export const LOCAL_FAVORITES_CAP = 100;

/** The resource ids in the browser's local favorites, in the order stored. */
export async function readLocalFavoriteIds(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const raw = window.localStorage.getItem('local-favorites');
    return raw ? (JSON.parse(raw) as string[]) : [];
  });
}

/**
 * Anonymous favoriting at scale: hearts `count` distinct search results,
 * loading further result pages as needed. Each heart is confirmed by the
 * stored list growing by one, except past `LOCAL_FAVORITES_CAP`, where the
 * app ignores the heart and only the click is made.
 */
export async function heartSearchResults(
  page: Page,
  count: number,
  queries: string[] = [],
) {
  const moreQueries = [...queries];
  let hearted = 0;
  let handledOnPage = 0;
  const keepsCards = isV2SearchEnabled();
  const firstHeart = page.getByTestId('favorite-btn').first();
  await expect(firstHeart).toBeVisible({ timeout: UI_SHELL_TIMEOUT_MS });

  while (hearted < count) {
    const buttons = page.getByTestId('favorite-btn');
    if (handledOnPage >= (await buttons.count())) {
      const nextQuery = moreQueries.shift();
      if (nextQuery && !(await hasNextResults(page))) {
        await goHome(page);
        await performSearch(page, {
          query: nextQuery,
          query_label: nextQuery,
          query_type: 'text',
        });
        handledOnPage = 0;
        await expect(firstHeart).toBeVisible({ timeout: UI_SHELL_TIMEOUT_MS });
        continue;
      }
      await expectNextResultsOffered(page);
      await loadNextResults(page);
      if (!keepsCards) handledOnPage = 0;
      continue;
    }

    const button = buttons.nth(handledOnPage);
    handledOnPage += 1;
    await expect(button).toHaveAttribute(
      'data-session-status',
      'unauthenticated',
      { timeout: UI_SHELL_TIMEOUT_MS },
    );
    if (
      ((await button.locator('svg').getAttribute('class')) ?? '').includes(
        'fill-current',
      )
    ) {
      continue;
    }

    const stored = (await readLocalFavoriteIds(page)).length;
    await button.click();
    hearted += 1;
    if (stored < LOCAL_FAVORITES_CAP) {
      await expect
        .poll(async () => (await readLocalFavoriteIds(page)).length, {
          timeout: UI_SHELL_TIMEOUT_MS,
        })
        .toBe(stored + 1);
    }
  }
}

async function hasNextResults(page: Page) {
  return isV2SearchEnabled()
    ? isVisible(page.getByTestId('load-more').getByRole('button'))
    : isVisible(page.getByTestId('pagination-next'));
}
