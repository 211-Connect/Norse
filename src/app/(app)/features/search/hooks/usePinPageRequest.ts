import { useQueryClient } from '@tanstack/react-query';
import { useAtom, useSetAtom } from 'jotai';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';

import { useAppConfig } from '@/app/(app)/shared/hooks/use-app-config';
import { scrollToResult } from '@/app/(app)/shared/lib/scroll-to-result';
import {
  pickedCardIdAtom,
  pinArrivalAtom,
  pinPageRequestAtom,
} from '@/app/(app)/shared/store/map-link';

import { useSearchResults } from '../context/search-results-context';
import { useSearchPins } from './useSearchPins';
import { useIsV2 } from '../components/v2-results-bridge';
import {
  cardShowing,
  findResultPage,
  serviceUrlOf,
} from '../v2/find-result-page';
import {
  useV2Locale,
  useV2Url,
  v2CallString,
  v2PageLoadOptions,
} from '../v2/use-v2-search';
import { tabPageOf } from '../v2/loaded-pages';
import { useLoadedPages } from '../v2/use-loaded-pages';
import { v2PageCap } from '../v2/v2-server-plan';

const range = (from: number, to: number) =>
  Array.from({ length: Math.max(0, to - from + 1) }, (_, i) => from + i);

/**
 * A click on a map pin whose result is not loaded: loads the list through its
 * page (or opens that page when it is above the list), then scrolls to the card.
 */
export function usePinPageRequest() {
  const [requestedId, setRequestedId] = useAtom(pinPageRequestAtom);
  const setPicked = useSetAtom(pickedCardIdAtom);
  const { results, totalResults, currentPage, pinsQuery } = useSearchResults();
  const { pins } = useSearchPins(pinsQuery);
  const { params } = useV2Url();
  const { tenantId, search } = useAppConfig();
  const { i18n } = useTranslation();
  const locale = useV2Locale();
  const queryClient = useQueryClient();
  const router = useRouter();
  const pathname = usePathname();
  const { pages: loadedPages, loadThrough, tab } = useLoadedPages();
  const [arrivingCardId, setArrivingCardId] = useAtom(pinArrivalAtom);
  const isV2 = useIsV2();

  useEffect(() => {
    if (!requestedId) return;
    setRequestedId(null);
    const limit = search.resultsLimit;
    if (!limit) return;

    const cap = v2PageCap(search, limit);
    const last = Math.min(Math.ceil(totalResults / limit), cap ?? Infinity);
    const urlFor = (page: number) => {
      const next = new URLSearchParams(params.toString());
      if (page > 1) next.set('page', String(page));
      else next.delete('page');
      return next;
    };

    const pin = pins?.find((p) => p.id === requestedId);
    const groupKey = pin?.groupKey;
    const openService = () => {
      const url = serviceUrlOf(i18n.language, pin?.resourceId);
      if (url) router.push(url);
    };
    const onThisPage = cardShowing(results, requestedId, groupKey);
    if (onThisPage) {
      setPicked(onThisPage);
      scrollToResult(onThisPage, setPicked);
      return;
    }
    if (!isV2) {
      openService();
      return;
    }

    void findResultPage({
      pinId: requestedId,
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
            }),
          )
          .then((data) => tabPageOf(data, tab) ?? undefined)
          .catch(() => undefined),
    }).then((found) => {
      if (!found) {
        openService();
        return;
      }
      setArrivingCardId(found.cardId);
      if (found.page < currentPage) {
        router.push(`${pathname}?${urlFor(found.page).toString()}`, {
          scroll: false,
        });
        return;
      }
      void loadThrough(found.page).then((isLoaded) => {
        if (isLoaded) return;
        setArrivingCardId(null);
        router.push(`${pathname}/${pin?.resourceId ?? requestedId}`);
      });
    });
  }, [requestedId]);

  useEffect(() => {
    if (!arrivingCardId) return;
    if (!results.some((result) => result._id === arrivingCardId)) return;
    setArrivingCardId(null);
    setPicked(arrivingCardId);
    scrollToResult(arrivingCardId, setPicked);
  }, [arrivingCardId, results, setArrivingCardId, setPicked]);
}
