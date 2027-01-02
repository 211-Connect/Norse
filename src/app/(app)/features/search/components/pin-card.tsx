'use client';

import { useQuery } from '@tanstack/react-query';
import { useAtomValue } from 'jotai';
import { useEffect } from 'react';

import { buttonVariants } from '@/app/(app)/shared/components/ui/button';
import { useAppConfig } from '@/app/(app)/shared/hooks/use-app-config';
import { UPRIGHT_TABLET_QUERY } from '@/app/(app)/shared/lib/constants';
import { useBreakpoint } from '@/app/(app)/shared/hooks/use-breakpoint';
import { cn } from '@/app/(app)/shared/lib/utils';

import { Datum } from '../../resource/components/datum';
import { useSearchResults } from '../context/search-results-context';
import { useDistanceOf } from '../hooks/useDistanceOf';
import { useFindResultPage } from '../hooks/useFindResultPage';
import { useSearchPins } from '../hooks/useSearchPins';
import { cardMarksAtom } from '../v2/card-marks';
import { cardShowing, showsPin } from '../v2/find-result-page';
import { cardDescription } from '../utils/card-description';
import { resultRank } from '../utils/result-rank';
import { useLoadedPages } from '../v2/use-loaded-pages';
import { DEFAULT_SEARCH_CARD_LAYOUT } from '../types/card-layout-config';
import { CardLayoutRenderer } from './card-layout-renderer';
import { DetailsLink } from './search-card-components/details-link';

/**
 * What a phone map shows for a tapped pin: the result's number, name and
 * description, and a way to its page. An upright tablet has room for the whole
 * result card. A result the list has not loaded is loaded into it, so both give it one number, without moving the list or map.
 */
export function PinCard({
  cardId,
  onLeave,
  keepsList,
}: {
  cardId: string;
  onLeave: () => void;
  keepsList?: boolean;
}) {
  const { results, currentPage, pinsQuery } = useSearchResults();
  const { loadThrough } = useLoadedPages();
  const { pins } = useSearchPins(pinsQuery);
  const appConfig = useAppConfig();
  const distanceOf = useDistanceOf();
  const isUprightTablet = useBreakpoint(UPRIGHT_TABLET_QUERY);
  const { find, urlFor, limit } = useFindResultPage();
  const pin = pins?.find((p) => p.id === cardId);
  const wantedPin = pin ?? { id: cardId };
  const listedId = cardShowing(results, wantedPin);
  const { data: found, isFetching } = useQuery({
    queryKey: ['pin-card', cardId, urlFor(1).toString()],
    queryFn: () => find(wantedPin),
    enabled: !listedId,
  });

  const mark = useAtomValue(cardMarksAtom).get(listedId ?? '');
  const card = results.find((result) => result._id === listedId);
  const result =
    card?.followers?.find((follower) => showsPin(follower, wantedPin)) ??
    card ??
    found?.result;

  const isAboveList = Boolean(found && found.page < currentPage);
  const staysUnlisted = isAboveList || Boolean(keepsList && !listedId);
  useEffect(() => {
    if (found && !listedId && !staysUnlisted) void loadThrough(found.page);
  }, [found, listedId, staysUnlisted]);
  const rank =
    staysUnlisted && found && limit
      ? resultRank(found.page, limit, found.index)
      : mark?.rank;
  const name = result?.name ?? pin?.name;
  const description = cardDescription(result);
  const target =
    result ??
    (pin?.resourceId
      ? { _id: pin.id, id: pin.resourceId, name: pin.name ?? '' }
      : null);

  if (isUprightTablet && !keepsList && result) {
    return (
      <div
        data-testid="pin-card"
        aria-busy={isFetching}
        className="[&_[data-component-id=resourceName]]:bg-card max-h-[55dvh] w-full overflow-y-auto text-left [&_[data-component-id=resourceName]]:sticky [&_[data-component-id=resourceName]]:top-0 [&_[data-component-id=resourceName]]:z-10 [&_[data-component-id=resourceName]]:py-1"
        onClickCapture={(event) => {
          if ((event.target as Element).closest('a[href]')) onLeave();
        }}
      >
        <CardLayoutRenderer
          result={result}
          layout={appConfig.search.cardLayout ?? DEFAULT_SEARCH_CARD_LAYOUT}
          distance={distanceOf(result)}
          rank={rank}
          highlight={mark?.highlight}
          compact
          inOverlay
        />
      </div>
    );
  }

  return (
    <div
      data-testid="pin-card"
      aria-busy={isFetching}
      className="bg-card text-card-foreground flex w-[min(14rem,55vw)] flex-col gap-1 rounded-md border p-3 text-left shadow-md"
    >
      <p className="line-clamp-2 text-sm font-semibold">
        {rank && <span data-testid="pin-card-rank">#{rank}</span>} {name}
      </p>
      {description && (
        <div
          data-testid="pin-card-description"
          className="text-xs [&_.parsed-html-content]:line-clamp-3"
        >
          <Datum description={description} className="py-0" />
        </div>
      )}
      {target && (
        <DetailsLink
          result={target}
          onNavigate={onLeave}
          className={cn(
            buttonVariants({ variant: 'outline' }),
            'text-primary mt-1 min-h-11 w-full',
          )}
        />
      )}
    </div>
  );
}
