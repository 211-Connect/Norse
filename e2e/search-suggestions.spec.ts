import { baseURL } from '../playwright.config';
import { getCurrentTenant } from './fixtures/tenants';
import {
  expect,
  goHome,
  isLocationRequired,
  isV2SearchEnabled,
  LOCALE,
  openSearchDialog,
  test,
} from './helpers';
import {
  ASYNC_UI_TIMEOUT_MS,
  AUTOCOMPLETE_TIMEOUT_MS,
  SEARCH_NAV_TIMEOUT_MS,
} from './timeouts';

function normalizeOptionText(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

function extractSearchProbe(optionTexts: string[]): string | null {
  for (const text of optionTexts) {
    const tokens = normalizeOptionText(text)
      .split(/[^a-z0-9]+/i)
      .map((token) => token.trim())
      .filter((token) => token.length >= 3);

    const candidate = tokens.sort((a, b) => b.length - a.length)[0];
    if (candidate) {
      return candidate.slice(0, Math.min(candidate.length, 8)).toLowerCase();
    }
  }

  return null;
}

const V2_PROBE = 'food';

test.describe('Search suggestions', () => {
  test.beforeEach(async ({ page }) => {
    await goHome(page);
  });

  test('shows default suggestions on focus and updates suggestions as the user types', async ({
    page,
  }) => {
    const searchInput = await openSearchDialog(page);
    const listbox = page.getByTestId('autocomplete-listbox');
    const options = listbox.getByTestId('autocomplete-option');

    let typedProbe = V2_PROBE;
    if (!isV2SearchEnabled()) {
      await expect(listbox).toBeVisible({ timeout: AUTOCOMPLETE_TIMEOUT_MS });

      await expect
        .poll(async () => options.count(), {
          timeout: ASYNC_UI_TIMEOUT_MS,
          intervals: [100, 250, 500, 1_000],
        })
        .toBeGreaterThan(0);

      const initialTexts = (await options.allTextContents())
        .map(normalizeOptionText)
        .filter(Boolean);
      expect(initialTexts.length).toBeGreaterThan(0);

      const probe = extractSearchProbe(initialTexts);
      test.skip(
        !probe,
        'Current tenant suggestions did not expose a stable token to type back into the search box',
      );
      typedProbe = probe as string;
    }

    await searchInput.fill(typedProbe);

    await expect
      .poll(
        async () => {
          const nextTexts = (await options.allTextContents())
            .map(normalizeOptionText)
            .filter(Boolean);

          return (
            nextTexts.length > 0 &&
            nextTexts.some((text) => text.toLowerCase().includes(typedProbe))
          );
        },
        {
          timeout: ASYNC_UI_TIMEOUT_MS,
          intervals: [100, 250, 500, 1_000],
        },
      )
      .toBe(true);

    const typedTexts = (await options.allTextContents())
      .map(normalizeOptionText)
      .filter(Boolean);
    const typedSignature = typedTexts.join(' | ');

    const probeMiss = `${typedProbe}zzzzzz`;
    await searchInput.fill(probeMiss);

    await expect
      .poll(
        async () => {
          const nextTexts = (await options.allTextContents())
            .map(normalizeOptionText)
            .filter(Boolean);

          return {
            count: nextTexts.length,
            changedFromTyped: nextTexts.join(' | ') !== typedSignature,
          };
        },
        {
          timeout: ASYNC_UI_TIMEOUT_MS,
          intervals: [100, 250, 500, 1_000],
        },
      )
      .toMatchObject({
        changedFromTyped: true,
      });
  });

  // A person who highlights a suggestion and then types on wants the words they typed.
  test('typing on after an arrow key searches the typed words', async ({
    page,
  }) => {
    test.skip(!isV2SearchEnabled(), 'the v1 box shows the option in the field');
    const searchInput = await openSearchDialog(page);
    const highlighted = page
      .getByTestId('autocomplete-listbox')
      .locator('[role=option][aria-selected=true]');

    await searchInput.fill('food');
    await expect(page.getByTestId('autocomplete-option').first()).toBeVisible({
      timeout: AUTOCOMPLETE_TIMEOUT_MS,
    });
    await searchInput.press('ArrowDown');
    await expect(highlighted).toHaveCount(1);

    await searchInput.press('End');
    await searchInput.pressSequentially(' bank');
    await expect(highlighted).toHaveCount(0);
    await searchInput.press('Enter');
    await expect(page).toHaveURL(/[?&]query=food(\+|%20)bank(&|$)/);
  });
});

// The site asks where to look after the pick. The place must complete the picked topic, not a search for its name.
test('a topic picked before the place is still the topic after it', async ({
  page,
}) => {
  test.skip(!isV2SearchEnabled(), 'the box on the results page is v2');
  test.skip(!isLocationRequired(), 'the site does not require a place');
  const { taxonomy, broadQuery, areaSearch } = getCurrentTenant();
  const base = baseURL.endsWith('/') ? baseURL : `${baseURL}/`;
  const results = new URL(`${LOCALE}/search`, base);
  results.searchParams.set('query', broadQuery);
  await page.goto(results.href, { waitUntil: 'networkidle' });

  const input = page.getByTestId('search-inline-input');
  await input.click();
  await input.fill(taxonomy.label);
  await page
    .getByTestId('search-need-suggestions')
    .getByRole('option', { name: taxonomy.label, exact: true })
    .first()
    .click({ timeout: AUTOCOMPLETE_TIMEOUT_MS });

  const place = page.locator('#location-input');
  await expect(place).toBeFocused();
  await place.fill(areaSearch.address.typed);
  await page
    .getByRole('option', { name: areaSearch.address.suggestion, exact: true })
    .click({ timeout: AUTOCOMPLETE_TIMEOUT_MS });

  const param = (key: string) => new URL(page.url()).searchParams.get(key);
  await expect
    .poll(() => param('location'), { timeout: SEARCH_NAV_TIMEOUT_MS })
    .toBe(areaSearch.address.suggestion);
  expect(param('query')).toBe(taxonomy.code);
  expect(param('query_type')).toBe('taxonomy');
});
