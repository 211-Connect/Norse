import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';

import type { V2Body } from './checks';

type Reply = { status: number; body: string };

const REPEAT_PAGE = 'page 2 repeats page 1';

export type Break = {
  name: string;
  caughtBy: string;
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

export const BREAKS: Break[] = [
  {
    name: 'empty results',
    caughtBy: '"food" returns N-FOD results',
    apply: (reply) => editHits(reply, (hits) => hits.splice(0)),
  },
  {
    name: '404',
    caughtBy: '"food" returns N-FOD results',
    apply: () => ({ status: 404, body: '{"error":"Not found"}' }),
  },
  {
    name: 'empty body',
    caughtBy: 'nonsense text returns the no-match path',
    apply: () => ({ status: 200, body: '' }),
  },
  {
    name: 'crisis hotlines removed',
    caughtBy: '"suicide crisis" gives 911 and 988',
    apply: (reply) =>
      edit(reply, (body) => {
        for (const q of body.clarification?.questions ?? []) delete q.hotlines;
      }),
  },
  {
    name: 'crisis pins removed',
    caughtBy: '"suicide crisis" gives 911 and 988',
    apply: (reply) =>
      editHits(reply, (hits) => {
        for (const hit of hits) delete hit.crisis_pin;
      }),
  },
  {
    name: 'crisis pin on a calm query',
    caughtBy: 'a calm query gives no crisis pin',
    apply: (reply) =>
      editHits(reply, (hits) => {
        if (hits[0]) hits[0].crisis_pin = true;
      }),
  },
  {
    name: 'town ignored',
    caughtBy: 'a town in the query returns results in that town',
    apply: (reply) =>
      editHits(reply, (hits) => {
        for (const hit of hits) delete hit._source.location;
      }),
  },
  {
    name: "another tenant's result",
    caughtBy: 'every result belongs to this tenant',
    apply: (reply) =>
      editHits(reply, (hits) => {
        if (hits[0]) hits[0]._source.tenant_id = 'another-tenant';
      }),
  },
  {
    name: 'shuffled distance order',
    caughtBy: 'a location search returns near results ordered by distance',
    apply: (reply) => editHits(reply, (hits) => hits.reverse()),
  },
  {
    name: 'wrong need area',
    caughtBy: '"food" returns N-FOD results',
    apply: (reply) =>
      editHits(reply, (hits) => {
        for (const hit of hits) hit._source.taxonomies = [{ code: 'ZZ' }];
      }),
  },
  {
    name: REPEAT_PAGE,
    caughtBy: 'page 2 does not repeat page 1',
    apply: (reply) => reply,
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
