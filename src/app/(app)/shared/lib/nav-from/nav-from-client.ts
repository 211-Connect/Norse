import { getNormalizedCustomBasePath } from '../utils';
import {
  NAV_FROM_COOKIE,
  NAV_FROM_MAX_AGE,
  type NavFrom,
  encodeNavFrom,
  navFromCookiePath,
  navFromRouteKindOfPath,
} from './nav-from';

/**
 * Browser half of the `nav-from` cookie (docs/nav-from.md): the page sets it
 * on click, so it is not HttpOnly.
 */

function withoutCustomBasePath(pathname: string): string {
  const basePath = getNormalizedCustomBasePath();
  if (!basePath) return pathname;
  if (pathname === basePath) return '/';
  return pathname.startsWith(`${basePath}/`)
    ? pathname.slice(basePath.length)
    : pathname;
}

function writeCookie(value: string, path: string, maxAge: number): void {
  const secure = window.location.protocol === 'https:' ? '; Secure' : '';
  document.cookie = `${NAV_FROM_COOKIE}=${value}; Path=${path}; Max-Age=${maxAge}; SameSite=Lax${secure}`;
}

/**
 * Sets `nav-from` for the navigation that is about to happen to
 * `targetPathname`, the path the browser will request (custom base path
 * included, as an anchor's `pathname` gives it). Does nothing when the target
 * is not the page that consumes this kind
 * (a result opens a resource page, a refinement the search page).
 */
export function setNavFromCookie(
  navFrom: NavFrom,
  targetPathname: string,
): void {
  if (typeof document === 'undefined') return;
  const value = encodeNavFrom(navFrom);
  if (
    navFromRouteKindOfPath(withoutCustomBasePath(targetPathname)) !==
    navFrom.routeKind
  ) {
    return;
  }
  try {
    writeCookie(value, navFromCookiePath(targetPathname), NAV_FROM_MAX_AGE);
  } catch {
    // best-effort; never block navigation on a cookie
  }
}

/**
 * The browser path a `router.push(href)` requests: Next adds the custom base
 * path to an app path. Relative hrefs resolve against the current page.
 */
export function pushTargetPathname(href: string): string {
  const { pathname } = new URL(href, window.location.href);
  return href.startsWith('/')
    ? `${getNormalizedCustomBasePath()}${pathname}`
    : pathname;
}
