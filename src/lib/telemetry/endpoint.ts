import { lazy } from './meter';

/** The public endpoints behind the guard: a fixed, low-cardinality label. */
export type EndpointName =
  | 'ai'
  | 'analytics'
  | 'favorite_list'
  | 'geocode'
  | 'guide'
  | 'pins'
  | 'print'
  | 'print_directory'
  | 'print_resource'
  | 'region_area'
  | 'resource_titles'
  | 'resources'
  | 'short_url'
  | 'sms'
  | 'suggestions'
  | 'v2_search'
  | 'webhook';

const refusals = lazy((meter) =>
  meter.createCounter('norse.endpoint.refusals', {
    description: 'Public endpoint calls the shared guard refused, by reason',
  }),
);

/**
 * Counts one refused call. A refused server action still answers 200, so
 * this is the only place its refusals show. `host` only when it belongs to a
 * tenant: a client can send any other. Never throws.
 */
export function recordEndpointRefusal(
  endpoint: EndpointName,
  reason: 'tenant' | 'login' | 'limit' | 'bot',
  host?: string,
): void {
  try {
    refusals().add(1, { endpoint, reason, host: host || 'unknown' });
  } catch {
    // Telemetry must never break a request.
  }
}
