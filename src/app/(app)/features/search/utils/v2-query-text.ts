export const v2QueryText = (params: Pick<URLSearchParams, 'get'>): string =>
  (params.get('query_label') ?? params.get('query') ?? '').trim();
