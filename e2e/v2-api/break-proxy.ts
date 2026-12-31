import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';

import { v2ApiSitesOn } from '../fixtures/tenants';
import { milesFrom, siteFetch, TOLERANCE_MILES, type V2Body } from './checks';
import type { LonLat } from './geo';

type Reply = { status: number; body: string };

const REPEAT_PAGE = 'page 2 repeats page 1';

export type Break = {
  name: string;
  check: string;
  assertion: string;
  place?: string;
  given?: (reply: Reply, url: URL) => Reply;
  apply: (reply: Reply, url: URL) => Reply;
};

const edit = (reply: Reply, change: (body: V2Body) => void): Reply => {
  const body = JSON.parse(reply.body) as V2Body;
  change(body);
  return { status: reply.status, body: JSON.stringify(body) };
};

const editHits = (reply: Reply, change: (hits: Hits) => void) =>
  edit(reply, (body) => change(body.results));

const wrongArea = (check: string, area: string): Break => ({
  name: 'wrong need area',
  check,
  assertion: `top 5 results with a ${area}* taxonomy code`,
  apply: (reply) =>
    editHits(reply, (hits) => {
      for (const hit of hits) hit.taxonomies = [{ code: 'ZZ' }];
    }),
});

type Hits = V2Body['results'];

const when =
  (
    matches: (url: URL) => boolean,
    change: (hits: Hits) => void,
  ): Break['apply'] =>
  (reply, url) =>
    matches(url) ? editHits(reply, change) : reply;

const param = (url: URL, key: string) => url.searchParams.get(key);
const isSearch = (url: URL) => url.pathname === '/api/v2-search';
const isPage = (url: URL) => isSearch(url) && param(url, 'limit') !== '300';
const isDistanceSort = (url: URL) => param(url, 'sort') === 'distance';

const withoutNearest: Break['apply'] = (reply, url) =>
  editHits(reply, (hits) => {
    if (!hits[0]) return;
    const miles = milesFrom(
      param(url, 'coords')!.split(',').map(Number) as LonLat,
    );
    const beyond = miles(hits[0]) + 2 * TOLERANCE_MILES;
    hits.splice(0, hits.length, ...hits.filter((hit) => miles(hit) > beyond));
  });

const isTownWithPoint = (url: URL) =>
  url.searchParams.has('region') && url.searchParams.has('coords');

const everyNth = (
  n: number,
  counted: (url: URL) => boolean,
  change: (hits: Hits) => void,
  always: (url: URL) => boolean = () => false,
): Break['apply'] => {
  let seen = 0;
  return when(
    (url) => counted(url) && (always(url) || seen++ % n === 0),
    change,
  );
};

const positionIds = (hits: Hits) =>
  hits.forEach((hit, i) => {
    hit.id = `position-${i}`;
  });

// A person who picks a town sees the same first services from any spot in it.
const swappedAgainstTheTown = (): Break['apply'] => {
  const townLeading = new Map<string, string[]>();
  return (reply, url) => {
    const region = param(url, 'region');
    if (!region) return reply;
    if (!url.searchParams.has('coords')) {
      const { results } = JSON.parse(reply.body) as V2Body;
      townLeading.set(
        region,
        results.slice(0, 2).map((hit) => hit.id),
      );
      return reply;
    }
    return editHits(reply, (hits) => {
      const [first, second] = townLeading.get(region)!;
      hits[0].id = second;
      hits[1].id = first;
    });
  };
};

const movedFarAway = (hits: Hits) => {
  for (const hit of hits) {
    hit.lat = 0;
    hit.lng = 0;
  }
};

const noPointFirst = (hits: Hits) => {
  if (hits[0]) {
    hits.unshift({ ...hits[0], id: 'no-point', lat: null, lng: null });
  }
};

const hasPoint = (hit: Hits[number]) => hit.lat != null && hit.lng != null;

const reversedKeepingNoPointLast = (hits: Hits) => {
  hits.reverse();
  hits.sort((a, b) => Number(!hasPoint(a)) - Number(!hasPoint(b)));
};

const withoutLastLeader = (hits: Hits) => {
  const last = hits.map((hit) => Boolean(hit.folded)).lastIndexOf(false);
  if (last >= 0) hits.splice(last, 1);
};

const emergencyAdded: Break['apply'] = (reply) =>
  edit(reply, (body) => {
    body.questions = [{ kind: 'emergency', level: 1 }];
  });

const typedPlace = (id: string, used: boolean) => ({
  id,
  name: id,
  type: 'region',
  lat: null,
  lng: null,
  used,
});

const areaSet =
  (id: string): Break['apply'] =>
  (reply) =>
    edit(reply, (body) => {
      body.location = { typed: [typedPlace(id, true)], selected: [] };
    });

const typedAddressOf = (url: URL) =>
  v2ApiSitesOn('dev')
    .flatMap((site) => site.typedAddresses)
    .find(({ query }) => query === param(url, 'query'));

const addressSet: Break['apply'] = (reply, url) =>
  edit(reply, (body) => {
    const { town, coords } = typedAddressOf(url)!;
    const [lng, lat] = coords;
    const place = { ...typedPlace(town, true), type: 'address', lat, lng };
    body.location = { typed: [place], selected: [] };
    for (const hit of body.results) Object.assign(hit, { lat, lng });
  });

const noPlaceSet: Break['apply'] = (reply) =>
  edit(reply, (body) => {
    body.location = { typed: [], selected: [] };
  });

const addressInServiceWords: Break['apply'] = (reply) =>
  edit(reply, (body) => {
    const place = { ...typedPlace('4th Street', false), type: 'address' };
    body.location = { typed: [place], selected: [] };
  });

const clarificationDown: Break['apply'] = (reply) =>
  edit(reply, (body) => {
    delete body.rules_version;
    delete body.questions;
  });

const both =
  (first: Break['apply'], second: Break['apply']): Break['apply'] =>
  (reply, url) =>
    second(first(reply, url), url);

const questionsOf = (body: V2Body) => body.questions ?? [];

const isEmergency = (q: ReturnType<typeof questionsOf>[number]) =>
  q.kind === 'emergency' || Boolean(q.hotlines?.length);

const withQuestions =
  (
    change: (questions: ReturnType<typeof questionsOf>) => void,
  ): Break['apply'] =>
  (reply) =>
    edit(reply, (body) => change(questionsOf(body)));

const otherOrganization = (hits: Hits) => {
  for (const hit of hits) hit.organization_name = 'Other org';
};

const COUNTY = 'a county typed in the search bar sets that county';
const ADDRESS =
  'a street address typed in the search bar is searched as a point';
const SERVICE_TEXT =
  'service words with a number or a street word set no address';
const SOFT_CRISIS =
  'a soft crisis text asks one emergency question beside the results';
const CRISIS_BLOCKS =
  'a crisis text asks no blocking question except the emergency one';
const URGENCY_BESIDE = 'the urgency question is never before the results';
const ORGANIZATION = 'an organization name puts its own services first';
const FOOD = '"food" returns N-FOD results';
const ZIP_EMERGENCY = 'a typed ZIP asks no emergency question';
const ZIP_CRISIS = 'a crisis search with a ZIP still opens the emergency panel';
const TOWN_ALONE = 'a town typed alone returns results';
const TYPED_AREA = 'a place typed in the search bar sets the area';
const BAR_VERSUS_BOX =
  'the search bar and the location box give the same results';
const MISSPELLED = 'a misspelled town sets or offers the town';
const NOT_A_PLACE = 'words that are not a place leave the area alone';
const ORDINARY = 'an ordinary search offers no town';
const ZIP = 'a ZIP code alone returns results';
const CRISIS = '"suicide crisis" gives 911 and 988';
const CALM = 'a calm query gives no crisis pin';
const TOWN = 'a town in the query returns results in that town';
const RADIUS = 'a radius holds only results inside it';
const SUBSET = 'a smaller radius holds nothing the larger one lacks';
const NEAREST = 'nearest first from a point, over three pages';
const SORT_SET = 'nearest first adds no result that best match lacks';
const AREA = 'nearest first in an area counts from its outline';
const TOWN_POINT = 'a town search differs from a point search in it';
const FAR = 'two far places give different top results';
const TOPIC = 'a topic pick gives results and asks no question';
const DESCRIPTIONS = 'every answer of a need question has a description';
const TIER1 = 'a Tier 1 need name asks a need question';
const TIER2 = 'report: Tier 2 need names that ask a blocking question';
const PAGING = 'page 2 does not repeat page 1';
const TENANT = 'every result belongs to this tenant';
const NONSENSE = 'nonsense text returns the no-match path';

export const BREAKS: Break[] = [
  {
    name: 'emergency question on a ZIP',
    check: ZIP_EMERGENCY,
    assertion: 'emergency question for',
    apply: emergencyAdded,
  },
  {
    name: 'no emergency panel for a crisis with a ZIP',
    check: ZIP_CRISIS,
    assertion: 'emergency panel for',
    apply: (reply) =>
      edit(reply, (body) => {
        delete body.questions;
      }),
  },
  {
    name: 'town alone gives nothing',
    check: TOWN_ALONE,
    assertion: 'results for',
    apply: (reply) => editHits(reply, (hits) => hits.splice(0)),
  },
  {
    name: 'wrong area from the typed text',
    check: TYPED_AREA,
    assertion: 'area set from the typed text',
    given: areaSet('zip:98402'),
    apply: areaSet('zip:00000'),
  },
  {
    name: 'search bar differs from the location box',
    check: BAR_VERSUS_BOX,
    assertion: 'same results as the location box',
    given: when(isSearch, positionIds),
    apply: when(
      (url) => isSearch(url) && !url.searchParams.has('region'),
      (hits) => hits.forEach((hit) => (hit.id = `other-${hit.id}`)),
    ),
  },
  {
    name: 'wrong place from a typed county',
    check: COUNTY,
    assertion: 'area set from the typed county',
    given: both(areaSet('county:53047'), when(isSearch, positionIds)),
    apply: both(areaSet('county:00000'), when(isSearch, positionIds)),
  },
  {
    name: 'typed county gives results outside the place',
    check: COUNTY,
    assertion: 'results inside the typed place',
    given: both(areaSet('county:53047'), when(isSearch, positionIds)),
    apply: both(
      areaSet('county:53047'),
      when(
        (url) => isSearch(url) && !url.searchParams.has('region'),
        movedFarAway,
      ),
    ),
  },
  {
    name: 'typed address searched as a town',
    check: ADDRESS,
    assertion: 'the address is the place of',
    given: addressSet,
    apply: areaSet('place:5363000'),
  },
  {
    name: 'typed address gives results far away',
    check: ADDRESS,
    assertion: 'results near the address',
    given: addressSet,
    apply: both(addressSet, (reply) => editHits(reply, movedFarAway)),
  },
  {
    name: 'address found in service words',
    check: SERVICE_TEXT,
    assertion: 'addresses found in',
    given: noPlaceSet,
    apply: addressInServiceWords,
  },
  {
    name: 'soft crisis becomes a popup',
    check: SOFT_CRISIS,
    assertion: 'emergency placement for',
    apply: withQuestions((questions) => {
      for (const q of questions) {
        if (isEmergency(q)) q.level = 1;
      }
    }),
  },
  {
    name: 'a second emergency question',
    check: SOFT_CRISIS,
    assertion: 'emergency questions for',
    apply: withQuestions((questions) => {
      questions.push({ kind: 'emergency', level: 3 });
    }),
  },
  {
    name: 'soft crisis hotlines removed',
    check: SOFT_CRISIS,
    assertion: 'emergency hotlines for',
    apply: withQuestions((questions) => {
      for (const q of questions) delete q.hotlines;
    }),
  },
  {
    name: 'a blocking need question in a crisis search',
    check: CRISIS_BLOCKS,
    assertion: 'blocking questions in the crisis search',
    apply: withQuestions((questions) => {
      questions.push({ kind: 'narrow', level: 2 });
    }),
  },
  {
    name: 'a blocking urgency question in a crisis search',
    check: CRISIS_BLOCKS,
    assertion: 'blocking questions in the crisis search',
    apply: withQuestions((questions) => {
      questions.push({ kind: 'urgency', level: 2 });
    }),
  },
  {
    name: 'emergency question gone from a crisis search',
    check: CRISIS_BLOCKS,
    assertion: 'emergency question for',
    apply: withQuestions((questions) => {
      questions.splice(
        0,
        questions.length,
        ...questions.filter((q) => !isEmergency(q)),
      );
    }),
  },
  {
    name: 'urgency before the results',
    check: URGENCY_BESIDE,
    assertion: 'urgency questions before the results',
    apply: withQuestions((questions) => {
      for (const q of questions) {
        if (q.kind === 'urgency') q.level = 2;
      }
    }),
  },
  {
    name: 'urgency question gone',
    check: URGENCY_BESIDE,
    assertion: 'urgency questions seen',
    apply: withQuestions((questions) => {
      questions.splice(
        0,
        questions.length,
        ...questions.filter((q) => q.kind !== 'urgency'),
      );
    }),
  },
  {
    name: 'another organization first',
    check: ORGANIZATION,
    assertion: 'results of other organizations',
    apply: when(isPage, (hits) => {
      if (hits[0]) otherOrganization([hits[0]]);
    }),
  },
  {
    name: 'no result for an organization name',
    check: ORGANIZATION,
    assertion: 'results for',
    apply: when(isPage, (hits) => hits.splice(0)),
  },
  {
    name: 'clarification layer down on a ZIP',
    check: ZIP_EMERGENCY,
    assertion: 'clarification layer answered for',
    apply: clarificationDown,
  },
  {
    name: 'wrong town set, right town offered',
    check: MISSPELLED,
    assertion: 'place set for',
    given: areaSet('place:5363000'),
    apply: (reply) =>
      edit(reply, (body) => {
        body.location = {
          typed: [
            typedPlace('place:0000000', true),
            typedPlace('place:5363000', false),
          ],
          selected: [],
        };
      }),
  },
  {
    name: 'wrong town for a misspelling',
    check: MISSPELLED,
    assertion: 'town set or offered for',
    given: areaSet('place:5363000'),
    apply: areaSet('place:0000000'),
  },
  {
    name: 'town offered on an ordinary search',
    check: ORDINARY,
    assertion: 'town set or offered for',
    apply: (reply) =>
      edit(reply, (body) => {
        body.location = {
          typed: [typedPlace('place:0000000', false)],
          selected: [],
        };
      }),
  },
  {
    name: 'words move the area',
    check: NOT_A_PLACE,
    assertion: 'area source for',
    apply: areaSet('place:0000000'),
  },
  {
    name: 'question removed',
    check: TIER1,
    assertion: 'searches with no need question',
    apply: (reply) =>
      edit(reply, (body) => {
        delete body.questions;
      }),
  },
  {
    name: '404',
    check: TIER2,
    assertion: 'status for',
    apply: () => ({ status: 404, body: '{"error":"Not found"}' }),
  },
  {
    name: 'empty results',
    check: FOOD,
    assertion: 'results for "food"',
    apply: (reply) => editHits(reply, (hits) => hits.splice(0)),
  },
  {
    name: '404',
    check: FOOD,
    assertion: 'status for',
    apply: () => ({ status: 404, body: '{"error":"Not found"}' }),
  },
  {
    name: 'need not detected',
    check: FOOD,
    assertion: 'detected need for "food"',
    apply: (reply) =>
      edit(reply, (body) => {
        body.intent = { needs: [] };
      }),
  },
  wrongArea(FOOD, 'BD'),
  wrongArea('"help paying rent" returns N-HOU results', 'BH'),
  wrongArea('"shelter" returns N-HOU results', 'BH'),
  wrongArea('"legal help" returns N-LEG results', 'F'),
  wrongArea('a Spanish query returns food results', 'BD'),
  {
    name: 'town card in another city',
    check: TOWN,
    assertion: 'town results in the top 3 cards',
    place: 'Colville',
    given: when(
      (url) => param(url, 'query') === 'food in Colville',
      (hits) => {
        for (const hit of hits)
          hit.address = { ...hit.address, city: 'Colville' };
      },
    ),
    apply: when(
      (url) => param(url, 'query') === 'food in Colville',
      (hits) => {
        for (const hit of hits) delete hit.address;
      },
    ),
  },
  {
    name: 'town ignored',
    check: TOWN,
    assertion: 'town results in the top 10',
    apply: when(
      (url) => param(url, 'query')?.startsWith('food in ') === true,
      (hits) => {
        for (const hit of hits) {
          delete hit.lat;
          delete hit.lng;
        }
      },
    ),
  },
  {
    name: 'empty results',
    check: ZIP,
    assertion: 'results for',
    apply: (reply) => editHits(reply, (hits) => hits.splice(0)),
  },
  {
    name: 'crisis hotlines removed',
    check: CRISIS,
    assertion: 'emergency hotlines',
    apply: (reply) =>
      edit(reply, (body) => {
        for (const q of questionsOf(body)) delete q.hotlines;
      }),
  },
  {
    name: 'clarification layer down on a calm query',
    check: CALM,
    assertion: 'clarification layer answered for',
    apply: clarificationDown,
  },
  {
    name: 'crisis pins removed',
    check: CRISIS,
    assertion: 'first result pinned',
    apply: (reply) =>
      editHits(reply, (hits) => {
        for (const hit of hits) delete hit.crisis_pin;
      }),
  },
  {
    name: 'emergency question',
    check: CALM,
    assertion: 'emergency question',
    apply: (reply) =>
      edit(reply, (body) => {
        body.questions = [{ kind: 'emergency', level: 3 }];
      }),
  },
  {
    name: 'crisis results added',
    check: CALM,
    assertion: 'crisis results',
    apply: (reply) =>
      edit(reply, (body) => {
        body.crisis_more = body.results.slice(0, 1);
      }),
  },
  {
    name: 'crisis pin',
    check: CALM,
    assertion: 'crisis pins',
    apply: (reply) =>
      editHits(reply, (hits) => {
        if (hits[0]) hits[0].crisis_pin = true;
      }),
  },
  {
    name: 'result outside the radius',
    check: RADIUS,
    assertion: 'results farther than 10 miles',
    apply: when(isSearch, movedFarAway),
  },
  {
    name: 'result dropped from the larger radius',
    check: SUBSET,
    assertion: 'results within 5 miles missing within 25 miles',
    apply: when(
      (url) => param(url, 'distance') === '25',
      (hits) => hits.splice(0, 1),
    ),
  },
  {
    name: 'request location ignored',
    check: NEAREST,
    assertion: 'location used',
    apply: (reply) =>
      edit(reply, (body) => {
        delete body.location;
      }),
  },
  {
    name: 'result with no map point first',
    check: NEAREST,
    assertion: 'results with no map point are last',
    apply: when(isPage, noPointFirst),
  },
  {
    name: 'shuffled distance order',
    check: NEAREST,
    assertion: 'distances in order',
    apply: when(isPage, reversedKeepingNoPointLast),
  },
  {
    name: 'pages repeat',
    check: NEAREST,
    assertion: 'repeated results over pages',
    apply: when(isPage, (hits) => {
      if (hits.length) hits.push(hits[hits.length - 1]);
    }),
  },
  {
    name: 'service listed twice',
    check: NEAREST,
    assertion: 'services listed twice',
    apply: when(isPage, (hits) => {
      if (hits[0])
        hits.splice(1, 0, { ...hits[0], id: `second-${hits[0].id}` });
    }),
  },
  {
    name: 'folded row with no service',
    check: NEAREST,
    assertion: 'folded rows with no listed service',
    apply: when(isPage, (hits) => {
      hits.push({
        id: `orphan-${hits[0]?.id}`,
        folded: true,
        group_key: 'no-service',
      });
    }),
  },
  {
    name: 'nearest result missing from the pages',
    check: NEAREST,
    assertion: 'first result is the nearest in the full set',
    apply: (reply, url) => (isPage(url) ? withoutNearest(reply, url) : reply),
  },
  {
    name: 'page cut short',
    check: NEAREST,
    assertion: 'cover the full set',
    apply: when(
      (url) => isPage(url) && param(url, 'page') === '2',
      withoutLastLeader,
    ),
  },
  {
    name: 'leaders out of order',
    check: NEAREST,
    assertion: 'service leaders nearest first',
    apply: when(
      (url) =>
        isDistanceSort(url) && !param(url, 'page') && !param(url, 'limit'),
      (hits) => hits.reverse(),
    ),
  },
  {
    name: 'result only in nearest first',
    check: SORT_SET,
    assertion: 'nearest results that best match does not have',
    apply: when(isDistanceSort, (hits) => {
      if (hits[0]) hits.push({ ...hits[0], id: 'only-nearest' });
    }),
  },
  {
    name: 'totals differ by sort',
    check: SORT_SET,
    assertion: 'same number of results in both sorts',
    apply: (reply, url) =>
      isDistanceSort(url)
        ? edit(reply, (body) => {
            body.total_items += 1;
          })
        : reply,
  },
  {
    name: 'outline order ignored',
    check: AREA,
    assertion: 'distances in order',
    place: 'ZIP 98101',
    apply: when(isPage, reversedKeepingNoPointLast),
  },
  {
    name: 'town search answers like a point search',
    check: TOWN_POINT,
    assertion: 'town search differs from point search',
    apply: when(isSearch, positionIds),
  },
  {
    name: 'point changes the town search',
    check: TOWN_POINT,
    assertion: 'a town search ignores the point',
    apply: when(isTownWithPoint, (hits) => hits.reverse()),
  },
  {
    name: 'point search sometimes ignores the point',
    check: TOWN_POINT,
    assertion: 'points that a point search ignores',
    apply: everyNth(
      5,
      (url) => !url.searchParams.has('region'),
      positionIds,
      (url) => !url.searchParams.has('coords'),
    ),
  },
  {
    name: 'point sometimes changes the town search',
    check: TOWN_POINT,
    assertion: 'a town search ignores the point',
    apply: everyNth(5, isTownWithPoint, positionIds),
  },
  {
    name: 'point always swaps two town results',
    check: TOWN_POINT,
    assertion: 'a town search keeps its leading order with a point',
    apply: swappedAgainstTheTown(),
  },
  {
    name: 'town dropped from the town search',
    check: TOWN_POINT,
    assertion: 'a town search ignores the town',
    apply: when(
      (url) =>
        url.searchParams.has('region') || !url.searchParams.has('coords'),
      positionIds,
    ),
  },
  {
    name: 'point search returns few results',
    check: TOWN_POINT,
    assertion: 'searches with fewer than',
    apply: when(
      (url) => !url.searchParams.has('region'),
      (hits) => hits.splice(3),
    ),
  },
  {
    name: 'same results everywhere',
    check: FAR,
    assertion: 'top results differ',
    apply: when(isSearch, positionIds),
  },
  {
    name: 'every result at one spot',
    check: FAR,
    assertion: 'top results are closer to their own place',
    apply: when(isSearch, movedFarAway),
  },
  {
    name: 'topic question added',
    check: TOPIC,
    assertion: 'questions for topic',
    apply: (reply) =>
      edit(reply, (body) => {
        body.questions = [{ kind: 'narrow', level: 3 }];
      }),
  },
  {
    name: 'clarification layer down on a topic',
    check: TOPIC,
    assertion: 'clarification layer answered for',
    apply: clarificationDown,
  },
  {
    name: 'descriptions removed',
    check: DESCRIPTIONS,
    assertion: 'answers with no description',
    apply: (reply) =>
      edit(reply, (body) => {
        for (const q of questionsOf(body)) {
          for (const option of q.options ?? []) delete option.description;
        }
      }),
  },
  {
    name: REPEAT_PAGE,
    check: PAGING,
    assertion: 'page 2 ids also on page 1',
    apply: (reply) => reply,
  },
  {
    name: "another tenant's result",
    check: TENANT,
    assertion: 'tenants in results',
    apply: (reply) =>
      editHits(reply, (hits) => {
        if (hits[0]) hits[0].tenant_id = 'another-tenant';
      }),
  },
  {
    name: 'empty body',
    check: NONSENSE,
    assertion: 'body for',
    apply: () => ({ status: 200, body: '' }),
  },
  {
    name: 'nonsense matches',
    check: NONSENSE,
    assertion: 'no results for nonsense',
    apply: (reply) =>
      editHits(reply, (hits) => {
        hits.push({ id: 'any' });
      }),
  },
  {
    name: 'weak match flag removed',
    check: NONSENSE,
    assertion: 'weak match for nonsense',
    apply: (reply) =>
      edit(reply, (body) => {
        body.notices = body.notices?.filter((n) => n.code !== 'weak_match');
      }),
  },
];

export const OUTAGE: Break = {
  name: 'every search is empty',
  check: ZIP,
  assertion: 'results for',
  apply: (reply) => editHits(reply, (hits) => hits.splice(0)),
};

export const ZIP_ONLY_EMPTY: Break = {
  name: 'a ZIP alone is empty',
  check: ZIP,
  assertion: 'results for',
  apply: when(
    (url) => /^\d+$/.test(param(url, 'query') ?? ''),
    (hits) => hits.splice(0),
  ),
};

export async function startBreakProxy(upstream: string) {
  const cache = new Map<string, Promise<Reply>>();
  const state: { active: Break | null; given: Break['given'] | null } = {
    active: null,
    given: null,
  };

  const fetchUpstream = (path: string) => {
    let reply = cache.get(path);
    if (!reply) {
      reply = siteFetch(`${upstream}${path}`).then(async (r) => ({
        status: r.status,
        body: await r.text(),
      }));
      cache.set(path, reply);
      // A failed call (network error or 5xx) must not stick: the next check retries.
      const forget = () => {
        if (cache.get(path) === reply) cache.delete(path);
      };
      reply.then((r) => r.status >= 500 && forget(), forget);
    }
    return reply;
  };

  const server = createServer(async (request, response) => {
    try {
      const url = new URL(request.url ?? '/', upstream);
      if (state.active?.name === REPEAT_PAGE) {
        url.searchParams.delete('page');
      }
      let reply = await fetchUpstream(`${url.pathname}${url.search}`);
      if (state.given && isSearch(url)) reply = state.given(reply, url);
      if (state.active && isSearch(url)) {
        reply = state.active.apply(reply, url);
      }
      response.writeHead(reply.status, { 'content-type': 'application/json' });
      response.end(reply.body);
    } catch (error) {
      response.writeHead(502);
      response.end(String(error));
    }
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  const { port } = server.address() as AddressInfo;

  return {
    url: `http://127.0.0.1:${port}`,
    state,
    close: () => new Promise((done) => server.close(done)),
  };
}
