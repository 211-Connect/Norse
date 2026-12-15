import { test as playwrightTest, expect } from '@playwright/test';

import {
  V1_SEARCH_ONLY_SKIP_REASON,
  getPublicBaseUrl,
  isV2SearchEnabledForCurrentTenant,
} from '../fixtures/tenants';
import { applyE2eBypass, e2eBypassHeaders } from './e2e-bypass';

export * from './auth';
export * from './cms';
export * from './dev-access';
export * from './e2e-bypass';
export * from './favorites';
export * from './filters';
export * from './i18n';
export * from './landing';
export * from './map';
export * from './navigation';
export * from './search';
export * from './share';
export * from './url';

/**
 * Every spec's `test`. Its browser context, and its `request`, send the e2e
 * bypass header to the tenant's own hosts where Arcjet is enforced or the
 * dev access gate is on (see `applyE2eBypass`): the project's base URL and
 * the public site (they differ in the `cms` project).
 */
const test = playwrightTest.extend({
  context: async ({ context, baseURL }, use) => {
    const origins = [new URL(getPublicBaseUrl()).origin];
    if (baseURL) origins.push(new URL(baseURL).origin);
    await applyE2eBypass(context, origins);
    await use(context);
  },
  // Only ever sent to our own hosts: specs use it for the site and the CMS.
  request: async ({ playwright, baseURL }, use) => {
    const request = await playwright.request.newContext({
      baseURL,
      extraHTTPHeaders: e2eBypassHeaders(),
    });
    await use(request);
    await request.dispose();
  },
});

/** File-level skip for specs that drive the v1 search UI. */
export function skipOnV2SearchTenants() {
  test.skip(isV2SearchEnabledForCurrentTenant(), V1_SEARCH_ONLY_SKIP_REASON);
}

export { test, expect };
