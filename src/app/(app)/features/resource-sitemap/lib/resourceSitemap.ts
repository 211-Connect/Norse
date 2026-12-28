/**
 * Resource detail pages in the XML sitemap (docs/resource-sitemap.md):
 * `/sitemaps/resources-{n}.xml` files of up to 10,000 URLs, built from the
 * list the `refreshResourceSitemap` job caches. Pure: shared by the job (file
 * assignment, manifest) and the routes (XML).
 */
import { createHash } from 'crypto';

import { withOptionalTrailingSlash } from '@/app/(app)/shared/lib/utils';

/** URLs per file, like the landing files (the protocol allows 50,000). */
export const RESOURCE_SITEMAP_FILE_SIZE = 10_000;

/**
 * One resource: its service-at-location id (lower-cased, as the canonical
 * URL has it) and the W3C date its content last changed, or null when the
 * record does not carry one (then the URL has no `lastmod`).
 */
export type ResourceSitemapEntry = [id: string, lastmod: string | null];

/** What the job publishes per tenant; the files are stored under `version`. */
export type ResourceSitemapManifest = {
  /** Hash of the files' contents: unchanged data keeps the same keys. */
  version: string;
  /** ISO time of the run that built it. */
  builtAt: string;
  /** Resources listed in all files together. */
  total: number;
  /** Per file, in order (`resources-1.xml` first): its size and latest `lastmod`. */
  files: { count: number; lastmod: string | null }[];
};

/** `resources-3.xml` → 3; anything else → null. */
export function resourceSitemapNumber(file: string): number | null {
  const match = /^resources-([1-9]\d{0,5})\.xml$/.exec(file);
  return match ? Number(match[1]) : null;
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}/;

/** An item of Norse-API's id listing → an entry (`2026-12-09T11:39Z` → `2026-12-09`). */
export function toResourceSitemapEntry(item: {
  id: string;
  contentChangedAt?: string | null;
}): ResourceSitemapEntry {
  const changed = item.contentChangedAt ?? '';
  return [
    item.id.trim().toLowerCase(),
    ISO_DATE.test(changed) ? changed.slice(0, 10) : null,
  ];
}

/**
 * Splits the tenant's resources into files of at most `size`, keeping every
 * resource that was already listed in the file it was in (`previous`, the ids
 * per file of the last published list), so a new resource never moves others
 * to another file. Removed resources leave room that new ones fill first, in
 * file order; the rest go to new files at the end, in id order. Files left
 * empty are dropped (later files move up one number). With no previous list,
 * files are slices of the ids in order.
 */
export function assignResourceSitemapFiles(
  current: readonly ResourceSitemapEntry[],
  previous: readonly (readonly string[])[] | null,
  size = RESOURCE_SITEMAP_FILE_SIZE,
): ResourceSitemapEntry[][] {
  const byId = new Map<string, ResourceSitemapEntry>();
  for (const entry of current) if (entry[0]) byId.set(entry[0], entry);

  const placed = new Set<string>();
  const files: ResourceSitemapEntry[][] = (previous ?? []).map((ids) => {
    const file: ResourceSitemapEntry[] = [];
    for (const id of ids) {
      const entry = byId.get(id);
      if (!entry || placed.has(id) || file.length >= size) continue;
      file.push(entry);
      placed.add(id);
    }
    return file;
  });

  const added = [...byId.values()]
    .filter(([id]) => !placed.has(id))
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  let next = 0;
  for (const file of files) {
    while (file.length < size && next < added.length) file.push(added[next++]);
  }
  while (next < added.length) {
    files.push(added.slice(next, next + size));
    next += size;
  }
  return files.filter((file) => file.length > 0);
}

/** The manifest of `files`; its version is a hash of their contents. */
export function resourceSitemapManifest(
  files: readonly (readonly ResourceSitemapEntry[])[],
  builtAt: string,
): ResourceSitemapManifest {
  return {
    version: createHash('sha256')
      .update(JSON.stringify(files))
      .digest('hex')
      .slice(0, 32),
    builtAt,
    total: files.reduce((sum, file) => sum + file.length, 0),
    files: files.map((file) => ({
      count: file.length,
      lastmod: file.reduce<string | null>(
        (max, [, lastmod]) =>
          lastmod && (!max || lastmod > max) ? lastmod : max,
        null,
      ),
    })),
  };
}

/** `https://host[/basePath]/sitemaps/resources-{n}.xml`, with each file's `lastmod`. */
export function resourceSitemapIndexFiles(
  manifest: ResourceSitemapManifest,
  origin: string,
): { loc: string; lastmod: string | null }[] {
  return manifest.files.map((file, i) => ({
    loc: `${origin}/sitemaps/resources-${i + 1}.xml`,
    lastmod: file.lastmod,
  }));
}

const escapeXml = (value: string) =>
  value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');

/**
 * A `resources-{n}.xml` file: each resource's page in the tenant's default
 * locale (`{origin}/search/{id}`, its canonical URL), with `lastmod` only
 * when known. Resource pages have no hreflang alternates, so neither do the
 * URLs here.
 */
export function resourceUrlsetXml(
  entries: readonly ResourceSitemapEntry[],
  origin: string,
): string {
  const parts = [
    '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n',
  ];
  for (const [id, lastmod] of entries) {
    parts.push(
      `  <url>\n    <loc>${escapeXml(origin + withOptionalTrailingSlash(`/search/${encodeURIComponent(id)}`))}</loc>\n`,
      lastmod ? `    <lastmod>${lastmod}</lastmod>\n  </url>\n` : '  </url>\n',
    );
  }
  parts.push('</urlset>\n');
  return parts.join('');
}
