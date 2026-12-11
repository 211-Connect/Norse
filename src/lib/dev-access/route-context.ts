import { createHash } from 'node:crypto';

import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

import { parseHost } from '@/app/(app)/shared/utils/parseHost';
import { cacheService } from '@/cacheService';
import { resolveArcjetClientIp } from '@/lib/arcjet/client-ip';

import {
  DEV_ACCESS_MAX_REQUESTS_PER_IP,
  DEV_ACCESS_RATE_WINDOW_SECONDS,
  devAccessSecret,
} from './config';

export interface DevAccessRouteContext {
  secret: string;
  /** Parsed host: the grant and the codes are per host. */
  host: string;
}

/** A JSON error the gate page shows by its `error` code. */
export const devAccessError = (
  error: 'rate_limited' | 'unavailable' | 'invalid_request' | 'invalid_code',
  status: number,
) => NextResponse.json({ error }, { status });

/**
 * Shared checks of `/api/dev-access/*`: 404 when the gate is off, 403 for
 * another site, 429 over the per-IP limit, 503 when Redis (which holds the
 * codes and the counters) is down. Otherwise the route's context.
 */
export async function devAccessRouteContext(
  request: NextRequest,
): Promise<DevAccessRouteContext | NextResponse> {
  const secret = devAccessSecret();
  if (!secret) return new NextResponse('Not Found', { status: 404 });

  const site = request.headers.get('sec-fetch-site');
  if (site !== null && site !== 'same-origin') {
    return new NextResponse(null, { status: 403 });
  }

  const host = parseHost(request.headers.get('host') ?? '');
  const ip = resolveArcjetClientIp(request) || 'unknown';
  const ipKey = createHash('sha256').update(ip).digest('hex').slice(0, 32);
  const limited = await overLimit(
    `dev_access:ip:${host}:${ipKey}`,
    DEV_ACCESS_MAX_REQUESTS_PER_IP,
  );
  if (limited) return limited;

  return { secret, host };
}

/**
 * Counts one request under `key` in the current window: a 429 over `max`,
 * a 503 without Redis, otherwise undefined.
 */
export async function overLimit(
  key: string,
  max: number,
): Promise<NextResponse | undefined> {
  const count = await cacheService.incrementInWindow(
    key,
    DEV_ACCESS_RATE_WINDOW_SECONDS,
  );
  if (count === null) return devAccessError('unavailable', 503);
  if (count > max) return devAccessError('rate_limited', 429);
  return undefined;
}
