import { createHash } from 'node:crypto';

import { parseLimit } from '../load-shed/config';

/**
 * Request limits of the public endpoints that cost money or protect data
 * (docs/public-endpoint-protection.md). Pure: Redis and the clock are
 * injected, so it is unit-tested without a server.
 *
 * Arcjet's limit only applies on enforced hosts and fails open, so an
 * endpoint that sends an SMS or calls a paid service needs its own.
 */
export interface EndpointLimit {
  /** Fixed window, in seconds. */
  windowSeconds: number;
  /** Per session cookie. A client can drop it, so never the only limit. */
  visitor?: number;
  /** Per client IP. Generous: a call center shares one address. */
  ip?: number;
  /** For the whole tenant. Only where each request costs money to send. */
  tenant?: number;
  /** Per phone number, across all tenants. */
  recipient?: number;
}

const MINUTE = 60;
const HOUR = 60 * MINUTE;

export const ENDPOINT_LIMITS = {
  /** Texts from the Share dialog. */
  sms: {
    windowSeconds: HOUR,
    visitor: 20,
    ip: parseLimit(process.env.SMS_MAX_PER_HOUR_PER_IP, 60),
    tenant: parseLimit(process.env.SMS_MAX_PER_HOUR_PER_TENANT, 300),
    recipient: 5,
  },
  /** Geocoder calls: only lookups that are not cached. */
  geocode: { windowSeconds: MINUTE, visitor: 120, ip: 600 },
  /** Autocomplete calls: only terms that are not cached. */
  suggestions: { windowSeconds: MINUTE, visitor: 120, ip: 600 },
  /** Search classification (ML service), never cached. */
  ai: { windowSeconds: MINUTE, visitor: 20, ip: 200 },
  resources: { windowSeconds: MINUTE, visitor: 60, ip: 300 },
  print: { windowSeconds: MINUTE, visitor: 30, ip: 200 },
  region: { windowSeconds: MINUTE, visitor: 60, ip: 300 },
  shortUrl: { windowSeconds: MINUTE, visitor: 30, ip: 200 },
  /**
   * Browser events (ISS-3172): a tab sends a batch every 5 s at most, plus one when it is hidden or left.
   * No Arcjet on this route (billed per call), so this is its only limit.
   */
  analytics: { windowSeconds: MINUTE, visitor: 60, ip: 600 },
  /** Browser error alerts forwarded to Discord. */
  webhook: { windowSeconds: MINUTE, visitor: 5, ip: 20, tenant: 60 },
} as const satisfies Record<string, EndpointLimit>;

export type EndpointLimitName = keyof typeof ENDPOINT_LIMITS;

/** Who a request is counted for; an absent key is not counted. */
export interface LimitSubjects {
  visitor?: string;
  ip?: string;
  tenant?: string;
  recipient?: string;
}

/** `INCR` + `EXPIRE`; null when Redis did not answer. */
type WindowIncrement = (key: string, ttl: number) => Promise<number | null>;

/**
 * The tenant's own quota is counted last and only for requests the others
 * allow, so one client over its limit cannot use it up for everybody.
 */
const SUBJECT_STAGES = [['visitor', 'ip', 'recipient'], ['tenant']] as const;
const MAX_LOCAL_KEYS = 10_000;

/** Redis keys never hold an IP, a session ID or a phone number in clear. */
const hash = (value: string) =>
  createHash('sha256').update(value).digest('hex').slice(0, 32);

/**
 * Counts one request against every subject of a limit; false once any of
 * them is over. Without Redis it counts in this process instead, so a Redis
 * outage loosens the limits (per instance) but never removes them.
 */
export function createEndpointLimiter({
  increment,
  now = Date.now,
}: {
  increment: WindowIncrement;
  now?: () => number;
}) {
  const local = new Map<string, { count: number; expiresAt: number }>();

  function countLocally(key: string, windowSeconds: number): number {
    const time = now();
    const entry = local.get(key);
    if (entry && entry.expiresAt > time) return ++entry.count;
    if (local.size >= MAX_LOCAL_KEYS) {
      for (const [old, { expiresAt }] of local) {
        if (expiresAt <= time) local.delete(old);
      }
      if (local.size >= MAX_LOCAL_KEYS) local.clear();
    }
    local.set(key, { count: 1, expiresAt: time + windowSeconds * 1000 });
    return 1;
  }

  return async function withinLimit(
    name: string,
    limit: EndpointLimit,
    subjects: LimitSubjects,
  ): Promise<boolean> {
    const window = Math.floor(now() / (limit.windowSeconds * 1000));

    for (const stage of SUBJECT_STAGES) {
      const allowed = await Promise.all(
        stage.map(async (subject) => {
          const max = limit[subject];
          const value = subjects[subject];
          if (!max || !value) return true;
          const key = `endpoint_limit:${name}:${subject}:${hash(value)}:${window}`;
          const count =
            (await increment(key, limit.windowSeconds).catch(() => null)) ??
            countLocally(key, limit.windowSeconds);
          return count <= max;
        }),
      );
      if (!allowed.every(Boolean)) return false;
    }
    return true;
  };
}
