import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import {
  liftQueryString,
  serializeSearchUrl,
} from '@/app/(app)/features/search/intent';
import { taxonomyCanonicalSearch } from '@/app/(app)/features/search/utils/taxonomyCanonical';

const canonicalFor = (search: string) => {
  const { intent, envelope } = liftQueryString(search);
  const written = taxonomyCanonicalSearch(intent, envelope, 'hybrid');
  return written && serializeSearchUrl(written.intent, written.envelope);
};

const region = 'location=Seattle%2C+WA&region=place%3A5363000';

test('a taxonomy link and its params form give one canonical without label', () => {
  const expected = '/search?query_type=taxonomy&taxonomy=BD-1800.2000';
  assert.equal(
    canonicalFor(
      'query=BD-1800.2000&query_type=taxonomy&query_label=Food+Pantries',
    ),
    expected,
  );
  assert.equal(canonicalFor('taxonomy=BD-1800.2000'), expected);
});

test('a region search keeps its place and drops coords, distance and sort', () => {
  const url = canonicalFor(
    `taxonomy=BD&${region}&coords=-122,47&distance=10&sort=distance`,
  );
  assert.match(url ?? '', /region=place%3A5363000/);
  assert.doesNotMatch(url ?? '', /coords|distance|sort/);
});

for (const [name, search] of [
  ['coords without a place', 'taxonomy=BD&coords=-122,47&distance=10'],
  ['a location without a region', 'taxonomy=BD&location=Seattle'],
  ['a hybrid search', 'query=help+with+rent&query_type=hybrid&taxonomy=BH'],
  ['free text beside codes', 'query=rent&taxonomy=BH'],
  ['an organization search', 'organization_id=abc&taxonomy=BH'],
  ['text that is not a code', 'query=buy+now&query_type=taxonomy'],
  ['a taxonomy param that is not a code', 'taxonomy=buy+now'],
  [
    'a JSON taxonomy query',
    'query=%7B%22AND%22%3A%5B%22BD%22%5D%7D&query_type=taxonomy',
  ],
  ['page 2', 'taxonomy=BD&page=2'],
]) {
  test(`no canonical for ${name}`, () => {
    assert.equal(canonicalFor(search), null);
  });
}

test('the page sets the canonical only for v2, indexable tenants', () => {
  const source = readFileSync(
    'src/app/(app)/[locale]/(rest)/search/page.tsx',
    'utf8',
  );
  assert.match(source, /isV2Enabled\(appConfig\) && !appConfig\.noindex/);
  assert.match(source, /alternates:\s*\{\s*canonical/);
});
