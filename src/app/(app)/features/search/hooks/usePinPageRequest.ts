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
  v2PrefetchOptions,
} from '../v2/use-v2-search';
import { v2PageCap } from '../v2/v2-server-plan';

const range = (last: number) => Array.from({ length: last }, (_, i) => i + 1);

/**
 * A click on a map pin whose result is on another page: finds that page,
 * opens it, then scrolls to the card and outlines it.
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
      pages: range(last),
      skip: currentPage,
      locale: i18n.language,
      load: (page) =>
        queryClient
          .fetchQuery(
            v2PrefetchOptions({
              tenantId,
              locale,
              callString: v2CallString(urlFor(page), cap),
              limit,
            }),
          )
          .catch(() => undefined),
    }).then((found) => {
      if (!found) {
        openService();
        return;
      }
      setArrivingCardId(found.cardId);
      router.push(`${pathname}?${urlFor(found.page).toString()}`, {
        scroll: false,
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
