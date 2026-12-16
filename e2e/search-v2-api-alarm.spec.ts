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

  test('every check has a break', () => {
    const broken = new Set(BREAKS.map((b) => b.check));
    const unproven = V2_CHECKS.map((c) => c.name).filter((n) => !broken.has(n));
    expect(unproven, 'checks without a break').toEqual([]);
  });

  for (const broken of BREAKS) {
    const title = `${site.key}: ${broken.name} fails ${broken.check}`;
    test(title, async () => {
      const check = checkNamed(broken.check);
      proxy.state.active = null;
      await check.run(proxy.url, site);
      proxy.state.active = broken;
      const failure: unknown = await check.run(proxy.url, site).then(
        () => null,
        (error) => error,
      );
      expect(failure, 'the broken check failed').toBeInstanceOf(Error);
      expect((failure as Error).message.split('\n')[0]).toContain(
        broken.assertion,
      );
    });
  }
});
