import assert from 'node:assert/strict';
import { test } from 'node:test';

import { transformFacetsToArray } from '../src/app/(app)/shared/utils/toFacetsWithTranslation';

const definitions = { county: { en: 'County', es: 'Condado' } };

const names = (terms: unknown, locale = 'es') =>
  transformFacetsToArray({ county: terms } as never, definitions, locale).map(
    (facet) => [facet.termName, facet.termNameEn, facet.code],
  );

test('words by language are paired by position, and English fills a gap', () => {
  assert.deepEqual(names({ en: ['A', 'B'], es: ['Á'] }), [
    ['Á', 'A', 'A'],
    ['B', 'B', 'B'],
  ]);
});

test('a plain list is used for both languages', () => {
  assert.deepEqual(names(['Spokane']), [['Spokane', 'Spokane', 'Spokane']]);
});

test('empty and unknown values give nothing', () => {
  for (const terms of [[], {}, { en: [] }, null, 'x']) {
    assert.deepEqual(names(terms), []);
  }
  assert.deepEqual(transformFacetsToArray(undefined, definitions, 'es'), []);
  assert.deepEqual(transformFacetsToArray({}, definitions, 'es'), []);
});

test('the filter name is translated, or is the code with no definition', () => {
  const [facet] = transformFacetsToArray(
    { county: { es: ['X'] } },
    definitions,
    'es',
  );
  assert.equal(facet.taxonomyName, 'Condado');
  assert.equal(facet.taxonomyNameEn, 'County');
  const [bare] = transformFacetsToArray({ other: ['X'] }, definitions, 'es');
  assert.equal(bare.taxonomyName, 'other');
  assert.equal(bare.taxonomyNameEn, 'other');
});
