import { historyFromOverlay } from '@/app/(app)/shared/lib/overlay-history';
import { useAppConfig } from '@/app/(app)/shared/hooks/use-app-config';
import { useSearchSurface } from '@/app/(app)/shared/hooks/use-search-surface';
import {
  ResourceEntry,
  trackSearchEvent,
} from '@/app/(app)/shared/lib/analytics';
import { persistSearchDistancePreference } from '@/app/(app)/shared/lib/search-distance-preference';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useCallback } from 'react';
import { withPrintableDirectoryContext } from '@/app/(app)/shared/utils/printableDirectorySearchContext';
import {
  isResultsPath,
  resultsUrlFor,
  suggestionPickChanges,
  toLandingUrl,
  withNewPlace,
} from '../v2/landing';
import { isSearchOf } from '../utils/v2-query-text';
import { nextV2Params, withKeptAnswers } from '../v2/v2-contract';
import { useTrackV2Search } from '../v2/use-track-v2-search';
import { buildSearchUrl } from '../utils/buildSearchUrl';
import {
  searchAtom,
  searchDistanceAtom,
  searchEntryAtom,
} from '@/app/(app)/shared/store/search';
import { useAtomValue, useSetAtom } from 'jotai';
import { AiClassificationScenario } from '@/app/(app)/shared/services/ai-classification-search-service';
import type { SearchLocationPayload } from '@/app/(app)/shared/lib/search-location-meta';

type Args = {
  setDialogOpen?: (open: boolean) => void;
  startTransition: (callback: () => void) => void;
};

export const useNavigateAiSearch = ({
  setDialogOpen,
  startTransition,
}: Args) => {
  const appConfig = useAppConfig();
  const router = useRouter();
  const searchParams = useSearchParams();
  const pathname = usePathname();
  const search = useAtomValue(searchAtom);
  const distance = useAtomValue(searchDistanceAtom);
  const setSearchEntry = useSetAtom(searchEntryAtom);
  const trackV2 = useTrackV2Search();
  const surface = useSearchSurface();

  return useCallback(
    ({
      scenario,
      taxonomies,
      extraParams,
      landing,
      allowEmpty,
      placeOnly,
      pick,
      locationPayload,
    }: {
      scenario?: AiClassificationScenario;
      taxonomies?: string[];
      extraParams?: Record<string, string>;
      landing?: boolean;
      allowEmpty?: boolean;
      placeOnly?: boolean;
      pick?: ReturnType<typeof suggestionPickChanges>;
      locationPayload: Promise<SearchLocationPayload>;
    }) => {
      const query = (search.query || search.searchTerm || '').trim();
      const pageParams = searchParams ?? new URLSearchParams();
      const samePageSearch =
        placeOnly && isResultsPath(pathname) && isSearchOf(pageParams, query);
      if (!query && !allowEmpty && !samePageSearch) {
        return false;
      }

      const built = withPrintableDirectoryContext(
        withKeptAnswers(
          buildSearchUrl({
            aiScenario: scenario,
            query,
            queryLabel: search.queryLabel,
            taxonomies,
            location: search.searchLocation,
            coordinates: search.searchCoordinates,
            region: search.searchRegion,
            distance: search.searchRegion
              ? search.searchRegionDistance
              : search.searchDistance,
            searchEngine: appConfig.search.searchEngine,
            skipLegacyLinkCheck: true,
          }),
          searchParams,
        ),
        searchParams,
      );
      const extra = new URLSearchParams(extraParams ?? {}).toString();
      const withExtra = extra
        ? `${built}${built.includes('?') ? '&' : '?'}${extra}`
        : built;
      let url = withExtra;
      if (pick) {
        url = resultsUrlFor(
          withNewPlace(nextV2Params(pageParams, pick), built),
          appConfig.search.searchEngine,
        );
      } else if (samePageSearch) {
        url = `${pathname}?${withNewPlace(pageParams, built)}`;
      } else if (landing && !isResultsPath(pathname)) {
        url = toLandingUrl(withExtra);
      }

      if (!search.searchRegion) persistSearchDistancePreference(distance);
      startTransition(() => {
        setDialogOpen?.(false);
        setSearchEntry(ResourceEntry.SearchCard);
        if (!query) {
          router.push(url);
          return;
        }
        if (appConfig.featureFlags.enableV2Api) {
          void trackV2({
            query,
            queryLabel: String(search.queryLabel ?? ''),
            eventType: 'hybrid',
            searchedAs: pick?.query,
            locationPayload,
          });
        } else {
          void locationPayload.then(
            (resolvedLocationPayload) => {
              trackSearchEvent(
                'hybrid',
                {
                  query,
                  queryLabel: String(search.queryLabel ?? ''),
                  tenantId: appConfig.tenantId ?? '',
                  ...surface,
                  ...resolvedLocationPayload,
                },
                appConfig.sessionId,
              );
            },
            (error) => {
              console.error(
                'Failed to resolve search location for analytics',
                error,
              );
            },
          );
        }
        router[historyFromOverlay()](url);
      });

      return true;
    },
    [
      distance,
      router,
      search.query,
      search.queryLabel,
      search.searchTerm,
      search.searchLocation,
      search.searchCoordinates,
      search.searchRegion,
      search.searchDistance,
      search.searchRegionDistance,
      searchParams,
      pathname,
      appConfig.search.searchEngine,
      appConfig.sessionId,
      appConfig.tenantId,
      appConfig.featureFlags.enableV2Api,
      trackV2,
      setDialogOpen,
      setSearchEntry,
      startTransition,
      surface,
    ],
  );
};
