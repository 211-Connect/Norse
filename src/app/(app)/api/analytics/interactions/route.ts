import { after, NextRequest, NextResponse } from 'next/server';

import { SESSION_ID } from '@/app/(app)/shared/lib/constants';
import {
  USER_COORDS_COOKIE,
  userCoordinatesFromCookie,
} from '@/lib/analytics-context/user-coords';
import { INTERACTIONS_MAX_BYTES } from '@/lib/analytics-events/browser-events';
import {
  browserEventsEnabled,
  interactionEvents,
  isSessionId,
} from '@/lib/analytics-events/interactions';
import { postAnalyticsEvents } from '@/lib/analytics-events/search-cache-hit';
import { createLogger } from '@/lib/logger';
import { guardRoute, isCrossSite } from '@/lib/public-endpoint';

const log = createLogger('analytics-events');

const noContent = () =>
  new NextResponse(null, {
    status: 204,
    headers: { 'Cache-Control': 'no-store' },
  });

const tooLarge = () =>
  NextResponse.json({ error: 'Too large' }, { status: 413 });

/** The body as text, or null once it passes `max` bytes: never holds more than that in memory. */
async function readBody(request: NextRequest, max: number) {
  if (!request.body) return '';
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > max) {
      await reader.cancel().catch(() => undefined);
      return null;
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks).toString('utf8');
}

/**
 * Browser events from the page queue (`trackBrowserEvent`, ISS-3172), forwarded to Norse-API's ingest
 * after the response. See docs/analytics-events.md ("Browser events").
 *
 * The session, tenant, website and surface are set here from the request, never taken from the body.
 * Nothing is forwarded while `ANALYTICS_V2_BROWSER_EVENTS` is off or without a well-formed session cookie:
 * Norse-API stores browser events only with a session. Same-origin JSON only, and limited per session and
 * IP by the shared guard; no Arcjet, which is billed per call (docs/public-endpoint-protection.md).
 */
export async function POST(request: NextRequest) {
  if (isCrossSite(request)) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }
  // A form from another site cannot send JSON without a preflight, which this route never answers.
  if (!request.headers.get('content-type')?.startsWith('application/json')) {
    return NextResponse.json({ error: 'JSON only' }, { status: 415 });
  }
  if (!browserEventsEnabled()) return noContent();

  const sessionId = request.cookies.get(SESSION_ID)?.value;
  if (!isSessionId(sessionId)) return noContent();

  if (Number(request.headers.get('content-length')) > INTERACTIONS_MAX_BYTES) {
    return tooLarge();
  }

  const guard = await guardRoute({
    endpoint: 'analytics',
    access: 'any-public-page',
    limit: 'analytics',
  });
  if (guard instanceof Response) return guard;
  const { tenantId, tenant } = guard;

  const text = await readBody(request, INTERACTIONS_MAX_BYTES).catch(
    () => null,
  );
  if (text === null) return tooLarge();
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 });
  }

  const result = interactionEvents(body, {
    tenantId,
    sessionId,
    // The tenant's main Umami website, as `x-website-id` on a search.
    websiteId: tenant.analytics?.umamiWebsiteId?.trim() || undefined,
    userCoordinates: userCoordinatesFromCookie(
      request.cookies.get(USER_COORDS_COOKIE)?.value,
    ),
  });
  if ('error' in result) {
    return NextResponse.json({ error: result.error }, { status: 400 });
  }
  if (result.dropped.length > 0) {
    // A bug in the page (or a forged request): the fields only, never their values.
    log.warn(
      { tenantId, dropped: result.dropped.slice(0, 10) },
      'Browser events left out: Norse-API would refuse them',
    );
  }
  if (result.events.length > 0) {
    after(() => postAnalyticsEvents(tenantId, result.events));
  }
  return noContent();
}
