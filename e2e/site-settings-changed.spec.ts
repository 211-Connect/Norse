import type { Page } from '@playwright/test';

import {
  type ConfigChange,
  expect,
  expectKnownProductFault,
  expectPageUrl,
  getResultCards,
  getSiteConfig,
  goHome,
  isSearchResultsListUrl,
  isV2SearchEnabled,
  openFilters,
  overrideSiteConfig,
  quickExit,
  resultsPageUrl,
  type SiteConfig,
  sitePath,
  siteUrl,
  test,
} from './helpers';
import { getCurrentTenant } from './fixtures/tenants';
import {
  ASYNC_UI_TIMEOUT_MS,
  PAGE_LOAD_TIMEOUT_MS,
  SEARCH_NAV_TIMEOUT_MS,
} from './timeouts';

const WIDE = { width: 1280, height: 800 };
const PHONE = { width: 390, height: 844 };
const NO_RESULTS_QUERY = 'zzqxzzqxzzqx';
const LOCAL_FAVORITES_STORAGE_KEY = 'local-favorites';

let config: SiteConfig;

test.beforeAll(() => {
  config = getSiteConfig();
});

async function openHome(page: Page) {
  await goHome(page);
}

function footerLink(page: Page, path: string) {
  return page.locator(`footer a[href$="${path}"], footer a[href$="${path}/"]`);
}

async function scrollDown(page: Page) {
  await expect
    .poll(async () => {
      await page.mouse.wheel(0, 2000);
      return page.evaluate(() => window.scrollY);
    })
    .toBeGreaterThan(200);
}

async function openResults(page: Page, query?: string) {
  await page.goto(resultsPageUrl(query), { waitUntil: 'domcontentloaded' });
}

/**
 * Loads a page with `show` applied and checks the visitor sees it, then loads
 * it with `hide` applied and checks it is gone. Both values are set by the
 * test, so the check is not empty on a site whose live value is either one.
 */
async function showThenHide(
  page: Page,
  open: (page: Page) => Promise<void>,
  states: {
    show: ConfigChange;
    hide: ConfigChange;
    shown: () => Promise<void>;
    hidden: () => Promise<void>;
  },
) {
  const change = await overrideSiteConfig(page, states.show);
  await open(page);
  await states.shown();
  change(states.hide);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await states.hidden();
}

test.describe('Page follows a changed setting: home page', () => {
  test('row 7: an alert shows its text and link, and none shows nothing', async ({
    page,
  }) => {
    const banner = page.getByText('ZZ closure notice', { exact: true });
    await showThenHide(page, openHome, {
      show: (c) => {
        c.alerts = [
          {
            text: 'ZZ closure notice',
            buttonText: 'ZZ details',
            url: 'https://example.org/zz-closure',
          },
        ];
      },
      hide: (c) => {
        c.alerts = [];
      },
      shown: async () => {
        await expect(banner).toBeVisible();
        await expect(
          page.getByRole('link', { name: 'ZZ details' }),
        ).toHaveAttribute('href', 'https://example.org/zz-closure');
      },
      hidden: async () => {
        await expect(
          page.getByTestId('landing-header').or(page.locator('main')).first(),
        ).toBeVisible();
        await expect(banner).toHaveCount(0);
      },
    });
  });

  test('row 8: providers show their link and heading, and none shows no strip', async ({
    page,
  }) => {
    const link = page.locator('a[href="https://example.org/zz-provider"]');
    await showThenHide(page, openHome, {
      show: (c) => {
        c.providers = [
          { name: 'ZZ Provider', href: 'https://example.org/zz-provider' },
        ];
        c.providersCustomHeading = 'ZZ funders';
      },
      hide: (c) => {
        c.providers = [];
        c.providersCustomHeading = '';
      },
      shown: async () => {
        await expect(
          page.getByText('ZZ funders', { exact: true }),
        ).toBeVisible();
        await expect(link).toHaveCount(1);
      },
      hidden: async () => {
        await expect(page.locator('main')).toBeVisible();
        await expect(page.getByText('ZZ funders', { exact: true })).toHaveCount(
          0,
        );
        await expect(link).toHaveCount(0);
      },
    });
  });

  test('row 9: the hero picture shows when set and is gone when not', async ({
    page,
  }) => {
    const hero = page.locator(
      `img[src*="${encodeURIComponent(config.heroUrl)}"]`,
    );
    const heroSection = page.locator('div:has(> [role="search"])');
    await showThenHide(page, openHome, {
      show: (c) => {
        c.heroUrl = config.heroUrl;
      },
      hide: (c) => {
        c.heroUrl = '';
      },
      shown: async () => {
        await expect(hero).toHaveCount(1);
      },
      hidden: async () => {
        await expect(heroSection).toBeVisible();
        if (isV2SearchEnabled()) {
          await expect(hero).toHaveCount(0);
          return;
        }
        await expectKnownProductFault(
          () => expect(heroSection.locator('> img')).toHaveCount(0),
          'row 9: v1 has no design without a hero picture and renders an empty image (hero-section.tsx)',
          /Expected:\s*0[\s\S]*Received:\s*1/,
        );
      },
    });
  });

  test('row 10: an item shows the highlights section, none shows no section', async ({
    page,
  }) => {
    const title = page.getByText('ZZ featured', { exact: true });
    await showThenHide(page, openHome, {
      show: (c) => {
        c.highlights = {
          sectionTitle: 'ZZ featured',
          items: [{ title: 'ZZ item title', description: 'ZZ item text' }],
        };
      },
      hide: (c) => {
        c.highlights = { sectionTitle: 'ZZ featured', items: [] };
      },
      shown: async () => {
        await expect(title).toBeVisible();
        await expect(page.getByText('ZZ item title')).toBeVisible();
      },
      hidden: async () => {
        await expect(page.locator('main')).toBeVisible();
        await expect(title).toHaveCount(0);
      },
    });
  });

  test('row 11: a topic shows as a tile under the configured heading', async ({
    page,
  }) => {
    const change = await overrideSiteConfig(page, (c) => {
      c.topics.customHeading = 'ZZ browse';
      c.topics.list = [
        {
          name: 'ZZ Topic',
          subtopics: [{ name: 'ZZ Sub', queryType: 'text', query: 'zz' }],
        },
      ];
    });
    await openHome(page);
    await expect(
      page.getByRole('heading', { name: 'ZZ browse', exact: true }),
    ).toBeVisible({ timeout: PAGE_LOAD_TIMEOUT_MS });
    await expect(
      page.getByRole('heading', { name: 'ZZ Topic', exact: true }),
    ).toBeVisible();
    change((c) => {
      c.topics.customHeading = '';
      c.topics.list = [];
    });
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(page.locator('main')).toBeVisible();
    await expect(
      page.getByRole('heading', { name: 'ZZ Topic', exact: true }),
    ).toHaveCount(0);
  });

  test('row 13: the tour button shows when its flag is on and not when off', async ({
    page,
  }) => {
    const tour = page.getByRole('button', { name: /take a tour/i });
    await showThenHide(page, openHome, {
      show: (c) => {
        c.featureFlags.showHomePageTour = true;
      },
      hide: (c) => {
        c.featureFlags.showHomePageTour = false;
      },
      shown: async () => {
        await expect(tour).toBeVisible();
      },
      hidden: async () => {
        await expect(page.locator('main')).toBeVisible();
        await expect(tour).toHaveCount(0);
      },
    });
  });
});

test.describe('Page follows a changed setting: header, footer and languages', () => {
  test('row 42: the site name names the header logo link, and the footer copyright when none is set', async ({
    page,
  }) => {
    await page.setViewportSize(WIDE);
    await overrideSiteConfig(page, (c) => {
      c.footer.copyright = '';
      c.brand.name = 'ZZ 211';
    });
    await openHome(page);
    await expect(page.locator('footer')).toContainText('ZZ 211');
    await expect(
      page
        .locator('#app-header')
        .getByRole('link', { name: 'ZZ 211 home page' })
        .first(),
    ).toBeVisible();
  });

  test('row 51: a sticky header stays on screen when scrolled, a static one leaves', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 400 });
    const header = page.locator('#app-header');
    const open = async () => {
      await expect(header.getByText('ZZ saved', { exact: true })).toBeVisible({
        timeout: PAGE_LOAD_TIMEOUT_MS,
      });
      await scrollDown(page);
    };
    await showThenHide(page, openHome, {
      show: (c) => {
        c.header.position = 'sticky';
        c.header.favoritesButtonLabel = 'ZZ saved';
      },
      hide: (c) => {
        c.header.position = 'static';
        c.header.favoritesButtonLabel = 'ZZ saved';
      },
      shown: async () => {
        await open();
        await expect(header).toBeInViewport();
      },
      hidden: async () => {
        await page.evaluate(() => window.scrollTo(0, 0));
        await open();
        await expect(header).not.toBeInViewport();
      },
    });
  });

  test('row 50: two text sizes show the toggle, one shows none', async ({
    page,
  }) => {
    await page.setViewportSize(WIDE);
    const toggle = page.getByLabel('Font size toggle');
    await showThenHide(page, openHome, {
      show: (c) => {
        c.accessibility.fontSize.allowedValues = ['1rem', '1.5rem'];
      },
      hide: (c) => {
        c.accessibility.fontSize.allowedValues = ['1rem'];
      },
      shown: async () => {
        await expect(toggle).toBeVisible();
      },
      hidden: async () => {
        await expect(page.locator('#app-header')).toBeVisible();
        await expect(toggle).toHaveCount(0);
      },
    });
  });

  test('row 52: a custom menu item and the home address follow the setting', async ({
    page,
  }) => {
    await page.setViewportSize(WIDE);
    await overrideSiteConfig(page, (c) => {
      c.header.customMenu = [
        { name: 'ZZ menu', href: 'https://example.org/zz-menu' },
      ];
      c.header.customHomeUrl = 'https://example.org/zz-home';
    });
    await openHome(page);
    await expect(
      page
        .getByRole('navigation', { name: 'Primary' })
        .getByRole('link', { name: 'ZZ menu' }),
    ).toHaveAttribute('href', 'https://example.org/zz-menu');
    await expect(
      page.locator('header a[href="https://example.org/zz-home"]').first(),
    ).toBeVisible();
  });

  test('row 53: the saved-items button uses the configured label', async ({
    page,
  }) => {
    await page.setViewportSize(WIDE);
    await overrideSiteConfig(page, (c) => {
      c.header.favoritesButtonLabel = 'ZZ saved';
    });
    await openHome(page);
    await expect(
      page.locator('#app-header').getByText('ZZ saved', { exact: true }),
    ).toBeVisible();
  });

  test('row 55: the feedback link shows with its label and address, or not at all', async ({
    page,
  }) => {
    await page.setViewportSize(WIDE);
    const label = page
      .locator('#app-header')
      .getByText('ZZ feedback', { exact: true });
    await showThenHide(page, openHome, {
      show: (c) => {
        c.featureFlags.showFeedbackButtonGlobal = true;
        c.header.feedbackButtonLabel = 'ZZ feedback';
        c.header.feedbackUrl = 'https://example.org/zz-feedback';
      },
      hide: (c) => {
        c.featureFlags.showFeedbackButtonGlobal = false;
        c.header.feedbackButtonLabel = 'ZZ feedback';
        c.header.feedbackUrl = 'https://example.org/zz-feedback';
      },
      shown: async () => {
        await expect(label).toBeVisible();
        await expect(
          page
            .locator('#app-header a[href^="https://example.org/zz-feedback"]')
            .first(),
        ).toBeVisible();
      },
      hidden: async () => {
        await expect(page.locator('#app-header')).toBeVisible();
        await expect(label).toHaveCount(0);
      },
    });
  });

  for (const viewport of [PHONE, WIDE]) {
    test(`row 56: the quick exit shows its text and address, or not at all, at ${viewport.width}`, async ({
      page,
    }) => {
      await page.setViewportSize(viewport);
      await showThenHide(page, openHome, {
        show: (c) => {
          c.header.safeExit = {
            enabled: true,
            text: 'ZZ exit',
            url: 'https://example.org/zz-exit',
          };
        },
        hide: (c) => {
          c.header.safeExit = {
            enabled: false,
            text: 'ZZ exit',
            url: 'https://example.org/zz-exit',
          };
        },
        shown: async () => {
          const exit = await quickExit(page);
          await expect(exit).toBeVisible();
          await expect(exit).toHaveAttribute(
            'href',
            'https://example.org/zz-exit',
          );
          await expect(exit).toContainText('ZZ exit');
        },
        hidden: async () => {
          await expect(page.locator('main')).toBeVisible();
          await expect(page.locator('a[data-quick-exit]')).toHaveCount(0);
        },
      });
    });
  }

  test('row 57: the footer shows the configured copyright, disclaimer and links', async ({
    page,
  }) => {
    await overrideSiteConfig(page, (c) => {
      c.footer.copyright = 'ZZ copyright';
      c.footer.disclaimer = 'ZZ disclaimer';
      c.footer.customMenu = [
        { name: 'ZZ footer link', href: 'https://example.org/zz-footer' },
      ];
    });
    await openHome(page);
    const footer = page.locator('footer');
    await expect(footer).toContainText('ZZ copyright');
    await expect(footer).toContainText('ZZ disclaimer');
    await expect(
      footer.getByRole('link', { name: 'ZZ footer link' }),
    ).toHaveAttribute('href', 'https://example.org/zz-footer');
  });

  test('row 58: an enabled legal page shows its title, a disabled one shows no footer link', async ({
    page,
  }) => {
    const terms = footerLink(page, '/legal/terms-of-use');
    await showThenHide(page, openHome, {
      show: (c) => {
        c.pages.termsOfUsePage = { enabled: true, title: 'ZZ terms' };
      },
      hide: (c) => {
        c.pages.termsOfUsePage = { enabled: false, title: 'ZZ terms' };
      },
      shown: async () => {
        await expect(terms).toHaveText('ZZ terms');
        expect(sitePath((await terms.getAttribute('href'))!)).toBe(
          '/legal/terms-of-use',
        );
      },
      hidden: async () => {
        await expect(page.locator('footer')).toBeVisible();
        await expect(terms).toHaveCount(0);
      },
    });
  });

  test('row 59 and 62: the sitemap link shows with landing pages on and goes when the site is hidden', async ({
    page,
  }) => {
    const sitemap = footerLink(page, '/sitemap');
    await showThenHide(page, openHome, {
      show: (c) => {
        c.featureFlags.enableLandingPages = true;
        c.noindex = false;
      },
      hide: (c) => {
        c.featureFlags.enableLandingPages = true;
        c.noindex = true;
      },
      shown: async () => {
        await expect(sitemap).toHaveCount(1);
      },
      hidden: async () => {
        await expect(page.locator('footer')).toBeVisible();
        await expect(sitemap).toHaveCount(0);
      },
    });
  });

  test('row 59: the sitemap link is gone with landing pages off', async ({
    page,
  }) => {
    const sitemap = footerLink(page, '/sitemap');
    await showThenHide(page, openHome, {
      show: (c) => {
        c.featureFlags.enableLandingPages = true;
        c.noindex = false;
      },
      hide: (c) => {
        c.featureFlags.enableLandingPages = false;
        c.noindex = false;
        const guides = (c as { guides?: { enabled?: boolean } }).guides;
        if (guides) guides.enabled = false;
      },
      shown: async () => {
        await expect(sitemap).toHaveCount(1);
      },
      hidden: async () => {
        await expect(page.locator('footer')).toBeVisible();
        await expect(sitemap).toHaveCount(0);
      },
    });
  });

  test('row 61: two languages show a menu with two entries, one shows no menu', async ({
    page,
  }) => {
    await page.setViewportSize(WIDE);
    const select = page.locator('#app-header').getByRole('combobox');
    await showThenHide(page, openHome, {
      show: (c) => {
        c.i18n.locales = ['en', 'es'];
      },
      hide: (c) => {
        c.i18n.locales = ['en'];
      },
      shown: async () => {
        await select.click();
        await expect(page.getByRole('option')).toHaveCount(2);
      },
      hidden: async () => {
        await expect(page.locator('#app-header')).toBeVisible();
        await expect(select).toHaveCount(0);
      },
    });
  });
});

test.describe('Page follows a changed setting: results page', () => {
  test.skip(() => !isV2SearchEnabled(), 'v2 search is off on this site');

  test('row 32: the card shows only the configured blocks, in order', async ({
    page,
  }) => {
    await overrideSiteConfig(page, (c) => {
      c.search.cardLayout = [
        { componentId: 'resourceName' },
        { componentId: 'description' },
      ];
    });
    await openResults(page);
    const card = getResultCards(page).first();
    await expect(card).toBeVisible({ timeout: SEARCH_NAV_TIMEOUT_MS });
    await expect
      .poll(
        () =>
          card
            .locator('[data-component-id]')
            .evaluateAll((nodes) =>
              nodes.map((node) => node.getAttribute('data-component-id')),
            ),
        { timeout: SEARCH_NAV_TIMEOUT_MS },
      )
      .toEqual(['resourceName', 'description']);
  });

  test('row 35: the details link uses the configured text', async ({
    page,
  }) => {
    await overrideSiteConfig(page, (c) => {
      c.search.texts = { ...c.search.texts, viewDetailsText: 'ZZ open' };
    });
    await openResults(page);
    await expect(
      page.locator('a[href*="/search/"]', { hasText: 'ZZ open' }).first(),
    ).toBeVisible({ timeout: SEARCH_NAV_TIMEOUT_MS });
  });

  test('row 34: the service name line shows with the flag on and not with it off', async ({
    page,
  }) => {
    const line = page.locator('[data-component-id="serviceName"]');
    await showThenHide(page, openResults, {
      show: (c) => {
        c.featureFlags.showSearchAndResourceServiceName = true;
      },
      hide: (c) => {
        c.featureFlags.showSearchAndResourceServiceName = false;
      },
      shown: async () => {
        await expect(line.first()).toBeVisible({
          timeout: SEARCH_NAV_TIMEOUT_MS,
        });
      },
      hidden: async () => {
        await expect(getResultCards(page).first()).toBeVisible({
          timeout: SEARCH_NAV_TIMEOUT_MS,
        });
        await expect(line).toHaveCount(0);
      },
    });
  });

  test('row 36: the no-results card shows the configured title and text', async ({
    page,
  }) => {
    await overrideSiteConfig(page, (c) => {
      c.search.texts = {
        ...c.search.texts,
        noResultsTitle: 'ZZ nothing here',
        noResultsFallbackText: 'ZZ call us',
      };
    });
    await openResults(page, NO_RESULTS_QUERY);
    const card = page.getByTestId('no-results-card');
    await expect(card).toContainText('ZZ nothing here', {
      timeout: SEARCH_NAV_TIMEOUT_MS,
    });
    await expect(card).toContainText('ZZ call us');
  });

  test('row 47: the no-results card offers the configured phone number, or no call button', async ({
    page,
  }) => {
    const call = page.getByTestId('no-results-card').locator('a[href^="tel:"]');
    await showThenHide(page, (p) => openResults(p, NO_RESULTS_QUERY), {
      show: (c) => {
        c.contact.number = '555-0100';
      },
      hide: (c) => {
        c.contact.number = '';
      },
      shown: async () => {
        await expect(call).toHaveAttribute('href', /555-?0100/, {
          timeout: SEARCH_NAV_TIMEOUT_MS,
        });
      },
      hidden: async () => {
        await expect(page.getByTestId('no-results-card')).toBeVisible({
          timeout: SEARCH_NAV_TIMEOUT_MS,
        });
        await expect(call).toHaveCount(0);
      },
    });
  });

  test('row 31: the open filters show the age field with the age flag on', async ({
    page,
  }) => {
    await page.setViewportSize(WIDE);
    await overrideSiteConfig(page, (c) => {
      c.featureFlags.showAgeFilter = true;
    });
    await openResults(page);
    const panel = await openFilters(page);
    await expect(getResultCards(page).first()).toBeVisible({
      timeout: SEARCH_NAV_TIMEOUT_MS,
    });
    await expect(panel.getByRole('spinbutton').first()).toBeVisible();
  });

  test('row 31: the age field in the open filters has the accessible name "Filter by age"', async ({
    page,
  }) => {
    await page.setViewportSize(WIDE);
    await overrideSiteConfig(page, (c) => {
      c.featureFlags.showAgeFilter = true;
    });
    await openResults(page);
    const panel = await openFilters(page);
    await expect(getResultCards(page).first()).toBeVisible({
      timeout: SEARCH_NAV_TIMEOUT_MS,
    });
    await expect(panel.getByRole('spinbutton').first()).toBeVisible();
    await expectKnownProductFault(
      () =>
        expect(
          panel.getByRole('spinbutton', {
            name: /filter by age|filtrar por edad/i,
          }),
        ).toBeVisible(),
      'row 31: the age input in the filter dialog has no accessible name (its label with htmlFor does not name it)',
      /element\(s\) not found/,
    );
  });

  test('row 64: the share menu enables SMS when a provider is set and disables it when not', async ({
    page,
  }) => {
    await page.setViewportSize(WIDE);
    const sms = page
      .getByTestId('share-dialog')
      .getByRole('button', { name: 'SMS' });
    const openShare = async () => {
      await page
        .getByTestId('share-btn')
        .first()
        .click({ timeout: SEARCH_NAV_TIMEOUT_MS });
    };
    await showThenHide(page, openResults, {
      show: (c) => {
        c.sms = { provider: 'Twilio' };
      },
      hide: (c) => {
        c.sms = null;
      },
      shown: async () => {
        await openShare();
        await expect(sms).toBeEnabled();
      },
      hidden: async () => {
        await openShare();
        await expect(sms).toBeDisabled();
      },
    });
  });
});

async function openFind(page: Page) {
  await page.goto(siteUrl('find'), { waitUntil: 'domcontentloaded' });
  await page
    .getByTestId('landing-input')
    .click({ timeout: SEARCH_NAV_TIMEOUT_MS });
}

test.describe('Page follows a changed setting: find page and search boxes', () => {
  test.skip(() => !isV2SearchEnabled(), 'v2 search is off on this site');

  test('row 1: the search box title is the configured one, and the default when blank', async ({
    page,
  }) => {
    const header = page.getByTestId('landing-header');
    await showThenHide(page, openFind, {
      show: (c) => {
        c.search.texts = { ...c.search.texts, title: 'ZZ title' };
      },
      hide: (c) => {
        c.search.texts = { ...c.search.texts, title: '' };
      },
      shown: async () => {
        await expect(header).toContainText('ZZ title');
      },
      hidden: async () => {
        await expect(page.getByTestId('landing-input')).toBeVisible();
        await expect(header).not.toContainText('ZZ title');
      },
    });
  });

  test('row 2: the search box example text is the configured one, and the default when blank', async ({
    page,
  }) => {
    const input = page.getByTestId('landing-input');
    await showThenHide(page, openFind, {
      show: (c) => {
        c.search.texts = {
          ...c.search.texts,
          queryInputPlaceholder: 'ZZ example',
        };
      },
      hide: (c) => {
        c.search.texts = { ...c.search.texts, queryInputPlaceholder: '' };
      },
      shown: async () => {
        await expect(input).toHaveAttribute('placeholder', 'ZZ example');
      },
      hidden: async () => {
        await page.getByTestId('landing-input').click();
        await expect(input).toHaveAttribute('placeholder', /.+/);
        await expect(input).not.toHaveAttribute('placeholder', 'ZZ example');
      },
    });
  });

  test('row 6: a ready-made suggestion shows in the search box dropdown, and none shows no entry', async ({
    page,
  }) => {
    const entry = page.getByText('ZZ help', { exact: true });
    await showThenHide(page, openFind, {
      show: (c) => {
        c.suggestions = [{ value: 'ZZ help', taxonomies: 'BD-1800' }];
      },
      hide: (c) => {
        c.suggestions = [];
      },
      shown: async () => {
        await page.getByTestId('landing-input').fill('ZZ he');
        await expect(entry.first()).toBeVisible({
          timeout: SEARCH_NAV_TIMEOUT_MS,
        });
      },
      hidden: async () => {
        await page.getByTestId('landing-input').click();
        await page.getByTestId('landing-input').fill('ZZ he');
        await expect(page.getByTestId('landing-input')).toHaveValue('ZZ he');
        await expect(entry).toHaveCount(0);
      },
    });
  });

  test('row 27: the emergency line shows the configured hotline', async ({
    page,
  }) => {
    const line = page.locator('a[href="tel:555-0100"], a[href="tel:5550100"]');
    await showThenHide(page, openFind, {
      show: (c) => {
        c.search.hotlines = [{ label: 'ZZ line', number: '555-0100' }];
      },
      hide: (c) => {
        c.search.hotlines = [];
      },
      shown: async () => {
        await expect(line.first()).toBeAttached({
          timeout: SEARCH_NAV_TIMEOUT_MS,
        });
      },
      hidden: async () => {
        await expect(page.getByTestId('landing-input')).toBeVisible();
        await expect(line).toHaveCount(0);
      },
    });
  });

  test('row 16: the distance control offers exactly the configured miles', async ({
    page,
  }) => {
    await overrideSiteConfig(page, (c) => {
      c.search.radiusOptions = [{ value: 3 }, { value: 7 }];
    });
    await openResults(page);
    await page
      .getByRole('button', { name: /^(Change location|Add your location)/ })
      .first()
      .click({ timeout: SEARCH_NAV_TIMEOUT_MS });
    await page.locator('#distance-select-trigger').click();
    const options = page.getByRole('option');
    await expect(options.filter({ hasText: /\b3\b/ })).toHaveCount(1);
    await expect(options.filter({ hasText: /\b7\b/ })).toHaveCount(1);
    await expect(options.filter({ hasText: /\b(10|25|50|100)\b/ })).toHaveCount(
      0,
    );
  });

  test('row 3: the location box example text is the configured one, and gone when blank', async ({
    page,
  }) => {
    const box = () => page.getByTestId('location-field').getByRole('combobox');
    const openBox = async () => {
      await page
        .getByRole('button', { name: /^(Change location|Add your location)/ })
        .first()
        .click({ timeout: SEARCH_NAV_TIMEOUT_MS });
      await page
        .getByTestId('location-field')
        .getByTestId('search-clear-btn')
        .click();
    };
    await showThenHide(page, openResults, {
      show: (c) => {
        c.search.texts = {
          ...c.search.texts,
          locationInputPlaceholder: 'ZZ place',
        };
      },
      hide: (c) => {
        c.search.texts = { ...c.search.texts, locationInputPlaceholder: '' };
      },
      shown: async () => {
        await openBox();
        await expect(box()).toHaveAttribute('placeholder', 'ZZ place');
      },
      hidden: async () => {
        await openBox();
        await expect(box()).toBeVisible();
        await expect(box()).not.toHaveAttribute('placeholder', 'ZZ place');
      },
    });
  });

  test('row 15: the use-my-location button shows on a computer with its flag on and not with it off', async ({
    page,
  }) => {
    await page.setViewportSize(WIDE);
    const button = page.getByRole('button', {
      name: /use my (current )?location/i,
    });
    const openBox = async () => {
      await page
        .getByRole('button', { name: /^(Change location|Add your location)/ })
        .first()
        .click({ timeout: SEARCH_NAV_TIMEOUT_MS });
      await expect(page.getByTestId('location-field')).toBeVisible();
    };
    await showThenHide(page, openResults, {
      show: (c) => {
        c.featureFlags.showUseMyLocationButtonOnDesktop = true;
      },
      hide: (c) => {
        c.featureFlags.showUseMyLocationButtonOnDesktop = false;
      },
      shown: async () => {
        await openBox();
        await expect(button.first()).toBeVisible();
      },
      hidden: async () => {
        await openBox();
        await expect(button).toHaveCount(0);
      },
    });
  });

  test('row 54: a signed-out heart click asks for sign-in with the flag on and saves on the device with it off', async ({
    page,
  }) => {
    const heart = page.getByTestId('favorite-btn').first();
    const signedOut = async () => {
      await expect(heart).toHaveAttribute(
        'data-session-status',
        'unauthenticated',
        {
          timeout: SEARCH_NAV_TIMEOUT_MS,
        },
      );
    };
    await showThenHide(page, openResults, {
      show: (c) => {
        c.featureFlags.requireAuthenticationForFavorites = true;
      },
      hide: (c) => {
        c.featureFlags.requireAuthenticationForFavorites = false;
      },
      shown: async () => {
        await signedOut();
        await expect(async () => {
          await heart.click();
          await expect(page.getByRole('dialog')).toBeVisible({
            timeout: ASYNC_UI_TIMEOUT_MS,
          });
        }).toPass({ timeout: SEARCH_NAV_TIMEOUT_MS });
      },
      hidden: async () => {
        await signedOut();
        await expect(async () => {
          await heart.click();
          const saved = await page.evaluate(
            (key) => window.localStorage.getItem(key),
            LOCAL_FAVORITES_STORAGE_KEY,
          );
          expect(saved).toMatch(/\w/);
        }).toPass({ timeout: SEARCH_NAV_TIMEOUT_MS });
        await expect(page.getByRole('dialog')).toHaveCount(0);
      },
    });
  });

  test('row 4: the dropdown group heading is the configured one', async ({
    page,
  }) => {
    const heading = page.getByText('ZZ Services', { exact: true });
    await showThenHide(page, openFind, {
      show: (c) => {
        c.suggestions = [{ value: 'ZZ help', taxonomies: 'BD-1800' }];
        c.search.texts = {
          ...c.search.texts,
          suggestionHeaders: { suggestions: 'ZZ Services' },
        };
      },
      hide: (c) => {
        c.suggestions = [{ value: 'ZZ help', taxonomies: 'BD-1800' }];
        c.search.texts = { ...c.search.texts, suggestionHeaders: {} };
      },
      shown: async () => {
        await page.getByTestId('landing-input').fill('ZZ he');
        await expect(heading.first()).toBeVisible({
          timeout: SEARCH_NAV_TIMEOUT_MS,
        });
      },
      hidden: async () => {
        await page.getByTestId('landing-input').click();
        await page.getByTestId('landing-input').fill('ZZ he');
        await expect(
          page.getByText('ZZ help', { exact: true }).first(),
        ).toBeVisible({
          timeout: SEARCH_NAV_TIMEOUT_MS,
        });
        await expect(heading).toHaveCount(0);
      },
    });
  });

  test('row 14: a picked suggestion with no place asks for the place with the flag on and shows results with it off', async ({
    page,
  }) => {
    const pickSuggestion = async () => {
      const input = page.getByTestId('landing-input');
      await input.click();
      await input.fill('ZZ he');
      await page.getByText('ZZ help', { exact: true }).first().click({
        timeout: SEARCH_NAV_TIMEOUT_MS,
      });
    };
    const suggestion = [{ value: 'ZZ help', taxonomies: 'BD-1800' }];
    await showThenHide(page, openFind, {
      show: (c) => {
        c.suggestions = suggestion;
        c.featureFlags.requireUserLocation = true;
      },
      hide: (c) => {
        c.suggestions = suggestion;
        c.featureFlags.requireUserLocation = false;
      },
      shown: async () => {
        await pickSuggestion();
        await expect(page).toHaveURL(/refine=1/, {
          timeout: SEARCH_NAV_TIMEOUT_MS,
        });
        expect(isSearchResultsListUrl(new URL(page.url()))).toBe(false);
      },
      hidden: async () => {
        await openFind(page);
        await pickSuggestion();
        await expectPageUrl(page, isSearchResultsListUrl);
      },
    });
  });

  test('row 41: a taxonomy suggestion shows its code with the flag on and not with it off', async ({
    page,
  }) => {
    const code = page.getByText(/^[A-Z]{1,2}-\d{4}/);
    const typeIt = async () => {
      const input = page.getByTestId('landing-input');
      await input.click();
      await input.fill(getCurrentTenant().broadQuery);
      await expect(page.getByRole('option').first()).toBeVisible({
        timeout: SEARCH_NAV_TIMEOUT_MS,
      });
    };
    await showThenHide(page, openFind, {
      show: (c) => {
        c.featureFlags.showSuggestionListTaxonomyBadge = true;
      },
      hide: (c) => {
        c.featureFlags.showSuggestionListTaxonomyBadge = false;
      },
      shown: async () => {
        await typeIt();
        await expect(code.first()).toBeVisible();
      },
      hidden: async () => {
        await openFind(page);
        await typeIt();
        await expect(code).toHaveCount(0);
      },
    });
  });
});
