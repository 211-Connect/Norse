import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { landingSearch } from '../src/app/(app)/features/landing-pages/server/landing-search';
import { stableHash } from '../src/utilities/withCache';

const appConfig = {
  search: {
    searchEngine: 'classic',
    radiusMatch: 'located',
    unlocatedInAreaSearch: 'virtual',
  },
} as never;

const page = {
  topic: {
    name: 'Food Pantries',
    search: { queryType: 'taxonomy' as const, query: 'BD-1800.2000' },
  },
  region: {
    id: 'county:53053',
    type: 'county' as const,
    name: 'Pierce County, WA',
    state: 'WA',
  },
};

describe('landing search builder', () => {
  test('the job and the plain page build the same search key', async () => {
    const job = await landingSearch(appConfig, page, 'en');
    const route = await landingSearch(appConfig, page, 'en', {});
    const pageOne = await landingSearch(appConfig, page, 'en', { page: '1' });
    assert.equal(stableHash(job.query), stableHash(route.query));
    assert.equal(stableHash(job.query), stableHash(pageOne.query));
  });

  test('an area search on the page region with the topic search', async () => {
    const { query, location } = await landingSearch(appConfig, page, 'en');
    assert.equal(location, 'Pierce County');
    assert.equal(query.region, 'county:53053');
    assert.equal(query.location, 'Pierce County');
    assert.equal(query.queryType, 'taxonomy');
    assert.equal(query.radiusMatch, 'located');
    assert.equal(
      query.distance,
      undefined,
      'the plain page searches the area only',
    );
  });

  test('refinements change the key, other query keys do not', async () => {
    const base = await landingSearch(appConfig, page, 'en');
    const sorted = await landingSearch(appConfig, page, 'en', { sort: 'name' });
    const noise = await landingSearch(appConfig, page, 'en', {
      location: 'Seattle, WA',
      utm_source: 'x',
    });
    assert.notEqual(stableHash(base.query), stableHash(sorted.query));
    assert.equal(stableHash(base.query), stableHash(noise.query));
  });
});

describe('mapWithLimit', () => {
  test('runs every item, never more than the limit at once', async () => {
    const { mapWithLimit } = await import('../src/utilities/mapWithLimit');
    let running = 0;
    let peak = 0;
    const done: number[] = [];
    await mapWithLimit([1, 2, 3, 4, 5, 6, 7], 3, async (n) => {
      running++;
      peak = Math.max(peak, running);
      await new Promise((resolve) => setTimeout(resolve, 5));
      done.push(n);
      running--;
    });
    assert.equal(peak, 3);
    assert.deepEqual([...done].sort(), [1, 2, 3, 4, 5, 6, 7]);
  });

  test('an empty list is a no-op', async () => {
    const { mapWithLimit } = await import('../src/utilities/mapWithLimit');
    await mapWithLimit([], 4, async () => assert.fail('not called'));
  });
});

describe('pages to count', async () => {
  const { pagesToCount, positiveIntFromEnv } =
    await import('../src/app/(app)/features/landing-pages/lib/recount');
  const day = (n: number) => new Date(Date.UTC(2026, 0, n)).toISOString();
  const pages = [
    { id: 1, countedAt: day(5) },
    { id: 2, countedAt: null },
    { id: 3, countedAt: day(1) },
    { id: 4, countedAt: day(3) },
    { id: 5, countedAt: day(2) },
    { id: 6, countedAt: day(4) },
    { id: 7, countedAt: day(6) },
  ];
  const ids = (list: { id: number }[]) => list.map((page) => page.id);

  test('Recount results counts every page', () => {
    assert.deepEqual(ids(pagesToCount(pages, 'all')), [1, 2, 3, 4, 5, 6, 7]);
  });

  test('after Apply changes only pages never counted', () => {
    assert.deepEqual(ids(pagesToCount(pages, 'new')), [2]);
  });

  test('a nightly slice: uncounted first, then the oldest counts', () => {
    // 7 pages over 3 nights: 3 a night.
    assert.deepEqual(ids(pagesToCount(pages, 'slice', 3)), [2, 3, 5]);
    // One night: every page.
    assert.equal(pagesToCount(pages, 'slice', 1).length, pages.length);
  });

  test('every page is counted within the given nights', () => {
    let list = pages.map((page) => ({ ...page }));
    const seen = new Set<number>();
    for (let night = 10; night < 13; night++) {
      for (const page of pagesToCount(list, 'slice', 3)) {
        seen.add(page.id);
        list = list.map((p) =>
          p.id === page.id ? { ...p, countedAt: day(night) } : p,
        );
      }
    }
    assert.equal(seen.size, pages.length);
  });

  test('uncounted pages are never left for later', () => {
    const fresh = pages.map((page) => ({ ...page, countedAt: null }));
    assert.equal(pagesToCount(fresh, 'slice', 7).length, fresh.length);
  });

  test('environment numbers fall back on bad values', () => {
    assert.equal(positiveIntFromEnv('5', 10), 5);
    for (const bad of [undefined, '', '0', '-3', 'abc']) {
      assert.equal(positiveIntFromEnv(bad, 10), 10);
    }
  });
});
