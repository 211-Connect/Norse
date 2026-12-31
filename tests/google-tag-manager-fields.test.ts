import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  createCrisisResultsEvent,
  createPageViewEvent,
  createReferralEvent,
  createResultsEvent,
} from '../src/app/(app)/shared/lib/google-tag-manager';

const fieldsClientsRead = [
  'query',
  'query_label',
  'query_type',
  'results',
  'taxonomy',
  'title',
  'id',
  'page',
  'country',
  'district',
  'place',
  'region',
  'city',
  'zip',
  'session_id',
  'query_value',
  'results_count',
  'timestamp',
];

const searchParams = {
  query: 'BD-1800,BD-5000',
  query_label: 'Food',
  query_type: 'taxonomy',
  coords: '-122.33,47.6',
  eligibility: 'veterans',
  distance: '10',
};

const resource = {
  id: 'r1',
  name: 'Food Bank',
  description: 'Free groceries',
  phone: '206-555-0100',
  location: { coordinates: [-122.33, 47.6] },
};

const captureDataLayer = (run: () => void) => {
  const stored = new Map<string, string>();
  const dataLayer: Record<string, unknown>[] = [];
  Object.assign(globalThis, {
    window: { dataLayer },
    document: { cookie: '' },
    sessionStorage: {
      getItem: (key: string) => stored.get(key) ?? null,
      setItem: (key: string, value: string) => stored.set(key, value),
    },
  });
  run();
  return dataLayer;
};

const events = captureDataLayer(() => {
  createPageViewEvent({ url: 'https://x.test/en/search' }, 's1');
  createResultsEvent({ total: 3 }, searchParams, 's1', {
    place: 'Seattle',
    postcode: '98101',
  });
  createResultsEvent(
    { total: 2 },
    { query: 'rent', query_type: 'text', coords: '-122.33,47.6' },
    's1',
  );
  createCrisisResultsEvent('i want to die', 4);
  createReferralEvent('call_referral', 'r1', resource, searchParams, 's1');
});

test('every tag manager event holds only the fields that clients read', () => {
  const extra = events.flatMap((event) =>
    Object.keys(event)
      .filter((key) => key !== 'event' && !fieldsClientsRead.includes(key))
      .map((key) => `${String(event.event)}.${key}`),
  );
  assert.deepEqual(extra, []);
});

test('the events keep their names, order and the fields that clients read', () => {
  assert.deepEqual(
    events.map((event) => event.event),
    [
      'pageview',
      'search',
      'norse_search',
      'taxonomy',
      'taxonomy',
      'search',
      'norse_search',
      'search',
      'referral',
      'call_referral',
    ],
  );
  const held = new Set(events.flatMap((event) => Object.keys(event)));
  assert.deepEqual(
    fieldsClientsRead.filter((field) => !held.has(field)),
    [],
  );
  const call = events.at(-1)!;
  assert.equal(call.id, 'r1');
  assert.equal(call.title, 'Food Bank');
  assert.equal(call.query, 'BD-1800,BD-5000');
  assert.equal(events[7].session_id, null);
  assert.equal(events[7].city, null);
});
