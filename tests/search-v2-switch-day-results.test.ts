import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { serverSortInsteadOfRelevance } from '../src/app/(app)/features/search/utils/sort-options';
import {
  isV2Body,
  shownTotalOf,
  totalOf,
  v2BodyOf,
} from '../src/app/(app)/features/search/v2/v2-contract';
import {
  crisisResultsOf,
  hitToResult,
  v2Results,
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
  assert.deepEqual(hitToResult(hit), {
    _id: 'id-1',
    id: 'sal-1',
    serviceId: 'svc-1',
    alert: 'Alert 1',
    alertStartDate: '2026-09-08',
    priority: 1,
    serviceName: 'Own service name 1',
    attribution: '211 source 1',
    name: 'Service 1',
    locationName: 'Location 1',
    organizationAlternateName: 'Other organization name 1',
    summary: 'Service summary 1',
    description: 'Own service description 1',
    phone: '555-0101',
    website: 'https://example.org/1',
    email: 'help1@example.org',
    address: '1 Main St, Suite 1, Spokane, WA\u00a099201',
    location: { type: 'Point', coordinates: [-117.4, 47.65] },
    distanceMiles: 1.5,
    taxonomies: [{ code: 'BD-1800', name: 'Food' }],
    eligibility: 'Eligibility 1',
    applicationProcess: 'Call 1',
    hours: 'Weekdays 1',
    attributeValues: { wheelchair: 'yes 1' },
    facets: [
      {
        code: 'Spokane',
        taxonomyCode: 'county',
        taxonomyName: 'county',
        taxonomyNameEn: 'county',
        termName: 'Spokane',
        termNameEn: 'Spokane',
      },
    ],
  });
});

test('every fact of a flat result has a place in the hit the page reads', () => {
  const [result] = fixture('default').results;
  const kept = JSON.stringify(
    v2BodyOf(fixture('default'))!.search.hits.hits[0],
  );
  for (const [key, value] of Object.entries(result)) {
    if (key === 'lat' || key === 'lng') continue;
    assert.ok(kept.includes(JSON.stringify(value)), `lost ${key}`);
  }
});

test('empty text, null numbers and empty address parts stay out of the result', () => {
  const body = fixture('default');
  const [first] = body.results;
  const empty = {
    ...first,
    url: '',
    service_description: '',
    service_alert: '',
    priority: null,
    lat: null,
    lng: null,
    address: Object.fromEntries(
      Object.keys(first.address).map((key) => [key, '']),
    ),
  };
  const result = hitToResult(
    v2BodyOf({ ...body, results: [empty] })!.search.hits.hits[0],
  );
  for (const key of [
    'website',
    'description',
    'alert',
    'priority',
    'location',
  ]) {
    assert.equal(key in result, false, key);
  }
  assert.equal(result.address, '');
});

test('a virtual address type still marks the result virtual', () => {
  const body = fixture('default');
  const [first] = body.results;
  const view = v2BodyOf({
    ...body,
    results: [{ ...first, address: { ...first.address, type: 'virtual' } }],
  })!;
  assert.equal(hitToResult(view.search.hits.hits[0]).virtual, true);
});

test('API fixture default: questions and rules_version are read from the top of the answer', () => {
  const view = v2BodyOf(fixture('default'))!;
  assert.equal(view.rules_version, 'r1');
  assert.equal(view.clarification.rules_version, 'r1');
  assert.deepEqual(view.clarification.questions, fixture('default').questions);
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
  assert.equal(isV2Body({ results: 'x', questions: [] }), false);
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
    results: [{ ...body.results[0], id: 'pin-1', crisis_pin: true }],
    crisis_more: [
      {
        ...body.results[0],
        id: 'crisis-1',
        service_id: 'other-service',
        in_results: false,
      },
    ],
  })!;
  assert.deepEqual(
    crisisResultsOf(view, v2Results(view, [])!.results).cards.map((r) => [
      r._id,
      r.serviceName,
      r.phone,
    ]),
    [
      ['pin-1', 'Own service name 1', '555-0101'],
      ['crisis-1', 'Own service name 1', '555-0101'],
    ],
  );
  assert.equal(shownTotalOf(view), totalOf(view) + 1);
});

test('switch-day answer: hits keep their sort value, so a town-only list is shown A-Z', () => {
  const body = fixture('typed-place');
  const [first] = body.results;
  const sort = [1, 'Acme Food Bank', 'Pantry', 'sal-1'];
  const hits = v2BodyOf({ ...body, results: [{ ...first, sort }] })!.search.hits
    .hits;
  assert.deepEqual(hits[0].sort, sort);
  assert.equal(
    serverSortInsteadOfRelevance(new URLSearchParams('query=Yakima'), hits),
    'organization',
  );
});
