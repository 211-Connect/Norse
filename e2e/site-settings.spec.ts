import {
  expect,
  getSiteConfig,
  type SiteConfig,
  goHome,
  isV2SearchEnabled,
  test,
} from './helpers';
import { getCurrentTenant } from './fixtures/tenants';
import { baseURL } from '../playwright.config';
import { PAGE_LOAD_TIMEOUT_MS, SEARCH_NAV_TIMEOUT_MS } from './timeouts';

const tenant = getCurrentTenant();
const START = { location: 'Seattle', coords: '-122.3321,47.6062' };

function resultsUrl(): string {
  const base = baseURL.endsWith('/') ? baseURL : `${baseURL}/`;
  const url = new URL('en/search', base);
  url.searchParams.set('query', tenant.broadQuery);
  url.searchParams.set('query_type', 'text');
  url.searchParams.set('location', START.location);
  url.searchParams.set('coords', START.coords);
  return url.href;
}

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
    const feedback = page
      .locator('#app-header')
      .locator(`a[href="${config.header.feedbackUrl}"]`);
    if (config.featureFlags.showFeedbackButtonGlobal) {
      await expect(feedback.first()).toBeVisible();
    } else {
      await expect(feedback).toHaveCount(0);
    }
  });

  test('header favorites button uses the configured label when one is set', async ({
    page,
  }) => {
    const label = config.header.favoritesButtonLabel;
    if (!label) {
      test.info().annotations.push({
        type: 'not tested',
        description: 'No favorites label is set: the app text is a translation',
      });
      return;
    }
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

test.describe('Page follows the live site settings: results page location box', () => {
  test.skip(() => !isV2SearchEnabled(), 'v2 search is off on this site');

  test.beforeEach(async ({ page }) => {
    await page.goto(resultsUrl(), { waitUntil: 'domcontentloaded' });
    await page
      .getByRole('button', { name: /^(Change location|Add your location)/ })
      .first()
      .click({ timeout: SEARCH_NAV_TIMEOUT_MS });
  });

  test('location box placeholder is the configured one when set', async ({
    page,
  }) => {
    const placeholder = config.search.texts.locationInputPlaceholder;
    test.skip(!placeholder, 'No location placeholder is set');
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
    const miles = (config.search.radiusOptions as { value: number }[]).map(
      (option) => option.value,
    );
    test.skip(miles.length === 0, 'No radius choices are set');
    await page.locator('#distance-select-trigger').click();
    for (const value of miles) {
      await expect(
        page.getByRole('option', { name: new RegExp(`\\b${value}\\b`) }),
      ).toHaveCount(1);
    }
  });
});
