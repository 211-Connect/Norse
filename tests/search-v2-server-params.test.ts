import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  buildV2Url,
  withLocale,
} from '../src/app/(app)/features/search/v2/v2-request';
import { v2ServerCall } from '../src/app/(app)/features/search/v2/v2-server-plan';

test('the server-rendered v2 call keeps region, area and filter params', () => {
  const { incoming } = v2ServerCall({
    query: 'food pantry',
    region: 'place:3673000',
    radius_match: 'located',
    unlocated: 'all',
    'filters[languages]': ['French', 'Spanish'],
  });
  const url = new URL(
    buildV2Url('http://api', withLocale(incoming, 'es'), 't1'),
  );
  assert.equal(url.searchParams.get('region'), 'place:3673000');
  assert.equal(url.searchParams.get('radius_match'), 'located');
  assert.equal(url.searchParams.get('unlocated'), 'all');
  assert.deepEqual(url.searchParams.getAll('filters[languages]'), [
    'French',
    'Spanish',
  ]);
  assert.equal(url.searchParams.get('locale'), 'es');
});
