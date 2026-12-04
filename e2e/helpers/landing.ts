import { type Page, expect } from '@playwright/test';

import { PAGE_LOAD_TIMEOUT_MS, UI_SHELL_TIMEOUT_MS } from '../timeouts';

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
