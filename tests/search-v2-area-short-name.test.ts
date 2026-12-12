import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  tier1Names,
  withShortAreaName,
} from '@/app/(app)/features/search/v2/need-tier1-names';

const label = (code: string) =>
  ({ 'N-MHS': 'Mental Health & Addiction', 'N-HOU': 'Housing' })[code];

test('an area question uses the short tier-1 name', () => {
  assert.equal(
    withShortAreaName(
      {
        id: 'area:N-MHS',
        text: 'What kind of help with Mental Health & Addiction?',
      },
      label,
      'en',
    ),
    'What kind of help with Mental Health?',
  );
});

test('other questions and unknown names stay as they are', () => {
  const text = 'Is anyone in danger right now?';
  assert.equal(withShortAreaName({ id: 'emergency', text }, label, 'en'), text);
  assert.equal(
    withShortAreaName(
      { id: 'area:N-MHS', text: 'Anything else?' },
      label,
      'en',
    ),
    'Anything else?',
  );
  assert.equal(
    withShortAreaName(
      { id: 'area:N-MHS', text: 'Help with X?' },
      () => undefined,
      'en',
    ),
    'Help with X?',
  );
});

const locales = new Map([
  [
    'en',
    'Housing|Food|Money|Essentials|Phone|Health|Daily Care|Mental Health|Safety|Community|Work|Learning|Transportation|Legal|Finding Help|Disaster',
  ],
  [
    'es',
    'Vivienda|Comida|Dinero|Artículos básicos|Teléfono|Salud|Cuidado|Salud mental|Seguridad|Comunidad|Trabajo|Estudios|Transporte|Legal|Orientación|Desastres',
  ],
]);
const codes = [
  'HOU',
  'FOD',
  'MON',
  'ESS',
  'COM',
  'HLT',
  'DLC',
  'MHS',
  'SAF',
  'REL',
  'WRK',
  'LRN',
  'TRN',
  'LEG',
  'ACC',
  'DIS',
].map((c) => `N-${c}`);

for (const [locale, words] of locales) {
  test(`every tier-1 code has its short ${locale} name`, () => {
    const names = tier1Names(locale);
    assert.equal(names.size, codes.length);
    assert.deepEqual(
      codes.map((code) => names.get(code)),
      words.split('|'),
    );
  });
}

test('a regional locale uses its language, another locale keeps the API names', () => {
  assert.equal(tier1Names('es-US').get('N-HOU'), 'Vivienda');
  assert.equal(tier1Names('vi').size, 0);
  const question = {
    id: 'area:N-MHS',
    text: 'Help with Mental Health & Addiction?',
  };
  assert.equal(withShortAreaName(question, label, 'vi'), question.text);
});
