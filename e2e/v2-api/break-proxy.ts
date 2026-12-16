import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';

import type { V2Body } from './checks';

type Reply = { status: number; body: string };

const REPEAT_PAGE = 'page 2 repeats page 1';

export type Break = {
  name: string;
  check: string;
  assertion: string;
  apply: (reply: Reply) => Reply;
};

const edit = (reply: Reply, change: (body: V2Body) => void): Reply => {
  const body = JSON.parse(reply.body) as V2Body;
  change(body);
  return { status: reply.status, body: JSON.stringify(body) };
};

const editHits = (
  reply: Reply,
  change: (hits: V2Body['search']['hits']['hits']) => void,
) => edit(reply, (body) => change(body.search.hits.hits));

const wrongArea = (check: string, area: string): Break => ({
  name: 'wrong need area',
  check,
  assertion: `top 5 results with a ${area}* taxonomy code`,
  apply: (reply) =>
    editHits(reply, (hits) => {
      for (const hit of hits) hit._source.taxonomies = [{ code: 'ZZ' }];
    }),
});

const FOOD = '"food" returns N-FOD results';
const ZIP = 'a ZIP code alone returns results';
const CRISIS = '"suicide crisis" gives 911 and 988';
const CALM = 'a calm query gives no crisis pin';
const TOWN = 'a town in the query returns results in that town';
const NEARBY = 'a location search returns near results ordered by distance';
const PAGING = 'page 2 does not repeat page 1';
const TENANT = 'every result belongs to this tenant';
const NONSENSE = 'nonsense text returns the no-match path';

export const BREAKS: Break[] = [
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
    name: 'town ignored',
    check: TOWN,
    assertion: 'town results in the top 10',
    apply: (reply) =>
      editHits(reply, (hits) => {
        for (const hit of hits) delete hit._source.location;
      }),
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
        for (const q of body.clarification?.questions ?? []) delete q.hotlines;
      }),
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
        body.clarification = { questions: [{ type: 'emergency' }] };
      }),
  },
  {
    name: 'crisis results added',
    check: CALM,
    assertion: 'crisis results',
    apply: (reply) =>
      edit(reply, (body) => {
        body.crisis_more = body.search.hits.hits.slice(0, 1);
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
    name: 'request location ignored',
    check: NEARBY,
    assertion: 'location used',
    apply: (reply) =>
      edit(reply, (body) => {
        delete body.location_used;
      }),
  },
  {
    name: 'distances removed',
    check: NEARBY,
    assertion: 'every hit has a distance',
    apply: (reply) =>
      editHits(reply, (hits) => {
        for (const hit of hits) delete hit.sort;
      }),
  },
  {
    name: 'shuffled distance order',
    check: NEARBY,
    assertion: 'hits ordered by distance',
    apply: (reply) => editHits(reply, (hits) => hits.reverse()),
  },
  {
    name: 'points removed',
    check: NEARBY,
    assertion: 'point for',
    apply: (reply) =>
      editHits(reply, (hits) => {
        for (const hit of hits) delete hit._source.location;
      }),
  },
  {
    name: 'far results',
    check: NEARBY,
    assertion: 'km from the search point',
    apply: (reply) =>
      editHits(reply, (hits) => {
        for (const hit of hits) {
          hit._source.location = { point: { coordinates: [0, 0] } };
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
        if (hits[0]) hits[0]._source.tenant_id = 'another-tenant';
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
        hits.push({ _id: 'any', _source: {} });
      }),
  },
  {
    name: 'weak match flag removed',
    check: NONSENSE,
    assertion: 'weak match for nonsense',
    apply: (reply) =>
      edit(reply, (body) => {
        delete body.weak_match;
      }),
  },
];

export async function startBreakProxy(upstream: string) {
  const cache = new Map<string, Promise<Reply>>();
  const state: { active: Break | null } = { active: null };

  const fetchUpstream = (path: string) => {
    let reply = cache.get(path);
    if (!reply) {
      reply = fetch(`${upstream}${path}`, {
        signal: AbortSignal.timeout(30_000),
      }).then(async (r) => ({ status: r.status, body: await r.text() }));
      cache.set(path, reply);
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
      if (state.active) reply = state.active.apply(reply);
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
