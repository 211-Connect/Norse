import type { ResultType } from '@/app/(app)/shared/store/results';

import { crisisPinsOf, type V2Response } from './v2-contract';
import { v2Results } from './v2-results';

export const PAGES_PER_BATCH = 3;

/** The id of the card that shows `pinId`, as a leader, a folded follower or, by group key, the leader of a follower the page cut. */
export const cardShowing = (
  results: readonly ResultType[],
  pinId: string,
  groupKey?: string,
): string | null =>
  results.find(
    (result) =>
      result._id === pinId ||
      result.followers?.some((follower) => follower._id === pinId),
  )?._id ??
  (groupKey
    ? results.find((result) => result.groupKey === groupKey)?._id
    : undefined) ??
  null;

export type FoundResult = {
  page: number;
  cardId: string;
  /** The card's place on its page. */
  index: number;
  result: ResultType;
  isCrisis: boolean;
};

export async function findResultPage({
  pinId,
  groupKey,
  pages,
  load,
  locale,
}: {
  pinId: string;
  groupKey?: string;
  pages: readonly number[];
  load: (page: number) => Promise<V2Response | undefined>;
  locale: string;
}): Promise<FoundResult | null> {
  for (let at = 0; at < pages.length; at += PAGES_PER_BATCH) {
    const batch = pages.slice(at, at + PAGES_PER_BATCH);
    const loaded = await Promise.all(batch.map((page) => load(page)));
    for (const [index, data] of loaded.entries()) {
      const results = v2Results(data, [], locale)?.results ?? [];
      const cardId = cardShowing(results, pinId, groupKey);
      if (!cardId) continue;
      const at = results.findIndex((result) => result._id === cardId);
      const page = batch[index];
      const isCrisis =
        page === 1 &&
        crisisPinsOf(data?.search.hits.hits ?? []).includes(cardId);
      return { page, cardId, index: at, result: results[at], isCrisis };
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
