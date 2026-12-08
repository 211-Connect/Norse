import { headers } from 'next/headers';

import {
  NAV_FROM_REQUEST_HEADER,
  type RefinementNavFrom,
  type ResultNavFrom,
  decodeForwardedNavFrom,
  isSpeculativeRequest,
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

/** The page change or refinement that led to this search, if any. */
export async function readRefinementNavFrom(): Promise<
  RefinementNavFrom | undefined
> {
  const navFrom = await readNavFromRequest();
  return navFrom?.routeKind === 'search' ? navFrom : undefined;
}
