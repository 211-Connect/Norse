import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  activeFiltersOf,
  facetsToFilters,
  v2FilterPairs,
} from '../src/app/(app)/features/search/v2/v2-contract';
import { buildV2Url } from '../src/app/(app)/features/search/v2/v2-request';

const url = (qs: string) => new URLSearchParams(qs);

test('v2FilterPairs: filters and area params only, filters sorted, repeated values kept', () => {
  const pairs = v2FilterPairs(
    url(
      'query=food&needs=N-FOD&filters[languages]=Spanish&filters[age_group][1]=b&filters[age_group][0]=a&region=county:53073&region=county:53077&radius_match=serving&unlocated=all&age=30&foo=bar&evil[x]=1&filters[a][b]=x&filters[]=x',
    ),
  );
  assert.deepEqual(pairs, [
    ['region', 'county:53073'],
    ['region', 'county:53077'],
    ['radius_match', 'serving'],
    ['unlocated', 'all'],
    ['age', '30'],
    ['filters[age_group][0]', 'a'],
    ['filters[age_group][1]', 'b'],
    ['filters[languages]', 'Spanish'],
  ]);
});

test('v2FilterPairs: the same filters in another order are the same call', () => {
  const a = v2FilterPairs(url('filters[l]=x&filters[k]=y'));
  const b = v2FilterPairs(url('filters[k]=y&filters[l]=x'));
  assert.deepEqual(a, b);
});

test('buildV2Url forwards filters, age and the area params, and still never needs filters', () => {
  const incoming = url(
    'query=food&filters[languages][0]=Spanish&region=county:53073&radius_match=located&unlocated=none&age=7&organization_id=org-1&geo_type=proximity&junk=1',
  );
  const out = new URL(buildV2Url('http://api', incoming, 't1'));
  assert.equal(out.pathname, '/v2/search');
  assert.equal(out.searchParams.get('filters[languages][0]'), 'Spanish');
  assert.equal(out.searchParams.get('region'), 'county:53073');
  assert.equal(out.searchParams.get('radius_match'), 'located');
  assert.equal(out.searchParams.get('unlocated'), 'none');
  assert.equal(out.searchParams.get('age'), '7');
  assert.equal(out.searchParams.get('organization_id'), 'org-1');
  assert.equal(out.searchParams.get('geo_type'), 'proximity');
  assert.equal(out.searchParams.get('junk'), null);
  assert.equal(out.searchParams.get('tenant_id'), 't1');
});

test('buildV2Url with a get-only reader still builds (no filters)', () => {
  const out = new URL(buildV2Url('http://api', { get: () => null }, 't1'));
  assert.equal(out.searchParams.get('tenant_id'), 't1');
});

test('facetsToFilters: v1 panel shape, English value is the key, empty facets dropped', () => {
  const filters = facetsToFilters([
    {
      key: 'languages',
      name: { en: 'Languages', locale: 'Idiomas' },
      values: [{ en: 'Spanish', locale: 'Español', doc_count: 7 }],
    },
    { key: 'empty', name: { en: 'E', locale: 'E' }, values: [] },
  ]);
  assert.deepEqual(filters, {
    languages: {
      name: 'Idiomas',
      buckets: [{ key: 'Spanish', display: 'Español', doc_count: 7 }],
    },
  });
});

test('facetsToFilters: no facet list gives undefined; {} (older server) too', () => {
  assert.equal(facetsToFilters(undefined), undefined);
  assert.equal(facetsToFilters({}), undefined);
});

test('facetsToFilters: a ticked value missing from the counts stays with 0', () => {
  const filters = facetsToFilters(
    [
      {
        key: 'languages',
        name: { en: 'L', locale: 'L' },
        values: [{ en: 'English', locale: 'English', doc_count: 3 }],
      },
    ],
    { languages: ['Spanish', 'English'], gone: ['x'] },
  );
  assert.deepEqual(filters?.languages.buckets, [
    { key: 'English', display: 'English', doc_count: 3 },
    { key: 'Spanish', display: 'Spanish', doc_count: 0 },
  ]);
  assert.equal(filters?.gone, undefined);
});

test('activeFiltersOf reads the three bracket forms', () => {
  assert.deepEqual(
    activeFiltersOf(
      url(
        'filters[languages]=Spanish&filters[age_group][0]=a&filters[age_group][]=b&filters[age_group][]=a',
      ),
    ),
    { languages: ['Spanish'], age_group: ['a', 'b'] },
  );
});

const LIVE_FACET_KEYS = [
  'accessibility',
  'age_group',
  'days_of_the_week',
  'disabilities_&_health_conditions',
  'focus_population',
  'hours_of_service',
  'languages',
  'payment_options',
  'special_programs',
];

const PUNCTUATION_KEYS = [...'!"#$%&\'()*+,-./:;<=>?@\\^_`{|}~ é'].map(
  (c) => `a${c}b`,
);

test('every facet key the API can send reaches the API call', () => {
  for (const key of [...LIVE_FACET_KEYS, ...PUNCTUATION_KEYS]) {
    const [filter] = Object.entries(
      facetsToFilters([
        {
          key,
          name: { en: key, locale: key },
          values: [{ en: 'v', locale: 'v', doc_count: 1 }],
        },
      ]) ?? {},
    );
    assert.equal(filter?.[0], key);
    const incoming = new URLSearchParams([[`filters[${key}][0]`, 'v']]);
    const out = new URL(
      buildV2Url('http://api', url(incoming.toString()), 't1'),
    );
    assert.equal(out.searchParams.get(`filters[${key}][0]`), 'v', key);
    assert.deepEqual(activeFiltersOf(incoming), { [key]: ['v'] }, key);
  }
});

test('a filter named after an object property is read like any other filter', () => {
  const facets = [
    { key: 'x', name: { en: 'X' }, values: [{ en: 'a', doc_count: 1 }] },
  ] as never;
  for (const key of ['constructor', '__proto__', 'toString']) {
    const active = activeFiltersOf(
      new URLSearchParams([[`filters[${key}]`, 'v']]),
    );
    assert.deepEqual(Object.entries(active), [[key, ['v']]]);
    assert.deepEqual(Object.keys(facetsToFilters(facets, active)!), ['x']);
  }
});
