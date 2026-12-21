import { headers } from 'next/headers';

import {
  NAV_FROM_REQUEST_HEADER,
  type RefinementNavFrom,
  type ResourceEntryValue,
  type ResultNavFrom,
  decodeForwardedNavFrom,
  isSpeculativeRequest,
  resourcePageEntry,
} from './nav-from';

/**
 * The `nav-from` value the proxy consumed for this request (docs/nav-from.md),
 * read from the header only the proxy can set (already validated there). `undefined`
 * when there is none, and for a router prefetch: Next strips
 * `Next-Router-Prefetch` before the proxy runs but restores it for the render,
 * so a prefetch the proxy could not tell apart never forwards a search or rank.
 */
async function readNavFromRequest() {
  const requestHeaders = await headers();
  if (isSpeculativeRequest(requestHeaders)) return undefined;
  return decodeForwardedNavFrom(requestHeaders.get(NAV_FROM_REQUEST_HEADER));
}

/** The result click that opened this resource page, if any. */
export async function readResultNavFrom(): Promise<ResultNavFrom | undefined> {
  const navFrom = await readNavFromRequest();
  return navFrom?.routeKind === 'resource' ? navFrom : undefined;
}

/**
 * How the visitor reached this resource page, for `x-entry`: the result click's
 * entry, or `deep_link` without one. `undefined` for a router prefetch, which is
 * no visit: it sends no `x-entry` (Norse-API stores null), so prefetched links
 * are not counted as deep links.
 */
export async function readResourcePageEntry(): Promise<
  ResourceEntryValue | undefined
> {
  if (isSpeculativeRequest(await headers())) return undefined;
  return resourcePageEntry(await readResultNavFrom());
}

/** The page change or refinement that led to this search, if any. */
export async function readRefinementNavFrom(): Promise<
  RefinementNavFrom | undefined
> {
  const navFrom = await readNavFromRequest();
  return navFrom?.routeKind === 'search' ? navFrom : undefined;
}
