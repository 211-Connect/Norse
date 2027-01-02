import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import {
  isWeakMatch,
  v2BodyOf,
} from '../src/app/(app)/features/search/v2/v2-contract';
import { resultsNoteOf } from '../src/app/(app)/features/search/v2/v2-results';
import { organizationLine } from '../src/app/(app)/features/search/v2/v2-organization-line';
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
  weakMatch: false,
  resultCount: 2,
  matchCount: 2,
  page: 1,
  contactNumber: undefined,
  failed: false,
};

test('API fixture typed-place: the intent is read as sent', () => {
  assert.deepEqual(view('typed-place').intent, fixture('typed-place').intent);
});

test('API fixture typed-place: a used typed place is the applied place', () => {
  const body = view('typed-place');
  assert.equal(body.location_used?.source, 'query');
  assert.deepEqual(body.location_used?.region, {
    id: 'place:5363000',
    type: 'place',
    name: 'Seattle',
    state: 'WA',
    centroid: { lat: 47.6, lng: -122.33 },
  });
  assert.deepEqual(typedTownLine(body), {
    kind: 'applied',
    place: 'Seattle',
    state: 'WA',
  });
});

test('API fixture typed-unsure: an unused typed place is offered', () => {
  const body = view('typed-unsure');
  assert.equal(body.location_used?.source, 'request');
  assert.equal(body.location_used?.region?.id, undefined);
  const line = typedTownLine(body);
  assert.equal(line?.kind, 'offer');
  assert.deepEqual(
    line?.kind === 'offer' && line.places.map((p) => [p.id, p.name, p.state]),
    [['place:5363000', 'Seattle', 'WA']],
  );
});

test('an unused typed place with nothing selected is offered without a source', () => {
  const body = fixture('typed-unsure');
  const read = v2BodyOf({
    ...body,
    location: { typed: body.location.typed, selected: [] },
  })!;
  assert.equal(read.location_used?.source, 'none');
  assert.equal(typedTownLine(read)?.kind, 'offer');
});

test('a state keeps its name whole', () => {
  const body = fixture('typed-place');
  const read = v2BodyOf({
    ...body,
    location: {
      typed: [{ ...body.location.typed[0], name: 'Washington', type: 'state' }],
      selected: [],
    },
  })!;
  assert.deepEqual(typedTownLine(read), {
    kind: 'applied',
    place: 'Washington',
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

test('switch-day answer: the notice that names an organization offers its line', () => {
  const body = {
    ...fixture('default'),
    notices: [
      {
        code: 'organization_named',
        text: 'The text names an organization.',
        organization_name: 'Salvation Army',
        words: 'salvation army',
      },
    ],
  };
  assert.deepEqual(organizationLine(v2BodyOf(body), new URLSearchParams()), {
    kind: 'offer',
    name: 'Salvation Army',
  });
});
