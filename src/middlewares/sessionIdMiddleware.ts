import type { NextRequest, NextResponse } from 'next/server';

import { SESSION_ID } from '../app/(app)/shared/lib/constants';

/**
 * The visitor's session ID (`session-id` cookie), known on the very first
 * request. The client's cookie is kept as is. Without one a new ID is minted
 * and written into the request's own cookies, so the render, `getAuthHeaders`
 * (`x-session-id` to Norse-API) and `getAppConfig` see it right away. This
 * must run before `i18nRouter`, which copies the request headers (with the
 * updated `cookie` header) into `NextResponse.next/rewrite({ request })`.
 * See docs/session-id.md.
 */
export function ensureSessionId(request: NextRequest): {
  sessionId: string;
  minted: boolean;
} {
  const existing = request.cookies.get(SESSION_ID)?.value;
  if (existing) return { sessionId: existing, minted: false };

  const sessionId = crypto.randomUUID().replaceAll('-', '');
  request.cookies.set(SESSION_ID, sessionId);
  return { sessionId, minted: true };
}

/**
 * Sends a newly minted ID to the browser. `SameSite=Lax`, so the cookie also
 * comes along on arrivals from other sites (Google, a shared link, the
 * widget); `Strict` started a new session on each of them. No `maxAge`: a
 * browser-session cookie.
 */
export function setSessionIdCookie(response: NextResponse, sessionId: string) {
  response.cookies.set({
    name: SESSION_ID,
    value: sessionId,
    path: '/',
    secure: process.env.NODE_ENV === 'production',
    httpOnly: true,
    sameSite: 'lax',
  });
}
