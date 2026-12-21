import AxeBuilder from '@axe-core/playwright';
import type { Locator, Page } from '@playwright/test';

import { baseURL } from '../playwright.config';
import {
  answerPlaceQuestionIfRequired,
  expect,
  expectKnownProductFault,
  isLocationRequired,
  isLocationRequiredLive,
  isV2SearchEnabled,
  LOCALE,
  sitePath,
  siteUrl,
  test,
  waitForSearchResultsSettled,
} from './helpers';
import { readSiteConfig, type SiteConfig } from './helpers/site-config';
import { getCurrentTenantKey, type TenantKey } from './fixtures/tenants';
import { SEARCH_NAV_TIMEOUT_MS, UI_SHELL_TIMEOUT_MS } from './timeouts';

const SITES_WITH_LABEL_IN_NAME_FAULT: TenantKey[] = ['DUPAGE'];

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
const KNOWN_AXE_NODES: {
  rule: string;
  target: RegExp;
  reason: string;
  scans?: string[];
}[] = [
  {
    rule: 'label-content-name-mismatch',
    target:
      /aria-label="(Website: [^"]*|Call 911, Emergency: call 911)"|data-component-id="website"/,
    reason: 'result and crisis links: spoken name differs from visible text',
  },
  {
    rule: 'label-content-name-mismatch',
    target: /^(\.search-box|\.bg-gray-900)$/,
    reason: 'home search box and crisis card button: spoken name differs',
  },
];
const KNOWN_AXE_RULES = {
  labelInName: 'label-content-name-mismatch',
  contrast: 'color-contrast',
  fieldLabel: 'label',
};

function url(path: string, locale = LOCALE): string {
  return siteUrl(`${locale}/${path}`);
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

async function expectOnTop(page: Page, exit: Locator = pageExit(page)) {
  await expect(exit).toHaveCount(1);
  await expect(exit).toBeInViewport({ ratio: 1 });
  await expect
    .poll(
      () =>
        exit.evaluate(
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
        ),
      {
        message: 'probe points of the Safe exit covered by another element',
        timeout: UI_SHELL_TIMEOUT_MS,
      },
    )
    .toBe(0);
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

const ringSignature = (target: Locator) =>
  target.evaluate((el) => {
    const style = getComputedStyle(el);
    return [
      style.outlineStyle,
      style.outlineWidth,
      style.outlineColor,
      style.boxShadow,
      style.borderColor,
      style.backgroundColor,
      style.textDecorationLine,
    ].join('|');
  });

async function stableSignature(target: Locator) {
  let last = '';
  await expect
    .poll(async () => {
      const now = await ringSignature(target);
      const same = now === last;
      last = now;
      return same;
    })
    .toBe(true);
  return last;
}

async function expectFocusRing(target: Locator, name: string) {
  await expect(target, `${name} has keyboard focus`).toBeFocused();
  expect(
    await target.evaluate((el) => el.matches(':focus-visible')),
    `${name} matches :focus-visible after a Tab`,
  ).toBe(true);
  const focused = await stableSignature(target);
  await target.evaluate((el) => (el as HTMLElement).blur());
  await expect(target).not.toBeFocused();
  const plain = await stableSignature(target);
  expect(focused, `${name} looks different when it has focus`).not.toBe(plain);
  await target.focus();
  await expect(target).toBeFocused();
}

async function gotoOk(page: Page, address: string) {
  const response = await page.goto(address);
  expect(response?.status(), `${address} answers`).toBeLessThan(400);
}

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

    test('results without a place: the place inputs have distinct ids and a label each', async ({
      page,
    }) => {
      test.skip(!isV2SearchEnabled(), 'v2 search is off on this site');
      test.skip(
        !isLocationRequired(),
        'only a site that requires a place shows the place step',
      );
      await page.goto(url('search?query=housing'));
      await expect(page.getByTestId('results-place-step')).toBeVisible({
        timeout: SEARCH_NAV_TIMEOUT_MS,
      });
      if (page.viewportSize()!.width >= 768) {
        await page
          .getByRole('button', { name: /Add your location|Change location/ })
          .first()
          .click();
        await expect(page.getByTestId('search-serving-sentence')).toBeVisible();
      }
      const fields = () =>
        page.evaluate(() => {
          const inputs = [
            ...document.querySelectorAll<HTMLInputElement>(
              'input[type="text"], input:not([type])',
            ),
          ].filter((el) => el.id && el.getBoundingClientRect().width > 0);
          const ids = inputs.map((el) => el.id);
          return {
            count: inputs.length,
            duplicates: ids.filter((id, i) => ids.indexOf(id) !== i),
            unlabelled: inputs
              .filter((el) => !el.labels?.length && !el.ariaLabel)
              .map((el) => el.id),
          };
        });
      const wide = page.viewportSize()!.width >= 768;
      await expect
        .poll(async () => (await fields()).count, {
          message: 'visible place inputs with an id',
          timeout: SEARCH_NAV_TIMEOUT_MS,
        })
        .toBeGreaterThanOrEqual(wide ? 2 : 1);
      expect(await fields()).toMatchObject({ duplicates: [], unlabelled: [] });
    });

    test('home: the alert banner text and button pass text contrast', async ({
      page,
    }) => {
      await page.goto(url(''));
      const banner = page.getByRole('alert').first();
      test.skip(
        !(await banner
          .waitFor({ timeout: SEARCH_NAV_TIMEOUT_MS })
          .then(() => true)
          .catch(() => false)),
        'this site shows no alert banner on its home page',
      );
      const ratios = await page.evaluate(() => {
        const pixel = document.createElement('canvas').getContext('2d', {
          willReadFrequently: true,
        })!;
        const channels = (css: string) => {
          pixel.clearRect(0, 0, 1, 1);
          pixel.fillStyle = css;
          pixel.fillRect(0, 0, 1, 1);
          const [r, g, b, a] = pixel.getImageData(0, 0, 1, 1).data;
          return { r, g, b, a: a / 255 };
        };
        const luminance = ({
          r,
          g,
          b,
        }: {
          r: number;
          g: number;
          b: number;
        }) => {
          const [lr, lg, lb] = [r, g, b].map((value) => {
            const unit = value / 255;
            return unit <= 0.03928
              ? unit / 12.92
              : ((unit + 0.055) / 1.055) ** 2.4;
          });
          return 0.2126 * lr + 0.7152 * lg + 0.0722 * lb;
        };
        const backgroundOf = (element: Element) => {
          for (
            let node: Element | null = element;
            node;
            node = node.parentElement
          ) {
            const colour = channels(getComputedStyle(node).backgroundColor);
            if (colour.a > 0.95) return colour;
          }
          return channels('#ffffff');
        };
        const alert = document.querySelector('[role="alert"]')!;
        const texts = [...alert.querySelectorAll('p, a')].filter((element) =>
          element.textContent?.trim(),
        );
        return texts.map((element) => {
          const front = luminance(channels(getComputedStyle(element).color));
          const back = luminance(backgroundOf(element));
          const ratio =
            (Math.max(front, back) + 0.05) / (Math.min(front, back) + 0.05);
          return { text: element.textContent!.trim(), ratio };
        });
      });
      expect(ratios.length, 'banner texts found').toBeGreaterThan(0);
      for (const { text, ratio } of ratios) {
        expect(ratio, `contrast of "${text}"`).toBeGreaterThanOrEqual(4.5);
      }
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
        const response = await page.request.get(
          siteUrl(
            `api/v2-search?query=food%20and%20rent&locale=${LOCALE}&${PLACE}`,
          ),
        );
        expect(response.status(), 'v2 search API').toBe(200);
        const sent: string[] = (
          await response.json()
        ).clarification.questions.map((q: { id: string }) => q.id);
        expect(sent.length, 'the search asks a question').toBeGreaterThan(0);
        await page.goto(url(`search?query=food%20and%20rent&${PLACE}`));
        await expect(question(page)).toBeVisible({
          timeout: SEARCH_NAV_TIMEOUT_MS,
        });
        const seen: (string | null)[] = [];
        for (let i = 0; i < MAX_QUESTIONS; i++) {
          if (!(await question(page).count())) break;
          await expectOnTop(page);
          seen.push(await answerNext(page));
          await waitForSearchResultsSettled(page);
        }
        expect(sent, 'the page asks a question the API sent').toContain(
          seen[0],
        );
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

    test('9.5 the home page, question, popup, results, card and crisis card have no serious accessibility problem beyond the known nodes', async ({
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
            .analyze();
          expect(
            result.passes.length,
            `axe checked the ${name}`,
          ).toBeGreaterThan(0);
          const unknown = result.violations
            .filter((v) => v.impact === 'serious' || v.impact === 'critical')
            .flatMap((v) =>
              v.nodes.map((node) => ({
                rule: v.id,
                target: node.target.join(' '),
              })),
            )
            .filter(
              (node) =>
                !KNOWN_AXE_NODES.some(
                  (known) =>
                    known.rule === node.rule &&
                    known.target.test(node.target) &&
                    (known.scans?.includes(name) ?? true),
                ),
            )
            .map((node) => `${node.rule} ${node.target}`);
          expect(
            unknown,
            `${name}: serious or critical axe nodes that are not known failures`,
          ).toEqual([]);
        });
      };

      await scan('home', async () => {
        await gotoOk(page, url(''));
        await expect(page.locator('#app-header')).toBeVisible({
          timeout: UI_SHELL_TIMEOUT_MS,
        });
      });
      await scan('search popup', async () => {
        await page.getByTestId('search-trigger').first().click();
        await expect(page.getByTestId('search-dialog')).toBeVisible();
      });
      await scan('question', async () => {
        await gotoOk(page, url(`search?query=housing&${PLACE}`));
        await expect(question(page)).toBeVisible({
          timeout: SEARCH_NAV_TIMEOUT_MS,
        });
        await expect(
          question(page).getByTestId('option-card').first(),
        ).toBeVisible();
      });
      await scan('results', async () => {
        await gotoOk(page, url(`search?query=food&${PLACE}`));
        await waitForSearchResultsSettled(page);
        await expect(page.getByTestId('resource-link').first()).toBeVisible();
      });
      await scan('open card', async () => {
        const from = page.url();
        await page.getByTestId('resource-link').first().click();
        await expect(page).not.toHaveURL(from, {
          timeout: SEARCH_NAV_TIMEOUT_MS,
        });
        await expect(page.locator('h1').first()).toBeVisible({
          timeout: SEARCH_NAV_TIMEOUT_MS,
        });
      });
      await scan('crisis card', async () => {
        await gotoOk(
          page,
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
    const assertNamesMatch = async () =>
      expect(
        await violationsOf(page, KNOWN_AXE_RULES.labelInName),
        'label in name nodes',
      ).toEqual([]);
    if (SITES_WITH_LABEL_IN_NAME_FAULT.includes(getCurrentTenantKey())) {
      await expectKnownProductFault(
        assertNamesMatch,
        'known-failures-1218 #23: result link names differ from the visible text (WCAG 2.5.3)',
        /label in name nodes[\s\S]*(Website|Call 911|data-component-id)/,
      );
    } else {
      await assertNamesMatch();
    }
  });

  test('home: text colour contrast', async ({ page }) => {
    await page.goto(url(''));
    await expect(page.locator('#app-header')).toBeVisible({
      timeout: UI_SHELL_TIMEOUT_MS,
    });
    expect(
      await violationsOf(page, KNOWN_AXE_RULES.contrast),
      'low contrast nodes',
    ).toEqual([]);
  });

  test('search popup: the text box has a label', async ({ page }) => {
    await page.goto(url(''));
    await page.getByTestId('search-trigger').first().click();
    await expect(page.getByTestId('search-dialog')).toBeVisible();
    expect(
      await violationsOf(page, KNOWN_AXE_RULES.fieldLabel),
      'unlabelled fields',
    ).toEqual([]);
  });
});

test.describe('9.1b picking a place under Safe exit', () => {
  async function typeTownAndWaitForSuggestion(
    page: Page,
    viewport: typeof DESKTOP,
  ) {
    await stubExitAddress(page, siteExit().url!);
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
    return first;
  }

  async function expectPickedAndStayed(page: Page, first: Locator) {
    const label = (await first.innerText()).trim();
    await first.click();
    await expect
      .poll(() => new URL(page.url()).searchParams.get('location'), {
        timeout: SEARCH_NAV_TIMEOUT_MS,
      })
      .toBe(label);
    expect(new URL(page.url()).origin).toBe(new URL(baseURL).origin);
  }

  test('the first suggestion is picked and the page stays at 1280px', async ({
    page,
  }) => {
    test.skip(!siteExit().enabled, 'Safe exit is off on this site (see 9.3)');
    const first = await typeTownAndWaitForSuggestion(page, DESKTOP);
    await expectOnTop(page, first);
    await expectPickedAndStayed(page, first);
  });

  test('the first suggestion is not covered by Safe exit at 1350px', async ({
    page,
  }) => {
    test.skip(!siteExit().enabled, 'Safe exit is off on this site (see 9.3)');
    const first = await typeTownAndWaitForSuggestion(page, WIDE_DESKTOP);
    const underExit = await first.evaluate((el) => {
      const rect = el.getBoundingClientRect();
      const hit = document.elementFromPoint(
        rect.left + rect.width / 2,
        rect.top + rect.height / 2,
      );
      return Boolean(hit?.closest('[data-quick-exit]'));
    });
    expect(underExit, 'the first suggestion lies under the Safe exit').toBe(
      false,
    );
    await expectPickedAndStayed(page, first);
  });
});

test.describe('9.4 keyboard only', () => {
  test.use({ viewport: DESKTOP });
  test.setTimeout(120_000);

  test('home to results with Tab, Enter and typing', async ({ page }) => {
    await page.goto(url(''));
    const trigger = page.getByTestId('search-trigger').first();
    await expect(trigger).toBeVisible({ timeout: UI_SHELL_TIMEOUT_MS });
    await tabTo(page, trigger);
    await expectFocusRing(trigger, 'the search trigger');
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
    if (isLocationRequiredLive()) {
      await answerPlaceQuestionIfRequired(page);
    } else {
      const skip = guide.getByRole('button', { name: /skip to results/i });
      await expect(skip).toBeVisible({ timeout: SEARCH_NAV_TIMEOUT_MS });
      await tabTo(page, skip);
      await expectFocusRing(skip, 'Skip to results');
      await page.keyboard.press('Enter');
    }
    await expect(guide).toBeHidden({ timeout: SEARCH_NAV_TIMEOUT_MS });
    await expect(page.getByTestId('resource-link').first()).toBeVisible({
      timeout: SEARCH_NAV_TIMEOUT_MS,
    });
  });

  test('a question: Tab reaches an option and Space picks and unpicks it', async ({
    page,
  }) => {
    await page.goto(url(`search?query=housing&${PLACE}`));
    const box = question(page);
    await expect(box).toBeVisible({ timeout: SEARCH_NAV_TIMEOUT_MS });
    const option = box.getByTestId('option-card').first().getByRole('button');
    await expect(option).toHaveAttribute('aria-pressed', 'false');
    await tabTo(page, option);
    await expectFocusRing(option, 'the first option');
    await page.keyboard.press('Space');
    await expect(option).toHaveAttribute('aria-pressed', 'true');
    await page.keyboard.press('Space');
    await expect(option).toHaveAttribute('aria-pressed', 'false');
  });

  test('filter and card: Enter opens the filter, Escape closes it, Tab reaches a card and Enter opens it', async ({
    page,
  }) => {
    await page.goto(url(`search?query=food&${PLACE}`));
    await waitForSearchResultsSettled(page);
    const filter = page.getByTestId('toolbar-filter').filter({ visible: true });
    await tabTo(page, filter.first());
    await expectFocusRing(filter.first(), 'Sort and filter');
    await page.keyboard.press('Enter');
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toBeHidden();
    const card = page.getByTestId('resource-link').first();
    await tabTo(page, card);
    await expectFocusRing(card, 'the first card link');
    const from = page.url();
    await page.keyboard.press('Enter');
    await expect(page).not.toHaveURL(from, { timeout: SEARCH_NAV_TIMEOUT_MS });
  });
});

test.describe('9.4 focus after Escape', () => {
  test.use({ viewport: DESKTOP });

  test('Escape on the question gives focus to a control, not the page body', async ({
    page,
  }) => {
    await page.goto(url(`search?query=housing&refine=1&${PLACE}`));
    const guide = page.getByTestId('search-dialog');
    await expect(guide).toBeVisible({ timeout: SEARCH_NAV_TIMEOUT_MS });
    await expect
      .poll(() => guide.evaluate((el) => el.contains(document.activeElement)))
      .toBe(true);
    await page.keyboard.press('Escape');
    await expect(guide).toBeHidden();
    await expect(
      page
        .locator(
          '[data-testid="search-trigger"], [data-testid="results-search-submit"]',
        )
        .filter({ visible: true })
        .first(),
      'the Search button has focus after Escape',
    ).toBeFocused();
  });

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
    await expect(filter, 'focus returns to the filter button').toBeFocused();
  });
});

test.describe('9.6 the logo link', () => {
  test.use({ viewport: DESKTOP });
  test.setTimeout(120_000);

  test('the logo goes to the tenant main site from home, results and a service page, never to the search pages', async ({
    page,
  }) => {
    await page.goto(url(''));
    await expect(logo(page)).toBeVisible({ timeout: UI_SHELL_TIMEOUT_MS });
    const target = (await logo(page).getAttribute('href'))!;
    const { homeUrl } = siteConfig;
    if (/^https?:/.test(homeUrl)) {
      expect(target, 'the logo goes to the configured home URL').toBe(homeUrl);
    } else {
      expect(sitePath(target), 'the logo goes to the configured home URL').toBe(
        sitePath(siteUrl(homeUrl)),
      );
    }

    await page.goto(url(`search?query=food&${PLACE}`));
    await waitForSearchResultsSettled(page);
    await expect(logo(page)).toHaveAttribute('href', target);
    const from = page.url();
    await page.getByTestId('resource-link').first().click();
    await expect(page).not.toHaveURL(from, { timeout: SEARCH_NAV_TIMEOUT_MS });
    await expect(logo(page)).toHaveAttribute('href', target);

    const address = new URL(target, baseURL).href;
    await stubExitAddress(page, address);
    await logo(page).click();
    await expect.poll(() => page.url()).toBe(address);
  });
});
