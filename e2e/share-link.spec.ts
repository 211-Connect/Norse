import {
  closeShareDialog,
  expect,
  expectPageUrl,
  goHome,
  isSearchResourceDetailUrl,
  isSearchResultsListUrl,
  isV2SearchEnabled,
  openShareDialogAndGetShortUrl,
  openShortUrlInNewPage,
  performSearch,
  searchAndGetFirstResult,
  test,
} from './helpers';
import type { Page } from '@playwright/test';
import { UI_SHELL_TIMEOUT_MS } from './timeouts';

// Covers the `/share/[shortCode]` link-shortening + redirect flow (see
// src/app/(app)/[locale]/share/[shortCode]/page.tsx) from the two entry
// points that are reachable without authentication: the search results page
// and a resource detail page. The public-favorite-list share flow requires
// an authenticated session to create the list, so it lives in
// favorites.spec.ts instead (see the "public favorite list" test there).
/** Clicks the header Report link and reads the page it tells the form about. */
async function openReportAndGetReferringUrl(page: Page): Promise<string> {
  const report = page.locator('#app-header a[href*="data-problem"]');
  await page
    .context()
    .route('**/*data-problem*', (route) =>
      route.fulfill({ contentType: 'text/html', body: 'form' }),
    );
  const [form] = await Promise.all([
    page.context().waitForEvent('page'),
    report.click(),
  ]);
  await form.waitForURL(/referring_url=/);
  const referringUrl = new URL(form.url()).searchParams.get('referring_url');
  await form.close();
  return referringUrl ?? '';
}

async function searchAgainOnResults(page: Page, query: string) {
  if (!isV2SearchEnabled()) {
    await performSearch(page, {
      query,
      query_label: query,
      query_type: 'text',
    });
    return;
  }
  const input = page.getByTestId('search-inline-input');
  await input.fill(query);
  await input.press('Enter');
}

test.describe('Share Link Feature (Anonymous)', () => {
  test.beforeEach(async ({ page }) => {
    await goHome(page);
  });

  test('sharing the search results page produces a link that leads back to the same search', async ({
    page,
  }) => {
    await performSearch(page, {
      query: 'food',
      query_label: 'food',
      query_type: 'text',
    });

    const shortUrl = await openShareDialogAndGetShortUrl(page);
    await closeShareDialog(page);

    const sharedPage = await openShortUrlInNewPage(page.context(), shortUrl);
    try {
      await expectPageUrl(sharedPage, isSearchResultsListUrl);
      expect(sharedPage.url()).toContain('query=food');
      await expect(sharedPage.locator('#search-container')).toBeVisible({
        timeout: UI_SHELL_TIMEOUT_MS,
      });
    } finally {
      await sharedPage.close();
    }
  });

  test('sharing a resource detail page produces a link that leads back to that resource', async ({
    page,
  }) => {
    const { link } = await searchAndGetFirstResult(page, {
      query: 'shelter',
      query_label: 'shelter',
      query_type: 'text',
    });
    await link.click();
    await expectPageUrl(page, isSearchResourceDetailUrl);
    await expect(page.getByTestId('favorite-btn').first()).toBeVisible({
      timeout: UI_SHELL_TIMEOUT_MS,
    });

    const originalPathname = new URL(page.url()).pathname;

    const shortUrl = await openShareDialogAndGetShortUrl(page);
    await closeShareDialog(page);

    const sharedPage = await openShortUrlInNewPage(page.context(), shortUrl);
    try {
      await expectPageUrl(sharedPage, isSearchResourceDetailUrl);
      expect(new URL(sharedPage.url()).pathname).toBe(originalPathname);
      await expect(sharedPage.getByTestId('favorite-btn').first()).toBeVisible({
        timeout: UI_SHELL_TIMEOUT_MS,
      });
    } finally {
      await sharedPage.close();
    }
  });

  test('after the search changes, Share and Report send the new search', async ({
    page,
  }) => {
    await performSearch(page, {
      query: 'food',
      query_label: 'food',
      query_type: 'text',
    });
    const firstShortUrl = await openShareDialogAndGetShortUrl(page);
    await closeShareDialog(page);
    expect(await openReportAndGetReferringUrl(page)).toContain('query=food');

    await searchAgainOnResults(page, 'shelter');
    await expectPageUrl(page, (url) => url.href.includes('query=shelter'));

    expect(await openReportAndGetReferringUrl(page)).toContain('query=shelter');

    const secondShortUrl = await openShareDialogAndGetShortUrl(page);
    await closeShareDialog(page);
    expect(secondShortUrl).not.toBe(firstShortUrl);
    expect(await openShareDialogAndGetShortUrl(page)).toBe(secondShortUrl);
    await closeShareDialog(page);

    const sharedPage = await openShortUrlInNewPage(
      page.context(),
      secondShortUrl,
    );
    try {
      await expectPageUrl(sharedPage, isSearchResultsListUrl);
      expect(sharedPage.url()).toContain('query=shelter');
    } finally {
      await sharedPage.close();
    }
  });
});
