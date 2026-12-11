import type {
  Browser,
  BrowserContext,
  BrowserContextOptions,
} from '@playwright/test';

import {
  getCurrentTenantEnv,
  getCurrentTenantKey,
  getPublicBaseUrl,
  isArcjetEnforcedForCurrentTenant,
  isDevAccessGateExpected,
} from '../fixtures/tenants';

/**
 * Same name as `E2E_BYPASS_HEADER` in src/lib/arcjet/e2e-bypass.ts. Sent
 * with `ARCJET_E2E_BYPASS_TOKEN`, the same variable (and value) the app
 * reads, it skips Arcjet on an enforced host (docs/bot-protection.md, "E2E
 * bypass") and the dev access gate on a dev host (docs/dev-access-gate.md).
 */
export const E2E_BYPASS_HEADER = 'x-norse-e2e-bypass';

export const e2eBypassToken = (): string | undefined =>
  process.env.ARCJET_E2E_BYPASS_TOKEN?.trim() || undefined;

/** Whether the current host needs the bypass: Arcjet or the dev gate. */
export function needsE2eBypass(): boolean {
  return isArcjetEnforcedForCurrentTenant() || isDevAccessGateExpected();
}

/**
 * The bypass header, or `{}` where the host needs none. Throws where it
 * needs one and the token is missing, so a misconfigured run fails once
 * with the reason instead of every test on the 403 page or the gate.
 */
export function e2eBypassHeaders(): Record<string, string> {
  if (!needsE2eBypass()) return {};
  const token = e2eBypassToken();
  if (!token) {
    const reasons = [
      isArcjetEnforcedForCurrentTenant() &&
        'Arcjet is enforced (arcjetEnforced in e2e/fixtures/tenants.ts)',
      isDevAccessGateExpected() &&
        'the dev access gate is on (docs/dev-access-gate.md)',
    ].filter(Boolean);
    throw new Error(
      `${reasons.join(' and ')} on ${getCurrentTenantKey()} ${getCurrentTenantEnv()}: ` +
        'set ARCJET_E2E_BYPASS_TOKEN to the same value as on the app.',
    );
  }
  return { [E2E_BYPASS_HEADER]: token };
}

/**
 * Adds the bypass header to every request the context sends to `origins`,
 * the tenant's own hosts, and to nothing else: never to map tiles,
 * analytics or other third parties (which would also break their CORS).
 * `route.fallback` keeps any route a test adds later working. Does nothing
 * where the host needs no bypass.
 */
export async function applyE2eBypass(
  context: BrowserContext,
  origins: string[],
): Promise<void> {
  const headers = e2eBypassHeaders();
  if (Object.keys(headers).length === 0) return;
  const allowed = new Set(origins);
  await context.route(
    (url) => allowed.has(url.origin),
    (route) =>
      route.fallback({
        headers: { ...route.request().headers(), ...headers },
      }),
  );
}

/**
 * `browser.newContext(options)` with the bypass, for specs that open their
 * own contexts (a context made that way does not get the `test` fixture's).
 */
export async function newBypassContext(
  browser: Browser,
  options?: BrowserContextOptions,
): Promise<BrowserContext> {
  const context = await browser.newContext(options);
  await applyE2eBypass(context, [new URL(getPublicBaseUrl()).origin]);
  return context;
}
