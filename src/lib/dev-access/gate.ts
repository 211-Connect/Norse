import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

import {
  withOptionalCustomBasePath,
  withOptionalTrailingSlash,
} from '@/app/(app)/shared/lib/utils';
import { parseHost } from '@/app/(app)/shared/utils/parseHost';
import { E2E_BYPASS_HEADER, isE2eBypassValue } from '@/lib/arcjet/e2e-bypass';
import { isValidLocale } from '@/payload/i18n/locales';

import { DEV_ACCESS_COOKIE, DEV_ACCESS_PATH, devAccessSecret } from './config';
import { readDevAccessGrant } from './grant';

/** `/dev-access` or `/<locale>/dev-access` (path without the base path). */
export function isDevAccessPath(pathname: string): boolean {
  const segments = pathname.split('/').filter(Boolean);
  if (segments.length === 1) return `/${segments[0]}` === DEV_ACCESS_PATH;
  return (
    segments.length === 2 &&
    isValidLocale(segments[0]) &&
    `/${segments[1]}` === DEV_ACCESS_PATH
  );
}

/**
 * A redirect target from `?redirect=`: a path on this site, or `/`. Refuses
 * anything another site could be reached by (`//host`, `/\host`, a scheme).
 */
export function safeRedirectPath(value: string | null | undefined): string {
  if (!value || !value.startsWith('/')) return '/';
  if (value.startsWith('//') || value.startsWith('/\\')) return '/';
  if (isDevAccessPath(value.split(/[?#]/)[0])) return '/';
  return value;
}

/**
 * The proxy's check (docs/dev-access-gate.md): a redirect to the gate page
 * for a page request without a valid grant for this host, or undefined to
 * carry on. Off without `DEV_ACCESS_GATE_SECRET`. The e2e bypass header
 * (`x-norse-e2e-bypass` with `ARCJET_E2E_BYPASS_TOKEN`) goes through.
 */
export function devAccessGateResponse(
  request: NextRequest,
): NextResponse | undefined {
  const secret = devAccessSecret();
  if (!secret) return undefined;

  const { pathname, search } = request.nextUrl;
  if (isDevAccessPath(pathname)) return undefined;
  if (isE2eBypassValue(request.headers.get(E2E_BYPASS_HEADER)))
    return undefined;

  const host = parseHost(request.headers.get('host') ?? '');
  const grant = readDevAccessGrant(
    request.cookies.get(DEV_ACCESS_COOKIE)?.value,
    host,
    secret,
  );
  if (grant) return undefined;

  const gateUrl = new URL(
    withOptionalTrailingSlash(withOptionalCustomBasePath(DEV_ACCESS_PATH)),
    request.url,
  );
  gateUrl.search = '';
  const target = `${pathname}${search}`;
  if (target !== '/') gateUrl.searchParams.set('redirect', target);

  const response = NextResponse.redirect(gateUrl);
  response.headers.set('Cache-Control', 'private, no-store');
  response.headers.set('X-Robots-Tag', 'noindex, nofollow');
  return response;
}
