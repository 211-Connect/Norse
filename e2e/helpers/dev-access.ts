import { type Page, expect } from '@playwright/test';

import { getPublicBaseUrl } from '../fixtures/tenants';
import { PAGE_LOAD_TIMEOUT_MS } from '../timeouts';

/** Same name as `DEV_ACCESS_COOKIE` in src/lib/dev-access/config.ts. */
export const DEV_ACCESS_COOKIE = 'norse_dev_access';

/** `path` on the tenant's public site, keeping its base path (MBOA). */
export function publicSiteUrl(path: string): string {
  const base = getPublicBaseUrl();
  return new URL(
    path.replace(/^\//, ''),
    base.endsWith('/') ? base : `${base}/`,
  ).href;
}

/** True when `url` is the dev access gate's page (any locale, base path). */
export function isDevAccessGateUrl(url: URL): boolean {
  const segments = url.pathname.split('/').filter(Boolean);
  return segments.at(-1) === 'dev-access';
}

/** The gate's page is showing its email step (docs/dev-access-gate.md). */
export async function expectDevAccessGate(page: Page): Promise<void> {
  await expect(page).toHaveURL(isDevAccessGateUrl, {
    timeout: PAGE_LOAD_TIMEOUT_MS,
  });
  await expect(page.getByTestId('dev-access-gate')).toBeVisible({
    timeout: PAGE_LOAD_TIMEOUT_MS,
  });
}
