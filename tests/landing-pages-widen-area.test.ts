import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import {
  landingBaseParams,
  landingSearchParams,
  parentPageLink,
} from '../src/app/(app)/features/landing-pages/lib/search';
import type { LandingLink } from '../src/app/(app)/features/landing-pages/lib/types';
import { widenedSearchHref } from '../src/app/(app)/features/search/utils/widenArea';

const STATE: LandingLink = {
  path: 'food/washington',
  region: { id: 'state:WA', type: 'state', name: 'Washington', state: 'WA' },
};
const COUNTY: LandingLink = {
  path: 'food/pierce-county-wa',
  region: {
    id: 'county:53053',
    type: 'county',
    name: 'Pierce County, WA',
    state: 'WA',
  },
  listed: false,
};
const TACOMA = {
  id: 'place:5370000',
  type: 'place' as const,
  name: 'Tacoma',
  state: 'WA',
  countyId: 'county:53053',
};

describe('parentPageLink', () => {
  test("links a city to its county page, even one that isn't indexed", () => {
    const parent = parentPageLink(
      { region: TACOMA, parents: [STATE, COUNTY] },
      {},
      'en',
      'en',
    );
    assert.equal(parent?.link, COUNTY);
    assert.equal(parent?.href, '/food/pierce-county-wa');
  });

  test('links to the state page when there is no county page', () => {
    const parent = parentPageLink(
      { region: TACOMA, parents: [STATE] },
      {},
      'es',
      'en',
    );
    assert.equal(parent?.href, '/es/food/washington');
  });

  test('keeps filters, sort and age; drops the page number and distance', () => {
    const parent = parentPageLink(
      { region: TACOMA, parents: [STATE, COUNTY] },
      {
        page: '2',
        distance: '10',
        sort: 'distance',
        age: '30',
        'filters[language][]': 'es',
        from: 'tacoma-wa',
      },
      'en',
      'en',
    );
    const params = new URL(parent!.href, 'https://x').searchParams;
    assert.equal(params.get('page'), null);
    assert.equal(params.get('distance'), null);
    assert.equal(params.get('from'), null);
    assert.equal(params.get('sort'), 'distance');
    assert.equal(params.get('age'), '30');
    assert.equal(params.get('filters[language][]'), 'es');
  });

  test('is null for a state page and for a page without parent pages', () => {
    assert.equal(
      parentPageLink({ region: STATE.region, parents: [] }, {}, 'en', 'en'),
      null,
    );
    assert.equal(
      parentPageLink({ region: TACOMA, parents: [] }, {}, 'en', 'en'),
      null,
    );
  });
});

describe('the /search fallback', () => {
  test("is the page's search in the parent Region, with the visitor's filters", () => {
    const base = landingBaseParams({
      search: { queryType: 'text', query: 'food bank' },
      topicName: 'Food pantries',
      regionId: TACOMA.id,
      location: 'Tacoma, WA',
      searchEngine: 'classic',
    });
    const href = widenedSearchHref(
      landingSearchParams(base, {
        page: '3',
        distance: '5',
        'filters[language][]': 'es',
      }),
      { id: 'county:53053', name: 'Pierce County, WA' },
      '',
    );
    const params = new URL(href, 'https://x').searchParams;
    assert.ok(href.startsWith('/search?'));
    assert.equal(params.get('query'), 'food bank');
    assert.equal(params.get('query_label'), 'Food pantries');
    assert.equal(params.get('location'), 'Pierce County, WA');
    assert.equal(params.get('region'), 'county:53053');
    assert.equal(params.get('filters[language][0]'), 'es');
    assert.equal(params.get('page'), null);
    assert.equal(params.get('distance'), null);
  });
});
