/**
 * The dev access gate (docs/dev-access-gate.md): on a deployment with
 * `DEV_ACCESS_GATE_SECRET`, every page asks for an emailed code before it
 * renders. Only the CMS users of the host's tenant (and super-admins and
 * support) get a code.
 */

/** The signed grant, one per host (host-only cookie). */
export const DEV_ACCESS_COOKIE = 'norse_dev_access';

/** The gate's own page, without the locale prefix and the base path. */
export const DEV_ACCESS_PATH = '/dev-access';

/** Shorter secrets are ignored: the gate stays off. */
export const DEV_ACCESS_MIN_SECRET_LENGTH = 32;

/** How long a grant (the cookie) lasts. */
export const DEV_ACCESS_GRANT_MAX_AGE_SECONDS = 7 * 24 * 60 * 60;

/** How long an emailed code can be used. */
export const DEV_ACCESS_CODE_TTL_SECONDS = 10 * 60;

/** Wrong guesses allowed for one code before it stops working. */
export const DEV_ACCESS_CODE_MAX_ATTEMPTS = 5;

/** The window the request limits below count in. */
export const DEV_ACCESS_RATE_WINDOW_SECONDS = 15 * 60;

/** Codes one email address can ask for per window, on all hosts together. */
export const DEV_ACCESS_MAX_CODES_PER_EMAIL = 5;

/** Requests (code or check) one IP can send to one host per window. */
export const DEV_ACCESS_MAX_REQUESTS_PER_IP = 30;

/** `DEV_ACCESS_GATE_SECRET`, or undefined when unset or too short. */
export function devAccessSecret(): string | undefined {
  const secret = process.env.DEV_ACCESS_GATE_SECRET?.trim() ?? '';
  return secret.length >= DEV_ACCESS_MIN_SECRET_LENGTH ? secret : undefined;
}

/**
 * Throws on a deployed server (`NODE_ENV=production`) without
 * `SENDGRID_API_KEY`: there a code could only be logged, and anyone who
 * reads the logs could get past the gate. Locally the code is logged.
 */
export function assertDevAccessCodesCanBeEmailed(
  env: Record<string, string | undefined> = process.env,
): void {
  if (env.NODE_ENV === 'production' && !env.SENDGRID_API_KEY) {
    throw new Error(
      'SENDGRID_API_KEY is not set: dev access codes cannot be emailed',
    );
  }
}

/** Whether this deployment asks for a code before every page. */
export function isDevAccessGateOn(): boolean {
  return devAccessSecret() !== undefined;
}
