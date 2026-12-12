export type NextPageInput = {
  currentPage: number;
  extraPages: number;
  limit: number;
  total: number;
  cap?: number;
};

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
  return lastLoaded + 1;
}

export function appendNew<T extends { _id: string }>(
  loaded: readonly T[],
  incoming: readonly T[],
): T[] {
  const seen = new Set(loaded.map((item) => item._id));
  return incoming.filter((item) => !seen.has(item._id));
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
