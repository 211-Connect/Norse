import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const APP = 'src/app/(app)/';
const read = (path: string) => readFileSync(path, 'utf8');
const locale = (lng: string) =>
  JSON.parse(read(`public/locales/${lng}/common.json`)).search;

const STRINGS = [
  {
    key: 'edit_your_search',
    english: 'Edit your search: {{term}}',
    files: [
      'features/search/components/search-landing.tsx',
      'features/search/components/phone-map-bar.tsx',
      'shared/components/search/search-inline-box.tsx',
    ],
  },
  {
    key: 'edit_word',
    english: 'Edit',
    files: ['features/search/components/search-landing.tsx'],
  },
  {
    key: 'search_again',
    english: 'Search again',
    files: [
      'features/search/components/phone-map-bar.tsx',
      'shared/components/search/search-inline-box.tsx',
    ],
  },
];

test('the search edit button text and names come from the locale files, in English and Spanish', () => {
  const en = locale('en');
  const es = locale('es');
  for (const { key, english, files } of STRINGS) {
    assert.equal(en[key], english, `en search.${key}`);
    assert.ok(es[key] && es[key] !== english, `es search.${key} is translated`);
    for (const file of files) {
      assert.match(
        read(`${APP}${file}`),
        new RegExp(`t\\(\\s*'search\\.${key}'`),
        `${file} uses ${key}`,
      );
    }
  }
});

test('no search edit button keeps a raw English name', () => {
  for (const file of [
    'features/search/components/search-landing.tsx',
    'features/search/components/phone-map-bar.tsx',
    'shared/components/search/search-inline-box.tsx',
  ]) {
    assert.doesNotMatch(read(`${APP}${file}`), /`Edit your search: \$\{/, file);
  }
});
