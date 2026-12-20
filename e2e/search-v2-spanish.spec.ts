import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';

import type { Locator, Page } from '@playwright/test';

import {
  expect,
  expectKnownProductFault,
  isV2SearchEnabled,
  openFilterGroups,
  siteUrl,
  test,
  waitForSearchResultsSettled,
} from './helpers';
import { SEARCH_NAV_TIMEOUT_MS, UI_SHELL_TIMEOUT_MS } from './timeouts';

/**
 * Walk 10 of notes/e2e-walk-plans-1217.md: the v2 pages in Spanish. The Spanish
 * text file is the source of truth for known labels; the page's own API answer
 * (read again with a separate request) is the source for questions and cards.
 * Tests skip where version2Enabled in e2e/fixtures/tenants.ts is false.
 */

const SPANISH = 'es';
const PLACE = { location: 'Seattle', coords: '-122.3321,47.6062' };
const PHONE = { width: 390, height: 844 };
const DESKTOP = { width: 1280, height: 800 };
const COMPARED_CARDS = 5;
const API_PAGE_SIZE = 100;
const LOCALES_DIR = path.join(process.cwd(), 'public', 'locales');

type TextFile = Record<string, unknown>;

function allTexts(locale: string): Set<string> {
  const texts = new Set<string>();
  const walk = (node: unknown) => {
    for (const value of Object.values(node as TextFile)) {
      if (typeof value === 'string') texts.add(value);
      else walk(value);
    }
  };
  for (const file of readdirSync(path.join(LOCALES_DIR, locale))) {
    walk(
      JSON.parse(readFileSync(path.join(LOCALES_DIR, locale, file), 'utf8')),
    );
  }
  return texts;
}

function textKey(locale: string, file: string, key: string): string {
  const parsed = JSON.parse(
    readFileSync(path.join(LOCALES_DIR, locale, `${file}.json`), 'utf8'),
  ) as TextFile;
  const value = key
    .split('.')
    .reduce<unknown>((node, part) => (node as TextFile)?.[part], parsed);
  if (typeof value !== 'string') throw new Error(`No text ${file}:${key}`);
  return value;
}

const SPANISH_TEXTS = allTexts(SPANISH);
const ENGLISH_TEXTS = allTexts('en');

const KNOWN_ENGLISH_LEFTOVERS = ['Accessibility', 'Close', 'Edit', 'List'];

function url(path: string, locale = SPANISH): string {
  return siteUrl(`${locale}/${path}`);
}

function placeParams(): string {
  return `location=${PLACE.location}&coords=${PLACE.coords}`;
}

test.beforeEach(() => {
  test.skip(!isV2SearchEnabled(), 'v2 search is off on this site');
});

const question = (page: Page) =>
  page.getByTestId('search-refine-question').filter({ visible: true });

async function visibleTexts(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const found: string[] = [];
    const walker = document.createTreeWalker(
      document.body,
      NodeFilter.SHOW_TEXT,
    );
    let node: Node | null;
    while ((node = walker.nextNode())) {
      const text = (node.textContent ?? '').trim();
      const parent = node.parentElement;
      if (
        text &&
        parent &&
        !['SCRIPT', 'STYLE', 'NOSCRIPT'].includes(parent.tagName) &&
        parent.checkVisibility()
      ) {
        found.push(text);
      }
    }
    return found;
  });
}

async function englishLeftovers(page: Page): Promise<string[]> {
  const texts = await visibleTexts(page);
  return [
    ...new Set(
      texts.filter(
        (text) => ENGLISH_TEXTS.has(text) && !SPANISH_TEXTS.has(text),
      ),
    ),
  ];
}

async function answerFirstQuestion(page: Page) {
  const box = question(page).first();
  const toggle = box.getByTestId('refine-toggle');
  if (
    (await toggle.count()) &&
    (await toggle.getAttribute('aria-expanded')) === 'false'
  ) {
    await toggle.click();
  }
  await box.locator('[role=group] button').first().click();
  await box
    .getByRole('button', { name: /^(continue|skip)$/i })
    .first()
    .click();
}

async function switchToSpanish(page: Page, onPhone: boolean) {
  if (onPhone) {
    await page.getByRole('button', { name: /toggle navigation menu/i }).click();
  }
  const select = onPhone
    ? page.getByRole('combobox').filter({ hasText: /english/i })
    : page.locator('#app-header').getByRole('combobox');
  await select.click();
  await page
    .getByRole('option', { name: /\(es\)$|español/i })
    .first()
    .click();
  await expect(page).toHaveURL(new RegExp(`/${SPANISH}/`), {
    timeout: SEARCH_NAV_TIMEOUT_MS,
  });
}

async function waitForSpanishPage(page: Page) {
  await expect(page.locator('html')).toHaveAttribute('lang', /^es/);
  await expect(page.locator('#app-header')).toBeVisible({
    timeout: UI_SHELL_TIMEOUT_MS,
  });
}

type ApiAnswer = {
  search: { hits: { hits: { _source: { name: string } }[] } };
  clarification: { questions: { id: string; stem: string }[] };
};

async function apiAnswer(
  page: Page,
  query: string,
  locale: string,
): Promise<ApiAnswer> {
  const api = new URL(siteUrl('api/v2-search'));
  api.searchParams.set('query', query);
  api.searchParams.set('locale', locale);
  api.searchParams.set('location', PLACE.location);
  api.searchParams.set('coords', PLACE.coords);
  api.searchParams.set('limit', String(API_PAGE_SIZE));
  const response = await page.request.get(api.href);
  expect(response.status(), 'the v2 search API answers').toBe(200);
  return response.json();
}

const MIN_SPANISH_ANCHORS = 3;

async function expectSpanishAnchor(page: Page) {
  await expect
    .poll(
      async () =>
        new Set(
          (await visibleTexts(page)).filter(
            (text) => SPANISH_TEXTS.has(text) && !ENGLISH_TEXTS.has(text),
          ),
        ).size,
      {
        message:
          'visible texts that exist only in the Spanish text file (the page is in Spanish and not empty)',
        timeout: UI_SHELL_TIMEOUT_MS,
      },
    )
    .toBeGreaterThanOrEqual(MIN_SPANISH_ANCHORS);
}

async function expectNoEnglishLeftover(page: Page) {
  await expectSpanishAnchor(page);
  expect(
    (await englishLeftovers(page)).filter(
      (text) => !KNOWN_ENGLISH_LEFTOVERS.includes(text),
    ),
    'visible English text that the Spanish text file has in Spanish',
  ).toEqual([]);
}

async function expectKnownLeftoverGone(
  page: Page,
  text: string,
  reason: string,
) {
  await expectSpanishAnchor(page);
  expect(await visibleTexts(page), 'the English text is on the page').toContain(
    text,
  );
  await expectKnownProductFault(
    async () =>
      expect(await visibleTexts(page), `English ${text} is gone`).not.toContain(
        text,
      ),
    reason,
    new RegExp(`English ${text} is gone`),
  );
}

test.describe('10.1 /es comida at 1280px', () => {
  test.use({ viewport: DESKTOP });
  test.setTimeout(120_000);

  test('home: Spanish page and no English leftover from the text files', async ({
    page,
  }) => {
    await page.goto(url(''));
    await waitForSpanishPage(page);
    await expect(page.getByTestId('search-trigger').first()).toBeVisible();
    await expectNoEnglishLeftover(page);
  });

  test('results: labels equal the Spanish text file; question and cards equal the API answer', async ({
    page,
  }) => {
    await page.goto(url(`search?query=comida&${placeParams()}`));
    await waitForSearchResultsSettled(page);
    await waitForSpanishPage(page);
    const first = page.getByTestId('resource-link').first();
    await expect(first).toBeVisible({ timeout: SEARCH_NAV_TIMEOUT_MS });

    await test.step('labels equal the Spanish text file and differ from English', async () => {
      for (const [file, key] of [
        ['common', 'call_to_action.print'],
        ['common', 'call_to_action.share'],
        ['page-search', 'sort.label'],
      ]) {
        const spanish = textKey(SPANISH, file, key);
        const english = textKey('en', file, key);
        expect(spanish, `${key} is translated in the text files`).not.toBe(
          english,
        );
        await expect(page.getByText(spanish).first(), key).toBeVisible();
      }
    });

    await test.step('the question stem and the card titles equal the API answer in Spanish', async () => {
      const answer = await apiAnswer(page, 'comida', SPANISH);
      const visible = question(page).first();
      await expect(visible).toBeVisible();
      const id = (await visible.getAttribute('data-question'))!;
      const stem = answer.clarification.questions.find(
        (q) => q.id === id,
      )?.stem;
      expect(stem, `the API has question ${id}`).toBeTruthy();
      await expect(visible).toContainText(stem!);
      const english = await apiAnswer(page, 'comida', 'en');
      const englishStem = english.clarification.questions.find(
        (q) => q.id === id,
      )?.stem;
      expect(stem, 'the Spanish stem differs from the English one').not.toBe(
        englishStem,
      );

      const ownCall = page.waitForResponse(
        (response) =>
          response.url().includes('/api/v2-search') &&
          response.request().method() === 'GET',
      );
      await answerFirstQuestion(page);
      const response = await ownCall;
      expect(
        new URL(response.url()).searchParams.get('locale'),
        'the page asks the API for Spanish',
      ).toBe(SPANISH);
      const separate = (await (
        await page.request.get(response.url())
      ).json()) as ApiAnswer;
      const names = new Set(
        separate.search.hits.hits.map((hit) => hit._source.name),
      );
      expect(names.size).toBeGreaterThan(0);
      await expect
        .poll(
          async () =>
            (
              await page
                .getByTestId('resource-link')
                .filter({ visible: true })
                .allInnerTexts()
            )
              .slice(0, COMPARED_CARDS)
              .map((title) => title.replace(/^\d+\.\s*/, '').trim())
              .filter((title) => !names.has(title)),
          { timeout: SEARCH_NAV_TIMEOUT_MS },
        )
        .toEqual([]);
      await expect(page.getByTestId('resource-link').first()).toBeVisible();
    });

    await test.step('no English leftover from the text files', async () => {
      await expectNoEnglishLeftover(page);
    });
  });

  test('service page: Spanish labels and no English leftover from the text files', async ({
    page,
  }) => {
    await page.goto(url(`search?query=comida&${placeParams()}`));
    await waitForSearchResultsSettled(page);
    const from = page.url();
    const link = page.getByTestId('resource-link').first();
    const title = (await link.innerText()).replace(/^\d+\.\s*/, '').trim();
    const names = (
      await apiAnswer(page, 'comida', SPANISH)
    ).search.hits.hits.map((hit) => hit._source.name);
    expect(names, 'the card title is an API Spanish name').toContain(title);
    await link.click();
    await expect(page).not.toHaveURL(from, { timeout: SEARCH_NAV_TIMEOUT_MS });
    await expect(page.locator('h1').first()).toBeVisible();
    await expect(
      page.getByText(title).filter({ visible: true }).first(),
    ).toBeVisible();
    await waitForSpanishPage(page);
    await expect(
      page
        .getByText(textKey(SPANISH, 'page-resource', 'eligibility'), {
          exact: true,
        })
        .first(),
    ).toBeVisible();
    await expectNoEnglishLeftover(page);
  });

  test('find: the place question has no English leftover from the text files', async ({
    page,
  }) => {
    // 12-18 rule (#1457, #1473): /find asks only for the place; the need
    // question and its Skip button are gone from it.
    await page.goto(url(`find?query=comida&refine=1`));
    await waitForSpanishPage(page);
    const guide = page.getByTestId('search-dialog');
    await expect(guide).toBeVisible({ timeout: SEARCH_NAV_TIMEOUT_MS });
    await expect(guide.getByTestId('location-field')).toBeVisible({
      timeout: SEARCH_NAV_TIMEOUT_MS,
    });
    await expect(guide.getByTestId('guide-see-results')).toHaveCount(0);
    await expectNoEnglishLeftover(page);
  });
});

test.describe('10.1 known failures: English on the Spanish pages', () => {
  test.use({ viewport: DESKTOP });
  test.setTimeout(120_000);

  const results = async (page: Page) => {
    await page.goto(url(`search?query=comida&${placeParams()}`));
    await waitForSearchResultsSettled(page);
    await expect(page.getByTestId('resource-link').first()).toBeVisible({
      timeout: SEARCH_NAV_TIMEOUT_MS,
    });
    await expect(question(page).first()).toBeVisible();
  };

  test('home: Accessibility is Spanish', async ({ page }) => {
    await page.goto(url(''));
    await waitForSpanishPage(page);
    await expect(page.getByTestId('search-trigger').first()).toBeVisible();
    await expectKnownLeftoverGone(
      page,
      'Accessibility',
      'known-failures-1218 #27: the accessibility button shows the English word on every Spanish page',
    );
  });

  test('question on /find: Close and Edit are Spanish', async ({ page }) => {
    await page.goto(url(`find?query=comida&refine=1`));
    await waitForSpanishPage(page);
    await expect(page.getByTestId('search-dialog')).toBeVisible({
      timeout: SEARCH_NAV_TIMEOUT_MS,
    });
    await expect
      .poll(() => visibleTexts(page), { message: 'the guide shows its text' })
      .toEqual(expect.arrayContaining(['Close', 'Edit']));
    await expectKnownProductFault(
      async () =>
        expect(
          (await visibleTexts(page)).filter((t) =>
            ['Close', 'Edit'].includes(t),
          ),
          'English guide words',
        ).toEqual([]),
      'known-failures-1218 #28: the guide shows the English words Close and Edit',
      /English guide words/,
    );
  });

  test('results: the Matches control reads Spanish', async ({ page }) => {
    await results(page);
    await expect(page.getByTestId('matches-select')).toBeVisible();
    await expectKnownProductFault(
      () =>
        expect(
          page.getByTestId('matches-select'),
          'Matches reads Spanish',
        ).not.toContainText(/all results/i),
      'known-failures-1218 #29: the Matches control shows the English "All results"',
      /Matches reads Spanish/,
    );
  });

  test('results: a question shows Mostrar más and Ninguna, not English', async ({
    page,
  }) => {
    await results(page);
    const box = question(page).first();
    await expectKnownProductFault(
      () =>
        expect(box, 'question reads Spanish').not.toContainText(
          /show more|none of these/i,
        ),
      'known-failures-1218 #30: the question shows the English "Show more" and "None of these"',
      /question reads Spanish/,
    );
  });
});

test.describe('10.1 known failure on the phone: English List on the Spanish results', () => {
  test.use({ viewport: PHONE });
  test.setTimeout(120_000);

  test('results: the List view switch is Spanish', async ({ page }) => {
    await page.goto(url(`search?query=comida&${placeParams()}`));
    await waitForSearchResultsSettled(page);
    await expect(page.getByTestId('resource-link').first()).toBeVisible({
      timeout: SEARCH_NAV_TIMEOUT_MS,
    });
    await expectKnownLeftoverGone(
      page,
      'List',
      'known-failures-1218 #56: the phone view switch shows the English word List on a Spanish page',
    );
  });
});

for (const viewport of [PHONE, DESKTOP]) {
  test.describe(`10.2 change to Spanish at ${viewport.width}px`, () => {
    test.use({ viewport });
    test.setTimeout(150_000);

    test('place, answer and filter stay; the question turns Spanish', async ({
      page,
    }) => {
      await page.goto(url(`search?query=comida&${placeParams()}`, 'en'));
      await waitForSearchResultsSettled(page);
      await expect(question(page).first()).toBeVisible({
        timeout: SEARCH_NAV_TIMEOUT_MS,
      });

      await test.step('answer the first question and set one filter', async () => {
        await answerFirstQuestion(page);
        await expect
          .poll(() => new URL(page.url()).searchParams.get('needs'), {
            timeout: SEARCH_NAV_TIMEOUT_MS,
          })
          .not.toBeNull();
        await page
          .getByTestId('toolbar-filter')
          .filter({ visible: true })
          .first()
          .click();
        const tick = page.locator('button[role=checkbox]:visible');
        await expect(async () => {
          await openFilterGroups(page);
          await expect(tick.first()).toBeVisible({
            timeout: UI_SHELL_TIMEOUT_MS,
          });
        }).toPass({ timeout: SEARCH_NAV_TIMEOUT_MS });
        await tick.first().click();
        await expect
          .poll(
            () =>
              [...new URL(page.url()).searchParams.keys()].some((key) =>
                key.startsWith('filters'),
              ),
            { timeout: SEARCH_NAV_TIMEOUT_MS },
          )
          .toBe(true);
        await page.keyboard.press('Escape');
        await expect(page.getByRole('dialog')).toBeHidden();
      });

      const before = new URL(page.url()).searchParams;
      const kept = ['location', 'coords', 'needs'];
      const filterKeys = [...before.keys()].filter((key) =>
        key.startsWith('filters'),
      );
      expect(
        filterKeys.length,
        'the filter put a parameter in the URL',
      ).toBeGreaterThan(0);

      await test.step('switch to Spanish', async () => {
        await switchToSpanish(page, viewport.width < 640);
        await waitForSearchResultsSettled(page);
      });

      const after = new URL(page.url()).searchParams;
      for (const key of [...kept, ...filterKeys]) {
        expect(after.get(key), `${key} stays after the switch`).toBe(
          before.get(key),
        );
      }
      await expect(page.locator('html')).toHaveAttribute('lang', /^es/);
      await expect(question(page).first()).toBeVisible({
        timeout: SEARCH_NAV_TIMEOUT_MS,
      });
      await test.step('the question stem equals the Spanish API answer', async () => {
        const api = new URL(siteUrl('api/v2-search'));
        api.search = after.toString();
        api.searchParams.set('locale', SPANISH);
        const response = await page.request.get(api.href);
        expect(response.status(), 'the v2 search API answers').toBe(200);
        const answer = (await response.json()) as ApiAnswer;
        const shown = question(page).first();
        const id = await shown.getAttribute('data-question');
        const stem = answer.clarification.questions.find(
          (q) => q.id === id,
        )?.stem;
        expect(stem, `the API has question ${id}`).toBeTruthy();
        // A broadening question shows the fixed Spanish title "¿Algo más?"
        // (12-16, v2_strip_anything_else); every other question shows its
        // stem from the API.
        await expect(shown).toContainText(
          id!.startsWith('broaden:')
            ? textKey(SPANISH, 'common', 'v2_strip_anything_else')
            : stem!,
        );
      });
      await expectNoEnglishLeftover(page);
    });
  });
}

test.describe('10.3 /es crisis at 390px', () => {
  test.use({ viewport: PHONE });

  test('quiero suicidarme shows the crisis card in Spanish with the same numbers', async ({
    page,
  }) => {
    await page.goto(url(`search?query=quiero%20suicidarme&${placeParams()}`));
    const card = page.getByTestId('crisis-card');
    await expect(card).toBeVisible({ timeout: SEARCH_NAV_TIMEOUT_MS });
    await expect(page.getByTestId('crisis-call-911')).toHaveAttribute(
      'href',
      'tel:911',
    );
    await expect(page.getByTestId('crisis-call-988')).toHaveAttribute(
      'href',
      'tel:988',
    );
    await expect(card).toContainText(
      textKey(SPANISH, 'common', 'v2_crisis_card_title'),
    );
    expect(
      textKey(SPANISH, 'common', 'v2_crisis_card_title'),
      'the Spanish crisis title differs from the English one',
    ).not.toBe(textKey('en', 'common', 'v2_crisis_card_title'));
    const english: Locator = card.getByText(
      textKey('en', 'common', 'v2_crisis_card_title'),
    );
    await expect(english).toHaveCount(0);
    await expectSpanishAnchor(page);
  });
});
