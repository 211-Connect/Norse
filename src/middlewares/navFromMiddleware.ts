// The `nav-from` cookie in the proxy (ISS-2918): read it, hand the validated value to the page as a request
// header, and delete it in the same response. What it is and why: docs/nav-from.md.
// Tests: tests/nav-from.test.ts.
import type { NextRequest, NextResponse } from 'next/server';

import {
  NAV_FROM_COOKIE,
  NAV_FROM_REQUEST_HEADER,
  type NavFrom,
  encodeNavFrom,
  isSpeculativeRequest,
  navFromCookiePath,
  navFromCookieValues,
  navFromRouteKindOfPath,
  pickNavFrom,
} from '@/app/(app)/shared/lib/nav-from/nav-from';

/** What `takeNavFrom` consumed, for `finishNavFrom` to delete. */
export type ConsumedNavFrom = {
  navFrom: NavFrom;
  /** The `Path` the browser set it with: the request's own path (base path included). */
  cookiePath: string;
};

/**
 * Call before `i18nRouter` (which copies the request headers for the page). Always removes a client-sent
 * `x-norse-nav-from`, so the page can trust it. When the request is the navigation the cookie belongs to,
 * a GET (or HEAD) of the search page with a refinement cookie or of a resource page with a result cookie,
 * and not a prefetch, sets the header to the validated value and returns what to delete.
 */
export function takeNavFrom(request: NextRequest): ConsumedNavFrom | undefined {
  request.headers.delete(NAV_FROM_REQUEST_HEADER);

  if (request.method !== 'GET' && request.method !== 'HEAD') return undefined;
  if (request.headers.has('next-action')) return undefined;
  if (isSpeculativeRequest(request.headers)) return undefined;

  const routeKind = navFromRouteKindOfPath(request.nextUrl.pathname);
  if (!routeKind) return undefined;

  const navFrom = pickNavFrom(
    navFromCookieValues(request.headers.get('cookie')),
    routeKind,
  );
  if (!navFrom) return undefined;

  request.headers.set(NAV_FROM_REQUEST_HEADER, encodeNavFrom(navFrom));

  return {
    navFrom,
    cookiePath: navFromCookiePath(
      `${request.nextUrl.basePath}${request.nextUrl.pathname}`,
    ),
  };
}

/**
 * Call after the response's cache policy is set. Deletes the consumed cookie (`Max-Age=0`, same `Path`)
 * and keeps the response out of the browser cache, so every page opened from results reaches Norse-API
 * with its search and rank instead of being served from cache (docs/nav-from.md, "Browser cache"). A redirect
 * renders nothing, so the cookie is left for the page the redirect leads to (it expires on its own).
 */
export function finishNavFrom(
  response: NextResponse,
  consumed: ConsumedNavFrom | undefined,
): void {
  if (!consumed) return;
  if (response.headers.has('location')) return;

  response.cookies.set({
    name: NAV_FROM_COOKIE,
    value: '',
    path: consumed.cookiePath,
    maxAge: 0,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
  });
  response.headers.set('Cache-Control', 'private, no-store');
}
