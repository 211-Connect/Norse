/**
 * Addresses of ready-made guide pages (docs/guides.md, "Guide pages"):
 * `/guides/{guide-slug}/{area-slug}`, the default locale unprefixed. The
 * guide slug is the template's `slug` field in the page's locale; its other
 * locales' slugs and old slugs redirect to it. Pure.
 */
import {
  localizedLandingHref,
  slugify,
  uniquePlaceSlugs,
} from '@/app/(app)/features/landing-pages/lib/slugs';

import type { GuideArea, ReadyMadeArea } from './types';

/** Most characters in a guide slug. */
export const GUIDE_SLUG_MAX = 80;

/**
 * Why `slug` can't be a guide slug, or null when it can: lowercase Latin
 * letters and digits in words joined by single hyphens.
 */
export function guideSlugProblem(slug: string): string | null {
  if (slug.length > GUIDE_SLUG_MAX) {
    return `At most ${GUIDE_SLUG_MAX} characters.`;
  }
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) {
    return 'Use lowercase letters, digits and single hyphens, e.g. food-help.';
  }
  return null;
}

/** A slug from a guide's name, cut to fit; empty when it has no Latin letters. */
export const autoGuideSlug = (name: string) =>
  slugify(name).slice(0, GUIDE_SLUG_MAX).replace(/-+$/, '');

/**
 * The guide a path's guide part names: `current` when it is the guide's
 * slug in this locale, else (one of its aliases) the page redirects. A
 * current slug wins over another guide's alias.
 */
export function guideForSlug<T extends { slug: string; aliases: string[] }>(
  guides: readonly T[],
  slug: string,
): { guide: T; current: boolean } | null {
  const current = guides.find((guide) => guide.slug === slug);
  if (current) return { guide: current, current: true };
  const alias = guides.find((guide) => guide.aliases.includes(slug));
  return alias ? { guide: alias, current: false } : null;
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

/** `guides/food-help/tacoma-wa`, without a locale prefix. */
export const guidePagePath = (guideSlug: string, areaSlug: string) =>
  `guides/${guideSlug}/${areaSlug}`;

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
 * `slugs` maps locale → guide id → slug; a locale missing a guide uses the
 * default locale's slug.
 */
export function guidePageEntries({
  readyMade,
  areas,
  slugs: guideSlugs,
  locales,
  defaultLocale,
}: {
  readyMade: readonly ReadyMadeArea[];
  areas: readonly GuideArea[];
  slugs: Record<string, ReadonlyMap<number, string>>;
  locales: readonly string[];
  defaultLocale: string;
}): GuidePageEntry[] {
  const slugs = areaSlugs(areas);
  const defaultSlugs = guideSlugs[defaultLocale] ?? new Map<number, string>();
  const entries: GuidePageEntry[] = [];
  for (const { area, guideIds } of readyMade) {
    const areaSlug = slugs.get(area.id);
    if (!areaSlug) continue;
    for (const guideId of guideIds) {
      const defaultSlug = defaultSlugs.get(guideId);
      if (defaultSlug === undefined) continue;
      const paths: Record<string, string> = {};
      for (const locale of locales) {
        const slug = guideSlugs[locale]?.get(guideId) ?? defaultSlug;
        paths[locale] = guidePagePath(slug, areaSlug);
      }
      entries.push({ guideId, areaId: area.id, paths });
    }
  }
  return entries.sort(
    (a, b) => a.guideId - b.guideId || a.areaId.localeCompare(b.areaId),
  );
}
