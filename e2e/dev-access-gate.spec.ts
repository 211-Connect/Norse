/**
 * The dev access gate (docs/dev-access-gate.md): on a dev deployment no page
 * renders without an emailed code. Every other spec gets through with the
 * e2e bypass header (`e2e/helpers/e2e-bypass.ts`); these tests open their
 * own browser contexts, which send no bypass, to check that the gate holds.
 *
 * Not covered: a real code. It is emailed, and the suite has no inbox.
 */
import { type Browser, type Page } from '@playwright/test';

import { getPublicBaseUrl, isDevAccessGateExpected } from './fixtures/tenants';
import {
  DEV_ACCESS_COOKIE,
  expect,
  expectDevAccessGate,
  isDevAccessGateUrl,
  publicSiteUrl,
  test,
} from './helpers';
import { PAGE_LOAD_TIMEOUT_MS } from './timeouts';

test.skip(
  !isDevAccessGateExpected(),
  'The dev access gate is on dev deployments only (E2E_DEV_ACCESS_GATE=1 to force)',
);

/** A page in a context with no bypass and no cookies: a stranger's browser. */
async function withStranger(
  browser: Browser,
  run: (page: Page) => Promise<void>,
  cookies: { name: string; value: string }[] = [],
): Promise<void> {
  const context = await browser.newContext();
  try {
    if (cookies.length > 0) {
      await context.addCookies(
        cookies.map((cookie) => ({ ...cookie, url: getPublicBaseUrl() })),
      );
    }
    await run(await context.newPage());
  } finally {
    await context.close();
  }
}

const open = (page: Page, path: string) =>
  page.goto(publicSiteUrl(path), {
    timeout: PAGE_LOAD_TIMEOUT_MS,
    waitUntil: 'domcontentloaded',
  });

test.describe('Dev access gate', () => {
  test('a page without access goes to the gate, which remembers it', async ({
    browser,
  }) => {
    await withStranger(browser, async (page) => {
      await open(page, '/search?query=food');
      await expectDevAccessGate(page);
      const redirect = new URL(page.url()).searchParams.get('redirect') ?? '';
      expect(redirect).toMatch(/\/search\/?\?query=food$/);

      await open(page, '/');
      await expectDevAccessGate(page);
    });
  });

  test('an address without access gets the same answer, and a wrong code does not open the site', async ({
    browser,
  }) => {
    await withStranger(browser, async (page) => {
      await open(page, '/');
      await expectDevAccessGate(page);

      await page
        .getByTestId('dev-access-email')
        .fill(`e2e-no-access-${Date.now()}@example.com`);
      await page.getByTestId('dev-access-request-code').click();
      await expect(page.getByTestId('dev-access-code-step')).toBeVisible();

      await page.getByTestId('dev-access-code').fill('000000');
      await page.getByTestId('dev-access-verify-code').click();
      await expect(page.getByTestId('dev-access-error')).toBeVisible();

      await open(page, '/');
      await expectDevAccessGate(page);
    });
  });

  test('a forged grant cookie does not open the site', async ({ browser }) => {
    await withStranger(
      browser,
      async (page) => {
        await open(page, '/');
        await expectDevAccessGate(page);
      },
      [
        {
          name: DEV_ACCESS_COOKIE,
          value: `${Buffer.from(
            JSON.stringify({
              e: 'e2e@example.com',
              h: new URL(getPublicBaseUrl()).hostname,
              x: 4_102_444_800,
            }),
          ).toString('base64url')}.forged`,
        },
      ],
    );
  });

  test('the gate API refuses requests from another site', async ({
    playwright,
  }) => {
    const api = await playwright.request.newContext();
    try {
      const response = await api.post(
        publicSiteUrl('/api/dev-access/request-code'),
        {
          data: { email: 'e2e@example.com' },
          headers: { 'sec-fetch-site': 'cross-site' },
        },
      );
      expect(response.status()).toBe(403);
    } finally {
      await api.dispose();
    }
  });

  test('the e2e bypass header opens the site', async ({ page }) => {
    await open(page, '/');
    await expect(page).not.toHaveURL(isDevAccessGateUrl);
    await expect(page.getByTestId('dev-access-gate')).toHaveCount(0);
  });
});
