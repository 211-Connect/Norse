import { after, NextRequest, NextResponse } from 'next/server';

import { SESSION_ID } from '@/app/(app)/shared/lib/constants';
import {
  USER_COORDS_COOKIE,
  userCoordinatesFromCookie,
} from '@/lib/analytics-context/user-coords';
import {
  INTERACTIONS_MAX_BYTES,
  INTERACTIONS_OFF_HEADER,
} from '@/lib/analytics-events/browser-events';
import {
  browserEventsEnabled,
  interactionEvents,
  isSessionId,
} from '@/lib/analytics-events/interactions';
import { postAnalyticsEvents } from '@/lib/analytics-events/post-events';
import { guardRoute, isCrossSite } from '@/lib/public-endpoint';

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
 * Norse-API stores browser events only with a session. Same-origin JSON only. The shared guard checks the
 * host's tenant and login wall; no request limit for now, and no Arcjet, which is billed per call
 * (docs/public-endpoint-protection.md).
 */
export async function POST(request: NextRequest) {
  if (isCrossSite(request)) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }
  // A form from another site cannot send JSON without a preflight, which this route never answers.
  if (!request.headers.get('content-type')?.startsWith('application/json')) {
    return NextResponse.json({ error: 'JSON only' }, { status: 415 });
  }
  // The page queue stops on this header, so a page sends at most one batch while it is off.
  if (!browserEventsEnabled()) {
    return new NextResponse(null, {
      status: 204,
      headers: { 'Cache-Control': 'no-store', [INTERACTIONS_OFF_HEADER]: '1' },
    });
  }

  const sessionId = request.cookies.get(SESSION_ID)?.value;
  if (!isSessionId(sessionId)) return noContent();

  if (Number(request.headers.get('content-length')) > INTERACTIONS_MAX_BYTES) {
    return tooLarge();
  }

  // The host's tenant and its login wall; no request limit for now.
  const guard = await guardRoute({
    endpoint: 'analytics',
    access: 'any-public-page',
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
  after(() => postAnalyticsEvents(tenantId, result.events));
  return noContent();
}
