import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import {
  isV2Body,
  totalOf,
  v2BodyOf,
} from '../src/app/(app)/features/search/v2/v2-contract';
import {
  crisisMoreResults,
  hitToResult,
} from '../src/app/(app)/features/search/v2/v2-results';
import { v2SearchObservation } from '../src/app/(app)/features/search/v2/v2-telemetry';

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

const noParams = { get: () => null };

test('API fixture default: the reader accepts the new answer', () => {
  const body = fixture('default');
  assert.equal(isV2Body(body), true);
  const view = v2BodyOf(body);
  assert.ok(view);
  assert.equal(totalOf(view), body.total_items);
  assert.equal(view.search.hits.hits.length, body.results.length);
});

test('API fixture default: a flat result becomes the result the page reads', () => {
  const view = v2BodyOf(fixture('default'))!;
  const hit = view.search.hits.hits[0];
  assert.equal(hit._id, 'id-1');
  assert.deepEqual(hit.matched_needs, ['N-HOU-02']);
  assert.equal(hit.group_key, 'g1');
  assert.equal(hit.distance_miles, 1.5);
  const result = hitToResult(hit);
  assert.equal(result._id, 'id-1');
  assert.equal(result.serviceName, 'Service 1');
  assert.equal(result.phone, '555-0100');
  assert.equal(result.address, '1 Main St, Spokane, WA 99201');
  assert.equal(result.applicationProcess, 'Call');
  assert.deepEqual(result.location?.coordinates, [-117.4, 47.65]);
  assert.equal(result.distanceMiles, 1.5);
});

test('API fixture default: empty text fields stay out of the result', () => {
  const result = hitToResult(v2BodyOf(fixture('default'))!.search.hits.hits[0]);
  assert.equal('website' in result && result.website !== undefined, false);
  assert.equal(result.description, undefined);
});

test('API fixture default: the clarification keeps working without its own rules_version', () => {
  const view = v2BodyOf(fixture('default'))!;
  assert.equal(view.rules_version, 'r1');
  assert.deepEqual(
    view.clarification.questions,
    fixture('default').clarification.questions,
  );
});

test('API fixture debug-partial: the debug block and notices do not break the reader', () => {
  const view = v2BodyOf(fixture('debug-partial'));
  assert.ok(view);
  assert.equal(totalOf(view), 40);
  assert.equal(view.search.hits.hits.length, 2);
});

test('API fixture: telemetry counts results[] and total_items', () => {
  const obs = v2SearchObservation(fixture('default'), noParams);
  assert.equal(obs.results, fixture('default').results.length);
  assert.equal(obs.totalResults, 40);
});

test('old answer: the reader still reads search.hits', () => {
  const old = {
    search: {
      hits: {
        total: { value: 7 },
        hits: [{ _id: 'a', _source: { name: 'A' } }],
      },
    },
    clarification: { questions: [] },
  };
  assert.equal(isV2Body(old), true);
  const view = v2BodyOf(old)!;
  assert.equal(totalOf(view), 7);
  assert.equal(view.search.hits.hits[0]._id, 'a');
});

test('a body with neither shape is not a v2 body', () => {
  assert.equal(isV2Body({ clarification: { questions: [] } }), false);
  assert.equal(
    isV2Body({ results: 'x', clarification: { questions: [] } }),
    false,
  );
  assert.equal(v2BodyOf({ total_items: 3 }), null);
});

test('new answer: need_tabs ids still pick the right results', () => {
  const body = {
    ...fixture('default'),
    need_tabs: [
      {
        key: 'all_results',
        count: 2,
        areas: [],
        ids: ['id-2', 'id-1'],
        default: true,
      },
    ],
  };
  const view = v2BodyOf(body)!;
  assert.deepEqual(
    view.search.hits.hits.map((h) => h._id),
    ['id-2', 'id-1'],
  );
});

test('new answer: flat crisis_more lines become the hits the page reads', () => {
  const body = fixture('default');
  const view = v2BodyOf({
    ...body,
    crisis_more: [{ ...body.results[0], id: 'crisis-1' }],
  })!;
  assert.deepEqual(
    crisisMoreResults(view).map((r) => [r._id, r.serviceName, r.phone]),
    [['crisis-1', 'Service 1', '555-0100']],
  );
});
