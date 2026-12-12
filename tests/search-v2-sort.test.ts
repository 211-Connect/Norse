import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  showsSort,
  sortLabel,
  sortOptionValues,
} from '../src/app/(app)/features/search/utils/sort-options';
import { buildV2Url } from '../src/app/(app)/features/search/v2/v2-request';
import { v2CallString } from '../src/app/(app)/features/search/v2/v2-seed';

test('v2 shows the sort dropdown for a hybrid query', () => {
  assert.equal(showsSort({ queryType: 'hybrid', isV2: true }), true);
  assert.equal(showsSort({ queryType: 'keyword', isV2: true }), true);
});

test('v1 hides the sort dropdown for hybrid and keeps it otherwise', () => {
  assert.equal(showsSort({ queryType: 'hybrid', isV2: false }), false);
  assert.equal(showsSort({ queryType: 'keyword', isV2: false }), true);
});

test('v2 sort order: relevance, nearest, provider, resource', () => {
  assert.deepEqual(
    sortOptionValues({
      isV2: true,
      showServiceName: true,
      hasCoordinates: true,
    }),
    ['relevance', 'distance', 'organization', 'name'],
  );
});

test('v2 leaves out Nearest First without coordinates and Provider Name without the flag', () => {
  assert.deepEqual(
    sortOptionValues({
      isV2: true,
      showServiceName: false,
      hasCoordinates: false,
    }),
    ['relevance', 'name'],
  );
});

test('v1 sort order is unchanged', () => {
  assert.deepEqual(
    sortOptionValues({
      isV2: false,
      showServiceName: true,
      hasCoordinates: true,
    }),
    ['relevance', 'name', 'organization', 'distance'],
  );
});

test('the sort reaches the /v2/search call and its cache key', () => {
  const params = new URLSearchParams('query=food&sort=name');
  assert.equal(
    new URL(buildV2Url('http://api', params, 't1')).searchParams.get('sort'),
    'name',
  );
  assert.match(v2CallString(params), /sort=name/);
});

test('v2 sort labels say what they sort by; v1 labels are unchanged', () => {
  assert.equal(sortLabel('name', true), 'Alphabetical by provider name');
  assert.equal(sortLabel('organization', true), 'Alphabetical by organization');
  assert.equal(sortLabel('relevance', true), 'Most Relevant');
  assert.equal(sortLabel('distance', true), 'Nearest First');
  assert.equal(sortLabel('name', false), 'Resource Name');
  assert.equal(sortLabel('organization', false), 'Provider Name');
});

test('the v2 sort trigger is a chip with icon and the word Sort, like the need tabs (A9)', async () => {
  const { readFileSync } = await import('node:fs');
  const src = readFileSync(
    'src/app/(app)/features/search/components/sort-select.tsx',
    'utf8',
  );
  assert.doesNotMatch(src, /\sw-\[180px\]/);
  assert.match(src, /rounded-full/);
  assert.match(src, /<span>\{t\('sort\.button', 'Sort'\)\}<\/span>/);
});

test('a region without coordinates keeps Nearest First on v2 only', async () => {
  const { getSortOption, hasDistanceOrigin } =
    await import('../src/app/(app)/shared/utils/getSortOption');
  const region = 'county:53053';

  assert.equal(
    getSortOption('distance', null, false, true, region),
    'distance',
  );
  assert.equal(
    getSortOption('distance', null, false, false, region),
    'relevance',
  );
  assert.equal(getSortOption('distance', null, false, true), 'relevance');
  assert.equal(getSortOption(null, null, true, true, region), 'relevance');
  assert.equal(hasDistanceOrigin(null, region, true), true);
  assert.equal(hasDistanceOrigin(null, region, false), false);
  assert.equal(hasDistanceOrigin(null, null, true), false);
});

test('the parsed v2 search says nearest first for a region with no point', async () => {
  const { toFindResourcesQuery } =
    await import('../src/app/(app)/features/search/intent/legacy');
  const { liftSearchRequest } =
    await import('../src/app/(app)/features/search/utils/liftSearchRequest');
  const { intent } = liftSearchRequest({
    query: 'food',
    region: 'county:53053',
    sort: 'distance',
  });

  assert.equal(toFindResourcesQuery(intent, { v2: true }).sort, 'distance');
  assert.equal(toFindResourcesQuery(intent).sort, 'relevance');

  const browse = liftSearchRequest({
    region: 'county:53053',
    sort: 'distance',
  }).intent;
  assert.equal(toFindResourcesQuery(browse, { v2: true }).sort, 'relevance');
});
