import {
  expect,
  getSiteConfig,
  type SiteConfig,
  goHome,
  isV2SearchEnabled,
  test,
} from './helpers';
import { PAGE_LOAD_TIMEOUT_MS } from './timeouts';

let config: SiteConfig;

test.beforeAll(() => {
  config = getSiteConfig();
});

const LEGAL_PAGES = [
  { key: 'privacyPolicyPage', href: '/legal/privacy-policy' },
  { key: 'termsOfUsePage', href: '/legal/terms-of-use' },
  { key: 'accessibilityPage', href: '/legal/accessibility' },
] as const;

test.describe('Page follows the live site settings: whole site', () => {
  test.beforeEach(async ({ page }) => {
    await goHome(page);
  });

  test('page title and description are the configured ones', async ({
    page,
  }) => {
    await expect(page).toHaveTitle(config.meta.title);
    await expect(page.locator('meta[name="description"]')).toHaveAttribute(
      'content',
      config.meta.description,
    );
  });

  test('favicon and share image are the configured files', async ({ page }) => {
    await expect(page.locator('link[rel~="icon"]').first()).toHaveAttribute(
      'href',
      config.brand.faviconUrl,
    );
    await expect(page.locator('meta[property="og:image"]')).toHaveAttribute(
      'content',
      config.brand.openGraphUrl,
    );
  });

  test('header shows the configured logo and site name', async ({ page }) => {
    const logo = page.locator('header').first().getByRole('img').first();
    await expect(logo).toHaveAttribute('src', config.brand.logoUrl);
    await expect(logo).toHaveAttribute(
      'alt',
      new RegExp(config.brand.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')),
    );
  });

  test('header stays where the setting puts it', async ({ page }) => {
    const position = await page
      .locator('header')
      .first()
      .evaluate((header) => getComputedStyle(header).position);
    expect(position).toBe(
      config.header.position === 'sticky' ? 'sticky' : 'static',
    );
  });

  test('header custom menu items link to their configured address', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    const nav = page.getByRole('navigation', { name: 'Primary' });
    for (const item of config.header.customMenu as {
      name: string;
      href: string;
    }[]) {
      await expect(nav.getByRole('link', { name: item.name })).toHaveAttribute(
        'href',
        item.href,
      );
    }
  });

  test('footer custom menu items link to their configured address', async ({
    page,
  }) => {
    const footer = page.locator('footer');
    for (const item of config.footer.customMenu as {
      name: string;
      href: string;
    }[]) {
      await expect(
        footer.getByRole('link', { name: item.name }),
      ).toHaveAttribute('href', item.href);
    }
  });

  for (const legal of LEGAL_PAGES) {
    test(`footer link to ${legal.href} follows its enabled setting`, async ({
      page,
    }) => {
      const tenantSettings = config.pages ?? {};
      const link = page.locator('footer').locator(`a[href$="${legal.href}"]`);
      if (tenantSettings[legal.key]?.enabled) {
        await expect(link).toBeVisible();
        if (tenantSettings[legal.key].title) {
          await expect(link).toHaveText(tenantSettings[legal.key].title);
        }
      } else {
        await expect(link).toHaveCount(0);
      }
    });
  }

  test('quick exit shows exactly when the setting is on', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const exit = page.getByTestId('quick-exit-floating');
    if (config.header.safeExit?.enabled) {
      await expect(exit).toBeVisible();
    } else {
      await expect(exit).toHaveCount(0);
    }
  });

  test('search engines are told to skip the site when hide is on', async ({
    page,
  }) => {
    const robots = page.locator('meta[name="robots"]');
    if (config.noindex) {
      await expect(robots).toHaveAttribute('content', /noindex/);
    } else {
      test.info().annotations.push({
        type: 'not tested',
        description:
          'Hide is off: a dev host is hidden from search engines by its own rule, so absence cannot be checked on dev',
      });
    }
  });

  test('each active alert shows its text and its link', async ({ page }) => {
    for (const alert of config.alerts as {
      text: string;
      buttonText?: string;
      url?: string;
    }[]) {
      await expect(
        page.getByText(alert.text, { exact: true }).first(),
      ).toBeVisible();
      if (alert.buttonText && alert.url) {
        await expect(
          page.getByRole('link', { name: alert.buttonText }).first(),
        ).toHaveAttribute('href', alert.url);
      }
    }
  });

  test('home page shows the topics heading and every configured topic', async ({
    page,
  }) => {
    if (config.topics.customHeading) {
      await expect(
        page.getByRole('heading', {
          name: config.topics.customHeading,
          exact: true,
        }),
      ).toBeVisible();
    }
    for (const topic of config.topics.list as { name: string }[]) {
      await expect(
        page.getByRole('heading', { name: topic.name, exact: true }),
      ).toBeVisible({ timeout: PAGE_LOAD_TIMEOUT_MS });
    }
  });
});

test.describe('Page follows the live site settings: search box', () => {
  test.skip(() => !isV2SearchEnabled(), 'v2 search is off on this site');

  test('search box title and example text are the configured ones', async ({
    page,
  }) => {
    await page.goto('/find');
    await page.getByTestId('landing-input').click();
    const { title, queryInputPlaceholder } = config.search.texts;
    if (title) {
      await expect(page.getByTestId('landing-header')).toContainText(title);
    }
    const input = page.getByTestId('landing-input');
    if (queryInputPlaceholder) {
      await expect(input).toHaveAttribute('placeholder', queryInputPlaceholder);
    } else {
      await expect(input).toHaveAttribute('placeholder', /.+/);
    }
  });
});
