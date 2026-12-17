import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  areaForSlug,
  autoGuideSlug,
  guideForSlug,
  guidePageEntries,
  guideSlugProblem,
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

test('a slug comes from the name; none from a name without Latin letters', () => {
  assert.equal(autoGuideSlug('Food help'), 'food-help');
  assert.equal(
    autoGuideSlug('Ayuda alimentaria (comida)'),
    'ayuda-alimentaria-comida',
  );
  assert.equal(autoGuideSlug('食品援助'), '');
  assert.ok(autoGuideSlug('word '.repeat(40)).length <= 80);
  assert.ok(!autoGuideSlug('word '.repeat(40)).endsWith('-'));
});

test('a slug is lowercase words joined by single hyphens', () => {
  assert.equal(guideSlugProblem('food-help'), null);
  assert.equal(guideSlugProblem('food-help-2'), null);
  assert.notEqual(guideSlugProblem('Food-help'), null);
  assert.notEqual(guideSlugProblem('food--help'), null);
  assert.notEqual(guideSlugProblem('-food'), null);
  assert.notEqual(guideSlugProblem('x'.repeat(81)), null);
});

test('a guide is found by its slug; an alias redirects; current wins', () => {
  const guides = [
    { id: 1, slug: 'food-help', aliases: ['ayuda-alimentaria', 'food'] },
    { id: 2, slug: 'food', aliases: [] },
  ];
  assert.deepEqual(guideForSlug(guides, 'food-help'), {
    guide: guides[0],
    current: true,
  });
  assert.deepEqual(guideForSlug(guides, 'ayuda-alimentaria'), {
    guide: guides[0],
    current: false,
  });
  // Guide 2's current slug beats guide 1's old one.
  assert.equal(guideForSlug(guides, 'food')?.guide.id, 2);
  assert.equal(guideForSlug(guides, 'housing'), null);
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
    slugs: {
      en: new Map([
        [1, 'food-help'],
        [2, 'keeping-your-home'],
      ]),
      es: new Map([[1, 'ayuda-alimentaria']]),
    },
    locales: ['en', 'es'],
    defaultLocale: 'en',
  });
  assert.deepEqual(entries, [
    {
      guideId: 1,
      areaId: 'county:53053',
      paths: {
        en: 'guides/food-help/pierce-county-wa',
        es: 'guides/ayuda-alimentaria/pierce-county-wa',
      },
    },
    {
      guideId: 1,
      areaId: 'place:5370000',
      paths: {
        en: 'guides/food-help/tacoma-wa',
        es: 'guides/ayuda-alimentaria/tacoma-wa',
      },
    },
    {
      guideId: 2,
      areaId: 'place:5370000',
      // No Spanish slug yet: the English one.
      paths: {
        en: 'guides/keeping-your-home/tacoma-wa',
        es: 'guides/keeping-your-home/tacoma-wa',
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
            en: 'guides/food-help/tacoma-wa',
            es: 'guides/ayuda-alimentaria/tacoma-wa',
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
      'https://search.wa211.org/guides/food-help/tacoma-wa',
      'https://search.wa211.org/es/guides/ayuda-alimentaria/tacoma-wa',
    ],
  );
  assert.equal(
    urls[0].alternates['x-default'],
    'https://search.wa211.org/guides/food-help/tacoma-wa',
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
