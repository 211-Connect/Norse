import { type Page, expect } from '@playwright/test';

import { UI_SHELL_TIMEOUT_MS } from '../timeouts';
import { isV2SearchEnabled } from './live-config';
import { parseTrailingInteger } from './url';

export function getFilterContainer(page: Page) {
  return isV2SearchEnabled()
    ? page.getByRole('dialog', { name: /^(filters|filtros)$/i })
    : page.locator('#filter-panel');
}

export async function openFilters(page: Page) {
  const container = getFilterContainer(page);
  if (isV2SearchEnabled() && !(await container.isVisible())) {
    await page.getByTestId('toolbar-filter').click();
  }
  await expect(container).toBeVisible({ timeout: UI_SHELL_TIMEOUT_MS });
  return container;
}

export async function closeFilters(page: Page) {
  if (!isV2SearchEnabled()) return;
  const container = getFilterContainer(page);
  if (!(await container.isVisible())) return;
  await page.keyboard.press('Escape');
  await expect(container).toBeHidden({ timeout: UI_SHELL_TIMEOUT_MS });
}

export async function countCheckedFilters(page: Page) {
  const checked = (await openFilters(page)).locator(
    '[role="checkbox"][data-state="checked"]',
  );
  const count = await checked.count();
  await closeFilters(page);
  return count;
}

/** Counts the filter checkboxes once the facets have loaded; 0 when there are none. */
export async function countFilterCheckboxes(page: Page) {
  const checkboxes = (await openFilters(page)).locator('[role="checkbox"]');
  await checkboxes
    .first()
    .waitFor({ state: 'visible', timeout: UI_SHELL_TIMEOUT_MS })
    .catch(() => undefined);
  return checkboxes.count();
}

/**
 * Filter checkboxes are `disabled` while a search navigation is in-flight
 * (`isPending` in filter-panel). Wait until the panel is interactive.
 */
export async function waitForFilterPanelInteractive(page: Page) {
  const first = (await openFilters(page)).locator('[role="checkbox"]').first();
  await expect(first).toBeEnabled({ timeout: UI_SHELL_TIMEOUT_MS });
}

export async function openFilterGroups(page: Page) {
  const closed = (await openFilters(page)).locator(
    '[data-testid="filter-group-toggle"][aria-expanded="false"]',
  );
  while ((await closed.count()) > 0) {
    const toggle = closed.first();
    if (!(await toggle.isVisible().catch(() => false))) break;
    await toggle.click();
  }
}

export type AppliedFilter = {
  id: string;
  expectedCount: number;
  actualCount: number;
};

function escapeCssAttributeValue(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
}

function getFilterCheckboxById(page: Page, filterId: string) {
  const escaped = escapeCssAttributeValue(filterId);
  return getFilterContainer(page)
    .locator(
      `[role="checkbox"][aria-label="${escaped}"], [role="checkbox"][id="${escaped}"]`,
    )
    .first();
}

export async function getSelectedFilterIds(page: Page): Promise<string[]> {
  const selected = (await openFilters(page)).locator(
    '[role="checkbox"][data-state="checked"]',
  );
  const count = await selected.count();
  const ids: string[] = [];

  for (let i = 0; i < count; i += 1) {
    const checkbox = selected.nth(i);
    // Prefer `id` so values stay consistent across EN ↔ ES (labels can change; ids usually do not)
    const filterId =
      (await checkbox.getAttribute('id')) ??
      (await checkbox.getAttribute('aria-label')) ??
      '';
    if (filterId) ids.push(filterId);
  }

  return ids.sort();
}

export async function markFiltersByIds(page: Page, filterIds: string[]) {
  await openFilterGroups(page);

  for (const filterId of filterIds) {
    const checkbox = getFilterCheckboxById(page, filterId);
    await expect(checkbox).toBeVisible({ timeout: UI_SHELL_TIMEOUT_MS });

    if ((await checkbox.getAttribute('data-state')) !== 'checked') {
      await checkbox.scrollIntoViewIfNeeded();
      await checkbox.click();
      await expect(checkbox).toHaveAttribute('data-state', 'checked', {
        timeout: UI_SHELL_TIMEOUT_MS,
      });
      await expect(page.locator('#search-container')).toBeVisible({
        timeout: UI_SHELL_TIMEOUT_MS,
      });
    }
  }
}

/**
 * Checks up to `count` **enabled, unchecked** filter checkboxes in panel order
 * (skips disabled / greyed options). Use when fixed filter labels are not
 * reliable across environments.
 */
export async function markFirstNEnabledFilters(
  page: Page,
  count: number,
): Promise<void> {
  const panel = await openFilters(page);
  await openFilterGroups(page);
  await waitForFilterPanelInteractive(page);
  let applied = 0;

  // Re-query the checkbox list after each successful apply: the panel re-renders
  // and the node count / order can change, so a single upfront `count()` + `nth(i)`
  // can point past the end (e.g. nth(41) after the list shrinks).
  while (applied < count) {
    const checkboxes = panel.locator('[role="checkbox"]');
    const n = await checkboxes.count();
    if (n === 0) {
      break;
    }

    let progressed = false;
    for (let i = 0; i < n; i += 1) {
      const checkbox = checkboxes.nth(i);
      if (!(await checkbox.isVisible().catch(() => false))) {
        continue;
      }
      if ((await checkbox.getAttribute('data-disabled')) !== null) {
        continue;
      }
      if ((await checkbox.getAttribute('aria-disabled')) === 'true') {
        continue;
      }
      if (await checkbox.isDisabled().catch(() => true)) {
        continue;
      }
      if ((await checkbox.getAttribute('data-state')) === 'checked') {
        continue;
      }
      await checkbox.scrollIntoViewIfNeeded();
      await checkbox.click();
      // A no-op click (e.g. still-disabled until location/geo rules resolve) should not burn UI_SHELL_TIMEOUT_MS
      let toggled: boolean;
      try {
        await expect(checkbox).toHaveAttribute('data-state', 'checked', {
          timeout: UI_SHELL_TIMEOUT_MS,
        });
        toggled = true;
      } catch {
        toggled = false;
      }
      if (!toggled) {
        continue;
      }
      await expect(page.locator('#search-container')).toBeVisible({
        timeout: UI_SHELL_TIMEOUT_MS,
      });
      applied += 1;
      progressed = true;
      break;
    }

    if (!progressed) {
      break;
    }
  }

  if (applied < 1) {
    throw new Error(
      'No applicable filter checkboxes: all candidates were disabled or already checked.',
    );
  }
}

export async function getCheckedFilterDisplayedCount(
  page: Page,
  filterId: string,
): Promise<number> {
  const checkbox = (await openFilters(page)).locator(
    `[role="checkbox"][aria-label="${filterId}"]`,
  );
  await expect(checkbox).toHaveAttribute('data-state', 'checked', {
    timeout: UI_SHELL_TIMEOUT_MS,
  });

  const row = checkbox.locator(
    'xpath=ancestor::div[contains(@class,"items-center") and contains(@class,"justify-between")][1]',
  );
  const rowText = ((await row.textContent()) ?? '').trim();
  return parseTrailingInteger(rowText);
}

/**
 * A filter checkbox by its visible label inside a facet group (the group's
 * `fieldset`/`legend`, e.g. "Payment"). Expands the group's "Show all" first
 * when the option is hidden behind it.
 */
export async function getFilterCheckboxByLabel(
  page: Page,
  group: string,
  label: string,
) {
  const fieldset = (await openFilters(page)).getByRole('group', {
    name: group,
    exact: true,
  });
  await expect(fieldset).toBeVisible({ timeout: UI_SHELL_TIMEOUT_MS });

  const toggle = fieldset.getByTestId('filter-group-toggle');
  if (
    (await toggle.count()) > 0 &&
    (await toggle.getAttribute('aria-expanded')) === 'false'
  ) {
    await toggle.click();
  }

  const checkbox = fieldset.getByRole('checkbox', { name: label, exact: true });
  if ((await checkbox.count()) === 0) {
    const showAll = fieldset.getByRole('button', { name: /show all/i });
    if ((await showAll.count()) > 0) {
      await showAll.click();
    }
  }
  await expect(checkbox).toBeVisible({ timeout: UI_SHELL_TIMEOUT_MS });
  return checkbox;
}

/** The result count badge next to a filter checkbox (its `aria-describedby`). */
export async function getFilterOptionCount(
  page: Page,
  group: string,
  label: string,
): Promise<number> {
  const checkbox = await getFilterCheckboxByLabel(page, group, label);
  const countId = await checkbox.getAttribute('aria-describedby');
  if (!countId) {
    throw new Error(`Filter "${label}" has no count (aria-describedby)`);
  }
  const text =
    (await page
      .locator(
        `[id="${escapeCssAttributeValue(countId)}"] [aria-hidden="true"]`,
      )
      .textContent()) ?? '';
  return parseTrailingInteger(text.trim());
}

/** Checks a filter by group + label and waits until it reads as checked. */
export async function checkFilterByLabel(
  page: Page,
  group: string,
  label: string,
) {
  await waitForFilterPanelInteractive(page);
  const checkbox = await getFilterCheckboxByLabel(page, group, label);
  await checkbox.scrollIntoViewIfNeeded();
  await checkbox.click();
  await expect(checkbox).toHaveAttribute('data-state', 'checked', {
    timeout: UI_SHELL_TIMEOUT_MS,
  });
}
