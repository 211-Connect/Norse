import { cache } from 'react';

import { regionDisplayName } from '@/app/(app)/features/landing-pages/lib/copy';
import { loadLandingStrings } from '@/app/(app)/features/landing-pages/lib/strings';
import { getLandingSearchMap } from '@/app/(app)/features/landing-pages/server/landing-data';
import {
  landingOrigin,
  servesLandingPages,
} from '@/app/(app)/features/landing-pages/server/landing-page-data';
import {
  type RawSearchParams,
  serializeSearchUrl,
} from '@/app/(app)/features/search/intent';
import {
  liftSearchRequest,
  searchRequestKey,
} from '@/app/(app)/features/search/utils/liftSearchRequest';
import {
  taxonomyCanonicalSearch,
  taxonomySearchCodes,
} from '@/app/(app)/features/search/utils/taxonomyCanonical';
import { isV2Enabled } from '@/app/(app)/features/search/v2/enabled';
import { withOptionalTrailingSlash } from '@/app/(app)/shared/lib/utils';
import { getAppConfigWithoutHost } from '@/app/(app)/shared/utils/appConfig';
import { createLogger } from '@/lib/logger';
import { createBudget } from '@/utilities/withinBudget';

import {
  MAX_TITLE_CODES,
  configuredTopicName,
  joinTaxonomyNames,
  landingCanonicalPath,
  searchSeoTexts,
  searchedRegion,
} from './searchSeo';
import { type NamedRegion, getRegionName, getTaxonomyNames } from './seo-names';

const log = createLogger('search-seo');

/** SEO tags never hold a search up or break it (docs/seo.md, "Search pages"). */
const withinBudget = createBudget({
  budgetMs: 1_000,
  retryAfterMs: 60_000,
  onFailure: (key, err) =>
    log.warn({ err, key }, 'Search page SEO lookup failed; left out'),
});

export type SearchPageSeo = {
  heading: string;
  title: string;
  description: string | null;
  canonical?: string;
};

const placeName = (
  region: NamedRegion,
  patterns: Parameters<typeof regionDisplayName>[1],
) =>
  region.type === 'zip'
    ? region.name
    : regionDisplayName({ ...region, type: region.type }, patterns);

/** Once per request: the metadata and the page's heading share it. */
const loadSearchPageSeo = cache(
  async (locale: string, requestKey: string): Promise<SearchPageSeo> => {
    const rawParams: RawSearchParams = {};
    for (const [key, value] of new URLSearchParams(requestKey)) {
      const previous = rawParams[key];
      rawParams[key] =
        previous === undefined ? value : [previous, value].flat();
    }
    const appConfig = await getAppConfigWithoutHost(locale);
    const { tenantId, noindex } = appConfig;
    const { defaultLocale } = appConfig.i18n;
    const v2 = isV2Enabled(appConfig);
    const { intent, envelope } = liftSearchRequest(rawParams);
    const codes = taxonomySearchCodes(intent, { v2 });
    const regionId = searchedRegion(intent) ?? null;

    const map =
      appConfig.featureFlags.enableLandingPages && (codes || regionId)
        ? await withinBudget(`landing_search_map:${tenantId}:${locale}`, () =>
            getLandingSearchMap(tenantId, locale),
          )
        : null;

    const ownName = codes && configuredTopicName(codes, map, appConfig);
    const [names, region, strings] = await Promise.all([
      codes && !ownName && codes.length <= MAX_TITLE_CODES
        ? withinBudget(`taxonomy:${tenantId}:${locale}:${codes}`, () =>
            getTaxonomyNames(tenantId, locale, codes),
          )
        : null,
      regionId
        ? (map?.places[regionId] ??
          withinBudget(`region:${regionId}`, () =>
            getRegionName(tenantId, regionId),
          ))
        : null,
      loadLandingStrings(locale),
    ]);

    const place = region && placeName(region, strings.region);
    const texts = searchSeoTexts({
      topic: ownName || joinTaxonomyNames(names ?? []),
      place,
      brand: appConfig.brand.name || appConfig.meta.title || '',
      strings: strings.search,
    });
    if (noindex || !codes) return texts;

    const landing =
      map &&
      servesLandingPages(appConfig) &&
      appConfig.landingPages.indexedLocales.includes(locale)
        ? landingCanonicalPath({
            map,
            codes,
            intent,
            rawParams,
            locale,
            defaultLocale,
          })
        : null;
    if (landing) {
      return {
        ...texts,
        canonical: (await landingOrigin(appConfig)) + landing,
      };
    }

    const written = taxonomyCanonicalSearch(
      intent,
      envelope,
      appConfig.search.searchEngine,
      { v2, place },
    );
    if (!written) return texts;
    return {
      ...texts,
      canonical:
        (await landingOrigin(appConfig)) +
        withOptionalTrailingSlash(
          serializeSearchUrl(
            written.intent,
            written.envelope,
            locale === defaultLocale ? '' : `/${locale}`,
          ),
        ),
    };
  },
);

/** What a `/search` page tells search engines, and its heading. */
export const getSearchPageSeo = (locale: string, rawParams: RawSearchParams) =>
  loadSearchPageSeo(locale, searchRequestKey(rawParams));
