import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { landingAreas } from '../src/app/(app)/features/landing-pages/lib/areas';
import {
  type CoveragePage,
  coverageSettings,
  coverageTotals,
  isBelow,
  planCoverage,
} from '../src/app/(app)/features/landing-pages/lib/coverage';
import { lowResultsQuery } from '../src/app/(app)/features/landing-pages/lib/search';
import {
  type LandingStore,
  resolveLandingPath,
} from '../src/app/(app)/features/landing-pages/lib/resolve';
import type {
  LandingPageView,
  LandingRegion,
} from '../src/app/(app)/features/landing-pages/lib/types';
import {
  coverageCsv,
  coverageEmail,
  isCoverageEmailDue,
} from '../src/payload/services/landingPagesCoverageEmail';

const page = (
  key: string,
  regionId: string,
  resultCount: number | null,
  countyId: string | null = null,
  topicId = 1,
): CoveragePage<string> => ({
  key,
  topicId,
  regionId,
  regionType: regionId.startsWith('state')
    ? 'state'
    : regionId.startsWith('county')
      ? 'county'
      : 'place',
  regionState: 'WA',
  countyId,
  resultCount,
});

const pages = [
  page('state', 'state:WA', 40),
  page('lewis', 'county:53041', 0),
  page('pierce', 'county:53053', 12),
  page('chehalis', 'place:5311160', 0, 'county:53041'),
  page('tacoma', 'place:5370000', 0, 'county:53053'),
  page('fife', 'place:5324215', 3, 'county:53053'),
  page('ruston', 'place:5360405', null, 'county:53053'),
  // A city whose county has no page.
  page('forks', 'place:5324670', 0, 'county:53009'),
];

describe('isBelow', () => {
  test('off minimums and uncounted pages are never below', () => {
    assert.equal(isBelow(0, -1), false);
    assert.equal(isBelow(0, 0), false);
    assert.equal(isBelow(null, 5), false);
    assert.equal(isBelow(0, 1), true);
    assert.equal(isBelow(1, 1), false);
  });
});

describe('planCoverage', () => {
  test('off settings list every page', () => {
    const decisions = planCoverage(pages, coverageSettings(null));
    assert.deepEqual(coverageTotals(decisions.values()), {
      listed: pages.length,
      noindex: 0,
      redirect: 0,
    });
  });

  test('a city climbs to its county, else its state; a missing county is skipped', () => {
    const decisions = planCoverage(pages, {
      indexMinResults: -1,
      redirectMinResults: 1,
    });
    assert.deepEqual(decisions.get('tacoma'), {
      visibility: 'redirect',
      target: 'pierce',
      hops: 1,
    });
    // Lewis County has no results either: on to the state.
    assert.deepEqual(decisions.get('chehalis'), {
      visibility: 'redirect',
      target: 'state',
      hops: 2,
    });
    assert.deepEqual(decisions.get('forks'), {
      visibility: 'redirect',
      target: 'state',
      hops: 1,
    });
    assert.equal(decisions.get('lewis')?.target, 'state');
    assert.equal(decisions.get('state')?.visibility, 'listed');
    assert.equal(decisions.get('ruston')?.visibility, 'listed');
  });

  test('no parent with enough results: the page stays', () => {
    const decisions = planCoverage(pages, {
      indexMinResults: -1,
      redirectMinResults: 100,
    });
    assert.equal(decisions.get('fife')?.visibility, 'listed');
    assert.equal(decisions.get('state')?.visibility, 'listed');
  });

  test('pages that stay under the indexing minimum are noindex', () => {
    const decisions = planCoverage(pages, {
      indexMinResults: 5,
      redirectMinResults: 1,
    });
    assert.equal(decisions.get('fife')?.visibility, 'noindex');
    assert.equal(decisions.get('tacoma')?.visibility, 'redirect');
    assert.equal(decisions.get('pierce')?.visibility, 'listed');
    assert.equal(decisions.get('ruston')?.visibility, 'listed');
  });

  test('topics are separate', () => {
    const decisions = planCoverage(
      [page('a', 'state:WA', 0, null, 2), page('b', 'county:53053', 0)],
      { indexMinResults: -1, redirectMinResults: 1 },
    );
    assert.equal(decisions.get('b')?.visibility, 'listed');
  });
});

describe('landingAreas', () => {
  const region = (id: string, countyId?: string): LandingRegion => ({
    id,
    type: id.startsWith('state')
      ? 'state'
      : id.startsWith('county')
        ? 'county'
        : 'place',
    name: id,
    state: 'WA',
    countyId: countyId ?? null,
  });
  test('hidden pages are parents, never children or siblings', () => {
    const areas = landingAreas(region('place:1', 'county:53053'), [
      { path: 'f/wa', region: region('state:WA'), listed: false },
      { path: 'f/pierce', region: region('county:53053') },
      {
        path: 'f/fife',
        region: region('place:2', 'county:53053'),
        listed: false,
      },
      { path: 'f/ruston', region: region('place:3', 'county:53053') },
    ]);
    assert.deepEqual(
      areas.parents.map((p) => p.path),
      ['f/wa', 'f/pierce'],
    );
    assert.deepEqual(
      areas.siblings.map((p) => p.path),
      ['f/ruston'],
    );
  });
});

describe('low-results redirect', () => {
  const tacoma: LandingRegion = {
    id: 'place:5370000',
    type: 'place',
    name: 'Tacoma',
    state: 'WA',
    countyId: 'county:53053',
  };
  const store: LandingStore = {
    async findSlug(locale, path) {
      return path === 'food/tacoma-wa' || path === 'food/pierce-county-wa'
        ? {
            pageId: path.endsWith('tacoma-wa') ? '1' : '2',
            locale,
            path,
            current: true,
          }
        : path === 'food-old/tacoma-wa'
          ? { pageId: '1', locale, path, current: false }
          : null;
    },
    async findSlugElsewhere() {
      return null;
    },
    async findPage(id) {
      return id === '1'
        ? {
            id,
            status: 'live',
            coverage: {
              targetId: '2',
              hops: 1,
              resultCount: 0,
              region: tacoma,
            },
          }
        : { id, status: 'live' };
    },
    async currentPath(pageId) {
      return pageId === '1' ? 'food/tacoma-wa' : 'food/pierce-county-wa';
    },
    async view(pageId) {
      return { id: pageId } as LandingPageView;
    },
  };

  test('a page with too few results redirects temporarily, saying where from', async () => {
    assert.deepEqual(await resolveLandingPath(store, 'en', 'food/tacoma-wa'), {
      kind: 'redirect',
      path: 'food/pierce-county-wa',
      temporary: true,
      lowResults: {
        fromPageId: '1',
        toPageId: '2',
        fromPlace: 'tacoma-wa',
        fromRegion: tacoma,
        fromCount: 0,
        hops: 1,
      },
    });
  });

  test('an old address goes to the current one first', async () => {
    assert.deepEqual(
      await resolveLandingPath(store, 'en', 'food-old/tacoma-wa'),
      { kind: 'redirect', path: 'food/tacoma-wa' },
    );
  });

  test('the redirect drops the page number, keeps filters and adds from', () => {
    assert.equal(
      lowResultsQuery('page=2&sort=distance', 'tacoma-wa'),
      'sort=distance&from=tacoma-wa',
    );
  });
});

describe('coverage email', () => {
  test('due dates', () => {
    assert.equal(isCoverageEmailDue('daily', '2026-12-02'), true);
    assert.equal(isCoverageEmailDue('weekly', '2026-11-30'), true); // Monday
    assert.equal(isCoverageEmailDue('weekly', '2026-12-01'), false);
    assert.equal(isCoverageEmailDue('monthly', '2026-12-01'), true);
    assert.equal(isCoverageEmailDue('monthly', '2026-12-02'), false);
  });

  test('says all is well when nothing is under the minimum', () => {
    const { subject, html } = coverageEmail({
      brandName: 'WA211',
      minimum: 3,
      total: 10,
      pages: [],
      adminUrl: null,
    });
    assert.equal(
      subject,
      'Landing page coverage: all pages have at least 3 results',
    );
    assert.match(html, /Nothing is missing/);
  });

  test('lists pages by topic, escaped, with redirects', () => {
    const { subject, html } = coverageEmail({
      brandName: 'WA211',
      minimum: 1,
      total: 10,
      pages: [
        {
          topic: 'Food <Banks>',
          place: 'Tacoma, WA',
          count: 0,
          url: 'https://x.test/food/tacoma-wa',
          redirectsTo: 'Pierce County, WA',
        },
      ],
      adminUrl: 'https://x.test/admin',
    });
    assert.equal(
      subject,
      'Landing page coverage: 1 page with fewer than 1 result',
    );
    assert.match(html, /Food &lt;Banks&gt;/);
    assert.match(html, /Visitors go to Pierce County, WA/);
    assert.equal(
      coverageCsv([
        { topic: 'A, B', place: 'P', count: 0, url: null, redirectsTo: null },
      ]),
      'Topic,Place,Results,Redirects to,URL\n"A, B",P,0,,',
    );
  });
});
