import { unlinkSync, writeFileSync } from 'node:fs';

import type { APIRequestContext } from '@playwright/test';

import { baseURL } from '../playwright.config';
import { V2_API_SITES } from './fixtures/tenants';
import { expect, LOCALE, test, hasWashingtonV2Data, SEATTLE } from './helpers';

/** What a crisis search answers: the danger question, the crisis services and the hotlines. */

type Question = {
  kind: string;
  level: number;
  options: { label: string; parameter: string; value: string }[];
  hotlines?: unknown[];
};
type Answer = {
  questions: Question[];
  results: { id: string; crisis_pin?: boolean }[];
  notices?: { code: string }[];
};

const API_TIMEOUT_MS = 60_000;
const [LON, LAT] = SEATTLE.coords.split(',').map(Number);
const emergencyOf = (answer: Answer) =>
  answer.questions?.find((question) => question.kind === 'emergency');
const pinsOf = (answer: Answer) =>
  answer.results.filter((hit) => hit.crisis_pin).map((hit) => hit.id);

async function siteSearch(
  request: APIRequestContext,
  params: Record<string, string>,
) {
  const base = baseURL.endsWith('/') ? baseURL : `${baseURL}/`;
  const query = new URLSearchParams({
    coords: SEATTLE.coords,
    locale: LOCALE,
    ...params,
  });
  const reply = await request.get(`${base}api/v2-search?${query}`, {
    timeout: API_TIMEOUT_MS,
  });
  expect(reply.status(), `answer for ${query}`).toBe(200);
  return (await reply.json()) as Answer;
}

test.describe('v2 crisis answers', () => {
  test.setTimeout(240_000);
  test.beforeEach(() => {
    test.skip(!hasWashingtonV2Data(), 'needs the Washington v2 data');
  });

  // A person who feels hopeless is asked how soon they need help, and "I'm in danger right now" comes first, so one tap reaches emergency help.
  test('the danger question asks how soon, with danger right now first', async ({
    request,
  }) => {
    const answer = await siteSearch(request, { query: 'i feel hopeless' });
    const options = emergencyOf(answer)?.options ?? [];
    expect(
      options.map((option) => option.value),
      'the danger question offers the five how-soon choices',
    ).toEqual(['U-0', 'U-1', 'U-2', 'U-3', 'U-4']);
    expect(options.map((option) => option.parameter)).toEqual(
      Array(5).fill('urgency'),
    );
    expect(options[0].label).toMatch(/in danger right now/i);
    for (const option of options) expect(option.label.trim()).not.toBe('');
  });

  // A person in crisis who sorts the list by name or distance still finds the crisis services at the top, once each.
  // Fault, open: for a crisis text, the sort by name, organization or distance swaps one of the top crisis services (a 988 chat) for another one.
  for (const [name, search] of [
    ['a crisis text', { query: 'suicide crisis' }],
    ['a danger answer with no text', { urgency: 'U-0' }],
  ] as const) {
    for (const sort of ['relevance', 'name', 'organization', 'distance']) {
      test(`crisis services lead the ${sort} sort for ${name}`, async ({
        request,
      }) => {
        const usual = await siteSearch(request, search);
        const pinned = pinsOf(usual);
        expect(pinned.length, 'crisis services in the answer').toBeGreaterThan(
          0,
        );
        const first = await siteSearch(request, { ...search, sort });
        const second = await siteSearch(request, {
          ...search,
          sort,
          page: '2',
        });
        const ids = first.results.map((hit) => hit.id);
        expect(
          ids.slice(0, pinned.length),
          `crisis services lead page 1 sorted by ${sort}`,
        ).toEqual(pinned);
        if (sort !== 'relevance') {
          expect(ids, `the ${sort} sort changes the order`).not.toEqual(
            usual.results.map((hit) => hit.id),
          );
        }
        expect(
          second.results.length,
          `page 2 sorted by ${sort}`,
        ).toBeGreaterThan(0);
        expect(
          second.results.filter((hit) => ids.includes(hit.id)),
          `services that page 2 sorted by ${sort} repeats`,
        ).toEqual([]);
      });
    }
  }

  test.describe('when a read is too slow', () => {
    test.describe.configure({ mode: 'default' });
    const apiUrl = process.env.E2E_API_URL;
    const slowReadFile = process.env.E2E_SLOW_READ_FILE;
    const tenantId = V2_API_SITES.find((site) => site.key === 'WA')!.tenantId;

    test.skip(
      !apiUrl || !slowReadFile,
      'needs E2E_API_URL and E2E_SLOW_READ_FILE: a Norse-API whose reads can be held back',
    );
    test.afterEach(() => {
      if (slowReadFile) {
        try {
          unlinkSync(slowReadFile);
        } catch {}
      }
    });

    const holdBack = (operation: string) =>
      writeFileSync(
        slowReadFile!,
        JSON.stringify({ operation, page: null, ms: 8000 }),
      );

    async function apiSearch(
      request: APIRequestContext,
      params: Record<string, string>,
    ) {
      const query = new URLSearchParams({
        tenant_id: tenantId,
        locale: LOCALE,
        lat: String(LAT),
        lng: (LON + Math.random() / 1000).toFixed(6),
        ...params,
      });
      const reply = await request.get(`${apiUrl}/v2/search?${query}`, {
        headers: { 'x-api-key': process.env.E2E_API_KEY ?? 'local' },
        timeout: API_TIMEOUT_MS,
      });
      return {
        status: reply.status(),
        body: (await reply.json()) as Answer,
      };
    }

    // Fault, open: through the site, a crisis search with a slow read can give an error page, because the site stops waiting after 6 seconds and the search needs about as long.
    // A person in danger who scrolls on while the search is struggling still gets an answer with the hotlines, not an error page.
    test('an emergency search answers on every page, with hotlines', async ({
      request,
    }) => {
      holdBack('hybrid_rrf_vector');
      const calm = await apiSearch(request, {
        query: 'food pantry',
        page: '2',
      });
      expect(
        calm.status,
        'the slow read reaches the API: an ordinary later page is refused',
      ).toBe(503);
      for (const page of ['1', '2']) {
        const { status, body } = await apiSearch(request, {
          query: 'suicide crisis',
          page,
        });
        expect(status, `emergency search, page ${page}`).toBe(200);
        expect(
          emergencyOf(body)?.hotlines?.length,
          `hotlines on page ${page}`,
        ).toBeGreaterThan(0);
        expect(body.notices?.map((notice) => notice.code)).toContain(
          'partial_results',
        );
      }
    });

    // A person in crisis who filtered by language keeps the crisis services when the filter cannot be read in time.
    test('crisis services stay when the filter read is too slow', async ({
      request,
    }) => {
      const search = {
        query: 'suicide crisis',
        'filters[languages]': 'Spanish',
      };
      const usual = await apiSearch(request, search);
      const pinned = pinsOf(usual.body);
      expect(pinned.length, 'crisis services with the filter').toBeGreaterThan(
        0,
      );
      holdBack('hybrid_facet_narrow');
      const slow = await apiSearch(request, search);
      expect(slow.status).toBe(200);
      expect(
        slow.body.notices?.map((notice) => notice.code),
        'the slow read reaches the API',
      ).toContain('partial_results');
      expect(pinsOf(slow.body), 'crisis services after the slow read').toEqual(
        pinned,
      );
      expect(emergencyOf(slow.body)?.hotlines?.length).toBeGreaterThan(0);
    });
  });
});
