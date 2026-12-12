import { areaDistance } from '@/types/areaSearch';
import { getCookies } from 'cookies-next/server';
import { cookies, headers } from 'next/headers';
import { Metadata } from 'next/types';
import { cache } from 'react';

import { SearchPageShell } from '@/app/(app)/features/search/components/search-page-shell';
import { SearchResultsProvider } from '@/app/(app)/features/search/context/search-results-context';
import { isV2Enabled } from '@/app/(app)/features/search/v2/enabled';
import { V2SeedProvider } from '@/app/(app)/features/search/v2/use-v2-search';
import { v2Results } from '@/app/(app)/features/search/v2/v2-results';
import type { V2Seed } from '@/app/(app)/features/search/v2/v2-seed';
import { fetchV2Server } from '@/app/(app)/features/search/v2/v2-server';
import {
  serverPlaceMissing,
  serverSearch,
  serverSearchPlan,
  v2ServerCall,
} from '@/app/(app)/features/search/v2/v2-server-plan';
import { V2ResultsBridge } from '@/app/(app)/features/search/components/v2-results-bridge';
import { ResultsEvents } from '@/app/(app)/features/search/components/results-events';
import { DEFAULT_SEARCH_CARD_LAYOUT } from '@/app/(app)/features/search/types/card-layout-config';
import { PageWrapper } from '@/app/(app)/shared/components/page-wrapper';
import { parseCommaSeparatedValues } from '@/app/(app)/shared/utils/parseCommaSeparatedValues';
import initTranslations from '@/app/(app)/shared/i18n/i18n';
import {
  FindResourcesQuery,
  findResources,
} from '@/app/(app)/shared/services/search-service';
import { readRefinementNavFrom } from '@/app/(app)/shared/lib/nav-from/nav-from-server';
import type { RefinementNavFrom } from '@/app/(app)/shared/lib/nav-from/nav-from';
import { type ResultType } from '@/app/(app)/shared/store/results';
import { getAppConfigWithoutHost } from '@/app/(app)/shared/utils/appConfig';
import { toPinsQuery } from '@/app/(app)/shared/lib/search-params';
import { protectPage } from '@/lib/arcjet-page';
import {
  MAP_PINS_LIMIT,
  lastPageWithinPinLimit,
} from '@/app/(app)/features/search/utils/map-pins';
import { createLogger } from '@/lib/logger';
import { type FiltersMap } from '@/types/search';

import {
  applyWriterRules,
  searchIntent,
  serializeSearchUrl,
  toFindResourcesQuery,
  type RawSearchParams,
} from '@/app/(app)/features/search/intent';
import { landingOrigin } from '@/app/(app)/features/landing-pages/server/landing-page-data';
import { handleLegacyDeepLinks } from '@/app/(app)/features/search/utils/handleLegacyDeepLinks';
import { withAreaSettings } from '@/app/(app)/features/search/utils/withAreaSettings';
import { liftSearchRequest } from '@/app/(app)/features/search/utils/liftSearchRequest';
import { navigateToSearchWithCoords } from '@/app/(app)/features/search/utils';
import { getPrintableDirectoryContextParams } from '@/app/(app)/shared/utils/printableDirectorySearchContext';

const log = createLogger('search-page');

const i18nNamespaces = ['page-search', 'page-resource', 'page-list', 'common'];

const getPageData = cache(async function (
  locale: string,
  rawParams: RawSearchParams,
  navFrom: RefinementNavFrom | undefined,
) {
  const appConfig = await getAppConfigWithoutHost(locale);

  const { intent, envelope } = liftSearchRequest(rawParams);
  const searchQuery = withAreaSettings(
    toFindResourcesQuery(intent, { v2: appConfig.featureFlags.enableV2Api }),
    appConfig,
  );
  const widgetId = (
    Array.isArray(rawParams.widgetId)
      ? rawParams.widgetId[0]
      : rawParams.widgetId
  )?.trim();

  // An area search needs no coords; they would only set the distance-sort origin.
  if (searchQuery.location && !searchQuery.coordinates && !searchQuery.region) {
    // The redirect re-serialises the URL as received; moving it onto the serializer is ISS-2376.
    await navigateToSearchWithCoords(
      locale,
      appConfig.tenantId,
      searchQuery,
      rawParams,
    );
  }

  // Resolve before the search executes: a redirect here would discard a real search.
  const clarify = await handleLegacyDeepLinks({
    appConfig,
    intent,
    locale,
    printableDirectoryContext: getPrintableDirectoryContextParams(rawParams),
    widgetId,
    skipLegacyLinkCheck: envelope.sllc === '1',
  });

  const limit = appConfig.search.resultsLimit;
  const { showAllResultsOnMap, searchEngine } = appConfig.search;
  const requestedPage =
    envelope.page !== undefined ? parseInt(envelope.page) || 1 : 1;
  const page = showAllResultsOnMap
    ? Math.min(requestedPage, lastPageWithinPinLimit(limit))
    : requestedPage;

  // The map fetches its pins once the list is on screen, so they never delay it.
  // The dialog that opens over a clarify URL hides the map, so nobody would see them.
  const pinsQuery =
    showAllResultsOnMap && !clarify?.autoOpenDialog
      ? toPinsQuery(searchQuery, locale, searchEngine)
      : null;

  let results: ResultType[] = [];
  let totalResults = 0;
  let filters: FiltersMap = {};
  let searchId: string | undefined;

  const plan = serverSearchPlan(appConfig, rawParams);
  const { callString, incoming } = v2ServerCall(
    rawParams,
    limit,
    appConfig.search,
  );
  const outcome = await serverSearch({
    plan,
    isClientNavigation: (await headers()).get('rsc') === '1',
    placeMissing: serverPlaceMissing(appConfig, rawParams),
    runV2: () =>
      fetchV2Server(incoming, appConfig.tenantId, locale, appConfig.search),
    runV1: () =>
      findResources(
        searchQuery,
        locale,
        page,
        limit,
        appConfig.tenantId,
        appConfig.search.searchEngine,
        { navFrom, cacheHitEvent: { widgetId } },
      ),
  });

  let v2Seed: V2Seed | undefined;
  const v2 = outcome.v2 ? v2Results(outcome.v2, [], locale) : null;
  if (outcome.v2 && v2) {
    results = v2.results;
    totalResults = v2.totalResults;
    v2Seed = {
      tenantId: appConfig.tenantId,
      callString,
      data: outcome.v2,
      fetchedAt: Date.now(),
    };
  } else if (outcome.engine === 'v1') {
    const searchResult = outcome.v1;
    if (!searchResult) {
      log.warn(
        { locale, page, limit, tenantId: appConfig.tenantId },
        'Search returned no result object; defaulting to empty results',
      );
    } else {
      results = searchResult.results as ResultType[];
      totalResults = searchResult.totalResults;
      filters = searchResult.filters;
      searchId = searchResult.searchId;
    }
  }

  const { resources, t } = await initTranslations(
    locale,
    i18nNamespaces,
    appConfig.i18n.locales,
    appConfig.i18n.defaultLocale,
  );

  const cardLayout = appConfig.search.cardLayout ?? DEFAULT_SEARCH_CARD_LAYOUT;

  return {
    appConfig,
    filters,
    results,
    totalResults,
    searchId,
    pinsQuery,
    page,
    resources,
    t,
    searchQuery,
    widgetId,
    envelope,
    clarify,
    intent,
    cardLayout,
    v2Seed,
  };
});

export const generateMetadata = async ({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<RawSearchParams>;
}): Promise<Metadata> => {
  const [{ locale }, rawParams] = await Promise.all([params, searchParams]);
  const appConfig = await getAppConfigWithoutHost(locale);
  const { intent } = liftSearchRequest(rawParams);
  const searchQuery = toFindResourcesQuery(intent, {
    v2: appConfig.featureFlags.enableV2Api,
  });

  const baseTitle = appConfig.meta.title || appConfig.brand.name || '';
  const parts = [
    searchQuery.queryLabel || searchQuery.query,
    searchQuery.location,
  ].filter(
    (value): value is string =>
      typeof value === 'string' && value.trim() !== '',
  );

  const description = appConfig.meta.description;
  const title =
    parts.length > 0 ? `${parts.join(' - ')} | ${baseTitle}` : baseTitle;

  const codes = intent.taxonomy.stated
    ? intent.taxonomy.value
    : intent.queryType.stated &&
        intent.queryType.value === 'taxonomy' &&
        intent.query.stated
      ? (parseCommaSeparatedValues(intent.query.value) ?? [])
      : [];
  const inRegion = intent.region.stated && intent.location.stated;
  const pointSearch = intent.location.stated && !intent.region.stated;
  const written = applyWriterRules(
    searchIntent({
      queryType: 'taxonomy',
      taxonomy: [...new Set(codes)].sort(),
      location: inRegion ? intent.location.value : null,
      region: inRegion ? intent.region.value : null,
    }),
    { passThrough: [] },
    { searchEngine: appConfig.search.searchEngine },
  );
  const canonical =
    isV2Enabled(appConfig) &&
    !appConfig.noindex &&
    !pointSearch &&
    codes.length > 0
      ? (await landingOrigin(appConfig)) +
        serializeSearchUrl(
          written.intent,
          written.envelope,
          locale === appConfig.i18n.defaultLocale ? '' : `/${locale}`,
        )
      : undefined;

  return {
    ...(canonical && { alternates: { canonical } }),
    openGraph: {
      description,
      images: appConfig.brand.openGraphUrl
        ? [
            {
              url: appConfig.brand.openGraphUrl,
            },
          ]
        : undefined,
      type: 'website',
      title,
    },
    description,
    title,
  };
};

export default async function SearchPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<RawSearchParams>;
}) {
  const [paramsResult, searchParamsResult, cookieList] = await Promise.all([
    params,
    searchParams,
    getCookies({ cookies }),
  ]);

  const locale = paramsResult.locale;

  // Before any data fetch or streaming, so a denial is a real 403.
  await protectPage(`/${locale}/search`);

  const headersList = await headers();
  const nonce = headersList.get('x-nonce') ?? '';

  const {
    filters,
    results,
    totalResults,
    searchId,
    resources,
    searchQuery,
    widgetId,
    envelope,
    clarify: legacyAiClarifyState,
    intent,
    cardLayout,
    pinsQuery,
    page: currentPage,
    appConfig,
    v2Seed,
  } = await getPageData(
    locale,
    searchParamsResult,
    // The page change or refinement that led here, consumed by the proxy (docs/nav-from.md).
    await readRefinementNavFrom(),
  );
  const aiSearchAlert = envelope.a;
  const shell = (v2: boolean) => {
    const page = (
      <SearchPageShell
        legacyAiClarifyState={legacyAiClarifyState ?? undefined}
        searchIntent={intent}
        cardLayout={cardLayout}
        aiSearchAlert={aiSearchAlert}
      />
    );
    if (!v2) return page;
    const bridge = (
      <V2ResultsBridge widgetId={widgetId}>{page}</V2ResultsBridge>
    );
    return v2Seed ? (
      <V2SeedProvider seed={v2Seed}>{bridge}</V2SeedProvider>
    ) : (
      bridge
    );
  };
  const listTotal = appConfig.search.showAllResultsOnMap
    ? Math.min(totalResults, MAP_PINS_LIMIT)
    : totalResults;

  return (
    <PageWrapper
      cookies={cookieList}
      translationData={{ i18nNamespaces, locale, resources }}
      search={{
        coords: searchQuery.coordinates?.join(','),
        region: searchQuery.region,
        distance: searchQuery.distance,
        location: searchQuery.location,
        query: searchQuery.query,
        queryLabel: searchQuery.queryLabel,
        queryType: searchQuery.queryType,
      }}
      nonce={nonce}
    >
      <h1 className="sr-only">View Search Results</h1>
      {!isV2Enabled(appConfig) && (
        <ResultsEvents
          results={results}
          totalResults={totalResults}
          widgetId={widgetId}
        />
      )}
      <SearchResultsProvider
        value={{
          results,
          totalResults: listTotal,
          isTotalCapped: listTotal < totalResults,
          pinsQuery,
          currentPage,
          searchId,
          filters,
          sort: searchQuery.sort ?? 'relevance',
          coordinates: searchQuery.coordinates ?? null,
          region: searchQuery.region ?? null,
          regionMiles: searchQuery.region
            ? (areaDistance(searchQuery.distance) ?? 0)
            : 0,
        }}
      >
        {shell(isV2Enabled(appConfig))}
      </SearchResultsProvider>
    </PageWrapper>
  );
}
