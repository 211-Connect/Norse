import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';

import { directorySourceSearchHref } from '../src/app/(app)/features/search/utils/handBuiltSearchLinks';
import {
  pickedNeedNames,
  withoutNX,
} from '../src/app/(app)/features/search/v2/v2-contract';
import {
  SAVED_PARAM_KEYS,
  searchParamsToSave,
  toQuerySourceParams,
  updatedSourceTitle,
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
  needs: 'N-HOU-02,N-FOD-01',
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
    'needs=N-HOU-02,N-X,N-FOD-01',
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

test('a saved need search reopens with the same need', () => {
  const saved = save('needs=N-HOU-02&coords=-122.44,47.25&distance=25');
  const href = directorySourceSearchHref({ ...saved }, 'd', 's', 'src');
  const reopened = new URL(href, 'http://local').searchParams;
  assert.equal(withoutNX(reopened.get('needs')), 'N-HOU-02');
});

test('N-X alone is not a picked need', () => {
  assert.equal(save('needs=N-X').needs, undefined);
});

test('a need search is titled with the need names', () => {
  const labels = new Map([['N-HOU-02', 'Rent help']]);
  assert.equal(pickedNeedNames('N-HOU-02,N-ZZZ,N-X', labels), 'Rent help');
  assert.equal(pickedNeedNames(null, labels), '');
});

test('a saved source gets a new title when its need changes', () => {
  const source = {
    query: { title: 'Keeping home', params: { needs: 'N-HOU-02' } },
  };
  const next = (needs?: string) =>
    updatedSourceTitle(source, { title: 'Food pantry', params: { needs } });

  assert.equal(next('N-HOU-02'), 'Keeping home');
  assert.equal(next('N-FOD-01'), 'Food pantry');
  assert.equal(next(undefined), 'Food pantry');
});
