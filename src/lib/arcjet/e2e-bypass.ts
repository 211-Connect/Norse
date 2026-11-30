import { createHash, timingSafeEqual } from 'node:crypto';

/**
 * Lets our own e2e suite through Arcjet on enforced hosts: a request whose
 * `x-norse-e2e-bypass` header matches `ARCJET_E2E_BYPASS_TOKEN` skips the
 * Arcjet decision entirely (no Decide call, no `arcjet_decision` record, no
 * crawler-traffic count). See docs/bot-protection.md ("E2E bypass").
 *
 * The header is an `x-norse-*` name on purpose: `clientHeaderNamesOf` and
 * `isInternalHeaderName` (request.ts) drop those, so it is never sent to
 * Arcjet nor listed in a decision record.
 */
export const E2E_BYPASS_HEADER = 'x-norse-e2e-bypass';

/** Shorter tokens are ignored: the bypass stays off. */
export const E2E_BYPASS_MIN_TOKEN_LENGTH = 32;

const digest = (value: string) => createHash('sha256').update(value).digest();

/**
 * A check for one configured token. Off (always `false`) when the token is
 * unset or shorter than `E2E_BYPASS_MIN_TOKEN_LENGTH`. Compares SHA-256
 * digests in constant time, so neither the value nor its length leaks
 * through timing.
 */
export function createE2eBypassCheck(
  token: string | undefined,
): (headerValue: string | null | undefined) => boolean {
  const configured = token?.trim() ?? '';
  if (configured.length < E2E_BYPASS_MIN_TOKEN_LENGTH) return () => false;
  const expected = digest(configured);
  return (headerValue) =>
    typeof headerValue === 'string' &&
    headerValue.length > 0 &&
    timingSafeEqual(digest(headerValue.trim()), expected);
}

/** The check for this process, from `ARCJET_E2E_BYPASS_TOKEN` at startup. */
export const isE2eBypassValue = createE2eBypassCheck(
  process.env.ARCJET_E2E_BYPASS_TOKEN,
);
