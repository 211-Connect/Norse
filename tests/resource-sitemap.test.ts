import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import {
  type ResourceSitemapEntry,
  type ResourceSitemapManifest,
  assignResourceSitemapFiles,
  resourceSitemapIndexFiles,
  resourceSitemapManifest,
  resourceSitemapNumber,
  resourceUrlsetXml,
  toResourceSitemapEntry,
} from '../src/app/(app)/features/resource-sitemap/lib/resourceSitemap';
import {
  landingSitemapIndexFiles,
  sitemapIndexXml,
} from '../src/app/(app)/features/landing-pages/lib/xmlSitemap';
import type { ResourceIdPageDto } from '../src/lib/api/generated/data-contracts';
import {
  REPLACED_VERSION_TTL,
  RESOURCE_IDS_PAGE_ATTEMPTS,
  RESOURCE_SITEMAP_TTL,
  type ResourceSitemapDeps,
  fileKey,
  listTenantResourceIds,
  manifestKey,
  refreshTenantResourceSitemap,
  refreshTenantsResourceSitemaps,
} from '../src/payload/services/resourceSitemapRefresh';

const origin = 'https://search.example.org';
const id = (n: number) => `id-${String(n).padStart(6, '0')}`;
const entries = (from: number, to: number): ResourceSitemapEntry[] =>
  Array.from({ length: to - from }, (_, i) => [id(from + i), '2026-12-01']);
const idsOf = (files: ResourceSitemapEntry[][]) =>
  files.map((file) => file.map(([entryId]) => entryId));

describe('resource sitemap XML', () => {
  test('file names', () => {
    assert.equal(resourceSitemapNumber('resources-1.xml'), 1);
    assert.equal(resourceSitemapNumber('resources-12.xml'), 12);
    assert.equal(resourceSitemapNumber('resources-0.xml'), null);
    assert.equal(resourceSitemapNumber('landing-1.xml'), null);
    assert.equal(resourceSitemapNumber('resources-1.xml.gz'), null);
  });

  test('entries: lower-cased id, W3C date, null without a date', () => {
    assert.deepEqual(
      toResourceSitemapEntry({
        id: 'ABC-1',
        contentChangedAt: '2026-12-09T11:39:46.069Z',
      }),
      ['abc-1', '2026-12-09'],
    );
    assert.deepEqual(
      toResourceSitemapEntry({ id: 'x', contentChangedAt: null }),
      ['x', null],
    );
    assert.deepEqual(
      toResourceSitemapEntry({ id: 'x', contentChangedAt: 'garbage' }),
      ['x', null],
    );
  });

  test('a URL without a date is listed without lastmod', () => {
    const xml = resourceUrlsetXml(
      [
        ['a1', '2026-12-01'],
        ['b2', null],
      ],
      origin,
    );
    assert.match(xml, /^<\?xml version="1.0" encoding="UTF-8"\?>\n<urlset /);
    assert.ok(
      xml.includes(
        `<url>\n    <loc>${origin}/search/a1</loc>\n    <lastmod>2026-12-01</lastmod>\n  </url>`,
      ),
    );
    assert.ok(
      xml.includes(`<url>\n    <loc>${origin}/search/b2</loc>\n  </url>`),
    );
    assert.equal(xml.match(/<url>/g)?.length, 2);
    assert.equal(xml.match(/<lastmod>/g)?.length, 1);
    assert.ok(xml.endsWith('</urlset>\n'));
  });

  test('ids are escaped in the URL', () => {
    const xml = resourceUrlsetXml([['a&b<c', null]], origin);
    assert.ok(xml.includes(`<loc>${origin}/search/a%26b%3Cc</loc>`));
  });

  test('files of 10,000 at most', () => {
    const files = assignResourceSitemapFiles(entries(0, 25_001), null);
    assert.deepEqual(
      files.map((file) => file.length),
      [10_000, 10_000, 5_001],
    );
    assert.equal(files[0][0][0], id(0));
    assert.equal(files[2].at(-1)![0], id(25_000));
  });

  test('duplicates and empty ids are listed once', () => {
    const files = assignResourceSitemapFiles(
      [
        ['a', null],
        ['a', '2026-12-02'],
        ['', null],
      ],
      null,
    );
    assert.deepEqual(files, [[['a', '2026-12-02']]]);
  });

  test('new ids never move published ones to another file', () => {
    const size = 4;
    const first = assignResourceSitemapFiles(entries(0, 10), null, size);
    assert.deepEqual(idsOf(first), [
      [id(0), id(1), id(2), id(3)],
      [id(4), id(5), id(6), id(7)],
      [id(8), id(9)],
    ]);
    // Ids sorting before, between and after the published ones.
    const grown: ResourceSitemapEntry[] = [
      ['a-first', null],
      ...entries(0, 10),
      [`${id(4)}-x`, null],
      ...entries(10, 15),
    ];
    const second = assignResourceSitemapFiles(grown, idsOf(first), size);
    const before = new Map(
      idsOf(first).flatMap((ids, file) => ids.map((i) => [i, file])),
    );
    idsOf(second).forEach((ids, file) =>
      ids.forEach((i) => {
        if (before.has(i)) assert.equal(before.get(i), file, i);
      }),
    );
    assert.ok(second.every((file) => file.length <= size));
    assert.equal(second.flat().length, grown.length);
    // The last file's room is filled first, then new files.
    assert.deepEqual(idsOf(second)[2], [id(8), id(9), 'a-first', `${id(4)}-x`]);
  });

  test('removed ids leave room that new ids fill; empty files are dropped', () => {
    const size = 3;
    const first = idsOf(assignResourceSitemapFiles(entries(0, 9), null, size));
    const current: ResourceSitemapEntry[] = [
      ...entries(0, 3).filter(([i]) => i !== id(1)),
      // File 2 (ids 3–5) is gone entirely.
      ...entries(6, 9),
      ['z-new', null],
    ];
    const second = idsOf(assignResourceSitemapFiles(current, first, size));
    assert.deepEqual(second, [
      [id(0), id(2), 'z-new'],
      [id(6), id(7), id(8)],
    ]);
  });

  test('manifest: version follows the content, latest lastmod per file', () => {
    const files: ResourceSitemapEntry[][] = [
      [
        ['a', '2026-11-01'],
        ['b', null],
        ['c', '2026-12-03'],
      ],
      [['d', null]],
    ];
    const manifest = resourceSitemapManifest(files, '2026-12-09T00:00:00Z');
    assert.equal(manifest.total, 4);
    assert.deepEqual(manifest.files, [
      { count: 3, lastmod: '2026-12-03' },
      { count: 1, lastmod: null },
    ]);
    assert.equal(
      resourceSitemapManifest(files, 'later').version,
      manifest.version,
    );
    assert.notEqual(
      resourceSitemapManifest([[['a', '2026-11-02']], [['d', null]]], 'x')
        .version,
      manifest.version,
    );
  });

  test('the index lists landing files, then resource files', () => {
    const manifest = resourceSitemapManifest(
      [[['a', '2026-12-03']], [['b', null]]],
      'now',
    );
    const xml = sitemapIndexXml([
      ...landingSitemapIndexFiles(
        [
          {
            loc: `${origin}/food/x`,
            lastmod: '2026-11-21T00:00:00Z',
            alternates: {},
          },
        ],
        origin,
      ),
      ...resourceSitemapIndexFiles(manifest, origin),
    ]);
    const locs = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
    assert.deepEqual(locs, [
      `${origin}/sitemaps/landing-1.xml`,
      `${origin}/sitemaps/resources-1.xml`,
      `${origin}/sitemaps/resources-2.xml`,
    ]);
    assert.ok(
      xml.includes(
        `<loc>${origin}/sitemaps/resources-1.xml</loc>\n    <lastmod>2026-12-03</lastmod>`,
      ),
    );
    assert.ok(
      xml.includes(
        `<loc>${origin}/sitemaps/resources-2.xml</loc>\n  </sitemap>`,
      ),
    );
  });
});

/** A fake Norse-API: `pages` in order, then the cursor of the next one. */
function fakeApi(
  pages: ResourceIdPageDto['items'][],
  failures: Record<number, number> = {},
) {
  const calls: (string | null)[] = [];
  const failed: Record<number, number> = {};
  const fetchPage: ResourceSitemapDeps['fetchPage'] = async (_t, cursor) => {
    calls.push(cursor);
    const index = cursor ? Number(cursor.slice(1)) : 0;
    if ((failed[index] ?? 0) < (failures[index] ?? 0)) {
      failed[index] = (failed[index] ?? 0) + 1;
      throw new Response('down', { status: 503 });
    }
    return {
      items: pages[index],
      nextCursor: index + 1 < pages.length ? `c${index + 1}` : null,
    };
  };
  return { fetchPage, calls };
}

/** An in-memory Redis with the same contract as `cacheService`. */
function fakeStore() {
  const data = new Map<string, { value: string; ttl: number }>();
  const writes: { keys: string[]; expire: { key: string; ttl: number }[] }[] =
    [];
  let failNext = false;
  return {
    data,
    writes,
    failNextWrite: () => {
      failNext = true;
    },
    store: {
      get: async (key: string) => data.get(key)?.value ?? null,
      setAtomically: async (
        entries: { key: string; value: string; ttl: number }[],
        expire: { key: string; ttl: number }[],
      ) => {
        if (failNext) {
          failNext = false;
          throw new Error('Redis is not available');
        }
        writes.push({ keys: entries.map((e) => e.key), expire });
        for (const { key, value, ttl } of entries)
          data.set(key, { value, ttl });
        for (const { key, ttl } of expire) {
          const current = data.get(key);
          if (current) data.set(key, { ...current, ttl });
        }
      },
    },
  };
}

const items = (from: number, to: number, date: string | null = null) =>
  Array.from({ length: to - from }, (_, i) => ({
    id: id(from + i).toUpperCase(),
    contentChangedAt: date,
  }));

const deps = (
  fetchPage: ResourceSitemapDeps['fetchPage'],
  store: ResourceSitemapDeps['store'],
): ResourceSitemapDeps & { sleeps: number[] } => {
  const sleeps: number[] = [];
  return {
    fetchPage,
    store,
    sleeps,
    sleep: async (ms) => {
      sleeps.push(ms);
    },
    now: () => new Date('2026-12-09T01:30:00Z'),
  };
};

const manifestIn = (fake: ReturnType<typeof fakeStore>, tenant: string) =>
  JSON.parse(
    fake.data.get(manifestKey(tenant))!.value,
  ) as ResourceSitemapManifest;

describe('resource sitemap job', () => {
  test('pages through the cursor, one request at a time', async () => {
    const api = fakeApi([items(0, 3), items(3, 5), items(5, 6)]);
    const { entries: listed, pages } = await listTenantResourceIds(
      't1',
      deps(api.fetchPage, fakeStore().store),
    );
    assert.deepEqual(api.calls, [null, 'c1', 'c2']);
    assert.equal(pages, 3);
    assert.equal(listed.length, 6);
    assert.equal(listed[0][0], id(0), 'ids are lower-cased');
  });

  test('a failing page is retried from the same cursor', async () => {
    const api = fakeApi([items(0, 2), items(2, 4)], { 1: 2 });
    const d = deps(api.fetchPage, fakeStore().store);
    const { entries: listed } = await listTenantResourceIds('t1', d);
    assert.deepEqual(api.calls, [null, 'c1', 'c1', 'c1']);
    assert.equal(listed.length, 4);
    assert.equal(d.sleeps.length, 2);
  });

  test('a page that keeps failing fails the listing', async () => {
    const api = fakeApi([items(0, 2), items(2, 4)], { 1: 99 });
    await assert.rejects(
      listTenantResourceIds('t1', deps(api.fetchPage, fakeStore().store)),
      (error) => error instanceof Response && error.status === 503,
    );
    assert.equal(api.calls.length, 1 + RESOURCE_IDS_PAGE_ATTEMPTS);
  });

  test('a repeated cursor fails instead of looping', async () => {
    const fetchPage: ResourceSitemapDeps['fetchPage'] = async () => ({
      items: items(0, 1),
      nextCursor: 'same',
    });
    await assert.rejects(
      listTenantResourceIds('t1', deps(fetchPage, fakeStore().store)),
      /repeated a cursor/,
    );
  });

  test('publishes files then the manifest in one write', async () => {
    const fake = fakeStore();
    const api = fakeApi([
      items(0, 6_000, '2026-12-01T10:00:00Z'),
      items(6_000, 12_000),
    ]);
    const result = await refreshTenantResourceSitemap(
      't1',
      deps(api.fetchPage, fake.store),
    );
    assert.deepEqual(result, {
      resources: 12_000,
      files: 2,
      pages: 2,
      changed: true,
    });
    const manifest = manifestIn(fake, 't1');
    assert.deepEqual(manifest.files, [
      { count: 10_000, lastmod: '2026-12-01' },
      { count: 2_000, lastmod: null },
    ]);
    assert.equal(fake.writes.length, 1);
    assert.deepEqual(fake.writes[0].keys, [
      fileKey('t1', manifest.version, 1),
      fileKey('t1', manifest.version, 2),
      manifestKey('t1'),
    ]);
    assert.equal(fake.data.get(manifestKey('t1'))!.ttl, RESOURCE_SITEMAP_TTL);
  });

  test('a failure partway keeps the previous list', async () => {
    const fake = fakeStore();
    await refreshTenantResourceSitemap(
      't1',
      deps(fakeApi([items(0, 5)]).fetchPage, fake.store),
    );
    const before = new Map(fake.data);

    const broken = fakeApi([items(0, 5), items(5, 10)], { 1: 99 });
    await assert.rejects(
      refreshTenantResourceSitemap('t1', deps(broken.fetchPage, fake.store)),
    );
    assert.deepEqual(fake.data, before, 'nothing written');

    fake.failNextWrite();
    await assert.rejects(
      refreshTenantResourceSitemap(
        't1',
        deps(fakeApi([items(0, 9)]).fetchPage, fake.store),
      ),
      /Redis/,
    );
    assert.deepEqual(fake.data, before, 'a failed write publishes nothing');
  });

  test('a new list keeps resources in their files and expires the old version', async () => {
    const fake = fakeStore();
    await refreshTenantResourceSitemap(
      't1',
      deps(fakeApi([items(10, 10_010)]).fetchPage, fake.store),
    );
    const v1 = manifestIn(fake, 't1');

    // 5 new ids that sort before all the others, one removed.
    const next = [...items(0, 5), ...items(11, 10_010)];
    const result = await refreshTenantResourceSitemap(
      't1',
      deps(fakeApi([next]).fetchPage, fake.store),
    );
    assert.equal(result.changed, true);
    const v2 = manifestIn(fake, 't1');
    assert.notEqual(v2.version, v1.version);
    const file1 = JSON.parse(
      fake.data.get(fileKey('t1', v2.version, 1))!.value,
    ) as ResourceSitemapEntry[];
    assert.equal(file1[0][0], id(11), 'published ids stay first in file 1');
    assert.equal(file1.length, 10_000);
    assert.deepEqual(
      v2.files.map((f) => f.count),
      [10_000, 4],
    );
    assert.deepEqual(fake.writes.at(-1)!.expire, [
      { key: fileKey('t1', v1.version, 1), ttl: REPLACED_VERSION_TTL },
    ]);
  });

  test('an unchanged list keeps its version and expires nothing', async () => {
    const fake = fakeStore();
    const run = () =>
      refreshTenantResourceSitemap(
        't1',
        deps(fakeApi([items(0, 3)]).fetchPage, fake.store),
      );
    await run();
    const result = await run();
    assert.equal(result.changed, false);
    assert.deepEqual(fake.writes.at(-1)!.expire, []);
  });

  test('a failing tenant is logged and the run goes on', async () => {
    const fake = fakeStore();
    const fetchPage: ResourceSitemapDeps['fetchPage'] = async (tenant) => {
      if (tenant === 'bad') throw new Error('boom');
      return { items: items(0, 2), nextCursor: null };
    };
    const summary = await refreshTenantsResourceSitemaps(
      ['a', 'bad', 'b'],
      deps(fetchPage, fake.store),
    );
    assert.deepEqual(summary, {
      tenants: 3,
      published: 2,
      unchanged: 0,
      failed: 1,
      resources: 4,
    });
    assert.ok(fake.data.has(manifestKey('a')));
    assert.ok(fake.data.has(manifestKey('b')));
    assert.ok(!fake.data.has(manifestKey('bad')));
  });
});
