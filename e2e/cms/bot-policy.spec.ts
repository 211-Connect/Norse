/**
 * The site's bot policy editor (docs/bot-policy.md): Site → SEO Settings →
 * Bots and crawlers. Changing one bot to Deny updates its verdict, the
 * change count and the robots.txt preview, which is built by the same code
 * as `/robots.txt` on an indexable host. (Dev hosts always serve
 * `Disallow: /`, so `/robots.txt` itself can't show it here; its rules are
 * unit-tested in tests/bot-policy.test.ts.)
 *
 * Where SEO settings are hidden (dev builds, PR #1399) the test asserts the
 * "production only" note and that the editor is absent; elsewhere it runs
 * the editor checks.
 *
 * Dev CMS only (never production), with the accounts in `./users.ts`.
 * Read-only: the editor is changed but never saved.
 */
import { type Page } from '@playwright/test';

import {
  CMS_ADMIN_PATH,
  expect,
  getCmsUserTenantIds,
  gotoCms,
  loginToCms,
  test,
} from '../helpers';
import { UI_SHELL_TIMEOUT_MS } from '../timeouts';
import { CMS_SUPER_ADMIN, CMS_TENANT_ADMIN, cmsSkipReason } from './users';

test.skip(!!cmsSkipReason, cmsSkipReason);

/** Allowed by the Default, with its own robots.txt token. */
const BOT = 'BING_CRAWLER';
const ROBOTS_LINE = 'User-Agent: bingbot';

/** The current tenant's id: the tenant-admin's only tenant. */
async function currentTenantId(page: Page): Promise<string> {
  await loginToCms(page, CMS_TENANT_ADMIN);
  const tenantIds = await getCmsUserTenantIds(page);
  expect(tenantIds, `${CMS_TENANT_ADMIN.email} has one tenant`).toHaveLength(1);
  return tenantIds[0];
}

test('denying a bot updates its verdict and the robots.txt preview', async ({
  page,
}) => {
  const tenantId = await currentTenantId(page);
  await loginToCms(page, CMS_SUPER_ADMIN);
  await gotoCms(page, `${CMS_ADMIN_PATH}/collections/tenants/${tenantId}`);

  const editor = page.getByTestId('bot-policy');
  const unavailableNote = page.getByText(
    'SEO settings are available in production only',
  );
  await expect(editor.or(unavailableNote)).toBeVisible({
    timeout: UI_SHELL_TIMEOUT_MS,
  });
  if (await unavailableNote.isVisible()) {
    await expect(editor).toHaveCount(0);
    return;
  }

  await editor.getByRole('button', { name: /robots\.txt preview/ }).click();
  const preview = editor.getByTestId('bot-policy-robots-preview');
  await expect(preview).toContainText('User-Agent: *');
  await expect(
    preview,
    `${BOT} must be allowed on this dev site for this test`,
  ).not.toContainText(ROBOTS_LINE);

  await editor.getByRole('searchbox', { name: 'Find a bot' }).fill(BOT);
  const row = editor.getByTestId(`bot-policy-bot-${BOT}`);
  await expect(row.getByTestId('bot-policy-verdict')).toHaveText('Allowed');

  await row
    .getByRole('radiogroup', { name: BOT })
    .getByRole('radio', { name: 'Deny' })
    .click();

  await expect(row.getByTestId('bot-policy-verdict')).toHaveText('Denied');
  await expect(row.getByTestId('bot-policy-reason')).toHaveText(
    'Set to deny for this site',
  );
  await expect(preview).toContainText(ROBOTS_LINE);
  await expect(
    editor.getByRole('button', { name: /^Clear \d+ change/ }),
  ).toBeVisible();
});
