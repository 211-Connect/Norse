// Permanent (301) redirect for a path that starts with the same locale twice: `/es/es/search?…` → `/es/search?…`.
// Stale pagination links Google still crawls. What it matches, why it cannot hide a real page, why 301 and when
// to remove it: docs/locale-routing.md, "Repeated locale prefix".
// Tests: tests/repeated-locale-redirect.test.ts, e2e/translations.spec.ts › "Repeated Locale Redirect".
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
 * Read docs/locale-routing.md before changing what it matches or its status code.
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
