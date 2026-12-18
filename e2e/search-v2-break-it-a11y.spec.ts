import AxeBuilder from '@axe-core/playwright';
import type { Locator, Page } from '@playwright/test';

import { baseURL } from '../playwright.config';
import {
  expect,
  isV2SearchEnabled,
  LOCALE,
  test,
  waitForSearchResultsSettled,
} from './helpers';
import { readSiteConfig, type SiteConfig } from './helpers/site-config';
import { SEARCH_NAV_TIMEOUT_MS, UI_SHELL_TIMEOUT_MS } from './timeouts';

/**
 * Walk 9 of notes/e2e-walk-plans-1217.md: Safe exit, keyboard and the
 * accessibility scan on the v2 pages. Tests skip where version2Enabled in
 * e2e/fixtures/tenants.ts is false.
 */

const PLACE = 'location=Seattle&coords=-122.3321,47.6062';
const PHONE = { width: 390, height: 844 };
const DESKTOP = { width: 1280, height: 800 };
const WIDE_DESKTOP = { width: 1350, height: 800 };
const MAX_QUESTIONS = 6;
const PLACE_TYPED = 'Tacoma';
const MAX_TABS = 80;
const OVERLAP_PROBES = [
  [0.1, 0.1],
  [0.9, 0.1],
  [0.1, 0.9],
  [0.9, 0.9],
  [0.5, 0.5],
];
const WCAG_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'];
const KNOWN_AXE_RULES = {
  labelInName: 'label-content-name-mismatch',
  contrast: 'color-contrast',
  fieldLabel: 'label',
};

function url(path: string, locale = LOCALE): string {
  const base = baseURL.endsWith('/') ? baseURL : `${baseURL}/`;
  return new URL(`${locale}/${path}`, base).href;
}

let siteConfig: SiteConfig;

test.beforeEach(async ({ request }) => {
  test.skip(!isV2SearchEnabled(), 'v2 search is off on this site');
  siteConfig = await readSiteConfig(request, LOCALE);
});

const siteExit = () => siteConfig.safeExit;

const pageExit = (page: Page) =>
  page
    .locator('[data-quick-exit]:not([data-testid="guide-quick-exit"])')
    .filter({ visible: true });
const question = (page: Page) =>
  page.getByTestId('search-refine-question').filter({ visible: true });
const answersBox = (page: Page) =>
  page.getByTestId('answers-box').filter({ visible: true });

async function expectOnTop(page: Page, exit: Locator = pageExit(page)) {
  await expect(exit).toHaveCount(1);
  await expect(exit).toBeInViewport({ ratio: 1 });
  const covered = await exit.evaluate(
    (el, probes) =>
      probes.filter(([x, y]) => {
        const rect = el.getBoundingClientRect();
        const hit = document.elementFromPoint(
          rect.left + rect.width * x,
          rect.top + rect.height * y,
        );
        return !(hit && el.contains(hit));
      }).length,
    OVERLAP_PROBES,
  );
  expect(
    covered,
    'probe points of the Safe exit covered by another element',
  ).toBe(0);
}

async function stubExitAddress(page: Page, address: string) {
  const origin = new URL(address).origin;
  if (origin === new URL(baseURL).origin) return;
  await page.context().route(
    (target) => target.origin === origin,
    (route) =>
      route.fulfill({
        contentType: 'text/html',
        body: '<title>exit address stub</title>',
      }),
  );
}

async function tabTo(page: Page, target: Locator) {
  for (let i = 0; i < MAX_TABS; i++) {
    await page.keyboard.press('Tab');
    if (await target.evaluate((el) => el === document.activeElement)) return;
  }
  throw new Error(`Tab did not reach the control in ${MAX_TABS} presses`);
}

const hasFocusRing = (target: Locator) =>
  target.evaluate((el) => {
    const signature = (node: Element) => {
      const style = getComputedStyle(node);
      return [
        style.outlineStyle,
        style.outlineWidth,
        style.outlineColor,
        style.boxShadow,
        style.borderColor,
        style.backgroundColor,
        style.textDecorationLine,
      ].join('|');
    };
    const unfocused = el.cloneNode(true) as Element;
    el.parentElement!.insertBefore(unfocused, el);
    const same = signature(unfocused) === signature(el);
    unfocused.remove();
    return el.matches(':focus-visible') && !same;
  });

const logo = (page: Page) => page.locator('#app-header a:has(img)').first();

async function answerNext(page: Page) {
  const box = question(page);
  const toggle = box.getByTestId('refine-toggle');
  if ((await toggle.getAttribute('aria-expanded')) === 'false') {
    await toggle.click();
  }
  const id = await box.getAttribute('data-question');
  const accept = box.getByRole('button', { name: /^looks good$/i });
  if (await accept.isVisible()) {
    await accept.click();
  } else {
    await box.locator('[role=group] button').first().click();
    const submit = box.getByRole('button', { name: /^(skip|continue)$/i });
    if (await submit.first().isVisible()) await submit.first().click();
  }
  await expect(
    page.locator(`[data-question="${id}"]`).filter({ visible: true }),
  ).toHaveCount(0, { timeout: SEARCH_NAV_TIMEOUT_MS });
  return id;
}

for (const viewport of [PHONE, DESKTOP]) {
  test.describe(`at ${viewport.width}px`, () => {
    test.use({ viewport });
    test.setTimeout(120_000);

    test('the keyboard reaches the quick exit inside the question', async ({
      page,
    }) => {
      await page.goto(url(`search?query=housing&refine=1&${PLACE}`));
      const guide = page.getByTestId('search-dialog');
      await expect(guide).toBeVisible({ timeout: SEARCH_NAV_TIMEOUT_MS });
      await expect
        .poll(() => guide.evaluate((el) => el.contains(document.activeElement)))
        .toBe(true);
      const exit = page.getByTestId('guide-quick-exit');
      for (let i = 0; i < 3; i++) {
        await page.keyboard.press('Tab');
        if (await exit.evaluate((el) => el === document.activeElement)) break;
      }
      await expect(exit).toBeFocused();
      await expect(exit).toBeInViewport({ ratio: 1 });
    });

    test('topic links are at least 24px high', async ({ page }) => {
      await page.goto(url(`search?query=food&${PLACE}`));
      const link = page.locator('[data-search-result] a.rounded-md.border');
      await expect(link.first()).toBeVisible({
        timeout: SEARCH_NAV_TIMEOUT_MS,
      });
      expect((await link.first().boundingBox())!.height).toBeGreaterThanOrEqual(
        24,
      );
    });

    test('9.1 Safe exit is visible and on top on every page', async ({
      page,
    }) => {
      const exit = siteExit();
      test.skip(!exit.enabled, 'Safe exit is off on this site (see 9.3)');

      await test.step('home', async () => {
        await page.goto(url(''));
        await expect(page.locator('#app-header')).toBeVisible({
          timeout: UI_SHELL_TIMEOUT_MS,
        });
        await expectOnTop(page);
      });

      await test.step('search popup open', async () => {
        await page.getByTestId('search-trigger').first().click();
        await expect(page.getByTestId('search-dialog')).toBeVisible();
        await expectOnTop(page);
      });

      await test.step('every question in a row', async () => {
        await page.goto(url(`search?query=food%20and%20rent&${PLACE}`));
        await expect(question(page)).toBeVisible({
          timeout: SEARCH_NAV_TIMEOUT_MS,
        });
        const seen: (string | null)[] = [];
        for (let i = 0; i < MAX_QUESTIONS; i++) {
          if (!(await question(page).count())) break;
          await expectOnTop(page);
          seen.push(await answerNext(page));
          await expect(question(page).or(answersBox(page)).first()).toBeVisible(
            { timeout: SEARCH_NAV_TIMEOUT_MS },
          );
        }
        expect(
          seen.length,
          'a two-area search asks at least two questions',
        ).toBeGreaterThanOrEqual(2);
      });

      await test.step('results', async () => {
        await page.goto(url(`search?query=food&${PLACE}`));
        await waitForSearchResultsSettled(page);
        await expect(page.getByTestId('resource-link').first()).toBeVisible();
        await expectOnTop(page);
      });

      await test.step('service page', async () => {
        const from = page.url();
        await page.getByTestId('resource-link').first().click();
        await expect(page).not.toHaveURL(from, {
          timeout: SEARCH_NAV_TIMEOUT_MS,
        });
        await expect(page.locator('h1').first()).toBeVisible();
        await expectOnTop(page);
      });

      await test.step('crisis card', async () => {
        await page.goto(
          url(`search?query=i%20want%20to%20kill%20myself&${PLACE}`),
        );
        await expect(page.getByTestId('crisis-card')).toBeVisible({
          timeout: SEARCH_NAV_TIMEOUT_MS,
        });
        await expectOnTop(page);
      });
    });

    test('9.2 clicking Safe exit on results and over the popup leaves for the site exit address', async ({
      page,
    }) => {
      const exit = siteExit();
      test.skip(!exit.enabled, 'Safe exit is off on this site (see 9.3)');
      expect(exit.url, 'the site config carries an exit address').toBeTruthy();
      await stubExitAddress(page, exit.url!);
      const sameTab = exit.target !== '_blank';

      const clickExit = async () => {
        const opened = sameTab ? null : page.context().waitForEvent('page');
        await pageExit(page).click();
        const tab = opened ? await opened : page;
        await expect.poll(() => tab.url()).toBe(new URL(exit.url!).href);
        return tab;
      };

      await test.step('on results', async () => {
        await page.goto(url(`search?query=food&${PLACE}`));
        await waitForSearchResultsSettled(page);
        await clickExit();
      });

      await test.step('browser Back after the exit (no rule: reported)', async () => {
        if (!sameTab) return;
        await page.goBack();
        test.info().annotations.push({
          type: 'after Back from the exit address',
          description:
            new URL(page.url()).pathname + new URL(page.url()).search,
        });
      });

      await test.step('over the open popup', async () => {
        await page.goto(url(''));
        await page.getByTestId('search-trigger').first().click();
        await expect(page.getByTestId('search-dialog')).toBeVisible();
        await clickExit();
      });
    });

    for (const locale of ['en', 'es']) {
      test(`9.3 Safe exit shows exactly where the /${locale}/ site config turns it on`, async ({
        page,
        request,
      }) => {
        const config = (await readSiteConfig(request, locale)).safeExit;
        await page.goto(url('', locale));
        await expect(page.locator('#app-header')).toBeVisible({
          timeout: UI_SHELL_TIMEOUT_MS,
        });
        await expect(pageExit(page)).toHaveCount(config.enabled ? 1 : 0);
        if (config.enabled) {
          await expect(pageExit(page)).toHaveAttribute('href', config.url!);
        }
      });
    }

    test('9.5 the home page, question, popup, results, card and crisis card have no serious accessibility problem', async ({
      page,
    }) => {
      const scan = async (name: string, where: () => Promise<void>) => {
        await test.step(name, async () => {
          await where();
          await expect(page).toHaveTitle(/\S/, {
            timeout: SEARCH_NAV_TIMEOUT_MS,
          });
          const result = await new AxeBuilder({ page })
            .withTags(WCAG_TAGS)
            .disableRules(Object.values(KNOWN_AXE_RULES))
            .analyze();
          expect(
            result.passes.length,
            `axe checked the ${name}`,
          ).toBeGreaterThan(0);
          const serious = result.violations
            .filter((v) => v.impact === 'serious' || v.impact === 'critical')
            .map(
              (v) => `${v.id} (${v.impact}): ${v.nodes[0].target.join(' ')}`,
            );
          expect(serious, name).toEqual([]);
        });
      };

      await scan('home', async () => {
        await page.goto(url(''));
        await expect(page.locator('#app-header')).toBeVisible({
          timeout: UI_SHELL_TIMEOUT_MS,
        });
      });
      await scan('search popup', async () => {
        await page.getByTestId('search-trigger').first().click();
        await expect(page.getByTestId('search-dialog')).toBeVisible();
      });
      await scan('question', async () => {
        await page.goto(url(`search?query=housing&refine=1&${PLACE}`));
        await expect(page.getByTestId('search-dialog')).toBeVisible({
          timeout: SEARCH_NAV_TIMEOUT_MS,
        });
      });
      await scan('results', async () => {
        await page.goto(url(`search?query=food&${PLACE}`));
        await waitForSearchResultsSettled(page);
        await expect(page.getByTestId('resource-link').first()).toBeVisible();
      });
      await scan('open card', async () => {
        await page.getByTestId('resource-link').first().click();
        await expect(page.locator('h1').first()).toBeVisible({
          timeout: SEARCH_NAV_TIMEOUT_MS,
        });
      });
      await scan('crisis card', async () => {
        await page.goto(
          url(`search?query=i%20want%20to%20kill%20myself&${PLACE}`),
        );
        await expect(page.getByTestId('crisis-card')).toBeVisible({
          timeout: SEARCH_NAV_TIMEOUT_MS,
        });
      });
    });
  });
}

test.describe('9.5 known failures of the accessibility scan', () => {
  test.use({ viewport: DESKTOP });
  test.setTimeout(120_000);

  async function violationsOf(page: Page, rule: string) {
    const result = await new AxeBuilder({ page })
      .withTags(WCAG_TAGS)
      .withRules([rule])
      .analyze();
    return result.violations.flatMap((v) =>
      v.nodes.map((node) => node.target.join(' ')),
    );
  }

  test('results: a link whose spoken name does not contain its visible text', async ({
    page,
  }) => {
    await page.goto(url(`search?query=food&${PLACE}`));
    await waitForSearchResultsSettled(page);
    await expect(page.getByTestId('resource-link').first()).toBeVisible();
    test.fail(
      true,
      'Known failure (product): axe label-content-name-mismatch on result links, e.g. aria-label "Website: <domain>" and "Call 911, Emergency: call 911" differ from the visible text (WCAG 2.5.3 Label in Name)',
    );
    expect(await violationsOf(page, KNOWN_AXE_RULES.labelInName)).toEqual([]);
  });

  test('home: text colour contrast', async ({ page }) => {
    await page.goto(url(''));
    await expect(page.locator('#app-header')).toBeVisible({
      timeout: UI_SHELL_TIMEOUT_MS,
    });
    test.fail(
      true,
      'Known failure (product): axe color-contrast on two home page texts (.sm:text-lg)',
    );
    expect(await violationsOf(page, KNOWN_AXE_RULES.contrast)).toEqual([]);
  });

  test('search popup: the text box has a label', async ({ page }) => {
    await page.goto(url(''));
    await page.getByTestId('search-trigger').first().click();
    await expect(page.getByTestId('search-dialog')).toBeVisible();
    test.fail(
      true,
      'Known failure (product): axe label (critical) on the search popup input',
    );
    expect(await violationsOf(page, KNOWN_AXE_RULES.fieldLabel)).toEqual([]);
  });
});

test.describe('9.1b picking a place under Safe exit', () => {
  for (const viewport of [DESKTOP, WIDE_DESKTOP]) {
    test(`the first suggestion is picked and the page stays at ${viewport.width}px`, async ({
      page,
    }) => {
      const exit = siteExit();
      test.skip(!exit.enabled, 'Safe exit is off on this site (see 9.3)');
      await stubExitAddress(page, exit.url!);
      await page.setViewportSize(viewport);
      await page.goto(url(`search?query=food&${PLACE}`));
      await waitForSearchResultsSettled(page);
      const field = page.getByTestId('location-field').getByRole('combobox');
      if (!(await field.isVisible())) {
        await page
          .getByRole('button', { name: /^(Change location|Add your location)/ })
          .click();
      }
      await field.fill('');
      await field.pressSequentially(PLACE_TYPED);
      const first = page
        .getByRole('option')
        .filter({ hasText: PLACE_TYPED })
        .first();
      await expect(first).toBeVisible({ timeout: SEARCH_NAV_TIMEOUT_MS });
      const label = (await first.innerText()).trim();
      await expectOnTop(page, first);
      await first.click();
      await expect
        .poll(() => new URL(page.url()).searchParams.get('location'), {
          timeout: SEARCH_NAV_TIMEOUT_MS,
        })
        .toBe(label);
      expect(new URL(page.url()).origin).toBe(new URL(baseURL).origin);
    });
  }
});

test.describe('9.4 keyboard only', () => {
  test.use({ viewport: DESKTOP });
  test.setTimeout(120_000);

  test('home to results with Tab, Enter and typing', async ({ page }) => {
    await page.goto(url(''));
    const trigger = page.getByTestId('search-trigger').first();
    await expect(trigger).toBeVisible({ timeout: UI_SHELL_TIMEOUT_MS });
    await tabTo(page, trigger);
    expect(
      await hasFocusRing(trigger),
      'the focused trigger shows a ring',
    ).toBe(true);
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('search-dialog')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('search-dialog')).toBeHidden();
    await expect(trigger).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('search-dialog')).toBeVisible();
    await page.keyboard.type('food');
    await expect(page.locator('#search-input')).toHaveValue('food');
    await page.keyboard.press('Enter');
    await expect
      .poll(() => new URL(page.url()).searchParams.get('query'), {
        timeout: SEARCH_NAV_TIMEOUT_MS,
      })
      .toBe('food');
    const guide = page.getByTestId('search-dialog');
    const skip = guide.getByRole('button', { name: /skip to results/i });
    await expect(skip).toBeVisible({ timeout: SEARCH_NAV_TIMEOUT_MS });
    await tabTo(page, skip);
    expect(await hasFocusRing(skip), 'the focused button shows a ring').toBe(
      true,
    );
    await page.keyboard.press('Enter');
    await expect(guide).toBeHidden({ timeout: SEARCH_NAV_TIMEOUT_MS });
    await expect(
      page.getByTestId('resource-link').or(question(page)).first(),
    ).toBeVisible({ timeout: SEARCH_NAV_TIMEOUT_MS });
  });

  test('a question: Tab reaches an option, Space picks it, Escape closes', async ({
    page,
  }) => {
    await page.goto(url(`search?query=housing&refine=1&${PLACE}`));
    const guide = page.getByTestId('search-dialog');
    await expect(guide).toBeVisible({ timeout: SEARCH_NAV_TIMEOUT_MS });
    await expect
      .poll(() => guide.evaluate((el) => el.contains(document.activeElement)))
      .toBe(true);
    const option = guide.getByTestId('option-card').first().getByRole('button');
    await expect(option).toHaveAttribute('aria-pressed', 'false');
    await tabTo(page, option);
    expect(await hasFocusRing(option), 'the focused option shows a ring').toBe(
      true,
    );
    await page.keyboard.press('Space');
    await expect(option).toHaveAttribute('aria-pressed', 'true');
    await page.keyboard.press('Space');
    await expect(option).toHaveAttribute('aria-pressed', 'false');
    await page.keyboard.press('Escape');
    await expect(guide).toBeHidden();
  });

  test('filter and card: Enter opens the filter, Escape closes it, Tab reaches a card and Enter opens it', async ({
    page,
  }) => {
    await page.goto(url(`search?query=food&${PLACE}`));
    await waitForSearchResultsSettled(page);
    const filter = page.getByTestId('toolbar-filter').filter({ visible: true });
    await tabTo(page, filter.first());
    expect(await hasFocusRing(filter.first())).toBe(true);
    await page.keyboard.press('Enter');
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toBeHidden();
    const card = page.getByTestId('resource-link').first();
    await tabTo(page, card);
    expect(await hasFocusRing(card)).toBe(true);
    const from = page.url();
    await page.keyboard.press('Enter');
    await expect(page).not.toHaveURL(from, { timeout: SEARCH_NAV_TIMEOUT_MS });
  });
});

test.describe('9.4 known failure', () => {
  test.use({ viewport: DESKTOP });

  test('Escape on the filter panel gives focus back to the Sort and filter button', async ({
    page,
  }) => {
    await page.goto(url(`search?query=food&${PLACE}`));
    await waitForSearchResultsSettled(page);
    const filter = page
      .getByTestId('toolbar-filter')
      .filter({ visible: true })
      .first();
    await tabTo(page, filter);
    await page.keyboard.press('Enter');
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toBeHidden();
    test.fail(
      true,
      'Known failure (product): after Escape the filter panel leaves focus on the page body, not on the button that opened it',
    );
    await expect(filter).toBeFocused();
  });
});

test.describe('9.6 the logo link', () => {
  test.use({ viewport: DESKTOP });
  test.setTimeout(120_000);

  test('today: the logo gives the same link on home, results and a service page, and a click leaves for it', async ({
    page,
  }) => {
    test.info().annotations.push({
      type: 'open question',
      description:
        'N17 says the logo always goes home. On WA the logo link goes to the tenant main site, not to the search home. This test checks that the link is the same on every page and that a click goes there.',
    });
    await page.goto(url(''));
    await expect(logo(page)).toBeVisible({ timeout: UI_SHELL_TIMEOUT_MS });
    const target = await logo(page).getAttribute('href');
    expect(target, 'the logo has a link').toBeTruthy();

    await page.goto(url(`search?query=food&${PLACE}`));
    await waitForSearchResultsSettled(page);
    await expect(logo(page)).toHaveAttribute('href', target!);
    const from = page.url();
    await page.getByTestId('resource-link').first().click();
    await expect(page).not.toHaveURL(from, { timeout: SEARCH_NAV_TIMEOUT_MS });
    await expect(logo(page)).toHaveAttribute('href', target!);

    const address = new URL(target!, baseURL).href;
    await stubExitAddress(page, address);
    await logo(page).click();
    await expect.poll(() => page.url()).toBe(address);
  });
});
