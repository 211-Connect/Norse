export type NextPageInput = {
  currentPage: number;
  extraPages: number;
  limit: number;
  total: number;
  cap?: number;
};

const RESULT_WINDOW = 10000;

export const lastWindowPage = (limit: number) =>
  Math.floor(RESULT_WINDOW / limit);

export function nextPageOf({
  currentPage,
  extraPages,
  limit,
  total,
  cap,
}: NextPageInput): number | null {
  if (!Number.isInteger(limit) || limit <= 0 || total <= 0) return null;
  const lastLoaded = Math.max(currentPage, 1) + extraPages;
  if (lastLoaded * limit >= total) return null;
  if (cap !== undefined && lastLoaded >= cap) return null;
  if (lastLoaded >= lastWindowPage(limit)) return null;
  return lastLoaded + 1;
}

export function appendNew<T extends { _id: string }>(
  loaded: readonly T[],
  incoming: readonly T[],
): T[] {
  const seen = new Set(loaded.map((item) => item._id));
  return incoming.filter((item) => !seen.has(item._id));
}

export type LoadStatus = { key: string; loading: boolean; failed: boolean };

export const statusFor = (status: LoadStatus, key: string) =>
  status.key === key
    ? { loading: status.loading, failed: status.failed }
    : { loading: false, failed: false };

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

export function loadSlot() {
  const busy = new Set<string>();
  return {
    start(key: string) {
      if (busy.has(key)) return false;
      busy.add(key);
      return true;
    },
    end(key: string) {
      busy.delete(key);
    },
    busyFor: (key: string) => busy.has(key),
  };
}

export function listWithLoaded<T>(
  firstPage: readonly T[],
  tabFirstPage: readonly T[] | null,
  loaded: readonly T[],
): T[] {
  return [...(tabFirstPage ?? firstPage), ...loaded];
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
  fetchPage: (page: number) => Promise<Page>;
}): Promise<{ pages: Page[]; failed: boolean }> {
  const pages = [...loaded];
  for (;;) {
    const page = nextPage(pages.length);
    if (page === null || page > target) return { pages, failed: false };
    const answer = await fetchPage(page).catch(() => null);
    if (!answer) return { pages, failed: true };
    const earlier = [...first, ...pages.flatMap((entry) => entry.results)];
    pages.push({ ...answer, results: appendNew(earlier, answer.results) });
  }
}

export type LoadStatus = { key: string; loading: boolean; failed: boolean };

export const statusFor = (status: LoadStatus, key: string) =>
  status.key === key
    ? { loading: status.loading, failed: status.failed }
    : { loading: false, failed: false };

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
