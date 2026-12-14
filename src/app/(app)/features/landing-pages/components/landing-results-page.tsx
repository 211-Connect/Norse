import { areaDistance } from '@/types/areaSearch';
import { type TmpCookiesObj } from 'cookies-next';
import { type ReactNode } from 'react';

import { ResultsEvents } from '@/app/(app)/features/search/components/results-events';
import { SearchPageShell } from '@/app/(app)/features/search/components/search-page-shell';
import { SearchResultsProvider } from '@/app/(app)/features/search/context/search-results-context';
import { type WidenArea } from '@/app/(app)/features/search/utils/widenArea';
import { PageWrapper } from '@/app/(app)/shared/components/page-wrapper';

import { breadcrumbJsonLd } from '../lib/seo';
import {
  type LandingCrumb,
  type getLandingResults,
} from '../server/landing-page-data';
import { LandingAnalytics } from './landing-analytics';
import { LandingSearchProvider } from './landing-search-provider';

/**
 * The page of a landing page or topic hub: the search results page with the
 * search fixed to `results.base`, its breadcrumbs as JSON-LD, and the given
 * header and footer around the results.
 */
export function LandingResultsPage({
  cookies,
  translationData,
  nonce,
  origin,
  path,
  crumbs,
  results,
  widenArea,
  landingPageId,
  header,
  footer,
}: {
  cookies: TmpCookiesObj;
  translationData: {
    i18nNamespaces: string[];
    locale: string;
    resources: Record<string, unknown> | undefined;
  };
  nonce: string;
  origin: string;
  /** The page's path with its locale prefix. */
  path: string;
  crumbs: LandingCrumb[];
  results: Awaited<ReturnType<typeof getLandingResults>>;
  /** "Search all of {parent}" under the results; none for a hub or a state page. */
  widenArea?: WidenArea | null;
  /** A landing page's id, for analytics; none for a hub. */
  landingPageId?: string;
  header: ReactNode;
  footer: ReactNode;
}) {
  const { searchQuery } = results;
  return (
    <PageWrapper
      cookies={cookies}
      translationData={translationData}
      search={{
        // None for a hub: the topic across the tenant.
        region: searchQuery.region,
        // Miles past the area, when the visitor widened it (`?distance=`).
        distance: searchQuery.distance,
        location: searchQuery.location,
        query: searchQuery.query,
        queryLabel: searchQuery.queryLabel,
        queryType: searchQuery.queryType,
        fixedLocation: true,
      }}
      nonce={nonce}
    >
      <script
        type="application/ld+json"
        nonce={nonce}
        dangerouslySetInnerHTML={{
          __html: breadcrumbJsonLd(crumbs, origin, path),
        }}
      />
      {landingPageId && <LandingAnalytics pageId={landingPageId} />}
      <ResultsEvents
        results={results.results}
        totalResults={results.totalResults}
        landingPageId={landingPageId}
      />
      <LandingSearchProvider params={results.base} path={path}>
        <SearchResultsProvider
          value={{
            results: results.results,
            totalResults: results.listTotal,
            isTotalCapped: results.listTotal < results.totalResults,
            pinsQuery: results.pinsQuery,
            currentPage: results.currentPage,
            filters: results.filters,
            sort: searchQuery.sort ?? 'relevance',
            coordinates: searchQuery.coordinates ?? null,
            region: searchQuery.region ?? null,
            regionMiles: searchQuery.region
              ? (areaDistance(searchQuery.distance) ?? 0)
              : 0,
            widenArea,
          }}
        >
          <SearchPageShell
            searchIntent={results.intent}
            cardLayout={results.cardLayout}
            resultsHeader={header}
            resultsFooter={footer}
          />
        </SearchResultsProvider>
      </LandingSearchProvider>
    </PageWrapper>
  );
}
