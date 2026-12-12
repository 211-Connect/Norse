import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { describe, test } from 'node:test';

import { sitemapIndexXml } from '../src/app/(app)/features/landing-pages/lib/xmlSitemap';
import {
  RESOURCE_SITEMAP_FILE_SIZE,
  type ResourceSitemapEntry,
  assignResourceSitemapFiles,
  resourceSitemapIndexFiles,
  resourceSitemapManifest,
  resourceUrlsetXml,
  toResourceSitemapEntry,
} from '../src/app/(app)/features/resource-sitemap/lib/resourceSitemap';

/**
 * The resource sitemap at MBOA's size (docs/resource-sitemap.md, "Scale"):
 * 60,000 resources, ids shaped like Norse-API's (UUIDs), most with a date.
 * Prints the timings and sizes the doc quotes; asserts generous bounds.
 */
const RESOURCES = 60_000;
const origin = 'https://www.example-211-directory.org';

const timed = <T>(fn: () => T): [T, number] => {
  const start = performance.now();
  const value = fn();
  return [value, performance.now() - start];
};

/** Median of `runs` timings, after one warm-up run. */
const median = (fn: () => unknown, runs = 9) => {
  fn();
  const times = Array.from({ length: runs }, () => timed(fn)[1]).sort(
    (a, b) => a - b,
  );
  return times[Math.floor(runs / 2)];
};

const ms = (n: number) => `${n.toFixed(1)} ms`;
const mb = (n: number) => `${(n / 1024 / 1024).toFixed(2)} MB`;

describe('resource sitemap at MBOA scale', () => {
  const items = Array.from({ length: RESOURCES }, (_, i) => ({
    id: randomUUID(),
    contentChangedAt: i % 10 === 0 ? null : '2026-12-09T11:39:46.069Z',
  }));
  const heapBefore = process.memoryUsage().heapUsed;
  const [entries, entriesMs] = timed(() => items.map(toResourceSitemapEntry));
  const [files, assignMs] = timed(() =>
    assignResourceSitemapFiles(entries, null),
  );
  const [manifest, manifestMs] = timed(() =>
    resourceSitemapManifest(files, new Date().toISOString()),
  );
  const heapAfter = process.memoryUsage().heapUsed;
  const serialized = files.map((file) => JSON.stringify(file));

  test('the job: entries, files and manifest in well under a second', () => {
    assert.equal(
      files.length,
      Math.ceil(RESOURCES / RESOURCE_SITEMAP_FILE_SIZE),
    );
    assert.equal(manifest.total, RESOURCES);
    const job = entriesMs + assignMs + manifestMs;
    // Keep the previous assignment: all 60,000 ids again plus 1,000 new.
    const more = [
      ...entries,
      ...Array.from({ length: 1_000 }, (): ResourceSitemapEntry => [
        randomUUID(),
        null,
      ]),
    ];
    const previous = files.map((file) => file.map(([id]) => id));
    const [again, reassignMs] = timed(() =>
      assignResourceSitemapFiles(more, previous),
    );
    assert.equal(again.flat().length, RESOURCES + 1_000);
    console.log(
      `job, ${RESOURCES} ids: entries ${ms(entriesMs)}, files ${ms(assignMs)}, ` +
        `manifest ${ms(manifestMs)} (total ${ms(job)}); reassign with 1,000 new ` +
        `${ms(reassignMs)}; heap growth about ${mb(heapAfter - heapBefore)}`,
    );
    assert.ok(job < 2_000, `job took ${job} ms`);
  });

  test('Redis values: one file well under the memory cache limit', () => {
    const largest = Math.max(...serialized.map((s) => s.length));
    const total = serialized.reduce((sum, s) => sum + s.length, 0);
    console.log(
      `Redis: ${files.length} files, largest ${mb(largest)}, all ${mb(total)}, ` +
        `manifest ${JSON.stringify(manifest).length} bytes`,
    );
    // `resource_sitemap_file` keeps entries up to a quarter of 32 MB.
    assert.ok(largest < 8 * 1024 * 1024);
  });

  test('a 10,000-URL file per request: parse and build', () => {
    const parseMs = median(() => JSON.parse(serialized[0]));
    const parsed = JSON.parse(serialized[0]) as ResourceSitemapEntry[];
    const buildMs = median(() => resourceUrlsetXml(parsed, origin));
    const xml = resourceUrlsetXml(parsed, origin);
    assert.equal(xml.match(/<url>/g)?.length, RESOURCE_SITEMAP_FILE_SIZE);
    console.log(
      `one file: JSON.parse ${ms(parseMs)}, XML ${ms(buildMs)}, ` +
        `${mb(xml.length)} of XML`,
    );
    // The protocol's limit is 50 MB uncompressed.
    assert.ok(xml.length < 50 * 1024 * 1024);
    assert.ok(parseMs + buildMs < 500, `${parseMs + buildMs} ms`);
  });

  test('the index per request', () => {
    const indexMs = median(() =>
      sitemapIndexXml(resourceSitemapIndexFiles(manifest, origin)),
    );
    console.log(
      `index of ${files.length} resource files: ${(indexMs * 1000).toFixed(0)} µs`,
    );
    assert.ok(indexMs < 50);
  });
});
