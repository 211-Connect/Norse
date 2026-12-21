import assert from 'node:assert/strict';
import { test } from 'node:test';

import { v2CallString } from '../src/app/(app)/features/search/v2/use-v2-search';
import { buildV2Url } from '../src/app/(app)/features/search/v2/v2-request';

const API = 'https://api.test';
const outgoing = (search: string) =>
  new URL(buildV2Url(API, new URLSearchParams(search), 'tenant-a'))
    .searchParams;

test('taxonomy link: codes go out as taxonomy= and no query', () => {
  const sent = outgoing('query=BD-1800.2000,BD-1800.1500&query_type=taxonomy');
  assert.equal(sent.get('taxonomy'), 'BD-1800.2000,BD-1800.1500');
  assert.equal(sent.has('query'), false);
  assert.equal(sent.has('query_type'), false);
});

test('taxonomy link with taxonomy given: taxonomy wins and query stays', () => {
  const sent = outgoing('query=food&query_type=taxonomy&taxonomy=X');
  assert.equal(sent.get('taxonomy'), 'X');
  assert.equal(sent.get('query'), 'food');
});

test('plain query is unchanged', () => {
  const sent = outgoing('query=food');
  assert.equal(sent.get('query'), 'food');
  assert.equal(sent.has('taxonomy'), false);
});

test('the browser call string applies the same rule', () => {
  const taxonomy = new URLSearchParams(
    'query=BD-1800.2000,BD-1800.1500&query_type=taxonomy',
  );
  assert.equal(
    new URLSearchParams(v2CallString(taxonomy)).get('taxonomy'),
    'BD-1800.2000,BD-1800.1500',
  );
  assert.equal(new URLSearchParams(v2CallString(taxonomy)).has('query'), false);
  assert.equal(
    v2CallString(new URLSearchParams('query=food&refine=1')),
    'query=food',
  );
});
