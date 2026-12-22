import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import {
  isWeakMatch,
  v2BodyOf,
} from '../src/app/(app)/features/search/v2/v2-contract';
import { resultsNoteOf } from '../src/app/(app)/features/search/v2/v2-results';
import { typedTownLine } from '../src/app/(app)/features/search/v2/v2-typed-town';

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

const view = (name: string) => v2BodyOf(fixture(name))!;

const noteState = {
  weak: false,
  resultCount: 2,
  matchCount: 2,
  page: 1,
  contactNumber: undefined,
  loading: false,
};

test('API fixture typed-place: understood becomes the intent the page reads', () => {
  const { intent } = view('typed-place');
  assert.equal(intent.query, 'food in Seattle');
  assert.deepEqual(intent.needs, [
    { value: 'N-FOO-01', source: 'inferred', state: 'use' },
  ]);
  assert.deepEqual(intent.urgency, fixture('typed-place').understood.urgency);
});

test('API fixture typed-place: the first area is the applied place', () => {
  const body = view('typed-place');
  assert.equal(body.location_used?.source, 'query');
  assert.equal(body.location_used?.region?.id, 'place:5363000');
  assert.deepEqual(typedTownLine(body), { kind: 'applied', place: 'Seattle' });
});

test('API fixture typed-place: the point of the place is its centroid', () => {
  assert.deepEqual(view('typed-place').location_used?.region?.centroid, {
    lat: 47.6,
    lng: -122.33,
  });
});

test('API fixture default: no place gives no town line', () => {
  const body = view('default');
  assert.equal(body.location_used?.source, 'none');
  assert.equal(body.location_used?.region, undefined);
  assert.equal(typedTownLine(body), null);
});

test('API fixture all-notices: each notice code sets the flag the page reads', () => {
  const body = view('all-notices');
  assert.equal(isWeakMatch(body), true);
  assert.equal(body.nearby, 'none');
  assert.equal(body.need_tabs_failed, true);
  assert.equal(body.location_used?.town_lookup_failed, true);
});

test('API fixture all-notices: the nearby notice shows the nearby line', () => {
  assert.equal(resultsNoteOf(view('all-notices'), noteState)?.kind, 'nearby');
});

test('API fixture default: no notices set no flag', () => {
  const body = view('default');
  assert.equal(isWeakMatch(body), false);
  assert.equal(body.nearby, undefined);
  assert.equal(body.need_tabs_failed, undefined);
  assert.equal(body.location_used?.town_lookup_failed, undefined);
});

test('API fixture: a location note is passed on as the offer', () => {
  const note = {
    type: 'offer',
    reason: 'several_places',
    options: [
      {
        region: { id: 'place:1', name: 'Kent', state: 'WA' },
        matched_text: 'kent',
      },
    ],
  };
  const body = v2BodyOf({
    ...fixture('typed-place'),
    location: { ...fixture('typed-place').location, note },
  })!;
  assert.equal(typedTownLine(body)?.kind, 'offer');
});

test('old answer: intent, location_used and the old flags still read', () => {
  const old = {
    search: { hits: { total: 0, hits: [] } },
    clarification: { questions: [] },
    intent: { query: 'q', needs: [], urgency: { value: 'U-3' } },
    location_used: {
      source: 'query',
      region: { id: 'place:9', name: 'Tacoma', state: 'WA' },
    },
    weak_match: true,
    nearby: 'none',
    need_tabs_failed: true,
  };
  const body = v2BodyOf(old)!;
  assert.equal(body.intent.query, 'q');
  assert.deepEqual(typedTownLine(body), {
    kind: 'applied',
    place: 'Tacoma',
    state: 'WA',
  });
  assert.equal(isWeakMatch(body), true);
  assert.equal(body.nearby, 'none');
  assert.equal(body.need_tabs_failed, true);
});

test('new answer without notices keeps the old flags beside it', () => {
  const body = v2BodyOf({ ...fixture('default'), weak_match: true })!;
  assert.equal(isWeakMatch(body), true);
});
