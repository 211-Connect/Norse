import { expect, test } from '@playwright/test';

import { TENANT_FIXTURES, V2_API_SITES } from './fixtures/tenants';
import { BREAKS, startBreakProxy } from './v2-api/break-proxy';
import { V2_CHECKS } from './v2-api/checks';

const site = V2_API_SITES[0];
let proxy: Awaited<ReturnType<typeof startBreakProxy>>;

const checkNamed = (name: string) => {
  const check = V2_CHECKS.find((c) => c.name === name);
  if (!check) throw new Error(`No v2 check named ${name}`);
  return check;
};

test.describe('v2 search API alarm', () => {
  test.beforeAll(async () => {
    proxy = await startBreakProxy(TENANT_FIXTURES[site.key].baseUrl.dev);
  });
  test.afterAll(async () => {
    await proxy.close();
  });

  for (const broken of BREAKS) {
    test(`${site.key}: ${broken.name} fails ${broken.caughtBy}`, async () => {
      const check = checkNamed(broken.caughtBy);
      proxy.state.active = null;
      await check.run(proxy.url, site);
      proxy.state.active = broken;
      await expect(check.run(proxy.url, site)).rejects.toHaveProperty(
        'matcherResult',
      );
    });
  }
});
