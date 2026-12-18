/**
 * Counted strings have every plural form of their language: i18next shows
 * English for a form that is missing (Russian "5 results").
 */
import i18next from 'i18next';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, test } from 'node:test';

import {
  countedKeys,
  missingPluralForms,
  pluralFormsFor,
} from '../bin/plural-forms';

const dir = join(process.cwd(), 'public/locales');
// Written by scripts or per tenant, not by the translation sync.
const GENERATED = ['categories.json', 'dynamic.json', 'suggestions.json'];
const files = readdirSync(join(dir, 'en')).filter(
  (file) => file.endsWith('.json') && !GENERATED.includes(file),
);
const locales = readdirSync(dir).filter((locale) => locale !== 'en');

const read = (locale: string, file: string) => {
  const path = join(dir, locale, file);
  return existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : {};
};

const flatten = (node: object, prefix = ''): Record<string, string> =>
  Object.fromEntries(
    Object.entries(node).flatMap(([key, value]) =>
      typeof value === 'object' && value !== null
        ? Object.entries(flatten(value, `${prefix}${key}.`))
        : [[`${prefix}${key}`, String(value)]],
    ),
  );

describe('pluralFormsFor', () => {
  test('lists the forms a language uses', () => {
    assert.deepEqual(pluralFormsFor('es').sort(), ['one', 'other']);
    assert.deepEqual(pluralFormsFor('ko'), ['other']);
    assert.deepEqual(pluralFormsFor('ru').sort(), [
      'few',
      'many',
      'one',
      'other',
    ]);
    assert.equal(pluralFormsFor('ar').length, 6);
  });
});

describe('missingPluralForms', () => {
  const english = { n_one: '{{count}} result', n_other: '{{count}} results' };

  test('copies the missing forms from _other', () => {
    assert.deepEqual(
      missingPluralForms(
        english,
        { n_one: 'a', n_few: 'b', n_other: 'c' },
        'ru',
      ),
      { n_many: 'c' },
    );
  });

  test('skips a string with no translation yet', () => {
    assert.deepEqual(missingPluralForms(english, {}, 'ru'), {});
  });
});

describe('locale files', () => {
  for (const locale of locales) {
    test(`${locale} has every plural form`, () => {
      for (const file of files) {
        assert.deepEqual(
          Object.keys(
            missingPluralForms(
              flatten(read('en', file)),
              flatten(read(locale, file)),
              locale,
            ),
          ),
          [],
          `${locale}/${file}`,
        );
      }
    });
  }

  for (const locale of ['ru', 'uk', 'pl', 'hr', 'ar']) {
    test(`${locale} shows no count in English`, async () => {
      for (const file of files) {
        const target = flatten(read(locale, file));
        const keys = countedKeys(flatten(read('en', file))).filter(
          (key) => target[`${key}_other`],
        );
        const i18n = i18next.createInstance();
        await i18n.init({
          lng: locale,
          fallbackLng: 'en',
          resources: {
            [locale]: { translation: read(locale, file) },
            en: { translation: read('en', file) },
          },
        });
        const english = i18n.getFixedT('en');
        for (const key of keys) {
          for (let count = 0; count <= 100; count++) {
            assert.notEqual(
              i18n.t(key, { count }),
              english(key, { count }),
              `${locale}/${file}: ${key} with ${count}`,
            );
          }
        }
      }
    });
  }
});
