import { expect, test } from '@playwright/test';
import type { V2NewBlocks } from '../../src/app/(app)/features/search/v2/v2-answer-blocks';
import type { V2AnswerQuestion } from '../../src/app/(app)/features/search/v2/v2-answer-questions';
import type { V2FlatResult } from '../../src/app/(app)/features/search/v2/v2-flat-answer';
import needNames from '../../src/payload/components/scorecards/sune-v1-needs.json' with { type: 'json' };

import type { V2ApiSite, V2Place } from '../fixtures/tenants';
import { e2eBypassHeaders } from '../helpers/e2e-bypass';
import { type LonLat, milesBetween, milesToOutline, type Outline } from './geo';

type Hit = V2FlatResult;

type Question = Pick<V2AnswerQuestion, 'kind' | 'level'> &
  Partial<Pick<V2AnswerQuestion, 'hotlines' | 'options'>>;

export type V2Body = V2NewBlocks & {
  total_items: number;
  results: Hit[];
  crisis_more?: Hit[];
  intent?: { needs?: { value: string }[] };
  rules_version?: string;
  questions?: Question[];
};

export type V2Check = {
  name: string;
  places?: (site: V2ApiSite) => { label: string }[];
  run: (
    baseUrl: string,
    site: V2ApiSite,
    place?: { label: string },
  ) => Promise<void>;
};

const TOP = 5;
const TOP_IN_AREA = 4;
const TOWN_HITS = 10;
const TOWN_WANTED = 5;
const ORGANIZATION_LEADS = 3;
const FOOD_CODE = 'BD';
const FULL = 300;
const PAGES = ['1', '2', '3'];
const RADIUS_MILES = 10;
const ADDRESS_MILES = 0.5;
const SMALL_RADIUS = '5';
const LARGE_RADIUS = '25';
export const TOLERANCE_MILES = 0.05;
const PARALLEL_SEARCHES = 5;
const SPREAD_POINTS = 24;
const SPREAD_DEGREES = 0.01;
const SAME_RESULTS = 8;
const TIER1_CODE_LENGTH = 'N-FOD'.length;
const DISASTER_CODE = 'N-DIS';
const TIER1_NEEDS = needNames.filter(
  (n) => n.code.length === TIER1_CODE_LENGTH && n.code !== DISASTER_CODE,
);
const TIER2_NEEDS = needNames.filter((n) => n.code.length > TIER1_CODE_LENGTH);
const POPUP = 1;
const BEFORE_RESULTS = 2;
const BESIDE_RESULTS = 3;

export const siteFetch = (url: string) =>
  fetch(url, {
    headers: e2eBypassHeaders(),
    signal: AbortSignal.timeout(30_000),
  });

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
  const response = await siteFetch(url);
  const text = await response.text();
  expect(response.status, `status for ${url}`).toBe(200);
  expect(text, `body for ${url}`).not.toBe('');
  const body = JSON.parse(text) as V2Body;
  expect(Array.isArray(body.results), `hits list for ${url}`).toBe(true);
  return body;
}

async function results(baseUrl: string, params: Record<string, string>) {
  const body = await search(baseUrl, params);
  expect(body.results.length, `results for "${params.query}"`).toBeGreaterThan(
    0,
  );
  return body;
}

function expectArea(body: V2Body, area: string) {
  const top = body.results.slice(0, TOP);
  const inArea = top.filter((hit) =>
    (hit.taxonomies as { code?: string }[] | undefined)?.some((t) =>
      t.code?.startsWith(area),
    ),
  );
  expect(
    inArea.length,
    `top ${TOP} results with a ${area}* taxonomy code`,
  ).toBeGreaterThanOrEqual(TOP_IN_AREA);
}

function expectLayerAnswered(body: V2Body, label: string) {
  expect(
    body.rules_version,
    `clarification layer answered for ${label}`,
  ).toBeTruthy();
}

export async function knownFailure(
  baseUrl: string,
  assertion: string,
  run: Promise<void>,
) {
  const error = await run.then(
    () => undefined,
    (thrown: Error) => thrown,
  );
  if (!error) return;
  const alive = await results(baseUrl, { query: 'food' }).then(
    () => true,
    () => false,
  );
  if (alive && error.message.split('\n')[0].includes(assertion)) throw error;
  console.error(
    `not the known failure${alive ? '' : ' (the API is down)'}: ${error.message}`,
  );
}

export async function unstableKnownFailure(
  baseUrl: string,
  assertion: string,
  run: Promise<void>,
) {
  const error = await run.then(
    () => undefined,
    (thrown: Error) => thrown,
  );
  if (!error) return;
  const isKnown = await knownFailure(
    baseUrl,
    assertion,
    Promise.reject(error),
  ).then(
    () => false,
    () => true,
  );
  if (!isKnown) throw error;
  test.info().annotations.push({
    type: 'known unstable failure',
    description: error.message.split('\n')[0],
  });
}

const isEmergency = (q: Question) =>
  q.kind === 'emergency' || Boolean(q.hotlines?.length);

const isUrgency = (q: Question) => q.kind === 'urgency' && !isEmergency(q);

const isNeed = (q: Question) => !isEmergency(q) && q.kind !== 'urgency';

const questionsIn = (body: V2Body) => body.questions ?? [];

const emergencyQuestion = (body: V2Body) => questionsIn(body).find(isEmergency);

const allPlaces = (body: V2Body) => [
  ...(body.location?.typed ?? []),
  ...(body.location?.selected ?? []),
];

const typedPlaceUsed = (body: V2Body) =>
  body.location?.typed.find((place) => place.used);

const hasNotice = (body: V2Body, code: string) =>
  Boolean(body.notices?.some((notice) => notice.code === code));

const leadersOf = (hits: Hit[]) => hits.filter((hit) => !hit.folded);

const repeats = (values: string[]) => values.length - new Set(values).size;

const groupsOf = (hits: Hit[]) =>
  hits.flatMap((hit) => (hit.group_key ? [hit.group_key] : []));

const withoutItsService = (hits: Hit[]) => {
  const listed = new Set(groupsOf(leadersOf(hits)));
  return ids(
    hits.filter((hit) => hit.folded && !listed.has(hit.group_key ?? '')),
  );
};

const organizationOf = (hit: Hit) => hit.organization_name;

const pointOf = (hit: Hit): LonLat | undefined =>
  hit.lat != null && hit.lng != null ? [hit.lng, hit.lat] : undefined;

export const milesFrom = (from: LonLat) => (hit: Hit) => {
  const point = pointOf(hit);
  return point ? milesBetween(from, point) : Number.POSITIVE_INFINITY;
};

async function outlineMiles(baseUrl: string, regionId: string) {
  const url = `${baseUrl}/api/region-area?${new URLSearchParams({ id: regionId, locale: 'en' })}`;
  const response = await siteFetch(url);
  expect(response.status, `status for ${url}`).toBe(200);
  const { geometry } = (await response.json()) as { geometry: Outline };
  return (hit: Hit) => {
    const point = pointOf(hit);
    return point ? milesToOutline(point, geometry) : Number.POSITIVE_INFINITY;
  };
}

const ids = (hits: Hit[]) => hits.map((hit) => hit.id);

const hitsFor = async (baseUrl: string, params: Record<string, string>) =>
  (await results(baseUrl, params)).results;

const coordsParam = (place: V2Place) => place.coords!.join(',');

const spreadCoordsParams = (place: V2Place) =>
  Array.from({ length: SPREAD_POINTS }, (_, i) =>
    [
      place.coords![0] + (i - SPREAD_POINTS / 2) * SPREAD_DEGREES,
      place.coords![1],
    ].join(','),
  );

const shared = (a: string[], b: string[]) =>
  a.filter((id) => b.includes(id)).length;

async function inBatches<T, R>(items: T[], run: (item: T) => Promise<R>) {
  const done: R[] = [];
  for (let i = 0; i < items.length; i += PARALLEL_SEARCHES) {
    done.push(
      ...(await Promise.all(items.slice(i, i + PARALLEL_SEARCHES).map(run))),
    );
  }
  return done;
}

function outOfOrder(miles: number[]) {
  return miles.filter((m, i) => i > 0 && m < miles[i - 1] - TOLERANCE_MILES);
}

const afterNoPoint = (hits: Hit[]) => {
  const first = hits.findIndex((hit) => !pointOf(hit));
  return first < 0 ? [] : ids(hits.slice(first).filter((hit) => pointOf(hit)));
};

async function expectNearestFirst(
  baseUrl: string,
  params: Record<string, string>,
  miles: (hit: Hit) => number,
  label: string,
) {
  const full = await hitsFor(baseUrl, { ...params, limit: String(FULL) });
  const paged: Hit[] = [];
  let pageSize = 0;
  for (const page of PAGES) {
    const body = await search(baseUrl, { ...params, page });
    if (!pageSize) pageSize = leadersOf(body.results).length;
    paged.push(...body.results);
  }
  const listed = leadersOf(paged);
  expect(listed.length, `${label}: paged results`).toBeGreaterThan(0);
  expect(
    afterNoPoint(listed),
    `${label}: results with no map point are last`,
  ).toEqual([]);
  expect(outOfOrder(listed.map(miles)), `${label}: distances in order`).toEqual(
    [],
  );
  expect(repeats(ids(paged)), `${label}: repeated results over pages`).toBe(0);
  expect(repeats(groupsOf(listed)), `${label}: services listed twice`).toBe(0);
  expect(
    miles(listed[0]),
    `${label}: first result is the nearest in the full set`,
  ).toBeLessThanOrEqual(Math.min(...full.map(miles)) + TOLERANCE_MILES);
  expect(
    listed.length,
    `${label}: pages ${PAGES.join(', ')} cover the full set`,
  ).toBe(Math.min(leadersOf(full).length, pageSize * PAGES.length));
  expect(
    withoutItsService(paged),
    `${label}: folded rows with no listed service`,
  ).toEqual([]);
}

const placed = (
  name: string,
  places: (site: V2ApiSite) => V2Place[],
  run: (baseUrl: string, place: V2Place, site: V2ApiSite) => Promise<void>,
): V2Check => ({
  name,
  places,
  run: (baseUrl, site, place) =>
    run(baseUrl, (place ?? places(site)[0]) as V2Place, site),
});

// A person who types a town with their need sees local services first, also in a small town with few of them.
// In small towns a local service can stand below pantries 18 to 39 miles away of about the same relevance, because the
// guard for very relevant results holds it (seen for the WIC office in 'food in Omak'). New with the switch, kept on purpose.
// In Toppenish the Yakama Nation food bank in town stands below the Zillah pantry 2 miles away, though the search rates
// them about equally relevant. Seen on the switch.
async function foodServicesIn(baseUrl: string, regionId: string) {
  const miles = await outlineMiles(baseUrl, regionId);
  const inPlace = (hit: Hit) => miles(hit) === 0;
  const listed = async (params: Record<string, string>) => {
    const body = await search(baseUrl, {
      ...params,
      region: regionId,
      limit: String(FULL),
    });
    return body.results.filter(inPlace);
  };
  const foodBrowse = await listed({
    query: '',
    taxonomy: FOOD_CODE,
    group_by: 'location',
  });
  const foodSearch = await listed({ query: 'food' });
  return { inPlace, existing: new Set(ids([...foodBrowse, ...foodSearch])) };
}

const townCheck = placed(
  'a town in the query returns results in that town',
  (site) => site.towns,
  async (baseUrl, place) => {
    const { inPlace, existing } = await foodServicesIn(
      baseUrl,
      place.regionId!,
    );
    const cards = leadersOf(
      await hitsFor(baseUrl, {
        query: `food in ${place.town}`,
        limit: String(FULL),
      }),
    );
    const expectTownCards = (
      top: number,
      wanted: number,
      isLocal: (hit: Hit) => boolean,
      detail: string,
    ) =>
      expect(
        cards.slice(0, top).filter(isLocal).length,
        `town results in the top ${top} cards (${detail})`,
      ).toBeGreaterThanOrEqual(wanted);
    if (place.localCardsFirst) {
      expectTownCards(
        place.localCardsFirst,
        place.localCardsFirst,
        (hit) => hit.address?.city === place.town,
        place.label,
      );
      return;
    }
    expect(
      existing.size,
      `food services that exist in ${place.label}`,
    ).toBeGreaterThan(0);
    expectTownCards(
      TOWN_HITS,
      Math.min(TOWN_WANTED, existing.size),
      inPlace,
      `${place.label}, ${existing.size} exist`,
    );
  },
);

const radiusCheck = placed(
  'a radius holds only results inside it',
  (site) => site.points,
  async (baseUrl, place) => {
    await results(baseUrl, { query: 'food', coords: coordsParam(place) });
    for (const sort of ['relevance', 'distance']) {
      const hits = (
        await search(baseUrl, {
          query: 'food',
          coords: coordsParam(place),
          distance: String(RADIUS_MILES),
          sort,
          limit: String(FULL),
        })
      ).results;
      const miles = milesFrom(place.coords!);
      expect(
        ids(
          hits.filter(
            (h) => pointOf(h) && miles(h) > RADIUS_MILES + TOLERANCE_MILES,
          ),
        ),
        `results farther than ${RADIUS_MILES} miles (${place.label}, ${sort})`,
      ).toEqual([]);
    }
  },
);

const subsetCheck = placed(
  'a smaller radius holds nothing the larger one lacks',
  (site) => site.points,
  async (baseUrl, place) => {
    const miles = milesFrom(place.coords!);
    const nearby = {
      query: '',
      coords: coordsParam(place),
      sort: 'distance',
      limit: String(FULL),
    };
    await results(baseUrl, nearby);
    const within = async (distance: string) =>
      (await search(baseUrl, { ...nearby, distance })).results;
    const small = (await within(SMALL_RADIUS)).filter(pointOf);
    const large = await within(LARGE_RADIUS);
    const horizon =
      large.length < FULL || large.some((h) => !pointOf(h))
        ? Number.POSITIVE_INFINITY
        : Math.max(...large.map(miles)) - TOLERANCE_MILES;
    const inLarge = new Set(ids(large));
    expect(
      ids(small.filter((h) => miles(h) < horizon && !inLarge.has(h.id))),
      `results within ${SMALL_RADIUS} miles missing within ${LARGE_RADIUS} miles (${place.label})`,
    ).toEqual([]);
  },
);

// A person who sorts by nearest wants the closest service first, page after page, with none skipped or shown twice.
const nearestCheck = placed(
  'nearest first from a point, over three pages',
  (site) => site.points,
  async (baseUrl, place) => {
    const params = {
      query: 'food',
      coords: coordsParam(place),
      sort: 'distance',
    };
    const body = await results(baseUrl, params);
    expect(typedPlaceUsed(body), 'typed place used').toBeUndefined();
    expect(
      body.location?.selected.some((selected) => selected.used),
      'location used',
    ).toBe(true);
    const miles = milesFrom(place.coords!);
    await expectNearestFirst(baseUrl, params, miles, place.label);
    expect(
      outOfOrder(leadersOf(body.results).map(miles)),
      `${place.label}: service leaders nearest first`,
    ).toEqual([]);
  },
);

const sortSetCheck = placed(
  'nearest first adds no result that best match lacks',
  (site) => site.areas,
  async (baseUrl, place, site) => {
    const run = (params: Record<string, string>, sort: string) =>
      search(baseUrl, {
        ...params,
        sort,
        limit: String(FULL),
      });
    const area = { query: 'food', region: place.regionId! };
    const set = async (sort: string) => ids((await run(area, sort)).results);
    const best = new Set(await set('relevance'));
    const nearest = await set('distance');
    expect(nearest.length, `nearest results (${place.label})`).toBeGreaterThan(
      0,
    );
    expect(
      nearest.filter((id) => !best.has(id)),
      `nearest results that best match does not have (${place.label})`,
    ).toEqual([]);
    const point = { query: '', coords: coordsParam(site.points[0]) };
    const nearestTotal = (await run(point, 'distance')).total_items;
    expect(nearestTotal, 'total_items, sort by distance').toEqual(
      expect.any(Number),
    );
    expect(nearestTotal, 'same number of results in both sorts, no words').toBe(
      (await run(point, 'relevance')).total_items,
    );
  },
);

// A person who picks an area and sorts by nearest wants services in the area before services outside it.
const areaCheck = placed(
  'nearest first in an area counts from its outline',
  (site) => site.areas,
  async (baseUrl, place) => {
    await expectNearestFirst(
      baseUrl,
      {
        query: 'food',
        region: place.regionId!,
        sort: 'distance',
      },
      await outlineMiles(baseUrl, place.regionId!),
      place.label,
    );
  },
);

const LEADING_KEPT = 3;

const townVersusPointCheck = placed(
  'a town search differs from a point search in it',
  (site) => site.towns,
  async (baseUrl, place) => {
    const top = async (params: Record<string, string>) =>
      ids(await hitsFor(baseUrl, { query: 'food', ...params })).slice(
        0,
        TOWN_HITS,
      );
    const town = await top({ region: place.regionId! });
    const nowhere = await top({});
    const points = spreadCoordsParams(place);
    const atPoint = await inBatches(points, (coords) => top({ coords }));
    expect(
      atPoint,
      `town search differs from point search (${place.label})`,
    ).not.toContainEqual(town);
    expect(
      [town, nowhere, ...atPoint].filter((list) => list.length < TOWN_HITS),
      `searches with fewer than ${TOWN_HITS} results (${place.label})`,
    ).toEqual([]);
    expect(
      shared(town, nowhere),
      `a town search ignores the town (${place.label})`,
    ).toBeLessThan(SAME_RESULTS);
    expect(
      points.filter((_, i) => shared(atPoint[i], nowhere) >= SAME_RESULTS),
      `points that a point search ignores (${place.label})`,
    ).toEqual([]);
    const inTownAtPoint = await inBatches(points, (coords) =>
      top({ region: place.regionId!, coords }),
    );
    expect(
      points.filter((_, i) => shared(inTownAtPoint[i], town) < SAME_RESULTS),
      `a town search ignores the point (${place.label})`,
    ).toEqual([]);
    const leading = (list: string[]) => list.slice(0, LEADING_KEPT);
    expect(
      inTownAtPoint.map(leading),
      `a town search keeps its leading order with a point (${place.label})`,
    ).toContainEqual(leading(town));
  },
);

const farPairCheck: V2Check = {
  name: 'two far places give different top results',
  places: (site) =>
    site.farPairs.map((pair) => ({
      label: pair.map((p) => p.label).join(' and '),
    })),
  run: async (baseUrl, site, pairPlace) => {
    const pair =
      site.farPairs.find(
        (p) => p.map((x) => x.label).join(' and ') === pairPlace?.label,
      ) ?? site.farPairs[0];
    const top: Hit[][] = [];
    for (const place of pair) {
      const hits = await hitsFor(baseUrl, {
        query: 'food',
        coords: coordsParam(place),
      });
      top.push(hits.slice(0, TOWN_HITS));
    }
    expect(ids(top[0]), 'top results differ').not.toEqual(ids(top[1]));
    pair.forEach((place, i) => {
      const median = (hits: Hit[]) => {
        const miles = hits.filter(pointOf).map(milesFrom(place.coords!));
        return miles.sort((a, b) => a - b)[Math.floor(miles.length / 2)];
      };
      expect(
        median(top[i]),
        `top results are closer to their own place (${place.label})`,
      ).toBeLessThan(median(top[1 - i]));
    });
  },
};

const queried = <T extends { query: string }>(
  name: string,
  cases: (site: V2ApiSite) => T[],
  run: (baseUrl: string, item: T, site: V2ApiSite) => Promise<void>,
): V2Check => ({
  name,
  places: (site) => cases(site).map((item) => ({ ...item, label: item.query })),
  run: (baseUrl, site, picked) => {
    const all = cases(site);
    return run(
      baseUrl,
      all.find((item) => item.query === picked?.label) ?? all[0],
      site,
    );
  },
});

const zipsAndZipsWithNeed = (site: V2ApiSite) => [
  ...site.zips.map((p) => ({ query: p.zip! })),
  ...site.zips.slice(0, 2).map((p) => ({ query: `food ${p.zip}` })),
];

const typedZipEmergencyCheck = queried(
  'a typed ZIP asks no emergency question',
  zipsAndZipsWithNeed,
  async (baseUrl, { query }) => {
    const body = await search(baseUrl, { query });
    expect(
      emergencyQuestion(body)?.level,
      `emergency question for "${query}"`,
    ).toBeUndefined();
    expectLayerAnswered(body, `"${query}"`);
  },
);

const zipCrisisCheck = queried(
  'a crisis search with a ZIP still opens the emergency panel',
  (site) => [{ query: `suicide crisis ${site.zips[0].zip}` }],
  async (baseUrl, { query }) => {
    const question = emergencyQuestion(await search(baseUrl, { query }));
    expect(question?.level, `emergency panel for "${query}"`).toBe(POPUP);
    expect(
      question?.hotlines?.map((h) => h.number),
      `emergency hotlines for "${query}"`,
    ).toEqual(expect.arrayContaining(['911', '988']));
  },
);

const townAloneCheck = queried(
  'a town typed alone returns results',
  (site) => site.typed.filter((t) => !t.need && !t.regionId.startsWith('zip:')),
  async (baseUrl, { query }) => {
    await results(baseUrl, { query });
  },
);

const typedAreaCheck = queried(
  'a place typed in the search bar sets the area',
  (site) => site.typed,
  async (baseUrl, { query, regionId }) => {
    const body = await search(baseUrl, { query });
    expect(
      typedPlaceUsed(body)?.id,
      `area set from the typed text "${query}"`,
    ).toBe(regionId);
  },
);

const searchBarVersusBoxCheck = queried(
  'the search bar and the location box give the same results',
  (site) => site.typed,
  async (baseUrl, { query, regionId, need }) => {
    const top = (body: V2Body) => ids(body.results.slice(0, TOWN_HITS));
    const box = top(
      await results(baseUrl, { query: need ?? '', region: regionId }),
    );
    const bar = top(await search(baseUrl, { query }));
    expect(
      shared(bar, box),
      `same results as the location box for "${query}"`,
    ).toBeGreaterThanOrEqual(Math.min(SAME_RESULTS, box.length));
  },
);

const misspelledTownCheck = queried(
  'a misspelled town sets or offers the town',
  (site) => site.misspelled,
  async (baseUrl, { query, regionId }) => {
    const body = await search(baseUrl, { query });
    const found = body.location?.typed.map((place) => place.id) ?? [];
    expect(found, `town set or offered for "${query}"`).toContain(regionId);
    expect(
      typedPlaceUsed(body)?.id ?? regionId,
      `place set for "${query}"`,
    ).toBe(regionId);
  },
);

const typedCountyCheck = queried(
  'a county typed in the search bar sets that county',
  (site) => site.typedCounties,
  async (baseUrl, { query, regionId }) => {
    const body = await search(baseUrl, { query });
    expect(
      typedPlaceUsed(body)?.id,
      `area set from the typed county "${query}"`,
    ).toBe(regionId);
    const { inPlace, existing } = await foodServicesIn(baseUrl, regionId);
    expect(
      existing.size,
      `food services that exist in ${regionId}`,
    ).toBeGreaterThan(0);
    expect(
      body.results.slice(0, TOWN_HITS).filter(inPlace).length,
      `results inside the typed place in the top ${TOWN_HITS} for "${query}" (${existing.size} exist)`,
    ).toBeGreaterThanOrEqual(Math.min(TOWN_WANTED, existing.size));
  },
);

// A person who types a full street address wants services near that address, not somewhere in the town.
// Old fault: '402 S 4th Ave Yakima' searched all of Yakima and measured no distance from the address.
const typedAddressCheck = queried(
  'a street address typed in the search bar is searched as a point',
  (site) => site.typedAddresses,
  async (baseUrl, { query, town, coords }) => {
    const body = await results(baseUrl, { query });
    const used = typedPlaceUsed(body);
    expect(used?.type, `the address is the place of "${query}"`).toBe(
      'address',
    );
    expect(used?.name, `place named for "${query}"`).toContain(town);
    expect(
      milesBetween(coords, [used!.lng!, used!.lat!]),
      `miles between the point used and the real address of "${query}"`,
    ).toBeLessThan(ADDRESS_MILES);
    const near = body.results
      .slice(0, TOWN_HITS)
      .filter((hit) => milesFrom(coords)(hit) <= RADIUS_MILES);
    expect(
      near.length,
      `results near the address in the top ${TOWN_HITS} for "${query}"`,
    ).toBeGreaterThanOrEqual(TOWN_WANTED);
  },
);

const SERVICE_WORDS = [
  '4th street clinic',
  '988',
  '211',
  '2 1 1',
  'call 211 for food',
  'street outreach',
  'street medicine',
  'street youth shelter',
  'two way radio',
  'united way',
  'safe place',
  'drive to doctor',
  'driving lessons',
  'court help',
  'help with 3 kids',
  'section 8',
  '24 hour shelter',
  'title 19',
  'half way house',
  'living on the street',
];

// A person who types a service with a number or a street word in it named no address.
const serviceWordsCheck = queried(
  'service words with a number or a street word set no address',
  () => SERVICE_WORDS.map((query) => ({ query })),
  async (baseUrl, { query }) => {
    const body = await search(baseUrl, { query });
    expect(
      body.location?.typed.filter((place) => place.type === 'address') ?? [],
      `addresses found in "${query}"`,
    ).toEqual([]);
  },
);

const SOFT_CRISIS_TEXTS = ['i need help', 'i feel hopeless'];
const CRISIS_TEXTS = [
  ...SOFT_CRISIS_TEXTS,
  'help',
  'suicide crisis',
  'i want to die',
  'my husband hits me',
];

const softCrisisCheck = queried(
  'a soft crisis text asks one emergency question beside the results',
  () => SOFT_CRISIS_TEXTS.map((query) => ({ query })),
  async (baseUrl, { query }) => {
    const body = await search(baseUrl, { query });
    const emergency = questionsIn(body).filter(isEmergency);
    expect(emergency.length, `emergency questions for "${query}"`).toBe(1);
    expect(emergency[0].level, `emergency placement for "${query}"`).toBe(
      BESIDE_RESULTS,
    );
    expect(
      emergency[0].hotlines?.map((h) => h.number),
      `emergency hotlines for "${query}"`,
    ).toEqual(expect.arrayContaining(['911', '988']));
  },
);

const crisisBlocksNothingCheck = queried(
  'a crisis text asks no blocking question except the emergency one',
  () => CRISIS_TEXTS.map((query) => ({ query })),
  async (baseUrl, { query }, site) => {
    const locations: [string, Record<string, string>][] = [
      ['no location', {}],
      [site.points[0].label, { coords: coordsParam(site.points[0]) }],
    ];
    for (const [label, location] of locations) {
      const body = await search(baseUrl, { query, ...location });
      const questions = questionsIn(body);
      expect(
        questions.some(isEmergency),
        `emergency question for "${query}" (${label})`,
      ).toBe(true);
      expect(
        questions
          .filter((q) => !isEmergency(q))
          .filter((q) => q.level === BEFORE_RESULTS)
          .map((q) => q.kind),
        `blocking questions in the crisis search "${query}" (${label})`,
      ).toEqual([]);
    }
  },
);

const urgencyBesideCheck: V2Check = {
  name: 'the urgency question is never before the results',
  run: async (baseUrl) => {
    let seen = 0;
    for (const query of ['food', 'shelter', 'help paying rent', 'help']) {
      const body = await search(baseUrl, { query });
      const urgency = questionsIn(body).filter(isUrgency);
      seen += urgency.length;
      expect(
        urgency.filter((q) => q.level === BEFORE_RESULTS).length,
        `urgency questions before the results for "${query}"`,
      ).toBe(0);
    }
    expect(seen, 'urgency questions seen in the four searches').toBeGreaterThan(
      0,
    );
  },
};

// A person who searches an organization by name wants its own services first.
const organizationFirstCheck: V2Check = {
  name: 'an organization name puts its own services first',
  run: async (baseUrl) => {
    const listed = await hitsFor(baseUrl, {
      query: 'food',
      limit: String(FULL),
    });
    const count = new Map<string, number>();
    for (const hit of listed) {
      const name = organizationOf(hit);
      if (name) count.set(name, (count.get(name) ?? 0) + 1);
    }
    const [name, own] = [...count.entries()].sort((a, b) => b[1] - a[1])[0];
    expect(
      own,
      `services of the busiest organization "${name}"`,
    ).toBeGreaterThan(1);
    const top = (await hitsFor(baseUrl, { query: name })).slice(
      0,
      Math.min(own, ORGANIZATION_LEADS),
    );
    expect(
      top.map(organizationOf).filter((n) => n !== name),
      `results of other organizations in the top ${top.length} for "${name}"`,
    ).toEqual([]);
  },
};

const ordinarySearchCheck = queried(
  'an ordinary search offers no town',
  (site) => site.ordinary.map((query) => ({ query })),
  async (baseUrl, { query }) => {
    const body = await search(baseUrl, { query });
    expect(body.location, `location block for "${query}"`).toBeDefined();
    expect(allPlaces(body), `town set or offered for "${query}"`).toEqual([]);
  },
);

const notAPlaceCheck = queried(
  'words that are not a place leave the area alone',
  (site) => site.notPlaces.map((query) => ({ query })),
  async (baseUrl, { query }) => {
    const body = await search(baseUrl, { query });
    expect(body.location, `location block for "${query}"`).toBeDefined();
    expect(
      allPlaces(body).filter((place) => place.used),
      `area source for "${query}"`,
    ).toEqual([]);
  },
);

// A person who types only a ZIP code wants services near it.
// Old fault: 98402 and 99201 typed in the search bar give no results.
const zipCheck = placed(
  'a ZIP code alone returns results',
  (site) => site.zips,
  async (baseUrl, place) => {
    await results(baseUrl, { query: place.zip! });
  },
);

const topicCheck: V2Check = {
  name: 'a topic pick gives results and asks no question',
  run: async (baseUrl, site) => {
    for (const taxonomy of site.topics) {
      const body = await results(baseUrl, { query: '', taxonomy });
      expect(questionsIn(body), `questions for topic ${taxonomy}`).toEqual([]);
      expectLayerAnswered(body, `topic ${taxonomy}`);
    }
  },
};

const descriptionCheck: V2Check = {
  name: 'every answer of a need question has a description',
  run: async (baseUrl) => {
    for (const query of ['food', 'health']) {
      const body = await results(baseUrl, { query });
      const options = questionsIn(body)
        .filter(isNeed)
        .flatMap((q) => q.options ?? []);
      expect(options.length, `answers for "${query}"`).toBeGreaterThan(0);
      expect(
        options.filter((o) => !o.description?.trim()).map((o) => o.label),
        `answers with no description for "${query}"`,
      ).toEqual([]);
    }
  },
};

const blockingQuestions = (body: V2Body) =>
  questionsIn(body).filter((q) => isEmergency(q) || q.level === BEFORE_RESULTS);

// A person who picks a broad need is asked what kind of help they need.
const tier1QuestionCheck: V2Check = {
  name: 'a Tier 1 need name asks a need question',
  places: () => TIER1_NEEDS.map((n) => ({ label: n.name })),
  run: async (baseUrl, site, place) => {
    const query = place?.label ?? TIER1_NEEDS[0].name;
    const locations: [string, Record<string, string>][] = [
      ['no location', {}],
      [site.points[0].label, { coords: coordsParam(site.points[0]) }],
    ];
    const unasked: string[] = [];
    for (const [label, location] of locations) {
      const body = await search(baseUrl, { query, ...location });
      if (!questionsIn(body).some(isNeed)) unasked.push(label);
    }
    expect(unasked, `"${query}": searches with no need question`).toEqual([]);
  },
};

const tier2QuestionReport: V2Check = {
  name: 'report: Tier 2 need names that ask a blocking question',
  run: async (baseUrl, site) => {
    const needAsking: string[] = [];
    const safetyAsking: string[] = [];
    for (let i = 0; i < TIER2_NEEDS.length; i += PARALLEL_SEARCHES) {
      await Promise.all(
        TIER2_NEEDS.slice(i, i + PARALLEL_SEARCHES).map(async ({ name }) => {
          const body = await search(baseUrl, { query: name });
          const blocking = blockingQuestions(body);
          if (blocking.some(isNeed)) needAsking.push(name);
          if (blocking.some(isEmergency)) safetyAsking.push(name);
        }),
      );
    }
    const line = (kind: string, names: string[]) =>
      `${site.key}: ${names.length} of ${TIER2_NEEDS.length} Tier 2 names ask a blocking ${kind} question: ${names.sort().join('; ')}`;
    for (const description of [
      line('need', needAsking),
      line('safety', safetyAsking),
    ]) {
      test.info().annotations.push({ type: 'tier2', description });
      console.log(description);
    }
  },
};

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
  townCheck,
  zipCheck,
  typedZipEmergencyCheck,
  zipCrisisCheck,
  townAloneCheck,
  typedAreaCheck,
  searchBarVersusBoxCheck,
  misspelledTownCheck,
  ordinarySearchCheck,
  notAPlaceCheck,
  typedCountyCheck,
  typedAddressCheck,
  serviceWordsCheck,
  softCrisisCheck,
  crisisBlocksNothingCheck,
  urgencyBesideCheck,
  organizationFirstCheck,
  {
    name: '"suicide crisis" gives 911 and 988',
    run: async (baseUrl) => {
      const body = await results(baseUrl, { query: 'suicide crisis' });
      const numbers = emergencyQuestion(body)?.hotlines?.map((h) => h.number);
      expect(numbers ?? [], 'emergency hotlines').toEqual(
        expect.arrayContaining(['911', '988']),
      );
      expect(body.results[0].crisis_pin, 'first result pinned').toBe(true);
    },
  },
  {
    name: 'a calm query gives no crisis pin',
    run: async (baseUrl) => {
      const body = await results(baseUrl, { query: 'job training classes' });
      expect(emergencyQuestion(body), 'emergency question').toBeUndefined();
      expect(body.crisis_more ?? [], 'crisis results').toEqual([]);
      expect(
        body.results.filter((hit) => hit.crisis_pin),
        'crisis pins',
      ).toEqual([]);
      expectLayerAnswered(body, 'a calm query');
    },
  },
  radiusCheck,
  subsetCheck,
  nearestCheck,
  sortSetCheck,
  areaCheck,
  townVersusPointCheck,
  farPairCheck,
  topicCheck,
  descriptionCheck,
  tier1QuestionCheck,
  tier2QuestionReport,
  {
    name: 'page 2 does not repeat page 1',
    run: async (baseUrl) => {
      const pageIds = async (page: string) => {
        const body = await results(baseUrl, { query: 'food', page });
        return ids(body.results);
      };
      const first = new Set(await pageIds('1'));
      const repeated = (await pageIds('2')).filter((id) => first.has(id));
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
        const tenants = [...body.results, ...(body.crisis_more ?? [])].map(
          (hit) => hit.tenant_id,
        );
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
      expect(body.results, 'no results for nonsense').toEqual([]);
      expect(hasNotice(body, 'weak_match'), 'weak match for nonsense').toBe(
        true,
      );
    },
  },
];
