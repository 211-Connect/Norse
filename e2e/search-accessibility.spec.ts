import type { Locator, Page } from '@playwright/test';

import enCommon from '../public/locales/en/common.json' with { type: 'json' };
import { getCurrentTenant } from './fixtures/tenants';
import {
  expect,
  expectPageUrl,
  expectSearchDialogDismissed,
  goHome,
  isSearchResultsListUrl,
  isSearchSubmittedUrl,
  isV2SearchEnabled,
  test,
} from './helpers';
import {
  ASYNC_UI_TIMEOUT_MS,
  AUTOCOMPLETE_TIMEOUT_MS,
  FOCUS_TIMEOUT_MS,
  KEYBOARD_UI_STABILITY_MS,
  UI_SHELL_TIMEOUT_MS,
} from './timeouts';

// A real place within the current tenant's service area (see
// `TenantFixture.testLocation`) - not a single shared city, since a location
// outside a tenant's coverage isn't guaranteed to behave the same way.
const testLocation = getCurrentTenant().testLocation;

async function openDialogFromSearchTrigger(page: Page) {
  const trigger = page.getByTestId('search-trigger').first();
  await expect(trigger).toHaveAttribute('aria-haspopup', 'dialog');
  await expect(trigger).toHaveAttribute('aria-controls', 'search-dialog');

  await trigger.click();

  const dialog = page.getByTestId('search-dialog');
  await expect(dialog).toBeVisible({ timeout: UI_SHELL_TIMEOUT_MS });
  await expect(dialog).toHaveAttribute('role', 'dialog');
  if (!isV2SearchEnabled()) {
    await expect(dialog).toHaveAttribute('aria-modal', 'true');
  }

  return { dialog, trigger };
}

async function getAddMyLocationButton(page: Page) {
  const button = page
    .getByRole('button', { name: /add my location|change location/i })
    .first();

  await expect(button).toHaveAttribute('aria-haspopup', 'dialog');
  await expect(button).toHaveAttribute('aria-controls', 'search-dialog');

  return button;
}

async function expectFocusToStayInDialog(dialog: Locator) {
  await expect
    .poll(async () => {
      return dialog.evaluate((node) => node.contains(document.activeElement));
    })
    .toBe(true);
}

async function getComboboxLabelText(page: Page, inputId: string) {
  return page.evaluate((id) => {
    const input = document.getElementById(id);
    const labelId = input?.getAttribute('aria-labelledby');
    return labelId ? document.getElementById(labelId)?.textContent?.trim() : '';
  }, inputId);
}

test.describe('Search accessibility preservation', () => {
  test.beforeEach(async ({ page }) => {
    await goHome(page);
  });

  test('dialog triggers stay semantic and avoid nested interactive controls', async ({
    page,
  }) => {
    if (!isV2SearchEnabled()) {
      const addMyLocationButton = await getAddMyLocationButton(page);
      await expect(addMyLocationButton).toHaveJSProperty('tagName', 'BUTTON');
      await expect(addMyLocationButton.locator('input')).toHaveCount(0);
    }

    const { trigger } = await openDialogFromSearchTrigger(page);
    await expect(trigger).toHaveJSProperty('tagName', 'BUTTON');
  });

  test('search trigger opens a labelled dialog and Escape restores focus', async ({
    page,
  }) => {
    const { dialog, trigger } = await openDialogFromSearchTrigger(page);
    const v2 = isV2SearchEnabled();
    const labelledDialog = page.getByRole('dialog', {
      name: v2 ? /./ : /search/i,
    });
    const searchInput = page.locator('#search-input');

    await expect(labelledDialog).toBeVisible({
      timeout: UI_SHELL_TIMEOUT_MS,
    });
    await expect(searchInput).toBeFocused({ timeout: FOCUS_TIMEOUT_MS });

    const descriptionId = await dialog.getAttribute('aria-describedby');
    expect(descriptionId).toBeTruthy();
    await expect(page.locator(`#${descriptionId}`)).toContainText(
      v2 ? /./ : /search for resources/i,
    );

    await page.keyboard.press('Escape');

    await expect(dialog).toBeHidden();
    await expect(trigger).toBeFocused();
  });

  test('Add my location opens the dialog with focus on the location input', async ({
    page,
  }) => {
    test.skip(
      isV2SearchEnabled(),
      'v2 has no Add my location button on the home page: the place is a guided question inside the dialog (covered by the v2-location-box spec)',
    );
    const addMyLocationButton = await getAddMyLocationButton(page);
    await addMyLocationButton.click();

    const dialog = page.getByTestId('search-dialog');
    const locationInput = page.locator('#location-input');

    await expect(dialog).toBeVisible({ timeout: UI_SHELL_TIMEOUT_MS });
    await expect(locationInput).toBeFocused({ timeout: FOCUS_TIMEOUT_MS });

    await page.keyboard.press('Escape');
    await expect(addMyLocationButton).toBeFocused();
  });

  test('dialog focus stays trapped while tabbing forward and backward', async ({
    page,
  }) => {
    const { dialog } = await openDialogFromSearchTrigger(page);

    for (let i = 0; i < 8; i += 1) {
      await page.keyboard.press('Tab');
      await expectFocusToStayInDialog(dialog);
    }

    for (let i = 0; i < 8; i += 1) {
      await page.keyboard.press('Shift+Tab');
      await expectFocusToStayInDialog(dialog);
    }
  });

  test('search and location comboboxes expose labels and keyboard-clear actions', async ({
    page,
  }) => {
    await openDialogFromSearchTrigger(page);

    const searchInput = page.locator('#search-input');
    const locationInput = page.locator('#location-input');

    const searchLabel = await getComboboxLabelText(page, 'search-input');
    const locationLabel = await getComboboxLabelText(page, 'location-input');

    if (isV2SearchEnabled()) {
      await expect(searchInput).toHaveAccessibleName(/./);
      return;
    }
    expect(searchLabel).toMatch(/search for resources/i);
    expect(locationLabel).toMatch(/search for a location/i);

    // The clear button only exists in the DOM while its field has a value
    // (see Autocomplete), so scope lookups per field via each wrapper's
    // testid instead of indexing a single shared locator by position.
    const searchField = page.getByTestId('search-field');
    const locationField = page.getByTestId('location-field');

    await searchInput.fill('food');
    const clearSearchButton = searchField.getByTestId('search-clear-btn');
    await expect(clearSearchButton).toBeVisible({
      timeout: UI_SHELL_TIMEOUT_MS,
    });
    await expect(clearSearchButton).toHaveAttribute('aria-label', /remove/i);
    await expect(searchInput).toBeFocused();

    // Wait for the autocomplete listbox to render before tabbing: the debounced
    // suggestions open after `fill`, and the Tab focus order to the clear button
    // is only stable once the popover is present (replaces a blind 500ms sleep).
    await page
      .getByTestId('autocomplete-listbox')
      .waitFor({ state: 'visible', timeout: AUTOCOMPLETE_TIMEOUT_MS })
      .catch(() => null);

    await page.keyboard.press('Tab');
    await expect(clearSearchButton).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(searchInput).toHaveValue('');

    await locationInput.fill(testLocation);
    const clearLocationButton = locationField.getByTestId('search-clear-btn');
    await expect(clearLocationButton).toBeVisible({
      timeout: UI_SHELL_TIMEOUT_MS,
    });
    await locationInput.focus();
    await page.keyboard.press('Tab');
    await expect(clearLocationButton).toBeFocused();
  });

  test('autocomplete announces suggestions and keeps the popover scrollable in constrained layouts', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 720 });
    await goHome(page);
    await openDialogFromSearchTrigger(page);

    const searchInput = page.locator('#search-input');
    const searchStatus = isV2SearchEnabled()
      ? page.getByRole('status').filter({ hasText: /suggestions/i })
      : page.locator('[role="status"][aria-live="polite"]').first();

    await searchInput.fill('food');

    const listbox = page.getByTestId('autocomplete-listbox');
    await expect(listbox).toBeVisible({ timeout: AUTOCOMPLETE_TIMEOUT_MS });
    await expect(searchStatus).toContainText(
      isV2SearchEnabled() ? /suggestions/i : /results available/i,
      { timeout: AUTOCOMPLETE_TIMEOUT_MS },
    );

    const metrics = await listbox.evaluate((element) => {
      const style = window.getComputedStyle(element);
      return {
        bottom: element.getBoundingClientRect().bottom,
        clientHeight: element.clientHeight,
        overflowY: style.overflowY,
        scrollHeight: element.scrollHeight,
        viewportHeight: window.innerHeight,
      };
    });

    expect(metrics.clientHeight).toBeGreaterThan(0);
    expect(metrics.bottom).toBeLessThanOrEqual(metrics.viewportHeight);
    expect(['auto', 'scroll']).toContain(metrics.overflowY);
    expect(metrics.scrollHeight).toBeGreaterThanOrEqual(metrics.clientHeight);
  });

  test('pressing Enter in the search autocomplete submits the search form', async ({
    page,
  }) => {
    await openDialogFromSearchTrigger(page);

    const searchInput = page.locator('#search-input');

    await expect(searchInput).toBeFocused();
    await searchInput.fill('food');
    await page
      .getByTestId('autocomplete-listbox')
      .first()
      .waitFor({ state: 'visible', timeout: AUTOCOMPLETE_TIMEOUT_MS });

    await Promise.all([
      expectPageUrl(page, isSearchSubmittedUrl),
      searchInput.press('Enter'),
    ]);
    if (isV2SearchEnabled()) {
      expect(new URL(page.url()).searchParams.get('query')).toBe('food');
      return;
    }
    await expectSearchDialogDismissed(page);
    await expect(page.locator('#search-container')).toBeVisible({
      timeout: UI_SHELL_TIMEOUT_MS,
    });
  });

  test('pressing Enter in the location autocomplete submits the form', async ({
    page,
  }) => {
    test.skip(
      isV2SearchEnabled(),
      'v2 has no location input in the search dialog: the place is a guided question (covered by the v2-location-box spec)',
    );
    await openDialogFromSearchTrigger(page);

    const locationInput = page.locator('#location-input');
    const listbox = page
      .getByTestId('location-field')
      .getByTestId('autocomplete-listbox');

    await locationInput.fill(testLocation);
    await listbox.waitFor({
      state: 'visible',
      timeout: AUTOCOMPLETE_TIMEOUT_MS,
    });
    // Wait for a real, geocoded suggestion (not just the "Everywhere"
    // placeholder shown while the request is in flight) before pressing
    // Enter — while a geocode fetch is pending, Enter intentionally no-ops
    // instead of submitting against an unresolved location.
    await expect
      .poll(() => listbox.getByTestId('autocomplete-option').count(), {
        timeout: AUTOCOMPLETE_TIMEOUT_MS,
      })
      .toBeGreaterThan(1);

    await Promise.all([
      expectPageUrl(page, isSearchResultsListUrl),
      locationInput.press('Enter'),
    ]);
    await expectSearchDialogDismissed(page);
    await expect(page.locator('#search-container')).toBeVisible({
      timeout: UI_SHELL_TIMEOUT_MS,
    });
  });

  test('clicking X on location input sets "Everywhere"', async ({ page }) => {
    test.skip(
      isV2SearchEnabled(),
      'v2 has no location input in the search dialog: the place is a guided question (covered by the v2-location-box spec)',
    );
    await openDialogFromSearchTrigger(page);

    const locationInput = page.locator('#location-input');
    const locationField = page.getByTestId('location-field');
    const clearButton = locationField.getByTestId('search-clear-btn');
    const listbox = locationField.getByTestId('autocomplete-listbox');

    await locationInput.fill(testLocation);
    await listbox.waitFor({
      state: 'visible',
      timeout: AUTOCOMPLETE_TIMEOUT_MS,
    });
    await listbox.getByTestId('autocomplete-option').first().click();
    // Clear uses committed `value` from context; it only renders once a real
    // pick has been made (see Autocomplete's conditional clear button).
    await expect(clearButton).toBeVisible({
      timeout: AUTOCOMPLETE_TIMEOUT_MS,
    });

    await clearButton.click();

    await expect(locationInput).toHaveValue(enCommon.search.everywhere, {
      timeout: UI_SHELL_TIMEOUT_MS,
    });
  });

  test('autocomplete groups appear in correct order: Suggestions, Topics, Taxonomies', async ({
    page,
  }) => {
    await openDialogFromSearchTrigger(page);

    const searchInput = page.locator('#search-input');
    await searchInput.fill('o');

    const listbox = page.getByTestId('autocomplete-listbox').first();
    await expect(listbox).toBeVisible({ timeout: AUTOCOMPLETE_TIMEOUT_MS });

    const groups = await listbox
      .locator('[role="presentation"]')
      .allTextContents();

    // Filter out empty strings
    const nonEmptyGroups = groups.filter((g) => g.trim().length > 0);

    if (nonEmptyGroups.length >= 2) {
      // If we have Suggestions, it should come before Topics
      const suggestionsIndex = nonEmptyGroups.findIndex((g) =>
        /suggestions/i.test(g),
      );
      const topicsIndex = nonEmptyGroups.findIndex((g) =>
        /categories|topics/i.test(g),
      );
      const taxonomiesIndex = nonEmptyGroups.findIndex((g) =>
        /taxonomies/i.test(g),
      );

      if (suggestionsIndex >= 0 && topicsIndex >= 0) {
        expect(suggestionsIndex).toBeLessThan(topicsIndex);
      }
      if (topicsIndex >= 0 && taxonomiesIndex >= 0) {
        expect(topicsIndex).toBeLessThan(taxonomiesIndex);
      }
      if (suggestionsIndex >= 0 && taxonomiesIndex >= 0) {
        expect(suggestionsIndex).toBeLessThan(taxonomiesIndex);
      }
    }
  });

  test('arrow key navigation preserves all autocomplete options without filtering', async ({
    page,
  }) => {
    await openDialogFromSearchTrigger(page);

    const searchInput = page.locator('#search-input');
    await searchInput.fill('o');

    const listbox = page.getByTestId('autocomplete-listbox').first();
    const options = listbox.locator('[role="option"]');
    await expect(listbox).toBeVisible({ timeout: AUTOCOMPLETE_TIMEOUT_MS });

    // Wait for the tenant-specific autocomplete mix to settle before capturing
    // the baseline count; async taxonomy results can arrive after the initial paint.
    await expect
      .poll(
        async () => {
          const firstCount = await options.count();
          await page.waitForTimeout(KEYBOARD_UI_STABILITY_MS);
          const secondCount = await options.count();

          if (firstCount > 1 && firstCount === secondCount) {
            return firstCount;
          }

          return -1;
        },
        {
          timeout: ASYNC_UI_TIMEOUT_MS,
          intervals: [100, 250, 500, 1_000],
        },
      )
      .not.toBe(-1);

    const initialOptions = await options.count();
    expect(initialOptions).toBeGreaterThan(1);

    // Navigate down with arrow key
    await searchInput.press('ArrowDown');

    await expect
      .poll(() => options.count(), {
        timeout: ASYNC_UI_TIMEOUT_MS,
        intervals: [100, 250, 500, 1_000],
      })
      .toBe(initialOptions);

    // Navigate down again
    await searchInput.press('ArrowDown');

    await expect
      .poll(() => options.count(), {
        timeout: ASYNC_UI_TIMEOUT_MS,
        intervals: [100, 250, 500, 1_000],
      })
      .toBe(initialOptions);
  });
});
