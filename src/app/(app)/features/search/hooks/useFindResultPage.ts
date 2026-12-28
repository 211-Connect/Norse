import { useQueryClient } from '@tanstack/react-query';
import { useCallback } from 'react';
import { useTranslation } from 'react-i18next';

import { useAppConfig } from '@/app/(app)/shared/hooks/use-app-config';

import { useSearchResults } from '../context/search-results-context';
import { findResultPage } from '../v2/find-result-page';
import { tabPageOf } from '../v2/loaded-pages';
import { useLoadedPages } from '../v2/use-loaded-pages';
import {
  useV2Locale,
  useV2Url,
  v2CallString,
  v2PageLoadOptions,
} from '../v2/use-v2-search';
import { v2PageCap } from '../v2/v2-server-plan';

const range = (from: number, to: number) =>
  Array.from({ length: Math.max(0, to - from + 1) }, (_, i) => from + i);

/**
 * Finds the page, among those the list has not loaded, that shows a result:
 * pages past the list first, then the ones above it.
 */
export function useFindResultPage() {
  const { totalResults, currentPage } = useSearchResults();
  const { params } = useV2Url();
  const { tenantId, search } = useAppConfig();
  const { i18n } = useTranslation();
  const locale = useV2Locale();
  const queryClient = useQueryClient();
  const { pages: loadedPages, tab } = useLoadedPages();
  const limit = search.resultsLimit;
  const cap = limit ? v2PageCap(limit) : undefined;

  const urlFor = useCallback(
    (page: number) => {
      const next = new URLSearchParams(params.toString());
      if (page > 1) next.set('page', String(page));
      else next.delete('page');
      return next;
    },
    [params],
  );

  const find = useCallback(
    async (pinId: string, groupKey?: string) => {
      if (!limit) return null;
      const last = Math.min(Math.ceil(totalResults / limit), cap ?? Infinity);
      return findResultPage({
        pinId,
        groupKey,
        pages: [
          ...range(currentPage + loadedPages.length + 1, last),
          ...range(1, currentPage - 1),
        ],
        locale: i18n.language,
        load: (page) =>
          queryClient
            .fetchQuery(
              v2PageLoadOptions({
                tenantId,
                locale,
                callString: v2CallString(urlFor(page), cap, {
                  tab,
                  withTabs: false,
                }),
                limit,
                counted: false,
              }),
            )
            .then((data) => tabPageOf(data, tab) ?? undefined)
            .catch(() => undefined),
      });
    },
    [
      limit,
      tab,
      totalResults,
      cap,
      currentPage,
      loadedPages.length,
      i18n.language,
      queryClient,
      tenantId,
      locale,
      urlFor,
    ],
  );

  return { find, urlFor, limit };
}
