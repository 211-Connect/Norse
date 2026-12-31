type Params = Pick<URLSearchParams, 'get'>;

export const appQueryLabel = (params: Params): string | null => {
  const ownLink =
    params.get('query_type') === 'taxonomy' || !params.get('query')?.trim();
  return ownLink ? params.get('query_label') : null;
};

export const v2QueryText = (params: Params): string =>
  (appQueryLabel(params) ?? params.get('query') ?? '').trim();

export const isSearchOf = (params: Params, query: string): boolean =>
  [params.get('query')?.trim(), v2QueryText(params)].includes(query);

export function withAppLabel<
  T extends { query?: unknown; queryType?: string; queryLabel?: string },
>(search: T, v2: boolean): T {
  if (!v2) return search;
  const ownLink =
    search.queryType === 'taxonomy' || !String(search.query ?? '').trim();
  return ownLink ? search : { ...search, queryLabel: undefined };
}
