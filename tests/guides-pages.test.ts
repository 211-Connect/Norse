import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  areaForSlug,
  guideIdFromSlug,
  guidePageEntries,
  guideSlug,
  isReadyMade,
} from '../src/app/(app)/features/guides/lib/guide-pages';
import type {
  GuideArea,
  ReadyMadeArea,
} from '../src/app/(app)/features/guides/lib/types';
import {
  guidesSitemapNumber,
  landingSitemapIndexFiles,
  landingSitemapUrls,
} from '../src/app/(app)/features/landing-pages/lib/xmlSitemap';

const areas: GuideArea[] = [
  { id: 'state:WA', type: 'state', name: 'Washington', state: 'WA' },
  {
    id: 'county:53053',
    type: 'county',
    name: 'Pierce County, WA',
    state: 'WA',
  },
  {
    id: 'place:5370000',
    type: 'place',
    name: 'Tacoma',
    state: 'WA',
    countyId: 'county:53053',
  },
];

const readyMade: ReadyMadeArea[] = [
  { area: areas[2], guideIds: [2, 1] },
  { area: areas[1], guideIds: [1] },
];

test('a guide slug is its id and name; a non-Latin name gives the id', () => {
  assert.equal(guideSlug(1, 'Food help'), '1-food-help');
  assert.equal(
    guideSlug(4, 'Ayuda alimentaria (comida)'),
    '4-ayuda-alimentaria-comida',
  );
  assert.equal(guideSlug(7, '食品援助'), '7');
});

test('the guide id is read from the slug, words or not', () => {
  assert.equal(guideIdFromSlug('1-food-help'), 1);
  assert.equal(guideIdFromSlug('12'), 12);
  assert.equal(guideIdFromSlug('1-old-name'), 1);
  assert.equal(guideIdFromSlug('food-help'), null);
  assert.equal(guideIdFromSlug('0-x'), null);
  assert.equal(guideIdFromSlug('1-Food'), null);
});

test('areas are found by their landing-page slug', () => {
  assert.equal(areaForSlug(areas, 'tacoma-wa')?.id, 'place:5370000');
  assert.equal(areaForSlug(areas, 'pierce-county-wa')?.id, 'county:53053');
  assert.equal(areaForSlug(areas, 'washington')?.id, 'state:WA');
  assert.equal(areaForSlug(areas, 'tacoma'), null);
});

test('a page exists only for a ready-made pair', () => {
  assert.equal(isReadyMade(readyMade, 1, 'place:5370000'), true);
  assert.equal(isReadyMade(readyMade, 2, 'county:53053'), false);
});

test('sitemap entries: every ready-made pair, paths per locale, stable order', () => {
  const entries = guidePageEntries({
    readyMade,
    areas,
    names: {
      en: new Map([
        [1, 'Food help'],
        [2, 'Keeping your home'],
      ]),
      es: new Map([[1, 'Ayuda alimentaria']]),
    },
    locales: ['en', 'es'],
    defaultLocale: 'en',
  });
  assert.deepEqual(entries, [
    {
      guideId: 1,
      areaId: 'county:53053',
      paths: {
        en: 'guides/1-food-help/pierce-county-wa',
        es: 'guides/1-ayuda-alimentaria/pierce-county-wa',
      },
    },
    {
      guideId: 1,
      areaId: 'place:5370000',
      paths: {
        en: 'guides/1-food-help/tacoma-wa',
        es: 'guides/1-ayuda-alimentaria/tacoma-wa',
      },
    },
    {
      guideId: 2,
      areaId: 'place:5370000',
      // No Spanish name yet: the page shows the English one.
      paths: {
        en: 'guides/2-keeping-your-home/tacoma-wa',
        es: 'guides/2-keeping-your-home/tacoma-wa',
      },
    },
  ]);
});

test('guide pages fill guides-{n}.xml with hreflang alternates', () => {
  const urls = landingSitemapUrls(
    {
      entries: [
        {
          id: '1:place:5370000',
          paths: {
            en: 'guides/1-food-help/tacoma-wa',
            es: 'guides/1-ayuda-alimentaria/tacoma-wa',
          },
          lastModified: '2026-12-17T04:00:00.000Z',
        },
      ],
    },
    {
      origin: 'https://search.wa211.org',
      defaultLocale: 'en',
      indexedLocales: ['en', 'es'],
    },
  );
  assert.deepEqual(
    urls.map(({ loc }) => loc),
    [
      'https://search.wa211.org/guides/1-food-help/tacoma-wa',
      'https://search.wa211.org/es/guides/1-ayuda-alimentaria/tacoma-wa',
    ],
  );
  assert.equal(
    urls[0].alternates['x-default'],
    'https://search.wa211.org/guides/1-food-help/tacoma-wa',
  );
  assert.deepEqual(
    landingSitemapIndexFiles(urls, 'https://search.wa211.org', 'guides').map(
      ({ loc }) => loc,
    ),
    ['https://search.wa211.org/sitemaps/guides-1.xml'],
  );
  assert.equal(guidesSitemapNumber('guides-1.xml'), 1);
  assert.equal(guidesSitemapNumber('landing-1.xml'), null);
});
