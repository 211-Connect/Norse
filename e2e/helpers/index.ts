import { test as playwrightTest, expect } from '@playwright/test';

import { applyArcjetE2eBypass } from './arcjet';

export * from './arcjet';
export * from './auth';
export * from './cms';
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
 * Every spec's `test`. Its browser context sends the Arcjet e2e bypass
 * header to the project's base URL origin where the tenant enforces Arcjet
 * (see `applyArcjetE2eBypass`).
 */
const test = playwrightTest.extend({
  context: async ({ context, baseURL }, use) => {
    if (baseURL) await applyArcjetE2eBypass(context, new URL(baseURL).origin);
    await use(context);
  },
});

export { test, expect };
