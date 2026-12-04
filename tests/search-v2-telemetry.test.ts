import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  recordV2Search,
  v2SearchObservation,
} from '../src/app/(app)/features/search/v2/v2-telemetry';

const body = {
  search: { hits: { total: { value: 87 }, hits: [{}, {}, {}] } },
  clarification: { questions: [] },
};

test('v2SearchObservation: a v2 body gives the shape of the search only', () => {
  const obs = v2SearchObservation(
    body,
    { get: (k: string) => ({ page: '3', limit: '10' })[k] ?? null },
    { searchEngine: 'hybrid', resultsLimit: 25 },
  );
  assert.deepEqual(obs, {
    api: 'v2',
    engine: 'hybrid',
    page: 3,
    limit: 10,
    results: 3,
    totalResults: 87,
    cacheHit: false,
  });
});

test('v2SearchObservation: defaults, and a failed call counts with no results', () => {
  const obs = v2SearchObservation(
    null,
    { get: () => null },
    { searchEngine: 'classic', resultsLimit: 30 },
  );
  assert.deepEqual(obs, {
    api: 'v2',
    engine: 'classic',
    page: 1,
    limit: 30,
    results: 0,
    totalResults: 0,
    cacheHit: false,
  });
  const bad = v2SearchObservation(
    body,
    { get: (k: string) => (k === 'page' ? 'x' : null) },
    undefined,
  );
  assert.equal(bad.page, 1);
  assert.equal(bad.limit, 25);
  assert.equal(bad.engine, 'classic');
});

test('v2SearchObservation: the total may be a plain number', () => {
  const obs = v2SearchObservation(
    { ...body, search: { hits: { total: 12, hits: [] } } },
    { get: () => null },
    undefined,
  );
  assert.equal(obs.totalResults, 12);
});

test('v2SearchObservation: carries no query, location or filter field', () => {
  const obs = v2SearchObservation(
    body,
    { get: (k: string) => (k === 'query' ? 'suicide' : null) },
    undefined,
  );
  assert.deepEqual(Object.keys(obs).sort(), [
    'api',
    'cacheHit',
    'engine',
    'limit',
    'page',
    'results',
    'totalResults',
  ]);
});

test('recordV2Search: a failed call is a request only, never a zero-result search', () => {
  const seen: string[] = [];
  const sinks = {
    full: () => seen.push('full'),
    requestOnly: () => seen.push('request'),
  };
  recordV2Search(null, new URLSearchParams(), null, sinks);
  recordV2Search({ unusable: true }, new URLSearchParams(), null, sinks);
  assert.deepEqual(seen, ['request', 'request']);
});
