import { test } from '@playwright/test';

import { TENANT_FIXTURES, V2_API_SITES } from './fixtures/tenants';
import { V2_CHECKS } from './v2-api/checks';

for (const site of V2_API_SITES) {
  test.describe(`v2 search API ${site.key} dev`, () => {
    for (const check of V2_CHECKS) {
      test(`${site.key}: ${check.name}`, async () => {
        await check.run(TENANT_FIXTURES[site.key].baseUrl.dev, site);
      });
    }
  });
}
