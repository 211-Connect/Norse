import { createHmac, timingSafeEqual } from 'node:crypto';

/**
 * The cookie the gate checks on every page: who passed it, for which host,
 * until when. Signed with `DEV_ACCESS_GATE_SECRET` (HMAC-SHA256), so the
 * proxy checks it without a network call. Format:
 * `base64url(json).base64url(signature)`.
 */
export interface DevAccessGrant {
  email: string;
  /** Parsed host (`parseHost`) the grant opens. */
  host: string;
  /** Unix seconds. */
  expiresAt: number;
}

const sign = (payload: string, secret: string) =>
  createHmac('sha256', secret).update(`grant:${payload}`).digest();

export function signDevAccessGrant(
  grant: DevAccessGrant,
  secret: string,
): string {
  const payload = Buffer.from(
    JSON.stringify({ e: grant.email, h: grant.host, x: grant.expiresAt }),
  ).toString('base64url');
  return `${payload}.${sign(payload, secret).toString('base64url')}`;
}

/**
 * The grant in `value` when its signature is right, it is for `host` and
 * it has not expired; otherwise null.
 */
export function readDevAccessGrant(
  value: string | undefined,
  host: string,
  secret: string,
  now: number = Date.now(),
): DevAccessGrant | null {
  if (!value) return null;
  const [payload, signature, extra] = value.split('.');
  if (!payload || !signature || extra !== undefined) return null;

  const expected = sign(payload, secret);
  const received = Buffer.from(signature, 'base64url');
  if (
    received.length !== expected.length ||
    !timingSafeEqual(received, expected)
  ) {
    return null;
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== 'object') return null;
  const { e, h, x } = parsed as Record<string, unknown>;
  if (typeof e !== 'string' || typeof h !== 'string' || typeof x !== 'number')
    return null;
  if (h !== host || x * 1000 <= now) return null;

  return { email: e, host: h, expiresAt: x };
}
