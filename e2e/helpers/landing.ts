import { type Locator, type Page, expect } from '@playwright/test';

import {
  AUTOCOMPLETE_TIMEOUT_MS,
  PAGE_LOAD_TIMEOUT_MS,
  PRESENCE_PROBE_TIMEOUT_MS,
  SEARCH_NAV_TIMEOUT_MS,
  UI_SHELL_TIMEOUT_MS,
} from '../timeouts';
import { getSearchSubmitButton, openSearchDialog } from './search';
import { isSearchResultsListUrl } from './url';

/** A landing page's level, from its place slug (docs/landing-pages.md, "URLs"). */
export type LandingLevel = 'state' | 'county' | 'city';

/**
 * `food/pierce-county-wa` is a county, `food/tacoma-wa` a city, and
 * `food/washington` (a full state name, no state-code suffix) a state.
 */
export function landingLevelOf(path: string): LandingLevel {
  const place = path.split('/').pop() ?? '';
  if (/-county-[a-z]{2}$/.test(place)) return 'county';
  if (/-[a-z]{2}$/.test(place)) return 'city';
  return 'state';
}

/**
 * The topic's listed pages, one per level, read from its HTML sitemap page
 * (`/sitemap/<topic>`), so the spec follows the tenant's live data instead
 * of hard-coded places. Paths are site-relative, in the default locale.
 */
export async function findListedLandingPages(
  page: Page,
  topicSlug: string,
): Promise<Partial<Record<LandingLevel, string>>> {
  const response = await page.goto(`/sitemap/${topicSlug}`, {
    timeout: PAGE_LOAD_TIMEOUT_MS,
    waitUntil: 'domcontentloaded',
  });
  expect(
    response?.status(),
    `/sitemap/${topicSlug} should list the topic's pages`,
  ).toBe(200);
  const links = page.locator(`main a[href^="/${topicSlug}/"]`);
  await expect(links.first()).toBeVisible({ timeout: UI_SHELL_TIMEOUT_MS });
  const hrefs = await links.evaluateAll((anchors) =>
    anchors.map((a) => a.getAttribute('href') ?? ''),
  );
  const byLevel: Partial<Record<LandingLevel, string>> = {};
  for (const href of hrefs) byLevel[landingLevelOf(href)] ??= href;
  return byLevel;
}

/** The page's `<link rel="canonical">` href. */
export async function getCanonicalHref(page: Page): Promise<string | null> {
  return page.locator('link[rel="canonical"]').getAttribute('href');
}

/** Locale → href of the page's `<link rel="alternate" hreflang>` tags. */
export async function getHreflangHrefs(
  page: Page,
): Promise<Record<string, string>> {
  return page
    .locator('link[rel="alternate"][hreflang]')
    .evaluateAll((links) =>
      Object.fromEntries(
        links.map((link) => [
          link.getAttribute('hreflang') ?? '',
          link.getAttribute('href') ?? '',
        ]),
      ),
    );
}

/** The `content` of the page's robots meta, or null. */
export async function getRobotsMeta(page: Page): Promise<string | null> {
  const meta = page.locator('meta[name="robots"]');
  return (await meta.count()) > 0 ? meta.first().getAttribute('content') : null;
}

/**
 * Collects the page's own errors: uncaught exceptions, and console errors
 * raised by a script or request of the site itself (not third-party trackers).
 */
export function collectSiteErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() !== 'error') return;
    const source = message.location().url;
    const site = new URL(page.url()).origin;
    if (source && !source.startsWith(site)) return;
    errors.push(`${message.text()} (${source})`);
  });
  return errors;
}

/**
 * v2 results are on screen. A site that requires a place asks "Where should we
 * look?" first: that is answered with `place`.
 */
export async function expectV2Results(page: Page, place: string) {
  const resultRank = page.getByTestId('result-rank').first();
  const placeStep = page.getByTestId('results-place-step');
  await expect(
    resultRank.or(placeStep).first(),
    `v2 results or the place question at ${page.url()}`,
  ).toBeVisible({ timeout: SEARCH_NAV_TIMEOUT_MS });
  if (await placeStep.isVisible()) {
    await pickPlace(placeStep.getByRole('combobox'), place);
  }
  await expect(resultRank, `v2 results at ${page.url()}`).toBeVisible({
    timeout: SEARCH_NAV_TIMEOUT_MS,
  });
}

/**
 * Searches from the home search box. The v2 guide may ask for a place first
 * and then offers the results: both are answered.
 */
export async function searchFromHome(page: Page, need: string, place: string) {
  const input = await openSearchDialog(page);
  await input.fill(need);
  await getSearchSubmitButton(page).click();
  const skip = page.getByTestId('guide-see-results');
  const placeInput = page.locator('#location-input');
  const resultsUp = () => isSearchResultsListUrl(new URL(page.url()));
  await expect(async () => {
    if (!resultsUp()) {
      await expect(placeInput.or(skip).first()).toBeVisible({
        timeout: PRESENCE_PROBE_TIMEOUT_MS,
      });
      if (await placeInput.isVisible()) await pickPlace(placeInput, place);
      else await skip.click();
    }
    expect(resultsUp(), page.url()).toBe(true);
  }).toPass({ timeout: SEARCH_NAV_TIMEOUT_MS });
}

async function pickPlace(input: Locator, place: string) {
  const page = input.page();
  const suggestion = page
    .getByRole('option', { name: new RegExp(`^${place}`) })
    .first();
  await expect(async () => {
    await input.click();
    await input.fill('');
    await input.pressSequentially(place);
    await expect(suggestion).toBeVisible({
      timeout: AUTOCOMPLETE_TIMEOUT_MS,
    });
  }).toPass({ timeout: SEARCH_NAV_TIMEOUT_MS });
  await suggestion.click();
}
