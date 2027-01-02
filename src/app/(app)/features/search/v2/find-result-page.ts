import type { ResultType } from '@/app/(app)/shared/store/results';

import type { SearchPin } from '../utils/map-pins';
import type { V2Response } from './v2-contract';
import { v2Results } from './v2-results';

export const PAGES_PER_BATCH = 3;

export type WantedPin = Pick<SearchPin, 'id' | 'groupKey'> &
  Partial<Pick<SearchPin, 'resourceId'>>;

export const showsPin = (result: ResultType, pin: WantedPin): boolean =>
  result._id === pin.id ||
  Boolean(pin.resourceId && result.id === pin.resourceId);

/** The id of the card that shows `pin`, as the shown location, another location or, by group key, the shown location of another location the page cut. */
export const cardShowing = (
  results: readonly ResultType[],
  pin: WantedPin,
): string | null =>
  results.find(
    (result) =>
      showsPin(result, pin) ||
      result.followers?.some((follower) => showsPin(follower, pin)),
  )?._id ??
  (pin.groupKey
    ? results.find((result) => result.groupKey === pin.groupKey)?._id
    : undefined) ??
  null;

export type FoundResult = {
  page: number;
  cardId: string;
  /** The card's place on its page. */
  index: number;
  result: ResultType;
};

export async function findResultPage({
  pin,
  pages,
  load,
  locale,
}: {
  pin: WantedPin;
  pages: readonly number[];
  load: (page: number) => Promise<V2Response | undefined>;
  locale: string;
}): Promise<FoundResult | null> {
  for (let at = 0; at < pages.length; at += PAGES_PER_BATCH) {
    const batch = pages.slice(at, at + PAGES_PER_BATCH);
    const loaded = await Promise.all(batch.map((page) => load(page)));
    for (const [index, data] of loaded.entries()) {
      const results = v2Results(data, [], locale)?.results ?? [];
      const cardId = cardShowing(results, pin);
      if (!cardId) continue;
      const at = results.findIndex((result) => result._id === cardId);
      return { page: batch[index], cardId, index: at, result: results[at] };
    }
  }
  return null;
}

const range = (from: number, to: number) =>
  Array.from({ length: Math.max(0, to - from + 1) }, (_, i) => from + i);

/** Pages the list has not loaded that can show a pin: later ones first, then the ones above. */
export const unloadedPages = ({
  currentPage,
  loaded,
  last,
  laterPages,
}: {
  currentPage: number;
  loaded: number;
  last: number;
  laterPages: boolean;
}) => [
  ...(laterPages ? range(currentPage + loaded + 1, last) : []),
  ...range(1, currentPage - 1),
];

export const serviceUrlOf = (
  locale: string,
  resourceId: string | null | undefined,
) =>
  resourceId ? `/${locale}/search/${encodeURIComponent(resourceId)}` : null;
