import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import {
  searchWidenArea,
  widenedSearchHref,
} from '../src/app/(app)/features/search/utils/widenArea';

const KING = {
  id: 'county:53033',
  type: 'county' as const,
  name: 'King County, WA',
};

const query = (href: string) => new URL(href, 'https://x').searchParams;

describe('widenedSearchHref', () => {
  test('swaps the area for the parent, keeping the query and filters', () => {
    const href = widenedSearchHref(
      {
        query: 'food',
        query_type: 'text',
        location: 'Seattle, WA',
        region: 'place:5363000',
        coords: '-122.33,47.62',
        distance: '10',
        page: '3',
        'filters[language][]': 'es',
      },
      KING,
      '',
    );
    assert.ok(href.startsWith('/search?'));
    const params = query(href);
    assert.equal(params.get('query'), 'food');
    assert.equal(params.get('query_type'), 'text');
    assert.equal(params.get('location'), 'King County, WA');
    assert.equal(params.get('region'), 'county:53033');
    assert.equal(params.get('filters[language][0]'), 'es');
    // An area search needs no coords; the parent starts at "Area only", page 1.
    assert.equal(params.get('coords'), null);
    assert.equal(params.get('distance'), null);
    assert.equal(params.get('page'), null);
  });

  test('prefixes the locale', () => {
    assert.ok(
      widenedSearchHref({ query: 'food' }, KING, '/es').startsWith(
        '/es/search?',
      ),
    );
  });
});

describe('searchWidenArea', () => {
  const area = {
    id: 'place:5363000',
    name: 'Seattle, WA',
    geometry: { type: 'Polygon', coordinates: [] } as never,
  };

  test('names both areas and describes the click', () => {
    const widen = searchWidenArea({
      params: { query: 'food', location: 'Seattle, WA', region: area.id },
      area: { ...area, parent: KING },
      locale: 'en',
      defaultLocale: 'en',
    });
    assert.equal(widen?.areaName, 'Seattle, WA');
    assert.equal(widen?.parentName, 'King County, WA');
    assert.deepEqual(widen?.event, {
      surface: 'search',
      locale: 'en',
      fromRegionId: 'place:5363000',
      fromRegionType: 'place',
      toRegionId: 'county:53033',
      toRegionType: 'county',
    });
  });

  test('is null without a parent (a state, or an API without it)', () => {
    const args = { params: {}, locale: 'en', defaultLocale: 'en' };
    assert.equal(searchWidenArea({ ...args, area: null }), null);
    assert.equal(searchWidenArea({ ...args, area }), null);
    assert.equal(
      searchWidenArea({ ...args, area: { ...area, parent: null } }),
      null,
    );
  });
});
