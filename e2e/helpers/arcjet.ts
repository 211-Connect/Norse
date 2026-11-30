import type { BrowserContext } from '@playwright/test';

import {
  getCurrentTenantEnv,
  getCurrentTenantKey,
  isArcjetEnforcedForCurrentTenant,
} from '../fixtures/tenants';

/**
 * Same name as `E2E_BYPASS_HEADER` in src/lib/arcjet/e2e-bypass.ts. Sent
 * with `ARCJET_E2E_BYPASS_TOKEN`, the same variable (and value) the app
 * reads, it skips Arcjet on an enforced host. See docs/bot-protection.md ("E2E bypass").
 */
export const ARCJET_E2E_BYPASS_HEADER = 'x-norse-e2e-bypass';

export const arcjetE2eBypassToken = (): string | undefined =>
  process.env.ARCJET_E2E_BYPASS_TOKEN?.trim() || undefined;

/**
 * Adds the bypass header to every request the context sends to `origin`,
 * the tenant's own host, and to nothing else: never to map tiles,
 * analytics or other third parties (which would also break their CORS).
 * `route.fallback` keeps any route a test adds later working.
 *
 * On an enforced host without a token this throws, so a misconfigured run
 * fails once with the reason instead of every test on the 403 page.
 * Without enforcement it does nothing.
 */
export async function applyArcjetE2eBypass(
  context: BrowserContext,
  origin: string,
): Promise<void> {
  if (!isArcjetEnforcedForCurrentTenant()) return;
  const token = arcjetE2eBypassToken();
  if (!token) {
    throw new Error(
      `Arcjet is enforced on ${getCurrentTenantKey()} ${getCurrentTenantEnv()} ` +
        `(arcjetEnforced in e2e/fixtures/tenants.ts): set ARCJET_E2E_BYPASS_TOKEN ` +
        `to the same value as on the app, or every page is the 403 page.`,
    );
  }
  await context.route(
    (url) => url.origin === origin,
    (route) =>
      route.fallback({
        headers: {
          ...route.request().headers(),
          [ARCJET_E2E_BYPASS_HEADER]: token,
        },
      }),
  );
}
