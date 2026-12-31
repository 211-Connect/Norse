# Caching: Redis and per-feature memory caches

`withCache` (`src/utilities/withCache.ts`) puts a value in Redis (shared by
every instance) and/or in the instance's own memory, keyed by a typed
`CacheKey`. With about 40 requests/s spread over 10 instances, a memory hit
saves the Redis round trip on the hottest values. Redis keeps everything
else available to all instances.

## Memory caches: one LRU per feature

A key's **feature** is the part before its first `:`, e.g.
`search_results` in `search_results:<tenant>:<locale>:<hash>`. Each feature
has its own LRU with an entry limit and a size limit
(`MEMORY_CACHE_LIMITS`):

| Feature | Max entries | Max size | Kept for |
| --- | --- | --- | --- |
| `tenant` | 256 | 16 MB | 1 min |
| `tenant_basic_config` | 256 | 4 MB | 1 min |
| `resource_directory` | 256 | 16 MB | 1 min |
| `app_config` | 256 | 16 MB | 1 min |
| `search_config` | 256 | 16 MB | 1 min |
| `search_suggestions` | 1,024 | 64 MB | 1 min |
| `region_area` (outline, and outline + radius per miles) | 2,048 | 64 MB | 1 min |
| `landing_version` / `landing_page` / `landing_sitemap` / `landing_topic_slugs` / `landing_nearby` | 256 / 4,096 / 64 / 256 / 512 | 1 / 32 / 64 / 4 / 32 MB | 1 min |
| `landing_search_map` / `taxonomy_names` / `region_name` (`/search` titles and canonicals) | 512 / 2,048 / 2,048 | 16 / 1 / 1 MB | 1 min |
| `guides` / `guide_template` (printable guides list, a guide's searches) | 512 / 512 | 8 / 4 MB | 1 min |
| `guide_page` (a guide page's places, about 10–40 KB) | 512 | 32 MB | 15 min |
| `guide_ready` / `guide_area_lookup` (ready-made guides, visitor area lookup; written by the job only) | 256 / 256 | 4 / 16 MB | 1 min |
| `resource_sitemap` (which resource-sitemap version is live) | 256 | 1 MB | 1 min |
| `resource_sitemap_file` (one `resources-{n}.xml` file's ids, about 0.5 MB) | 64 | 32 MB | 15 min |
| anything else | 500 | 4 MB | 1 min |

Search results and map pins are never kept in memory: a page of results is
large, and a Redis read of it costs a few milliseconds.

Why per feature:

- **No crowding out.** A burst of one kind of value (e.g. bot searches)
  can't evict another (e.g. the tenant configs every page needs). Before,
  one shared 1,000-entry LRU held everything.
- **Bounded memory.** Sizes are counted as the length of the serialized
  value. All features together stay under about 120 MB per instance, even
  with large area shapes.
- **No single value can flush a feature.** A value bigger than a quarter of
  its feature's budget isn't kept in memory. It is still served, and still
  cached in Redis when the caller asked for that.

Shared rules for every memory entry:

- It is kept for **1 minute**, counted from when it was written in memory;
  reads don't extend it. Other instances' memory can't be cleared, so this
  bounds stale data. A value copied into memory from Redis can be up to the
  Redis TTL plus a minute old.
- `clearMemoryCache()` clears every feature on the instance it runs on
  (Payload save hooks, the clear-cache endpoint).
- `memoryCacheStats()` returns the entries and bytes per feature.

## What is cached where

| Value | Redis | Memory | Why |
| --- | --- | --- | --- |
| Tenant, app config, resource directory, search config, suggestions, area shapes | yes | yes | read on almost every request, small set of keys |
| Search results, **cacheable** searches (below) | 1 h | no | shared by many visitors |
| Map pins of the empty search (the whole directory, `isWholeDirectoryPins`) | 6 h | no | one key per tenant and locale, read by every empty search; up to 10,000 pins that take 4–10 s to build (Dec 2026) |
| Search results, other searches; other map pins outside landing pages | read only, never written | no | almost every one is unique: 97% of results and 98% of pins were never read again |
| Geocoding | 7 days | no | |
| A state's counties and places (landing-page region picker, `state_regions:<STATE>`) | 1 day | no | read only in the admin; the catalog changes only when Dagster publishes |
| Landing pages: version (`landing_version`), resolved page (`landing_page`), live page list (`landing_sitemap`), topic slugs (`landing_topic_slugs`), a topic's pages in a state (`landing_nearby`, in the CMS) | page and lists 1 day | yes (version 1 min; the last known one also in Redis, `landing_version_last`, for when the CMS fails) | keys carry the version, so an edit reaches pages within a minute ([landing-pages.md](landing-pages.md#caching)) |
| `/search` titles and canonicals: landing map (`landing_search_map`), taxonomy names (`taxonomy_names`), region names (`region_name`) | map 1 day, names 7 days (1 h with an unknown code) | yes | small, read on every taxonomy or region search ([seo.md](seo.md)) |
| Printable guides: list and areas (`guides`), a guide's searches (`guide_template`), a made guide (`guide_content`), a guide page's places (`guide_page`) | 1 h (made guide and page 6 h, written by visitors only) | list and searches, 1 min | cleared on save; made guides keyed by their searches ([guides.md](guides.md#caching)) |
| Printable guides: which ready-made guides have places (`guide_ready`), the visitor area lookup (`guide_area_lookup`) | 3 days | 1 min | replaced by the `checkReadyMadeGuides` job; the app only reads them ([guides.md](guides.md#ready-made-guides)) |
| Resource sitemap: manifest (`resource_sitemap`) and files (`resource_sitemap_file`, keyed by version) | 30 days, rewritten nightly by `refreshResourceSitemap`; a replaced version 1 h | yes | written only by the job, as plain JSON (not gzipped); the routes never fetch on a miss ([resource-sitemap.md](resource-sitemap.md)) |
| Landing-page searches (same `search_results` keys) | 24 h, written by the page; the count job (`warmLandingPages`) reads them but never writes | no | [landing-pages.md](landing-pages.md#count-job) |
| **Resources** (`/search/[id]`, `/details/original/[id]`, batch for favorites and printable directories) | **no** | **no** | almost every resource request is for a different id (bots crawl them one by one), so a cache only adds a Redis write and a round trip per request |

## Which searches are written to Redis

Every search and pins request reads Redis, but only a **cacheable** search
is written to it (`isCacheableSearch`,
`src/app/(app)/shared/lib/common-search.ts`, through `withCache`'s
`redisWrite`):

- a landing page's own search (`landing: true` from the page and the
  count job): its first page with no filters, text topics included;
- otherwise the first page of a category (`taxonomy`) search, with no filter
  values and no organization, searched everywhere or in a region. A location
  or coordinates without a region (an address) is not cacheable.

A cached search keeps the `searchId` of the Norse-API search that filled it;
on the search page a hit gets a new one and posts a `search` event
([analytics-events.md](analytics-events.md)).

Text and hybrid searches, later pages, filtered, organization and address
searches are fetched every time. Why: in a December 2026 scan of the shared
Valkey, search results were 94% of its 2.4 GB
and 97% of them were never read after being written; with memory full,
those writes evicted keys that would have been read. Map pins are written
only for the empty search (landing pages' pins included): after the
change above, a scan found 98% of the other searches' pins never read again
within their 6 h. The empty search's pins (no query, category,
organization, area, coordinates, filters or age; `isWholeDirectoryPins` in
`src/app/(app)/shared/lib/search-params.ts`) are the same for every visitor,
so they make one key per tenant and locale, and are the slowest to build.
A v2 search is stricter (`isWholeDirectoryCall`): any forwarded param, such as
a distance with no place, skips the cache.

A result keeps only the `code` and `name` of its categories
(`toResultTaxonomies`): their descriptions, never shown, were up to three
quarters of a page of results.

## Compression

A value of 8 KB or more (`COMPRESS_MIN_BYTES`) is gzipped (level 3, on the
libuv thread pool) before it is written to Redis
(`src/utilities/cacheCompression.ts`); smaller ones stay plain JSON. A read
recognises gzip by its first two bytes, so plain entries written before and
gzipped ones read the same way. Memory caches keep the plain JSON.

## Metrics

`withCache` counts every call as `norse_cache_requests_total` with
`feature` (the key up to its first `:`) and `outcome` (`memory`, `redis`,
`miss`, `refresh`), and every Redis write as `norse_cache_writes_total` and
`norse_cache_written_bytes_total` with `feature` and `compressed`. Hit rate
per feature:

```promql
sum by (feature) (rate(norse_cache_requests_total{outcome=~"memory|redis"}[5m]))
  / sum by (feature) (rate(norse_cache_requests_total[5m]))
```

Within one request, React `cache()` still dedupes the resource a page and
its `generateMetadata` both read.

## Single flight

Concurrent misses for the same key in one instance share one fetch
(`createSingleFlight`, up to 30 s), so a burst on a cold key costs one
upstream call per instance. Resources aren't cached, so they don't get
this.

`withCache` tells its caller (`onResult(hit, shared)`) when a call joined
another caller's fetch. The search uses it for analytics: Norse-API saw only
the first caller's search, so a joined search on the search page posts its
own `search` event, as a cache hit does
([analytics-events.md](analytics-events.md)). The `norse_cache_*` metrics
still count a joined call as a miss.
