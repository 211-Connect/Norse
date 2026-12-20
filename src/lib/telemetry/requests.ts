import { lazy } from './meter';
import type { PageRouteGroup } from './page-route';

/**
 * Every page and search API request, by who sent it and how it ended,
 * including the ones refused before Next.js sees them (docs/observability.md,
 * "Who requests what"). Recorded by the HTTP hook (`load-shed/http-hook.ts`).
 */

/** The counter with a raised label-combination limit (`instrumentation.node.ts`). */
export const REQUESTS_METRIC = 'norse.requests';

export type RequestOutcome =
  /** 1xx, 2xx and 304. */
  | 'served'
  | 'redirect'
  /** 401 or 403: bot protection, for a bot. */
  | 'blocked'
  /** 429 from a per-minute limit. */
  | 'rate_limited'
  /** 429 from an in-flight limit. */
  | 'busy'
  /** Any other 4xx: not found, gone. */
  | 'client_error'
  | 'error'
  /** The client left before the response was finished. */
  | 'aborted';

/** `busy`: an in-flight limit refused it (its 429 looks like any other). */
export function requestOutcomeOf(
  status: number,
  {
    busy = false,
    finished = true,
  }: { busy?: boolean; finished?: boolean } = {},
): RequestOutcome {
  if (busy) return 'busy';
  if (!finished) return 'aborted';
  if (status === 429) return 'rate_limited';
  if (status === 401 || status === 403) return 'blocked';
  if (status >= 500) return 'error';
  if (status >= 400) return 'client_error';
  if (status >= 300 && status !== 304) return 'redirect';
  return 'served';
}

const instruments = lazy((meter) => ({
  requests: meter.createCounter(REQUESTS_METRIC, {
    description: 'Page and search API requests by crawler, tenant and outcome',
  }),
  routes: meter.createCounter('norse.requests.routes', {
    description: 'Page and search API requests by crawler, route and outcome',
  }),
}));

export interface RequestRecord {
  /** The bot the User-Agent names (not verified); absent for everyone else. */
  crawler?: string;
  /** Only for a host resolved to a tenant: a raw Host header is unbounded. */
  tenant?: { id: string; host: string };
  routeGroup: PageRouteGroup;
  outcome: RequestOutcome;
}

/** Count one finished request. Never throws. */
export function recordRequest({
  crawler = 'none',
  tenant,
  routeGroup,
  outcome,
}: RequestRecord): void {
  try {
    instruments().requests.add(1, {
      crawler,
      tenant: tenant?.id ?? 'unknown',
      host: tenant?.host ?? 'unknown',
      outcome,
    });
    instruments().routes.add(1, { crawler, route_group: routeGroup, outcome });
  } catch {
    // Telemetry must never break a request.
  }
}
