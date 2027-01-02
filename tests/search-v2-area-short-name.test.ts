import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  shortOptionName,
  shortTitleOf,
  tabNamesOf,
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

test('a Spanish question uses the short Spanish area name', () => {
  const text = '¿Qué tipo de ayuda con Comida y agua?';
  assert.equal(
    withShortAreaName({ id: 'area:N-FOD', text }, () => 'Comida y agua', 'es'),
    '¿Qué tipo de ayuda con Comida?',
  );
});

test('an area answer and the short title take the Spanish name', () => {
  const answer = { value: 'N-FOD', label: 'Comida y agua' };
  assert.equal(shortOptionName(answer, 'es'), 'Comida');
  assert.equal(shortOptionName(answer, 'vi'), answer.label);
  assert.equal(shortTitleOf({ id: 'area:N-FOD' }, false, 'es')?.area, 'comida');
});

test('a tab takes the short English or Spanish name, or the name of the API in another language', () => {
  const fullNames = new Map([['N-FOD', 'Food & Water']]);
  assert.equal(tabNamesOf(fullNames, {}, 'en').get('N-FOD'), 'Food');
  const apiNames = { 'N-FOD': 'Comida y agua' };
  assert.equal(tabNamesOf(new Map(), apiNames, 'es').get('N-FOD'), 'Comida');
  assert.equal(
    tabNamesOf(new Map(), apiNames, 'vi').get('N-FOD'),
    'Comida y agua',
  );
  assert.equal(tabNamesOf(new Map(), undefined, 'vi').get('N-FOD'), 'Food');
});
