import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';

const KEYS = ['load_more', 'loading_more', 'load_more_failed'];
const read = (locale: string) =>
  JSON.parse(
    readFileSync(`public/locales/${locale}/page-search.json`, 'utf8'),
  ) as Record<string, string>;

test('every language has its own Load more texts', () => {
  const english = read('en');
  const locales = readdirSync('public/locales').filter((l) => l !== 'en');
  for (const locale of locales) {
    const texts = read(locale);
    for (const key of KEYS) {
      assert.ok(texts[key], `${locale} has no ${key}`);
      assert.notEqual(texts[key], english[key], `${locale} ${key} is English`);
    }
  }
});
