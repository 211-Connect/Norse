// Permanent redirect for URLs with the same locale prefix twice: `/es/es/search?…` → `/es/search?…`.
//
// WHY THIS EXISTS
// From v2.5.0 (Apr 2026) to v2.29.0 (Oct 2026) search and favorites pagination built its links from
// `usePathname()`, which already holds the locale (`/es/search`), and `LocalizedLink` added the locale again.
// Every non-default-locale results page linked to `/es/es/search?…&page=N`. Those links are gone (c6448e99, and
// e7d5955c stops LocalizedLink doubling any prefixed href), but Google collected the URLs and keeps recrawling
// them: in Nov 2026, 313 of a 1,000-URL sample of search.211md.org's Search Console 404s were `/es/es/search?…`. A 301 tells Google the page
// moved for good, so it swaps the old URL for the real one instead of retrying a 404 for months.
//
// WHAT IT MATCHES, EXACTLY
// Only a path whose FIRST TWO segments are the SAME code from Norse's master locale list
// (`src/payload/i18n/locales.ts`). Extra repeats collapse in one hop (`/es/es/es/x` → `/es/x`). Everything after
// the repeat, the query string, the custom base path and the host are kept as they are.
//   Redirected:     /es/es/search?query=…   /fr/fr/favorites   /zh-Hans/zh-Hans/search   /es/es
//   Not redirected: /es/search   /es/en/search (two different locales)   /xx/xx (not a locale)
//                   /directories/directories (a route, not a locale)   /search (default locale, unprefixed)
//
// WHY IT CANNOT HIDE A REAL PAGE
// No Norse URL legitimately starts with the same locale twice: locales are only ever the first segment
// (next-i18n-router), and no route under `app/(app)/[locale]/(rest)` is named after a locale code. The
// `[...rest]` catch-all only renders a 404, so a tenant cannot create a CMS page at `/es/es`. If either of those
// ever changes (a route or CMS page slug named `es`, `fr`, …), this rule would redirect it away: remove the rule
// or exclude that path first.
//
// WHY 301, AND THE RISK THAT COMES WITH IT
// 301 is "moved permanently": search engines move the old URL's index entry to the target. Browsers may cache a
// 301 indefinitely, and this response goes out before the proxy's Cache-Control step, so it carries no
// Cache-Control header. That is acceptable only because `/es/es/…` can never become a valid page (above). Do not
// copy this pattern for a redirect that might ever need to change; use a temporary 307 for those.
//
// WHERE IT RUNS
// `src/proxy.ts`, right after the crawl-trap check and before the tenant lookup and Arcjet. Before the tenant
// lookup, so a stale URL costs no CMS call and the rule needs no tenant data. Before Arcjet, so Googlebot gets
// the 301 instead of a bot-protection 403 and can follow it. It applies to every tenant, not just 211md.
//
// WHEN TO REMOVE IT
// When Search Console no longer reports `/{locale}/{locale}/…` URLs for any tenant (they move to "Page with
// redirect" and then age out, usually within a few months). Removing it then turns any leftover hits back into
// plain 404s, which is harmless.
//
// Tests: tests/repeated-locale-redirect.test.ts (what is and is not redirected, through the real proxy).
import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

import { isValidLocale } from '@/payload/i18n/locales';

/**
 * The path with a repeated leading locale collapsed to one (`/es/es/search` → `/es/search`), or `undefined`
 * when the path does not start with the same known locale twice. Pure: no request, no tenant, no I/O.
 */
export function collapseRepeatedLocale(pathname: string): string | undefined {
  // `/es/es/search`.split('/') → ['', 'es', 'es', 'search']: `first` is the first segment, `rest` what follows.
  const [, first, ...rest] = pathname.split('/');
  // Both conditions are required: a known locale code, and the very next segment identical to it.
  if (!isValidLocale(first) || rest[0] !== first) return undefined;
  // Drop every further copy of the locale, so `/es/es/es/x` needs one redirect, not two.
  while (rest[0] === first) rest.shift();
  // A trailing slash survives as an empty last segment: `/es/es/` → `/es/`.
  return `/${[first, ...rest].join('/')}`;
}

/**
 * The 301 response for a repeated-locale URL, or `undefined` to let the request through untouched.
 * See the comment at the top of this file before changing what it matches or its status code.
 */
export function repeatedLocaleMiddleware(
  request: NextRequest,
): NextResponse | undefined {
  const collapsed = collapseRepeatedLocale(request.nextUrl.pathname);
  if (collapsed === undefined) return undefined;
  // Cloning `nextUrl` keeps the host, the query string and Next's custom base path; only the path changes.
  const url = request.nextUrl.clone();
  url.pathname = collapsed;
  return NextResponse.redirect(url, 301);
}
