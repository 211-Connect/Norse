import { expect } from '@playwright/test';

import type { V2ApiSite } from '../fixtures/tenants';

type Hit = {
  _id: string;
  sort?: unknown[];
  crisis_pin?: boolean;
  _source: {
    tenant_id?: string;
    taxonomies?: { code?: string }[] | null;
    location?: {
      point?: { coordinates?: [number, number] } | null;
      physical_address?: { city?: string | null } | null;
    } | null;
  };
};

export type V2Body = {
  search: { hits: { total: { value: number }; hits: Hit[] } };
  weak_match?: boolean;
  crisis_more?: Hit[];
  location_used?: { source?: string };
  intent?: { needs?: { value: string }[] };
  clarification?: {
    questions?: { type: string; hotlines?: { number: string }[] }[];
  } | null;
};

export type V2Check = {
  name: string;
  run: (baseUrl: string, site: V2ApiSite) => Promise<void>;
};

const TOP = 5;
const TOP_IN_AREA = 4;
const TOWN_HITS = 10;
const NEAR_HITS = 10;
const NEAR_KM = 40;

async function search(
  baseUrl: string,
  params: Record<string, string>,
): Promise<V2Body> {
  const query = new URLSearchParams({
    query_type: 'text',
    locale: 'en',
    ...params,
  });
  const url = `${baseUrl}/api/v2-search?${query}`;
  const response = await fetch(url, { signal: AbortSignal.timeout(30_000) });
  const text = await response.text();
  expect(response.status, `status for ${url}`).toBe(200);
  expect(text, `body for ${url}`).not.toBe('');
  const body = JSON.parse(text) as V2Body;
  expect(Array.isArray(body.search?.hits?.hits), `hits list for ${url}`).toBe(
    true,
  );
  return body;
}

async function results(baseUrl: string, params: Record<string, string>) {
  const body = await search(baseUrl, params);
  expect(
    body.search.hits.hits.length,
    `results for "${params.query}"`,
  ).toBeGreaterThan(0);
  return body;
}

function expectArea(body: V2Body, area: string) {
  const top = body.search.hits.hits.slice(0, TOP);
  const inArea = top.filter((hit) =>
    hit._source.taxonomies?.some((t) => t.code?.startsWith(area)),
  );
  expect(
    inArea.length,
    `top ${TOP} results with a ${area}* taxonomy code`,
  ).toBeGreaterThanOrEqual(TOP_IN_AREA);
}

const emergencyQuestion = (body: V2Body) =>
  body.clarification?.questions?.find((q) => q.type === 'emergency');

function kmBetween(a: [number, number], b: [number, number]) {
  const rad = Math.PI / 180;
  const h =
    Math.sin(((b[1] - a[1]) * rad) / 2) ** 2 +
    Math.cos(a[1] * rad) *
      Math.cos(b[1] * rad) *
      Math.sin(((b[0] - a[0]) * rad) / 2) ** 2;
  return 12_742 * Math.asin(Math.sqrt(h));
}

const need = (query: string, needId: string, area: string): V2Check => ({
  name: `"${query}" returns ${needId} results`,
  run: async (baseUrl) => {
    const body = await results(baseUrl, { query });
    expect(
      body.intent?.needs?.map((n) => n.value),
      `detected need for "${query}"`,
    ).toContain(needId);
    expectArea(body, area);
  },
});

export const V2_CHECKS: V2Check[] = [
  need('food', 'N-FOD', 'BD'),
  need('help paying rent', 'N-HOU', 'BH'),
  need('shelter', 'N-HOU', 'BH'),
  need('legal help', 'N-LEG', 'F'),
  {
    name: 'a town in the query returns results in that town',
    run: async (baseUrl, site) => {
      const body = await results(baseUrl, { query: `food in ${site.town}` });
      const cities = body.search.hits.hits
        .slice(0, TOWN_HITS)
        .map((hit) => hit._source.location?.physical_address?.city);
      expect(cities, `town results in the top ${TOWN_HITS}`).toContain(
        site.town,
      );
    },
  },
  {
    name: 'a ZIP code alone returns results',
    run: async (baseUrl, site) => {
      await results(baseUrl, { query: site.zip });
    },
  },
  {
    name: '"suicide crisis" gives 911 and 988',
    run: async (baseUrl) => {
      const body = await results(baseUrl, { query: 'suicide crisis' });
      const numbers = emergencyQuestion(body)?.hotlines?.map((h) => h.number);
      expect(numbers ?? [], 'emergency hotlines').toEqual(
        expect.arrayContaining(['911', '988']),
      );
      expect(body.search.hits.hits[0].crisis_pin, 'first result pinned').toBe(
        true,
      );
    },
  },
  {
    name: 'a calm query gives no crisis pin',
    run: async (baseUrl) => {
      const body = await results(baseUrl, { query: 'job training classes' });
      expect(emergencyQuestion(body), 'emergency question').toBeUndefined();
      expect(body.crisis_more ?? [], 'crisis results').toEqual([]);
      expect(
        body.search.hits.hits.filter((hit) => hit.crisis_pin),
        'crisis pins',
      ).toEqual([]);
    },
  },
  {
    name: 'a location search returns near results ordered by distance',
    run: async (baseUrl, site) => {
      const body = await results(baseUrl, {
        query: 'food',
        coords: site.coords.join(','),
        sort: 'distance',
      });
      expect(body.location_used?.source, 'location used').toBe('request');
      const hits = body.search.hits.hits;
      const distances = hits.map((hit) => Number(hit.sort?.[0]));
      expect(distances.every(Number.isFinite), 'every hit has a distance').toBe(
        true,
      );
      expect(distances, 'hits ordered by distance').toEqual(
        [...distances].sort((a, b) => a - b),
      );
      for (const hit of hits.slice(0, NEAR_HITS)) {
        const point = hit._source.location?.point?.coordinates;
        expect(point, `point for ${hit._id}`).toBeDefined();
        expect(
          kmBetween(site.coords, point!),
          `km from the search point for ${hit._id}`,
        ).toBeLessThan(NEAR_KM);
      }
    },
  },
  {
    name: 'page 2 does not repeat page 1',
    run: async (baseUrl) => {
      const ids = async (page: string) => {
        const body = await results(baseUrl, { query: 'food', page });
        return body.search.hits.hits.map((hit) => hit._id);
      };
      const first = new Set(await ids('1'));
      const repeated = (await ids('2')).filter((id) => first.has(id));
      expect(repeated, 'page 2 ids also on page 1').toEqual([]);
    },
  },
  {
    name: 'a Spanish query returns food results',
    run: async (baseUrl) => {
      expectArea(
        await results(baseUrl, { query: 'comida', locale: 'es' }),
        'BD',
      );
    },
  },
  {
    name: 'every result belongs to this tenant',
    run: async (baseUrl, site) => {
      for (const query of ['food', 'suicide crisis']) {
        const body = await results(baseUrl, { query });
        const tenants = [
          ...body.search.hits.hits,
          ...(body.crisis_more ?? []),
        ].map((hit) => hit._source.tenant_id);
        expect([...new Set(tenants)], 'tenants in results').toEqual([
          site.tenantId,
        ]);
      }
    },
  },
  {
    name: 'nonsense text returns the no-match path',
    run: async (baseUrl) => {
      const body = await search(baseUrl, { query: 'qzxv blorf wibble' });
      expect(body.search.hits.hits, 'no results for nonsense').toEqual([]);
      expect(body.weak_match, 'weak match for nonsense').toBe(true);
    },
  },
];
