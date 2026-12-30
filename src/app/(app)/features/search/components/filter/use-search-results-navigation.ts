'use client';

import { useStore } from 'jotai';
import { useRouter } from 'next/navigation';
import { useTopLoader } from 'nextjs-toploader';
import { useCallback, useEffect, useState } from 'react';

import {
  rawSearchParams,
  rewriteSearchUrl,
  type SearchIntent,
} from '@/app/(app)/features/search/intent';
import {
  useFixedSearch,
  withFixedSearch,
} from '@/app/(app)/features/search/context/fixed-search-context';
import { useMarkRefinement } from '@/app/(app)/features/search/hooks/useNavFrom';
import { openNeedTabsAtom, withOpenNeedTab } from '../../v2/need-tab-state';
import { useMarkNextV2Call } from '../../v2/use-v2-search';
import { refinementTypeOf } from '@/app/(app)/features/search/utils/refinementType';
import { useClientSearchParams } from '@/app/(app)/shared/hooks/use-client-search-params';
import { useLocalePrefix } from '@/app/(app)/shared/hooks/use-locale-prefix';
import type { RefinementType } from '@/app/(app)/shared/lib/nav-from/nav-from';

import {
  PENDING_FOCUS_TARGET_STORAGE_KEY,
  SEARCH_RESULTS_HEADING_ID,
} from './constants';

function queueResultsFocus() {
  if (typeof window === 'undefined') return;

  window.sessionStorage.setItem(
    PENDING_FOCUS_TARGET_STORAGE_KEY,
    SEARCH_RESULTS_HEADING_ID,
  );
}

export function useSearchResultsNavigation() {
  const router = useRouter();
  const { stringifiedSearchParams, searchParamsObject } =
    useClientSearchParams();
  const { start } = useTopLoader();
  const localePrefix = useLocalePrefix();
  const fixed = useFixedSearch();
  const markRefinement = useMarkRefinement();
  const store = useStore();
  const markNextV2Call = useMarkNextV2Call();
  const [isPending, setIsPending] = useState(false);

  useEffect(() => {
    setIsPending(false);
  }, [stringifiedSearchParams]);

  /**
   * Navigates to the current search with a change: the URL is lifted, changed and serialized, so a
   * repeated key reaches the next page as its first value instead of `key[n]` (ISS-2409). A changed
   * search starts on the first page. The URL keeps the page's locale prefix, so the next page is in the
   * same language without depending on the locale cookie. On a landing page (a fixed search) the change
   * applies to the page's search and the visitor stays on the page while it is still that search.
   * The change is marked as a refinement of the search on screen (`nav-from`, docs/nav-from.md).
   */
  const updateSearch = useCallback(
    (change: (intent: SearchIntent) => SearchIntent) => {
      queueResultsFocus();

      let refinementType: RefinementType = 'refine';
      const current = withFixedSearch(fixed, stringifiedSearchParams);
      const url = rewriteSearchUrl(
        rawSearchParams(
          fixed
            ? current
            : withOpenNeedTab(current, store.get(openNeedTabsAtom)),
        ),
        (intent) => {
          const next = change(intent);
          refinementType = refinementTypeOf(intent, next);
          return next;
        },
        { newSearch: true, basePath: localePrefix },
      );
      const href = fixed ? fixed.toHref(url) : url;

      markRefinement(refinementType, href);
      markNextV2Call(
        new URLSearchParams(url.split('?')[1] ?? ''),
        refinementType,
      );
      setIsPending(true);
      start();
      router.push(href);
    },
    [
      router,
      stringifiedSearchParams,
      start,
      localePrefix,
      fixed,
      markRefinement,
      store,
      markNextV2Call,
    ],
  );

  return {
    isPending,
    searchParamsObject,
    updateSearch,
  };
}
