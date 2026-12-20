import {
  expect,
  getSiteConfig,
  type SiteConfig,
  goHome,
  isV2SearchEnabled,
  quickExit,
  resultsPageUrl,
  sitePath,
  siteUrl,
  test,
} from './helpers';
import en from '../public/locales/en/common.json' with { type: 'json' };
import { getCurrentTenantEnv } from './fixtures/tenants';
import { PAGE_LOAD_TIMEOUT_MS, SEARCH_NAV_TIMEOUT_MS } from './timeouts';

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
    await expect(logo).toHaveAttribute(
      'src',
      new RegExp(
        [config.brand.logoUrl, encodeURIComponent(config.brand.logoUrl)]
          .map((url) => url.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
          .join('|'),
      ),
    );
    await expect(logo).toHaveAttribute(
      'alt',
      new RegExp(config.brand.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')),
    );
  });

  test('the results tab title names the site', async ({ page }) => {
    await page.goto(resultsPageUrl(), { waitUntil: 'domcontentloaded' });
    const name: string = config.meta.title || config.brand.name;
    await expect(page).toHaveTitle(
      new RegExp(`${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`),
    );
  });

  test('header stays where the setting puts it', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 400 });
    await expect(page.locator('footer')).toBeAttached();
    await expect
      .poll(async () => {
        await page.mouse.wheel(0, 2000);
        return page.evaluate(() => window.scrollY);
      })
      .toBeGreaterThan(200);
    const header = page.locator('#app-header');
    if (config.header.position === 'sticky') {
      await expect(header).toBeInViewport();
    } else {
      await expect(header).not.toBeInViewport();
    }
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
      const link = page
        .locator('footer')
        .locator(`a[href$="${legal.href}"], a[href$="${legal.href}/"]`);
      if (tenantSettings[legal.key]?.enabled) {
        await expect(link).toBeVisible();
        expect(sitePath((await link.getAttribute('href'))!)).toBe(legal.href);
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
    if (config.header.safeExit?.enabled) {
      await expect(await quickExit(page)).toBeVisible();
    } else {
      await expect(page.locator('#app-header')).toBeVisible();
      await expect(page.locator('a[data-quick-exit]')).toHaveCount(0);
    }
  });

  test('search engines are told to skip the site when hide is on', async ({
    page,
  }) => {
    const robots = page.locator('meta[name="robots"]');
    if (config.noindex || getCurrentTenantEnv() === 'dev') {
      await expect(robots).toHaveAttribute('content', /noindex/);
    } else {
      await expect(page.locator('#app-header')).toBeVisible();
      await expect(
        page.locator('meta[name="robots"][content*="noindex"]'),
      ).toHaveCount(0);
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

test.describe('Page follows the live site settings: header and languages', () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await goHome(page);
  });

  test('language menu offers exactly the enabled languages', async ({
    page,
  }) => {
    const locales = config.i18n.locales as string[];
    const select = page.locator('#app-header').getByRole('combobox');
    if (locales.length < 2) {
      await expect(select).toHaveCount(0);
      return;
    }
    await expect(select).toBeVisible({ timeout: PAGE_LOAD_TIMEOUT_MS });
    await select.click();
    await expect(page.getByRole('option')).toHaveCount(locales.length);
  });

  test('feedback link shows in the header exactly when the global flag is on', async ({
    page,
  }) => {
    const [address] = config.header.feedbackUrl
      ? new URL(config.header.feedbackUrl).href.split('?')
      : [''];
    const feedback = page
      .locator('#app-header')
      .locator(`a[href^="${address}"]`);
    if (config.featureFlags.showFeedbackButtonGlobal) {
      expect(address, 'the feedback address is set').not.toBe('');
      await expect(feedback.first()).toBeVisible();
    } else {
      await expect(feedback).toHaveCount(0);
    }
  });

  test('header favorites button uses the configured label when one is set', async ({
    page,
  }) => {
    const label =
      config.header.favoritesButtonLabel?.trim() || en.header.my_stuff;
    await expect(
      page.locator('#app-header').getByText(label, { exact: true }).first(),
    ).toBeVisible();
  });
});

test.describe('Page follows the live site settings: search box', () => {
  test.skip(() => !isV2SearchEnabled(), 'v2 search is off on this site');

  test('search box title and example text are the configured ones', async ({
    page,
  }) => {
    await page.goto(siteUrl('find'));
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

test.describe('Page follows the live site settings: results page location box', () => {
  test.skip(() => !isV2SearchEnabled(), 'v2 search is off on this site');

  test.beforeEach(async ({ page }) => {
    await page.goto(resultsPageUrl(), { waitUntil: 'domcontentloaded' });
    await page
      .getByRole('button', { name: /^(Change location|Add your location)/ })
      .first()
      .click({ timeout: SEARCH_NAV_TIMEOUT_MS });
  });

  test('location box placeholder is the configured one when set', async ({
    page,
  }) => {
    const placeholder =
      config.search.texts.locationInputPlaceholder ??
      en.search.location_placeholder;
    await page
      .getByTestId('location-field')
      .getByTestId('search-clear-btn')
      .click();
    await expect(
      page.getByTestId('location-field').getByRole('combobox'),
    ).toHaveAttribute('placeholder', placeholder);
  });

  test('distance control offers the configured radius choices', async ({
    page,
  }) => {
    const configured = (config.search.radiusOptions as { value: number }[]).map(
      (option) => option.value,
    );
    const miles = configured.length > 0 ? configured : [15, 30, 45];
    await page.locator('#distance-select-trigger').click();
    for (const value of miles) {
      await expect(
        page.getByRole('option', { name: new RegExp(`\\b${value}\\b`) }),
      ).toHaveCount(1);
    }
  });
});
