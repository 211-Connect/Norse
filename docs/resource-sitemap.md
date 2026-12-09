# Resource pages in the XML sitemap

Every resource detail page (`/search/{id}`) of a tenant is listed in
`/sitemaps/resources-{n}.xml`, and those files are listed in the host's
`/sitemap.xml` after the landing-page files (ISS-2679, part of ISS-2672). The
list comes from Norse-API once a night; the public app serves it only from
Redis and memory, because production serves 50+ requests per second.

No configuration: every tenant whose host may be indexed gets it, whether or
not landing pages are on.

## What is listed

- One URL per resource, the page in the tenant's **default locale** on the
  **canonical host** (`appConfig.canonicalHost`, the first trusted domain,
  else the request host, plus the custom base path): `https://host/search/{id}`,
  the same URL as the page's self-referencing canonical ([seo.md](seo.md)).
  Resource pages have no hreflang alternates, so the URLs have none either.
- `id` is the service-at-location id, lower-cased like the canonical.
- `lastmod` is the date of the record's `_sync.contentChangedAt`. A record
  without it is still listed, without `lastmod`. Each file in the index has
  the latest `lastmod` of its URLs (none when none has one). The first lists
  show the field's backfill date for most records; that is expected.
- Shared records are listed for every tenant that holds a copy.
- At most 10,000 URLs per file (`RESOURCE_SITEMAP_FILE_SIZE`), like the
  landing files.

**Stable files.** A resource stays in the file it was first listed in. New
resources fill the room removed ones left, in file order, then new files at
the end, in id order. A file left empty is dropped and the files after it
move up one number. With no previous list (first run, or Redis lost it) the
files are slices of the ids in order. So a new resource never moves others to
another file, and a crawler's view of a file changes only where resources
came or went.

## Routes

`src/app/sitemap.xml/route.ts` and `src/app/sitemaps/[file]/route.ts`, gates
in `features/landing-pages/server/sitemaps.ts`, reads in
`features/resource-sitemap/server/resource-sitemap-data.ts`, XML in
`features/resource-sitemap/lib/resourceSitemap.ts`.

- Served when search engines may index the host (`shouldBlockCrawlers`: the
  deployment allows them and the tenant is not `noindex`). The CMS role never
  serves them; both paths skip the proxy, like `robots.txt`. They do **not**
  depend on the landing-pages flag.
- A tenant with no published list gets no resource files: the index lists
  only its landing files, or is a 404 when it has neither. `robots.txt`
  names `/sitemap.xml` whenever the index exists.
- A file number past the list, or a file Redis no longer has, is a 404.
- `Cache-Control: public, max-age=600`, like the landing XML.
- Reads: the manifest (`resource_sitemap:<tenant>`) and one file
  (`resource_sitemap_file:<tenant>:<version>:<n>`), each memory first, then
  Redis. A miss never fetches anything: no Norse-API, MongoDB or Postgres on
  the request path.

## Job: `refreshResourceSitemap`

`src/payload/jobs/refreshResourceSitemap.ts`, logic in
`src/payload/services/resourceSitemapRefresh.ts`, wiring (SDK client, Redis,
Payload) in `src/payload/services/resourceSitemap.ts`. Runs in the CMS
process on the `sitemaps` queue.

- **When:** nightly at 01:30, after the cache warm-up (midnight) and before
  the landing warm-up (03:30). By hand for one tenant: `POST
  /api/resource-sitemap/refresh` with `{ "tenantId": "…" }` (super admins and
  support; one waiting or running refresh per tenant, a second request
  answers `queued` or `running`). Norse-API has no import-finished signal, so
  new resources appear the night after their import unless refreshed by hand.
- **Tenants:** every tenant with a trusted domain that is not `noindex`, one
  after another. The deployment-wide gate is left to the routes, so the list
  is ready before a deployment allows indexing.
- **Listing:** `GET /internal/resources/ids` on Norse-API (generated client
  `resourceIdsInternalApiClient`, `x-internal-api-key` plus the tenant's
  headers from `getInternalHeaders`). Pages of 5,000 ids, one request at a
  time, following `nextCursor` until it is `null`. Each request may take up
  to 180 s (`RESOURCE_IDS_PAGE_TIMEOUT_MS`): without its covering MongoDB
  index the endpoint took about 19 s for WA211 and 120 s for MBOA in total; with
  it a page takes well under a second. A failing page is tried 3 times from
  the same cursor, 5 s then 10 s apart. A cursor seen twice, or more than
  2,000 pages, fails the tenant.
- **Publishing:** the ids are split into files (keeping the previous
  assignment, read back from Redis), and the files plus the manifest are
  written in **one Redis `MULTI`** (`cacheService.setAtomically`), manifest
  last. The manifest's version is a hash of the files, so the routes switch
  from one complete list to the next at once, and an unchanged list keeps its
  keys (only their TTL is refreshed). The replaced version's files expire an
  hour later, so an instance still holding the old manifest in memory (up to
  a minute) can serve them.
- **Failures:** if a page still fails, or the write fails, nothing is written
  for that tenant: its previous list stays live, the error is logged
  (`Resource sitemap failed for tenant; previous list kept`) and the next
  tenant runs. The output has `tenants`, `published`, `unchanged`, `failed`,
  `resources`. Each published tenant logs `Resource sitemap published` with
  its counts and duration.
- **An empty listing is published** (the tenant then has no resource files).
  There is no guard against a listing that suddenly shrinks; see Open
  questions.

## Caching

| Value | Key | Redis TTL | Memory |
| --- | --- | --- | --- |
| Manifest: version, build time, total, per file its count and latest `lastmod` | `resource_sitemap:<tenant>` | 30 days, rewritten nightly | 1 min (`resource_sitemap`, 1 MB) |
| One file's `[id, lastmod]` pairs | `resource_sitemap_file:<tenant>:<version>:<n>` | 30 days; 1 h once replaced | 15 min (`resource_sitemap_file`, 32 MB); a version never changes |

A list lives 30 days without a successful run, then the tenant's resource
files disappear until the job succeeds again. A tenant that becomes `noindex`
stops being refreshed; the routes already refuse it.

## Scale

`tests/resource-sitemap-scale.test.ts` builds MBOA-sized data: 60,000 UUID
ids, 90 % with a date. Measured on a MacBook (Apple silicon), median of 9
runs:

| Step | Time / size |
| --- | --- |
| One `resources-{n}.xml` of 10,000 URLs: `JSON.parse` of the file from memory | 1.1 ms |
| … building its XML | about 5 ms, 1.38 MB of XML (limit 50 MB) |
| The index with 6 resource files | under 0.01 ms |
| Job, in memory: entries, files and manifest for 60,000 ids | 70–80 ms, about 18 MB of heap |
| Job: reassigning 61,000 ids against the previous list | about 30 ms |
| Redis: 6 file values, largest 0.51 MB, all 3.0 MB; manifest 341 bytes | |

So a file costs about 6 ms of CPU per request on a memory hit, and crawlers
fetch sitemaps rarely and may cache them for 10 minutes. The job's time is
the Norse-API listing itself.

## Open questions

- **Shrinking lists.** A listing that returns far fewer ids than the
  published list (a bad import, a tenant mix-up) is published as is. A guard
  (e.g. keep the previous list when the new one is under half of it, unless
  refreshed by hand) is not built; decide whether it is wanted.

## Tests

`tests/resource-sitemap.test.ts`: file names, entries, XML (`lastmod`
omitted for `null`), 10,000-URL files, stable file membership as ids are
added and removed, manifest, the combined index; the job's paging, retries,
repeated cursor, one atomic write, keeping the previous list when a page or
the write fails, version expiry, and a failing tenant not stopping the run.
