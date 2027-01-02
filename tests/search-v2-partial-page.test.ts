import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { afterEach, test } from 'node:test';

import { QueryClient, QueryObserver } from '@tanstack/react-query';

import {
  loadPagesThrough,
  loadStateOf,
  nextPageOf,
} from '../src/app/(app)/features/search/v2/loaded-pages';
import { completeAnswerForList } from '../src/app/(app)/features/search/v2/result-lists';
import {
  v2PageLoadOptions,
  v2SearchQueryOptions,
} from '../src/app/(app)/features/search/v2/use-v2-search';
import { isPartialAnswer } from '../src/app/(app)/features/search/v2/v2-answer-blocks';
import { v2BodyOf } from '../src/app/(app)/features/search/v2/v2-contract';

const fixture = (name: string) =>
  JSON.parse(
    readFileSync(
      new URL(
        `./fixtures/api-switch-day/switch-day-answer.${name}.json`,
        import.meta.url,
      ),
      'utf8',
    ),
  );

const PARTIAL = fixture('debug-partial');
const COMPLETE = fixture('default');
const IDLE = { loading: false, failed: false };

const originalFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = originalFetch;
});

const answerWith = (...answers: (() => Response)[]) => {
  const asked = { calls: 0 };
  globalThis.fetch = (async () => {
    const answer = answers[Math.min(asked.calls, answers.length - 1)];
    asked.calls += 1;
    return answer();
  }) as typeof fetch;
  return asked;
};

const input = {
  tenantId: 't1',
  locale: 'en',
  callString: 'query=food',
  limit: 25,
};

test('API fixtures: only the answer with the partial_results notice is partial', () => {
  assert.equal(isPartialAnswer(v2BodyOf(PARTIAL)), true);
  assert.equal(isPartialAnswer(v2BodyOf(COMPLETE)), false);
  assert.equal(isPartialAnswer(undefined), false);
});

test('a partial first page shows the failed line and Load more, however many results are left', () => {
  for (const next of [2, null]) {
    assert.deepEqual(
      loadStateOf({ partial: true, reloading: false, next, status: IDLE }),
      { hasMore: true, loading: false, failed: true },
    );
  }
});

test('a partial first page that is asked for again shows loading, not the failed line', () => {
  assert.deepEqual(
    loadStateOf({ partial: true, reloading: true, next: 2, status: IDLE }),
    { hasMore: true, loading: true, failed: false },
  );
});

test('a complete first page keeps its own load state, also while it refreshes', () => {
  for (const reloading of [true, false]) {
    assert.deepEqual(
      loadStateOf({ partial: false, reloading, next: 2, status: IDLE }),
      { hasMore: true, ...IDLE },
    );
  }
  const failed = { loading: false, failed: true };
  assert.deepEqual(
    loadStateOf({
      partial: false,
      reloading: false,
      next: null,
      status: failed,
    }),
    { hasMore: false, ...failed },
  );
});

test('a partial answer is asked for again, a complete one is reused', async () => {
  for (const [body, calls] of [
    [PARTIAL, 2],
    [COMPLETE, 1],
  ] as const) {
    const asked = answerWith(() => Response.json(body));
    const client = new QueryClient();
    await client.fetchQuery(v2PageLoadOptions(input));
    await client.fetchQuery(v2PageLoadOptions(input));
    assert.equal(asked.calls, calls);
    client.clear();
  }
});

test('a component that mounts on a partial answer does not ask by itself', async () => {
  const asked = answerWith(() => Response.json(PARTIAL));
  const client = new QueryClient();
  const options = v2SearchQueryOptions({ ...input, enabled: true });
  await client.fetchQuery(options);
  const leave = new QueryObserver(client, options).subscribe(() => undefined);
  assert.equal(asked.calls, 1);
  leave();
  client.clear();
});

test('the other list keeps no number from a partial answer', () => {
  const best = { relevance_cutoff: 'on' as const };
  const partial = {
    ...best,
    notices: [{ code: 'partial_results', text: '' }],
  };
  assert.equal(completeAnswerForList(best, 'best'), best);
  assert.equal(completeAnswerForList(partial, 'best'), null);
});

const loadSecondPage = (client: QueryClient) =>
  loadPagesThrough({
    loaded: [],
    first: [{ _id: 'first' }],
    target: 2,
    nextPage: (extraPages) =>
      nextPageOf({ currentPage: 1, extraPages, limit: 25, total: 50 }),
    fetchPage: async (page) => {
      const data = await client.fetchQuery({
        ...v2PageLoadOptions({
          ...input,
          callString: `query=food&page=${page}`,
        }),
        retryDelay: 0,
      });
      return { page, results: data.search.hits.hits };
    },
  });

test('a 503 on page 2 is a failed load, and the next try adds its services', async () => {
  const down = () => new Response('{}', { status: 503 });
  answerWith(down, down, () => Response.json(COMPLETE));
  const client = new QueryClient();
  assert.deepEqual(await loadSecondPage(client), { pages: [], failed: true });
  const again = await loadSecondPage(client);
  assert.equal(again.failed, false);
  assert.equal(again.pages[0].results.length, COMPLETE.results.length);
  client.clear();
});
