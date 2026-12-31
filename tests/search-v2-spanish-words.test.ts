import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const read = (lng: string, file: string) =>
  JSON.parse(readFileSync(`public/locales/${lng}/${file}.json`, 'utf8'));

const WORDS = [
  ['common', 'search.filter'],
  ['page-search', 'sort.button'],
  ['page-search', 'results_heading'],
] as const;

test('the result list words that stayed English have Spanish text', () => {
  for (const [file, key] of WORDS) {
    const [english, spanish] = ['en', 'es'].map((lng) =>
      key.split('.').reduce((node, part) => node?.[part], read(lng, file)),
    );
    assert.ok(english && spanish && english !== spanish, `${file}.${key}`);
  }
});
