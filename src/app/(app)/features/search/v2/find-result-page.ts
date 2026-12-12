import type { ResultType } from '@/app/(app)/shared/store/results';

import type { V2Response } from './v2-contract';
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

export async function findResultPage({
  pinId,
  groupKey,
  pages,
  skip,
  load,
  locale,
}: {
  pinId: string;
  groupKey?: string;
  pages: readonly number[];
  skip: number;
  load: (page: number) => Promise<V2Response | undefined>;
  locale: string;
}): Promise<{ page: number; cardId: string } | null> {
  const candidates = pages.filter((page) => page !== skip);
  for (let at = 0; at < candidates.length; at += PAGES_PER_BATCH) {
    const batch = candidates.slice(at, at + PAGES_PER_BATCH);
    const loaded = await Promise.all(batch.map((page) => load(page)));
    for (const [index, data] of loaded.entries()) {
      const cardId = cardShowing(
        v2Results(data, [], locale)?.results ?? [],
        pinId,
        groupKey,
      );
      if (cardId) return { page: batch[index], cardId };
    }
  }
  return null;
}

export const serviceUrlOf = (
  locale: string,
  resourceId: string | null | undefined,
) => (resourceId ? `/${locale}/search/${encodeURIComponent(resourceId)}` : null);
