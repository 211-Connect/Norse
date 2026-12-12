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

export function loadSlot() {
  let owner: string | null = null;
  return {
    start(key: string) {
      if (owner === key) return false;
      owner = key;
      return true;
    },
    end(key: string) {
      if (owner === key) owner = null;
    },
    busyFor: (key: string) => owner === key,
  };
}

export function listWithLoaded<T>(
  firstPage: readonly T[],
  tabFirstPage: readonly T[] | null,
  loaded: readonly T[],
): T[] {
  return [...(tabFirstPage ?? firstPage), ...loaded];
}
