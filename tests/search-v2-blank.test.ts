import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  shownSort,
  sortOptionValues,
  serverSortInsteadOfRelevance,
} from '../src/app/(app)/features/search/utils/sort-options';
import { v2SearchActive } from '../src/app/(app)/features/search/v2/use-v2-search';
import { v2CallString } from '../src/app/(app)/features/search/v2/v2-seed';
import { v2PinsPageQuery } from '../src/app/(app)/features/search/v2/v2-pins';

const textless = (url: string) =>
  serverSortInsteadOfRelevance(
    new URLSearchParams(v2CallString(new URLSearchParams(url))),
  );

test('a blank search is v2 on the results page only', () => {
  assert.equal(v2SearchActive(true, '', '/en/search'), true);
  assert.equal(v2SearchActive(true, '', '/search'), true);
  assert.equal(v2SearchActive(true, '', '/en'), false);
  assert.equal(v2SearchActive(true, '', '/en/search/abc'), false);
  assert.equal(v2SearchActive(true, 'food', '/en'), true);
  assert.equal(v2SearchActive(false, '', '/en/search'), false);
  assert.equal(v2SearchActive(false, 'food', '/en/search'), false);
});

test('a blank results page asks the v2 map for its pins', () => {
  const asked = (active: boolean) =>
    v2PinsPageQuery(new URLSearchParams(), {
      active,
      tenantId: 't1',
      locale: 'en',
    });
  assert.match(asked(true) ?? '', /^v2=1&/);
  assert.equal(asked(false), null);
});

test('a list with no text names the order the API uses', () => {
  assert.equal(textless(''), 'organization');
  assert.equal(textless('coords=-122.3,47.6'), 'distance');
  assert.equal(textless('coords=-122.3,47.6&region=state:WA'), 'organization');
  assert.equal(
    textless('query=BD-1800&query_type=taxonomy&coords=1,2&region=state:WA'),
    'distance',
  );
  assert.equal(textless('query=food&coords=1,2'), null);
  assert.equal(textless('needs=N-HOU'), null);
});

test('a list with no text offers no Most Relevant, and shows the used order', () => {
  const offered = (showServiceName: boolean) =>
    sortOptionValues({
      isV2: true,
      showServiceName,
      hasCoordinates: false,
      textless: 'organization',
    });
  assert.deepEqual(offered(false), ['organization']);
  assert.deepEqual(offered(true), ['organization', 'name']);
  assert.equal(shownSort('relevance', 'distance'), 'distance');
  assert.equal(shownSort('name', 'distance'), 'name');
  assert.equal(shownSort('relevance', null), 'relevance');
});

test('Nearest First left in the URL after the place is cleared is not sent', () => {
  assert.equal(v2CallString(new URLSearchParams('sort=distance')), '');
  assert.equal(textless('sort=distance'), 'organization');
  assert.match(
    v2CallString(new URLSearchParams('sort=distance&coords=1,2')),
    /sort=distance/,
  );
});

const answered = (sort: (number | string)[]) => [{ _id: 'a', sort }];

test('a town-only search is shown A-Z, so the menu does not say Most Relevant', () => {
  const call = new URLSearchParams('query=Yakima');
  const hits = answered([1, 'Acme Food Bank', 'Pantry', 'sal-1']);
  assert.equal(serverSortInsteadOfRelevance(call, hits), 'organization');
  assert.equal(
    shownSort('relevance', serverSortInsteadOfRelevance(call, hits)),
    'organization',
  );
});

test('a search with a need still shows Most Relevant', () => {
  const call = new URLSearchParams('query=food+Yakima');
  assert.equal(serverSortInsteadOfRelevance(call, [{}]), null);
  assert.equal(
    serverSortInsteadOfRelevance(call, answered([12.5, 'sal-1'])),
    null,
  );
});

test('a picked order is not read back as the default order', () => {
  const call = new URLSearchParams('query=food&sort=name');
  assert.equal(
    serverSortInsteadOfRelevance(call, answered(['Pantry', 'sal-1'])),
    null,
  );
});
