import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';

import {
  SAVED_PARAM_KEYS,
  searchParamsToSave,
  toQuerySourceParams,
} from '../src/app/(app)/shared/utils/printableDirectoryQueryParams';

const atoms = { query: 'atom words', queryType: 'text' };
const save = (search: string) =>
  toQuerySourceParams(searchParamsToSave(search, atoms));

const EVERY_KEY = {
  query: 'food',
  query_type: 'hybrid',
  taxonomy: ['BD-1800', 'BD-5000'],
  organization_id: 'org-1',
  age: 7,
  filters: { languages: ['es'] },
  coords: '-121.84,47.49',
  region: 'county:53033',
  distance: 25,
  location: 'King County, Washington',
  town: 'off',
};

test('a saved search keeps every parameter the sanitizer allows', () => {
  const search = [
    'query=food',
    'query_type=hybrid',
    'taxonomy=BD-1800',
    'taxonomy=BD-5000',
    'organization_id=org-1',
    'age=7',
    'filters[languages][0]=es',
    'coords=-121.84,47.49',
    'region=county:53033',
    'distance=25',
    'location=King%20County,%20Washington',
    'town=off',
    'page=3',
    'sort=name',
    'query_label=Food',
  ].join('&');

  assert.deepEqual(save(search), EVERY_KEY);
  assert.deepEqual(Object.keys(EVERY_KEY).sort(), [...SAVED_PARAM_KEYS].sort());
});

test('the search atoms fill a URL with no query', () => {
  assert.deepEqual(save(''), { query: 'atom words', query_type: 'text' });
});

test('a junk age or distance is not saved; age 0 is', () => {
  assert.equal(save('age=abc').age, undefined);
  assert.equal(save('age=-1').age, undefined);
  assert.equal(save('age=0').age, 0);
  const point = 'coords=1,2&distance=';
  assert.equal(save(`${point}abc`).distance, undefined);
  assert.equal(save(`${point}-3`).distance, undefined);
  assert.equal(save(`${point}0`).distance, undefined);
});

test('a repeated single-value parameter keeps its first value', () => {
  assert.equal(save('coords=1,2&coords=3,4').coords, '1,2');
});

test('every saved parameter has a label in every language', () => {
  const locales = readdirSync('public/locales');
  for (const locale of locales) {
    const common = JSON.parse(
      readFileSync(`public/locales/${locale}/common.json`, 'utf8'),
    );
    const labels = common.printable_directories?.save_source?.params ?? {};
    assert.deepEqual(
      Object.keys(labels).sort(),
      [...SAVED_PARAM_KEYS, 'topic'].sort(),
      locale,
    );
    assert.ok(Object.values(labels).every(Boolean), locale);
  }
});
