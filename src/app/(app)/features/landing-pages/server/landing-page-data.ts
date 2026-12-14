import { notFound, permanentRedirect, redirect } from 'next/navigation';
import { cache } from 'react';

import { type RawSearchParams } from '@/app/(app)/features/search/intent';
import { DEFAULT_SEARCH_CARD_LAYOUT } from '@/app/(app)/features/search/types/card-layout-config';
import {
  MAP_PINS_LIMIT,
  lastPageWithinPinLimit,
} from '@/app/(app)/features/search/utils/map-pins';
import { toPinsQuery } from '@/app/(app)/shared/lib/search-params';
import { withOptionalCustomBasePath } from '@/app/(app)/shared/lib/utils';
import {
  type WidenArea,
  localePrefix,
  widenedSearchHref,
} from '@/app/(app)/features/search/utils/widenArea';
import { getRegionArea } from '@/app/(app)/shared/services/region-area-service';
import { findResources } from '@/app/(app)/shared/services/search-service';
import { type ResultType } from '@/app/(app)/shared/store/results';
import { getAppConfigWithoutHost } from '@/app/(app)/shared/utils/appConfig';
import { getHost } from '@/app/(app)/shared/utils/getHost';
import { createLogger } from '@/lib/logger';
import { type AppConfig } from '@/types/appConfig';
import { type FiltersMap } from '@/types/search';

import { landingAreas } from '../lib/areas';
import { type CopyField, fillCopy, regionDisplayName } from '../lib/copy';
import { hubPages, topicSlugTarget } from '../lib/hub';
import {
  LOW_RESULTS_PARAM,
  landingSearchParams,
  lowResultsQuery,
  parentPageLink,
  refinementQuery,
  requestedPage,
} from '../lib/search';
import { redirectHref } from '../lib/seo';
import { SLUG_PATTERN, localizedLandingHref, stateName } from '../lib/slugs';
import { type LandingPageStrings, loadLandingStrings } from '../lib/strings';
import type { LandingLink, LandingPageView, LandingRegion } from '../lib/types';
import {
  couldBeLandingPath,
  getLandingResolution,
  getLandingSitemap,
  getLandingTopicSlugs,
} from './landing-data';
import {
  LANDING_SEARCH_TTL,
  type LandingSearchPage,
  landingSearch,
} from './landing-search';

const log = createLogger('landing-page');

/**
 * Whether the tenant serves landing pages: the feature flag on, and the
 * domain not de-indexed (a `noindex` tenant would only serve pages nobody
 * finds).
 */
export function servesLandingPages(appConfig: AppConfig): boolean {
  return appConfig.featureFlags.enableLandingPages && !appConfig.noindex;
}

/**
 * `https://host[/basePath]` for canonical, hreflang and sitemap URLs: the
 * tenant's canonical host, else the request's.
 */
export async function landingOrigin(appConfig: AppConfig): Promise<string> {
  const { host, protocol } = await getHost();
  const scheme = protocol.split(',')[0]?.trim() || 'https';
  return withOptionalCustomBasePath(
    `${scheme}://${appConfig.canonicalHost ?? host}`,
  ).replace(/\/$/, '');
}

/**
 * The resolved page, or the redirect / 404 it answers with. Cached per
 * request (on the query string, not the params object), so the metadata and
 * the page share one lookup.
 */
const resolveLandingPage = cache(
  async (
    locale: string,
    topic: string,
    place: string,
    // `refinementQuery`, so a redirect keeps the visitor's refinements.
    refinements: string,
  ): Promise<{ appConfig: AppConfig; page: LandingPageView }> => {
    const appConfig = await getAppConfigWithoutHost(locale);
    if (!servesLandingPages(appConfig)) notFound();
    if (!(await couldBeLandingPath(appConfig.tenantId, topic, place))) {
      notFound();
    }

    const resolution = await getLandingResolution(
      appConfig.tenantId,
      locale,
      `${topic}/${place}`,
    );
    if (resolution.kind === 'redirect' && resolution.lowResults) {
      // Too few results here: the bigger area, which says why.
      redirect(
        redirectHref(
          resolution.path,
          locale,
          appConfig.i18n.defaultLocale,
          lowResultsQuery(refinements, resolution.lowResults.fromPlace),
        ),
      );
    }
    if (resolution.kind === 'redirect') {
      const href = redirectHref(
        resolution.path,
        locale,
        appConfig.i18n.defaultLocale,
        refinements,
      );
      if (resolution.temporary) redirect(href);
      permanentRedirect(href);
    }
    // A gone page answers 404: the App Router has no 410 (see the doc).
    if (resolution.kind !== 'page') notFound();
    return { appConfig, page: resolution.page };
  },
);

/** `/{topic}/{place}`'s page, or its redirect / 404. */
export const getLandingPage = (
  locale: string,
  topic: string,
  place: string,
  searchParams: RawSearchParams,
) => resolveLandingPage(locale, topic, place, refinementQuery(searchParams));

export type LandingCrumb = { label: string; href?: string };
export type LandingChildLink = { label: string; href: string };
/** One list of links under "Search for services in other regions". */
export type LandingAreaGroup = { heading: string; links: LandingChildLink[] };

/** "{{location}}" in a locale string, filled. */
const fillLocation = (text: string, place: string) =>
  text.replace(/\{\{\s*location\s*\}\}/g, place);

const homeCrumb = (
  label: string,
  locale: string,
  defaultLocale: string,
): LandingCrumb => ({
  label,
  href: locale === defaultLocale ? '/' : `/${locale}`,
});

/** Landing pages as links named after their regions, in `locale`. */
const regionLinks = (
  list: LandingLink[],
  strings: Awaited<ReturnType<typeof loadLandingStrings>>,
  locale: string,
  defaultLocale: string,
): LandingChildLink[] =>
  list.map((link) => ({
    label: regionDisplayName(link.region, strings.region),
    href: localizedLandingHref(link.path, locale, defaultLocale),
  }));

/** The page's texts and links, in its locale. */
export async function getLandingContent(
  appConfig: AppConfig,
  page: LandingPageView,
  locale: string,
) {
  const strings = await loadLandingStrings(locale);
  const { defaultLocale } = appConfig.i18n;
  const nameOf = (region: LandingRegion) =>
    regionDisplayName(region, strings.region);
  const href = (path: string) =>
    localizedLandingHref(path, locale, defaultLocale);
  const links = (list: LandingLink[]) =>
    regionLinks(list, strings, locale, defaultLocale);

  const location = nameOf(page.region);
  const state = stateName(page.region.state);
  const copy: Record<CopyField, string> = fillCopy(
    {
      topic: page.topic.copy,
      template: appConfig.landingPages.templates,
      default: strings.defaults,
    },
    {
      topic: page.topic.name,
      location,
      state,
      name: appConfig.brand.name,
      phone: appConfig.contact.number,
      email: appConfig.contact.email,
    },
  );

  const topicSlug = page.path.split('/')[0];
  const crumbs: LandingCrumb[] = [
    homeCrumb(strings.page.home, locale, defaultLocale),
    { label: page.topic.name, href: href(topicSlug) },
    ...page.parents.map((parent) => ({
      label: nameOf(parent.region),
      // A page coverage hides is not linked.
      href: parent.listed === false ? undefined : href(parent.path),
    })),
    { label: location },
  ];

  const { page: labels } = strings;
  const county = page.parents.find((p) => p.region.type === 'county');
  const childLevel = page.children[0]?.region.type;
  const areas: LandingAreaGroup[] = [
    {
      heading: fillLocation(
        childLevel === 'county' ? labels.counties : labels.cities,
        location,
      ),
      links: links(page.children),
    },
    {
      heading:
        page.region.type === 'state'
          ? labels.otherStates
          : page.region.type === 'county'
            ? fillLocation(labels.otherCounties, state)
            : fillLocation(
                labels.otherCities,
                county ? nameOf(county.region) : state,
              ),
      links: links(page.siblings ?? []),
    },
  ].filter((group) => group.links.length > 0);

  return {
    copy,
    crumbs,
    areas,
    labels: strings.page satisfies LandingPageStrings,
  };
}

export type LowResultsNotice = {
  message: string;
  dismissLabel: string;
  /** `landing_low_results_redirect`'s properties. */
  event: Record<string, string>;
};

/**
 * The note for a visitor sent here from a page with too few results
 * (`?from=<place slug>`, docs/landing-pages.md, "Coverage"), or null. Only
 * when that page really redirects here, so a made-up `from` shows nothing.
 */
export async function getLowResultsNotice(
  appConfig: AppConfig,
  page: LandingPageView,
  locale: string,
  searchParams: RawSearchParams,
): Promise<LowResultsNotice | null> {
  const raw = searchParams[LOW_RESULTS_PARAM];
  const from = Array.isArray(raw) ? raw[0] : raw;
  if (!from || !SLUG_PATTERN.test(from)) return null;
  const [topicSlug, placeSlug] = page.path.split('/');
  if (from === placeSlug) return null;

  const resolution = await getLandingResolution(
    appConfig.tenantId,
    locale,
    `${topicSlug}/${from}`,
  );
  if (resolution.kind !== 'redirect' || !resolution.lowResults) return null;
  const low = resolution.lowResults;
  if (low.toPageId !== page.id) return null;

  const strings = await loadLandingStrings(locale);
  const nameOf = (region: LandingRegion) =>
    regionDisplayName(region, strings.region);
  const message = strings.page.lowResults
    .replace(/\{\{\s*topic\s*\}\}/g, page.topic.name)
    .replace(/\{\{\s*place\s*\}\}/g, nameOf(low.fromRegion))
    .replace(/\{\{\s*area\s*\}\}/g, nameOf(page.region));
  return {
    message,
    dismissLabel: strings.page.dismiss,
    event: {
      surface: 'landing',
      landingPageId: page.id,
      locale,
      topic: topicSlug,
      fromPlace: from,
      fromLevel: low.fromRegion.type,
      toPlace: placeSlug,
      toLevel: page.region.type,
      hops: String(low.hops),
      fromCount: low.fromCount === null ? '' : String(low.fromCount),
      minimum: String(appConfig.landingPages.redirectMinResults),
    },
  };
}

/**
 * "Search all of {parent}" under a city or county page's results
 * (docs/landing-pages.md, "Bigger-area link"): the nearest parent page of
 * the topic (its county, else its state; a redirected one forwards to its
 * coverage target), with the visitor's filters, sort and age. With no
 * parent page, the same search on `/search` in the parent Region. Null for a
 * state page, or when the parent Region is unknown.
 */
export async function getLandingWidenArea(
  appConfig: AppConfig,
  page: LandingPageView,
  locale: string,
  searchParams: RawSearchParams,
  /** The page's fixed search (`getLandingResults().base`). */
  base: [string, string][],
): Promise<WidenArea | null> {
  if (page.region.type === 'state') return null;
  const { defaultLocale } = appConfig.i18n;
  const strings = await loadLandingStrings(locale);
  const nameOf = (region: LandingRegion) =>
    regionDisplayName(region, strings.region);
  const event = (to: { id: string; type: string }) => ({
    surface: 'landing',
    landingPageId: page.id,
    locale,
    fromRegionId: page.region.id,
    fromRegionType: page.region.type,
    toRegionId: to.id,
    toRegionType: to.type,
  });

  const parentPage = parentPageLink(page, searchParams, locale, defaultLocale);
  if (parentPage) {
    return {
      areaName: nameOf(page.region),
      parentName: nameOf(parentPage.link.region),
      href: parentPage.href,
      event: event(parentPage.link.region),
    };
  }

  const parent = (await getRegionArea(page.region.id, appConfig.tenantId))
    ?.parent;
  if (!parent) return null;
  return {
    areaName: nameOf(page.region),
    parentName: parent.name,
    href: widenedSearchHref(
      landingSearchParams(base, searchParams),
      parent,
      localePrefix(locale, defaultLocale),
    ),
    event: event(parent),
  };
}

/**
 * `/{topic-slug}`: the topic's search across the whole tenant, with links to
 * its top-level pages (docs/landing-pages.md, "Topic hub"). 404 when the
 * topic has no live page in the locale. Cached per request.
 */
export const getLandingHub = cache(async (locale: string, topic: string) => {
  const appConfig = await getAppConfigWithoutHost(locale);
  if (!servesLandingPages(appConfig)) notFound();
  const sitemap = await getLandingSitemap(appConfig.tenantId);
  const hub = hubPages(sitemap, topic, locale);
  if (!hub) {
    // An old slug (308) or another locale's (307, the language switcher
    // keeps the path).
    const target = topicSlugTarget(
      sitemap,
      await getLandingTopicSlugs(appConfig.tenantId),
      topic,
      locale,
    );
    if (target) {
      const href = localizedLandingHref(
        target.slug,
        locale,
        appConfig.i18n.defaultLocale,
      );
      if (target.permanent) permanentRedirect(href);
      redirect(href);
    }
    notFound();
  }

  // The topic's search and name, from one of its pages: already cached.
  const resolution = await getLandingResolution(
    appConfig.tenantId,
    locale,
    hub.pages[0].path,
  );
  if (resolution.kind !== 'page') notFound();
  const { topic: topicView } = resolution.page;

  const strings = await loadLandingStrings(locale);
  const { defaultLocale } = appConfig.i18n;
  const { page: labels } = strings;
  const links = (list: LandingLink[]) =>
    regionLinks(list, strings, locale, defaultLocale).sort((a, b) =>
      a.label.localeCompare(b.label, locale),
    );

  const top = hub.pages[0].region;
  const areas: LandingAreaGroup[] = [
    {
      heading:
        top.type === 'state'
          ? labels.states
          : fillLocation(
              top.type === 'county' ? labels.counties : labels.cities,
              stateName(top.state),
            ),
      links: links(hub.pages),
    },
  ];
  // One state: its counties (or cities) too, so the hub reaches them.
  if (top.type === 'state' && hub.pages.length === 1) {
    const { children } = landingAreas(top, hub.all);
    const level = children[0]?.region.type;
    areas.push({
      heading: fillLocation(
        level === 'county' ? labels.counties : labels.cities,
        stateName(top.state),
      ),
      links: links(children),
    });
  }

  return {
    appConfig,
    topic: topicView,
    alternates: hub.alternates,
    path: localizedLandingHref(topic, locale, defaultLocale),
    crumbs: [
      homeCrumb(labels.home, locale, defaultLocale),
      { label: topicView.name },
    ] satisfies LandingCrumb[],
    areas: areas.filter((group) => group.links.length > 0),
    labels,
  };
});

/**
 * The page's results: the topic's search on the page's region (the whole
 * tenant for a hub), refined by the query string, through the same pipeline
 * as `/search`. A `?page=` past the last page is not found.
 */
export async function getLandingResults(
  appConfig: AppConfig,
  /** A page, or a topic's hub (no region); `id` is for logs. */
  page: LandingSearchPage & { id: string },
  locale: string,
  searchParams: RawSearchParams,
) {
  const {
    searchEngine,
    showAllResultsOnMap,
    resultsLimit: limit,
  } = appConfig.search;
  const {
    base,
    intent,
    query: searchQuery,
  } = await landingSearch(appConfig, page, locale, searchParams);

  const wanted = requestedPage(searchParams);
  const currentPage = showAllResultsOnMap
    ? Math.min(wanted, lastPageWithinPinLimit(limit))
    : wanted;

  const result = await findResources(
    searchQuery,
    locale,
    currentPage,
    limit,
    appConfig.tenantId,
    searchEngine,
    { ttl: LANDING_SEARCH_TTL, landing: true },
  );
  if (!result) {
    log.warn(
      { tenantId: appConfig.tenantId, pageId: page.id, locale },
      'Landing search returned no result object; showing no results',
    );
  }
  const results = (result?.results ?? []) as ResultType[];
  const totalResults = result?.totalResults ?? 0;
  const filters: FiltersMap = result?.filters ?? {};
  const listTotal = showAllResultsOnMap
    ? Math.min(totalResults, MAP_PINS_LIMIT)
    : totalResults;
  // A page past the last one has no results to index or show: 404, so a
  // crawler does not keep `?page=9999` as an empty page of the site.
  if (result && wanted > Math.max(1, Math.ceil(listTotal / limit))) {
    notFound();
  }

  return {
    base,
    intent,
    searchQuery,
    results,
    totalResults,
    listTotal,
    filters,
    currentPage,
    pinsQuery: showAllResultsOnMap
      ? toPinsQuery(searchQuery, locale, searchEngine)
      : null,
    cardLayout: appConfig.search.cardLayout ?? DEFAULT_SEARCH_CARD_LAYOUT,
  };
}
