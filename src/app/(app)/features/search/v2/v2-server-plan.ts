/**
 * The server render of the results page on a v2 tenant: which search it runs, and the call it makes.
 * Pure functions (no React, no server-only imports), so the unit tests can import them. The call
 * string must equal what the browser hook computes from the same URL (`useV2Search`), or the
 * browser would fetch the same answer twice.
 */
import { v2CallString } from './v2-seed';

type RawParams = Record<string, string | string[] | undefined>;

/** The page URL's parameters, every repeated value kept, as the browser's `useSearchParams` sees them. */
export function rawToSearchParams(raw: RawParams): URLSearchParams {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(raw)) {
    if (value === undefined) continue;
    for (const v of Array.isArray(value) ? value : [value]) {
      params.append(key, v);
    }
  }
  return params;
}

/** The text the browser hook (`useV2Url`) reads as the query. */
const queryOf = (params: Pick<URLSearchParams, 'get'>) =>
  (params.get('query_label') ?? params.get('query') ?? '').trim();

/** `'v2'` when the tenant's switch is on and the URL has a query, else the v1 search as before. */
export function serverSearchPlan(
  appConfig: { featureFlags?: { enableV2Api?: boolean } } | null | undefined,
  raw: RawParams,
): 'v1' | 'v2' {
  return appConfig?.featureFlags?.enableV2Api === true &&
    queryOf(rawToSearchParams(raw)) !== ''
    ? 'v2'
    : 'v1';
}

/** The seed key, and the parameters `fetchV2Server` forwards (the call string plus the tenant's limit). */
export function v2ServerCall(raw: RawParams, limit?: number) {
  const callString = v2CallString(rawToSearchParams(raw));
  const incoming = new URLSearchParams(callString);
  if (limit !== undefined && Number.isInteger(limit) && limit > 0) {
    incoming.set('limit', String(limit));
  }
  return { callString, incoming };
}
