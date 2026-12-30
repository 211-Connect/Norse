import { useAtom, useSetAtom } from 'jotai';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';

import { scrollToResult } from '@/app/(app)/shared/lib/scroll-to-result';
import {
  pickedCardIdAtom,
  pinArrivalAtom,
  pinPageRequestAtom,
} from '@/app/(app)/shared/store/map-link';

import { LOAD_MORE_ID } from '../components/load-more-results';
import { useSearchResults } from '../context/search-results-context';
import { useFindResultPage } from './useFindResultPage';
import { useSearchPins } from './useSearchPins';
import { useIsV2 } from '../components/v2-results-bridge';
import { cardShowing, serviceUrlOf } from '../v2/find-result-page';
import { useLoadedPages } from '../v2/use-loaded-pages';

/**
 * A click on a map pin whose result is not loaded: loads the list through its
 * page (or opens that page when it is above the list), then scrolls to the card.
 * With v2 a click never leaves the results for a service page.
 */
export function usePinPageRequest() {
  const [requestedId, setRequestedId] = useAtom(pinPageRequestAtom);
  const setPicked = useSetAtom(pickedCardIdAtom);
  const { results, currentPage, pinsQuery } = useSearchResults();
  const { pins } = useSearchPins(pinsQuery);
  const { find, urlFor, limit } = useFindResultPage();
  const { i18n } = useTranslation();
  const router = useRouter();
  const pathname = usePathname();
  const { loadThroughForPin, partial } = useLoadedPages();
  const [arrivingCardId, setArrivingCardId] = useAtom(pinArrivalAtom);
  const isV2 = useIsV2();

  useEffect(() => {
    if (!requestedId) return;
    setRequestedId(null);
    if (!limit) return;

    const pin = pins?.find((p) => p.id === requestedId);
    const groupKey = pin?.groupKey;
    const onThisPage = cardShowing(results, requestedId, groupKey);
    if (onThisPage) {
      setPicked(onThisPage);
      scrollToResult(onThisPage, setPicked);
      return;
    }
    if (!isV2) {
      const url = serviceUrlOf(i18n.language, pin?.resourceId);
      if (url) router.push(url);
      return;
    }

    void find(requestedId, groupKey, !partial).then((found) => {
      if (!found) {
        if (partial) scrollToResult(LOAD_MORE_ID, () => undefined);
        return;
      }
      setArrivingCardId(found.cardId);
      if (found.page < currentPage) {
        router.push(`${pathname}?${urlFor(found.page).toString()}`, {
          scroll: false,
        });
        return;
      }
      void loadThroughForPin(found.page).then((isLoaded) => {
        if (!isLoaded) setArrivingCardId(null);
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
