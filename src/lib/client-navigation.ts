import type { NextRequest } from 'next/server';

export const CLIENT_NAVIGATION_HEADER = 'x-norse-client-navigation';

type HeaderSource = Pick<Headers, 'get'>;

/**
 * Next 16.4 hides the `rsc` request header from `headers()` in a page and from the proxy,
 * so the proxy restates the RSC request under its own name. The router sends `next-url`
 * on every client navigation; a document load carries none of these.
 * Always overwritten, so a client cannot forge it.
 */
export function markClientNavigation(request: NextRequest): void {
  request.headers.delete(CLIENT_NAVIGATION_HEADER);
  const isRsc =
    request.headers.get('rsc') === '1' ||
    request.headers.has('next-url') ||
    request.nextUrl.searchParams.has('_rsc');
  if (isRsc) request.headers.set(CLIENT_NAVIGATION_HEADER, '1');
}

export function isClientNavigationRequest(headers: HeaderSource): boolean {
  return headers.get(CLIENT_NAVIGATION_HEADER) === '1';
}
