/**
 * Addresses of ready-made guide pages (docs/guides.md, "Guide pages"):
 * `/guides/{id}-{name-slug}/{area-slug}`, the default locale unprefixed.
 * The id finds the guide, so a renamed guide keeps working: the page
 * redirects a path whose words are not the current ones. Pure.
 */
import {
  localizedLandingHref,
  slugify,
  uniquePlaceSlugs,
} from '@/app/(app)/features/landing-pages/lib/slugs';

import type { GuideArea, ReadyMadeArea } from './types';

/**
 * `3-food-help` from the guide's name in the page's locale; just `3` when
 * the name has no Latin letters (Chinese, Russian…).
 */
export function guideSlug(id: number, name: string): string {
  const words = slugify(name);
  return words ? `${id}-${words}` : String(id);
}

/** The guide id in a path's guide part (`3-food-help` → 3), else null. */
export function guideIdFromSlug(slug: string): number | null {
  const match = /^([1-9]\d{0,9})(?:-[a-z0-9-]*)?$/.exec(slug);
  return match ? Number(match[1]) : null;
}

/**
 * Each area's slug (`washington`, `pierce-county-wa`, `tacoma-wa`), as
 * landing pages write them, unique among the tenant's areas.
 */
export function areaSlugs(areas: readonly GuideArea[]): Map<string, string> {
  return uniquePlaceSlugs(areas);
}

/** The area whose slug is `slug`, else null. */
export function areaForSlug(
  areas: readonly GuideArea[],
  slug: string,
): GuideArea | null {
  for (const [id, areaSlug] of areaSlugs(areas)) {
    if (areaSlug === slug) return areas.find((area) => area.id === id) ?? null;
  }
  return null;
}

/** `guides/3-food-help/tacoma-wa`, without a locale prefix. */
export const guidePagePath = (guideSlugValue: string, areaSlug: string) =>
  `guides/${guideSlugValue}/${areaSlug}`;

/** A guide page's href in a locale: no prefix on the default locale. */
export const guidePageHref = (
  path: string,
  locale: string,
  defaultLocale: string,
) => localizedLandingHref(path, locale, defaultLocale);

/** Whether `guideId` is ready-made for `areaId` (the page exists). */
export const isReadyMade = (
  readyMade: readonly ReadyMadeArea[],
  guideId: number,
  areaId: string,
) =>
  readyMade.some(
    ({ area, guideIds }) => area.id === areaId && guideIds.includes(guideId),
  );

/** One guide page in the sitemap: its path in each locale. */
export type GuidePageEntry = {
  guideId: number;
  areaId: string;
  /** Locale → path without prefix. */
  paths: Record<string, string>;
};

/**
 * Every ready-made guide page with its path in each of `locales`, ordered
 * by guide, then area, so sitemap files stay stable between builds.
 * `names` maps locale → guide id → name; a locale missing a name uses the
 * default locale's.
 */
export function guidePageEntries({
  readyMade,
  areas,
  names,
  locales,
  defaultLocale,
}: {
  readyMade: readonly ReadyMadeArea[];
  areas: readonly GuideArea[];
  names: Record<string, ReadonlyMap<number, string>>;
  locales: readonly string[];
  defaultLocale: string;
}): GuidePageEntry[] {
  const slugs = areaSlugs(areas);
  const defaultNames = names[defaultLocale] ?? new Map<number, string>();
  const entries: GuidePageEntry[] = [];
  for (const { area, guideIds } of readyMade) {
    const areaSlug = slugs.get(area.id);
    if (!areaSlug) continue;
    for (const guideId of guideIds) {
      const defaultName = defaultNames.get(guideId);
      if (defaultName === undefined) continue;
      const paths: Record<string, string> = {};
      for (const locale of locales) {
        const name = names[locale]?.get(guideId) ?? defaultName;
        paths[locale] = guidePagePath(guideSlug(guideId, name), areaSlug);
      }
      entries.push({ guideId, areaId: area.id, paths });
    }
  }
  return entries.sort(
    (a, b) => a.guideId - b.guideId || a.areaId.localeCompare(b.areaId),
  );
}
