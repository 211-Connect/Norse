import { cache } from 'react';

import {
  areaForSlug,
  areaSlugs,
  type GuidePageEntry,
  guideIdFromSlug,
  guidePageEntries,
  guidePagePath,
  guideSlug,
  isReadyMade,
} from '@/app/(app)/features/guides/lib/guide-pages';
import type {
  GuideArea,
  GuideSummary,
} from '@/app/(app)/features/guides/lib/types';
import { indexedLandingLocales } from '@/app/(app)/features/landing-pages/lib/seo';
import type { GuidePreviewResponseDto } from '@/lib/api/generated/data-contracts';
import type { AppConfig } from '@/types/appConfig';

import {
  getGuideTemplate,
  getGuidesData,
  getReadyMadeAreas,
  getReadyMadeCheck,
} from './guides-data';
import { guidePreviewBody, resolveGuide } from './resolve-guide';

export type GuidePage =
  | {
      kind: 'page';
      guide: GuideSummary;
      area: GuideArea;
      /** Locale → path without prefix, for hreflang. */
      alternates: Record<string, string>;
      /** The area's other ready-made guides. */
      otherGuides: { guide: GuideSummary; path: string }[];
      /** This guide's other ready-made areas. */
      otherAreas: { area: GuideArea; path: string }[];
    }
  | { kind: 'redirect'; path: string }
  | { kind: 'not_found' };

/**
 * The ready-made guide page a path names (docs/guides.md, "Guide pages"):
 * the page, a redirect when the guide part is not the guide's current
 * name, or not found (guides off, unknown guide or area, or a pair that is
 * not ready-made with places). Cached per request, so the metadata and the
 * page share one lookup.
 */
export const resolveGuidePage = cache(
  async (
    appConfig: AppConfig,
    locale: string,
    guidePart: string,
    areaPart: string,
  ): Promise<GuidePage> => {
    if (!appConfig.guides.enabled) return { kind: 'not_found' };
    const guideId = guideIdFromSlug(guidePart);
    if (!guideId) return { kind: 'not_found' };

    const { tenantId } = appConfig;
    const data = await getGuidesData(tenantId, locale);
    const guide = data.guides.find(({ id }) => id === guideId);
    const area = areaForSlug(data.areas, areaPart);
    if (!guide || !area) return { kind: 'not_found' };

    const readyMade = await getReadyMadeAreas(tenantId, data);
    if (!isReadyMade(readyMade, guide.id, area.id)) {
      return { kind: 'not_found' };
    }

    const slugs = areaSlugs(data.areas);
    const canonical = guideSlug(guide.id, guide.name);
    if (guidePart !== canonical) {
      return { kind: 'redirect', path: guidePagePath(canonical, areaPart) };
    }

    const alternates = await guidePageAlternates(appConfig, guide.id, area);
    const byId = new Map(data.guides.map((summary) => [summary.id, summary]));
    const otherGuides = (
      readyMade.find((entry) => entry.area.id === area.id)?.guideIds ?? []
    )
      .filter((id) => id !== guide.id && byId.has(id))
      .map((id) => {
        const other = byId.get(id)!;
        return {
          guide: other,
          path: guidePagePath(guideSlug(other.id, other.name), areaPart),
        };
      });
    const otherAreas = readyMade
      .filter(
        (entry) =>
          entry.area.id !== area.id && entry.guideIds.includes(guide.id),
      )
      .map((entry) => ({
        area: entry.area,
        path: guidePagePath(canonical, slugs.get(entry.area.id)!),
      }));

    return { kind: 'page', guide, area, alternates, otherGuides, otherAreas };
  },
);

/**
 * The page's path in each locale search engines are pointed to (Landing
 * Pages tab, "Languages for search engines"), from the guide's name there.
 */
async function guidePageAlternates(
  appConfig: AppConfig,
  guideId: number,
  area: GuideArea,
): Promise<Record<string, string>> {
  const locales = indexedLandingLocales(
    appConfig.landingPages.indexedLocales,
    appConfig.i18n.defaultLocale,
  );
  const areaSlug = areaSlugs(
    (await getGuidesData(appConfig.tenantId, appConfig.i18n.defaultLocale))
      .areas,
  ).get(area.id);
  if (!areaSlug) return {};
  const entries = await Promise.all(
    locales.map(async (locale) => {
      const data = await getGuidesData(appConfig.tenantId, locale);
      const guide = data.guides.find(({ id }) => id === guideId);
      return guide
        ? ([
            locale,
            guidePagePath(guideSlug(guide.id, guide.name), areaSlug),
          ] as const)
        : null;
    }),
  );
  return Object.fromEntries(entries.filter((entry) => entry !== null));
}

/**
 * The page's sections and places: the same made guide (every section) a
 * download of this guide for this area gets, so the default locale reads
 * what the nightly ready-made job cached. Null when it can't be made.
 */
export const getGuidePageContent = cache(
  async (
    tenantId: string,
    locale: string,
    guideId: number,
    area: GuideArea,
  ): Promise<GuidePreviewResponseDto | null> => {
    const template = await getGuideTemplate(tenantId, locale, guideId);
    if (!template) return null;
    const body = guidePreviewBody(template, area);
    return body ? resolveGuide(tenantId, locale, body) : null;
  },
);

/**
 * Every ready-made guide page with its path in each locale search engines
 * are pointed to, for the XML sitemap, and when the ready-made job last
 * checked them. Null when guides are off or there is none.
 */
export async function getGuideSitemapEntries(
  appConfig: AppConfig,
): Promise<{ entries: GuidePageEntry[]; lastModified: string } | null> {
  if (!appConfig.guides.enabled) return null;
  const { tenantId } = appConfig;
  const defaultLocale = appConfig.i18n.defaultLocale;
  const locales = indexedLandingLocales(
    appConfig.landingPages.indexedLocales,
    defaultLocale,
  );
  const [data, check] = await Promise.all([
    getGuidesData(tenantId, defaultLocale),
    getReadyMadeCheck(tenantId),
  ]);
  const readyMade = await getReadyMadeAreas(tenantId, data);
  if (!check || readyMade.length === 0) return null;
  const names = Object.fromEntries(
    await Promise.all(
      [...new Set([defaultLocale, ...locales])].map(
        async (locale) =>
          [
            locale,
            new Map(
              (await getGuidesData(tenantId, locale)).guides.map(
                ({ id, name }) => [id, name] as const,
              ),
            ),
          ] as const,
      ),
    ),
  );
  const entries = guidePageEntries({
    readyMade,
    areas: data.areas,
    names,
    locales,
    defaultLocale,
  });
  return entries.length > 0 ? { entries, lastModified: check.checkedAt } : null;
}
