import type { V2Response } from './v2-contract';

export type NextPageInput = {
  currentPage: number;
  extraPages: number;
  limit: number;
  total: number;
};

export function nextPageOf({
  currentPage,
  extraPages,
  limit,
  total,
}: NextPageInput): number | null {
  if (!Number.isInteger(limit) || limit <= 0 || total <= 0) return null;
  const lastLoaded = Math.max(currentPage, 1) + extraPages;
  if (lastLoaded * limit >= total) return null;
  return lastLoaded + 1;
}

export function appendNew<T extends { _id: string }>(
  loaded: readonly T[],
  incoming: readonly T[],
): T[] {
  const seen = new Set(loaded.map((item) => item._id));
  return incoming.filter((item) => !seen.has(item._id));
}

export function listWithLoaded<T>(
  firstPage: readonly T[],
  tabFirstPage: readonly T[] | null,
  loaded: readonly T[],
): T[] {
  return [...(tabFirstPage ?? firstPage), ...loaded];
}

/**
 * Search and rank of every listed result: `searches` in list order, each with its result ids in its own
 * order. A result shown by an earlier search keeps that one. A page without a searchId (loaded for a map
 * pin, not recorded) belongs to the search above it, and its ranks go on from there.
 */
export function resultNavMap(
  searches: readonly { searchId?: string; ids: readonly string[] }[],
): Map<string, { searchId: string; rank: number }> {
  const map = new Map<string, { searchId: string; rank: number }>();
  let current: string | undefined;
  let above = 0;
  for (const { searchId, ids } of searches) {
    if (searchId) {
      current = searchId;
      above = 0;
    }
    const search = current;
    if (!search) continue;
    ids.forEach((id, index) => {
      if (!map.has(id)) {
        map.set(id, { searchId: search, rank: above + index + 1 });
      }
    });
    above += ids.length;
  }
  return map;
}

/** The search the next page follows: the last recorded one in the list. */
export function lastSearchId(
  first: string | undefined,
  pages: readonly { searchId?: string }[],
): string | undefined {
  return pages.reduce((last, page) => page.searchId ?? last, first);
}

export function tabPageOf(
  data: V2Response,
  tab: string | undefined,
): V2Response | null {
  if (!tab) return data;
  const hits = data.need_tabs?.find((entry) => entry.key === tab)?.hits;
  return hits ? { ...data, search: { hits: { hits } } } : null;
}

export async function loadPagesThrough<
  Page extends { results: readonly { _id: string }[] },
>({
  loaded,
  first,
  target,
  nextPage,
  fetchPage,
}: {
  loaded: readonly Page[];
  first: readonly { _id: string }[];
  target: number;
  nextPage: (extraPages: number) => number | null;
  /** `earlier`: the pages already in the list, in order (the last is the one this page follows). */
  fetchPage: (page: number, earlier: readonly Page[]) => Promise<Page>;
}): Promise<{ pages: Page[]; failed: boolean }> {
  const pages = [...loaded];
  for (;;) {
    const page = nextPage(pages.length);
    if (page === null || page > target) return { pages, failed: false };
    const answer = await fetchPage(page, pages).catch(() => null);
    if (!answer) return { pages, failed: true };
    const earlier = [...first, ...pages.flatMap((entry) => entry.results)];
    pages.push({ ...answer, results: appendNew(earlier, answer.results) });
  }
}

export type LoadStatus = { loading: boolean; failed: boolean };
export type LoadStatuses = Readonly<Record<string, LoadStatus>>;

const IDLE: LoadStatus = { loading: false, failed: false };

export const statusFor = (statuses: LoadStatuses, key: string) =>
  statuses[key] ?? IDLE;

export const withStatus = (
  statuses: LoadStatuses,
  key: string,
  change: Partial<LoadStatus>,
): LoadStatuses => ({
  ...statuses,
  [key]: { ...statusFor(statuses, key), ...change },
});

export const loadStateOf = ({
  partial,
  reloading,
  next,
  status,
}: {
  partial: boolean;
  reloading: boolean;
  next: number | null;
  status: LoadStatus;
}): LoadStatus & { hasMore: boolean } =>
  partial
    ? { hasMore: true, loading: reloading, failed: !reloading }
    : { hasMore: next !== null, ...status };

const NO_REMEMBERED: never[] = [];

export const V2_PAGE_FRESH_MS = 60_000;

export function freshPages<T>(
  entry: { pages: T[]; at: number } | undefined,
  now: number,
): T[] {
  return entry && now - entry.at < V2_PAGE_FRESH_MS
    ? entry.pages
    : NO_REMEMBERED;
}
