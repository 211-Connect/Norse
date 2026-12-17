import { cache } from 'react';

import {
  areaForSlug,
  areaSlugs,
  type GuidePageEntry,
  guideForSlug,
  guidePageEntries,
  guidePagePath,
  guideSlugProblem,
  isReadyMade,
} from '@/app/(app)/features/guides/lib/guide-pages';
import type {
  GuideArea,
  GuidePageContent,
  GuideTemplateForPreview,
  GuideSummary,
} from '@/app/(app)/features/guides/lib/types';
import { regionDisplayName } from '@/app/(app)/features/landing-pages/lib/copy';
import { indexedLandingLocales } from '@/app/(app)/features/landing-pages/lib/seo';
import { loadLandingStrings } from '@/app/(app)/features/landing-pages/lib/strings';
import { buildSearchUrl } from '@/app/(app)/features/search/utils/buildSearchUrl';
import { previewResourceToItemData } from '@/app/(app)/shared/utils/printable-directory-transformers';
import type { GuidePreviewResponseDto } from '@/lib/api/generated/data-contracts';
import type { AppConfig } from '@/types/appConfig';
import { stableHash, withCache } from '@/utilities/withCache';

import {
  getGuideTemplate,
  getGuidesData,
  getReadyMadeAreas,
  getReadyMadeCheck,
} from './guides-data';
import {
  GUIDE_CONTENT_TTL,
  guidePreviewBody,
  resolveGuide,
} from './resolve-guide';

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
 * the page, a redirect when the guide part is another locale's or an old
 * slug of the guide, or not found (guides off, unknown guide or area, or a pair that is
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
    if (guideSlugProblem(guidePart)) return { kind: 'not_found' };

    const { tenantId } = appConfig;
    const data = await getGuidesData(tenantId, locale);
    const found = guideForSlug(data.guides, guidePart);
    const area = areaForSlug(data.areas, areaPart);
    if (!found || !area) return { kind: 'not_found' };
    const { guide } = found;

    const readyMade = await getReadyMadeAreas(tenantId, data);
    if (!isReadyMade(readyMade, guide.id, area.id)) {
      return { kind: 'not_found' };
    }

    const slugs = areaSlugs(data.areas);
    if (!found.current) {
      return { kind: 'redirect', path: guidePagePath(guide.slug, areaPart) };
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
          path: guidePagePath(other.slug, areaPart),
        };
      });
    const otherAreas = readyMade
      .filter(
        (entry) =>
          entry.area.id !== area.id && entry.guideIds.includes(guide.id),
      )
      .map((entry) => ({
        area: entry.area,
        path: guidePagePath(guide.slug, slugs.get(entry.area.id)!),
      }));

    return { kind: 'page', guide, area, alternates, otherGuides, otherAreas };
  },
);

/**
 * The page's path in each locale search engines are pointed to (Landing
 * Pages tab, "Languages for search engines"), from the guide's slug there.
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
        ? ([locale, guidePagePath(guide.slug, areaSlug)] as const)
        : null;
    }),
  );
  return Object.fromEntries(entries.filter((entry) => entry !== null));
}

/** How long a page's places stay in Redis: as long as a made guide. */
const GUIDE_PAGE_TTL = GUIDE_CONTENT_TTL;

/** A made guide as its page shows it: sections with places, slim places. */
export function guidePageContent(
  guide: GuidePreviewResponseDto,
  template: Pick<GuideTemplateForPreview, 'sections'>,
): GuidePageContent {
  const sources = new Map(
    template.sections.map((section) => [section.id, section.sources]),
  );
  return {
    generatedAt: guide.generatedAt,
    sections: guide.sections
      .filter((section) => section.resources.length > 0)
      .map((section) => ({
        id: section.id,
        heading: section.heading,
        description: section.description || null,
        search: (() => {
          const own = sources.get(section.id) ?? [];
          return own.length === 1
            ? { queryType: own[0].queryType, query: own[0].query }
            : null;
        })(),
        places: section.resources.map((entry) => {
          const item = previewResourceToItemData(entry);
          return {
            id: item.id,
            name: item.displayName,
            address: item.address || null,
            phone: item.phone || null,
            website: item.website || null,
          };
        }),
      })),
  };
}

/**
 * The page's sections and places (docs/guides.md, "Guide pages"): the same
 * made guide (every section) a download of this guide for this area gets,
 * kept slim in memory and Redis (`guide_page`), keyed by its searches like
 * the made guide. The first view makes it, or reads the made guide a
 * download cached. Null when it can't be made or has no places.
 */
export const getGuidePageContent = cache(
  async (
    tenantId: string,
    locale: string,
    guideId: number,
    area: GuideArea,
  ): Promise<GuidePageContent | null> => {
    const template = await getGuideTemplate(tenantId, locale, guideId);
    if (!template) return null;
    const body = guidePreviewBody(template, area);
    if (!body) return null;
    const content = await withCache(
      `guide_page:${tenantId}:${locale}:${stableHash(body)}`,
      async () => {
        const guide = await resolveGuide(tenantId, locale, body);
        return guide ? guidePageContent(guide, template) : null;
      },
      { redis: true, memory: true, ttl: GUIDE_PAGE_TTL },
    );
    return content && content.sections.length > 0 ? content : null;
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
  const slugs = Object.fromEntries(
    await Promise.all(
      [...new Set([defaultLocale, ...locales])].map(
        async (locale) =>
          [
            locale,
            new Map(
              (await getGuidesData(tenantId, locale)).guides.map(
                ({ id, slug }) => [id, slug] as const,
              ),
            ),
          ] as const,
      ),
    ),
  );
  const entries = guidePageEntries({
    readyMade,
    areas: data.areas,
    slugs,
    locales,
    defaultLocale,
  });
  return entries.length > 0 ? { entries, lastModified: check.checkedAt } : null;
}

/** A guide in the HTML sitemap with its ready-made area pages. */
export type GuideSitemapGroup = {
  id: number;
  name: string;
  areas: {
    id: string;
    name: string;
    path: string;
    type: GuideArea['type'];
    /** A city's county, for nesting it under the county's link. */
    countyId: string | null;
  }[];
};

/**
 * The ready-made guide pages for the HTML sitemap (docs/guides.md, "Guide
 * pages"), in `locale` (one search engines are pointed to), in the guides'
 * order, each guide's areas by name. Empty when there are none.
 */
export async function getGuideSitemapGroups(
  appConfig: AppConfig,
  locale: string,
): Promise<GuideSitemapGroup[]> {
  const [sitemap, data] = await Promise.all([
    getGuideSitemapEntries(appConfig),
    getGuidesData(appConfig.tenantId, locale),
  ]);
  if (!sitemap) return [];
  const areaById = new Map(data.areas.map((area) => [area.id, area]));
  const { defaultLocale } = appConfig.i18n;
  return data.guides
    .map((guide) => ({
      id: guide.id,
      name: guide.name,
      areas: sitemap.entries
        .filter((entry) => entry.guideId === guide.id)
        .map((entry) => {
          const area = areaById.get(entry.areaId);
          return {
            id: entry.areaId,
            name: area?.name ?? entry.areaId,
            path: entry.paths[locale] ?? entry.paths[defaultLocale],
            type: area?.type ?? 'place',
            countyId: area?.countyId ?? null,
          };
        })
        .filter((area) => area.path)
        .sort((a, b) => a.name.localeCompare(b.name, locale)),
    }))
    .filter((guide) => guide.areas.length > 0);
}

/**
 * "See more" links of a guide page's one-search sections: the section's
 * search on the page's area, as a visitor's search would be written (like a
 * landing page's search), keyed by section id.
 */
export async function guideSectionSearchHrefs(
  appConfig: Pick<AppConfig, 'search'>,
  locale: string,
  area: GuideArea,
  content: GuidePageContent,
): Promise<Record<string, string>> {
  const location = regionDisplayName(
    area,
    (await loadLandingStrings(locale)).region,
  );
  return Object.fromEntries(
    content.sections.flatMap((section) =>
      section.search
        ? [
            [
              section.id,
              buildSearchUrl({
                query: section.search.query,
                queryType: section.search.queryType,
                queryLabel: section.heading,
                location,
                region: area.id,
                searchEngine: appConfig.search.searchEngine,
              }),
            ],
          ]
        : [],
    ),
  );
}
