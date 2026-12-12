import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const APP = 'src/app/(app)/';
const read = (path: string) => readFileSync(path, 'utf8');
const locale = (lng: string) =>
  JSON.parse(read(`public/locales/${lng}/common.json`)).search;

const STRINGS = [
  {
    key: 'place_not_found',
    english: 'We could not find that place. Pick one from the list.',
    files: ['shared/components/search/search-inline-box.tsx'],
  },
  {
    key: 'previous_question',
    english: 'Previous question',
    files: [
      'shared/components/search/search-guide.tsx',
      'features/search/components/search-follow-up.tsx',
    ],
  },
  {
    key: 'looking_at_search',
    english: 'Looking at your search…',
    files: [
      'shared/components/search/search-guide.tsx',
      'features/search/components/search-landing.tsx',
    ],
  },
];

test('v2 search strings come from the locale files, in English and Spanish', () => {
  const en = locale('en');
  const es = locale('es');
  for (const { key, english, files } of STRINGS) {
    assert.equal(en[key], english, `en search.${key}`);
    assert.ok(es[key] && es[key] !== english, `es search.${key} is translated`);
    for (const file of files) {
      const source = read(`${APP}${file}`);
      assert.match(
        source,
        new RegExp(`search\\.${key}`),
        `${file} uses ${key}`,
      );
      assert.ok(!source.includes(english), `${file} has no hard-coded ${key}`);
    }
  }
});
