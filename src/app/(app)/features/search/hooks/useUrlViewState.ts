import { useAtomValue, useSetAtom } from 'jotai';
import { useHydrateAtoms } from 'jotai/react/utils';
import { useSearchParams } from 'next/navigation';
import { useEffect, useRef } from 'react';

import { scrollToResult } from '@/app/(app)/shared/lib/scroll-to-result';
import { pickedCardIdAtom } from '@/app/(app)/shared/store/map-link';
import { resultsViewAtom } from '@/app/(app)/shared/store/results';

import { useSearchResults } from '../context/search-results-context';
import {
  cardFromParams,
  urlWithViewState,
  viewFromParams,
} from '../v2/url-view-state';

function replaceSearch(change: (search: string) => string) {
  const url = new URL(window.location.href);
  const search = change(url.search);
  if (search === url.search) return;
  url.search = search;
  window.history.replaceState(window.history.state, '', url);
}

/**
 * Keeps the map or list view and the picked card in the URL (`view=map`,
 * `card=<id>`), so a reload or a shared link shows the same page. Writes
 * replace the history entry; the API call never sees these keys.
 */
export function useUrlViewState() {
  const params = useSearchParams();
  useHydrateAtoms([[resultsViewAtom, viewFromParams(params)]]);
  const view = useAtomValue(resultsViewAtom);
  const picked = useAtomValue(pickedCardIdAtom);
  const setPicked = useSetAtom(pickedCardIdAtom);
  const { results } = useSearchResults();
  const restored = useRef(false);
  const lastPicked = useRef<string | null>(null);

  useEffect(() => {
    if (restored.current || results.length === 0) return;
    restored.current = true;
    const id = cardFromParams(params);
    if (id && results.some((result) => result._id === id)) {
      scrollToResult(id, setPicked);
    }
  }, [results, params, setPicked]);

  useEffect(() => {
    const pickChanged = picked !== lastPicked.current;
    lastPicked.current = picked;
    replaceSearch((search) =>
      urlWithViewState(search, pickChanged ? { view, card: picked } : { view }),
    );
  }, [view, picked]);
}
