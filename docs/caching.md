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
| `tenant` | 1,000 | 4 MB | 1 min |
| `tenant_basic_config` | 1,000 | 2 MB | 1 min |
| `resource_directory` | 500 | 24 MB | 1 min |
| `app_config` | 500 | 24 MB | 1 min |
| `search_config` | 500 | 8 MB | 1 min |
| `search_suggestions` | 2,000 | 8 MB | 1 min |
| `search_results` (common searches only) | 500 | 24 MB | 15 min |
| `region_area` (outline, and outline + radius per miles) | 200 | 16 MB | 1 min |
| `resource_sitemap` (which resource-sitemap version is live) | 256 | 1 MB | 1 min |
| `resource_sitemap_file` (one `resources-{n}.xml` file's ids, about 0.5 MB) | 64 | 32 MB | 15 min |
| anything else | 500 | 4 MB | 1 min |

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

- It is kept for **1 minute** (common search results: **15 minutes**),
  counted from when it was written in memory; reads don't extend it. Other
  instances' memory can't be cleared, so this bounds stale data. A value
  copied into memory from Redis can be up to the Redis TTL plus the memory
  TTL old (search results: 1 h 15 min).
- `clearMemoryCache()` clears every feature on the instance it runs on
  (Payload save hooks, the clear-cache endpoint).
- `memoryCacheStats()` returns the entries and bytes per feature.

## What is cached where

| Value | Redis | Memory | Why |
| --- | --- | --- | --- |
| Tenant, app config, resource directory, search config, suggestions, area shapes | yes | yes | read on almost every request, small set of keys |
| Search results, **common** searches | 1 h | 15 min | shared by many visitors |
| Search results, other searches | 1 h | no | too many distinct keys for memory |
| Map pins, geocoding | yes | no | |
| A state's counties and places (landing-page region picker, `state_regions:<STATE>`) | 1 day | no | read only in the admin; the catalog changes only when Dagster publishes |
| Landing pages: version (`landing_version`), resolved page (`landing_page`), live page list (`landing_sitemap`), topic slugs (`landing_topic_slugs`) | page and lists 1 day | yes (version 1 min) | keys carry the version, so an edit reaches pages within a minute ([landing-pages.md](landing-pages.md#caching)) |
| Resource sitemap: manifest (`resource_sitemap`) and files (`resource_sitemap_file`, keyed by version) | 30 days, rewritten nightly by `refreshResourceSitemap`; a replaced version 1 h | yes | written only by the job; the routes never fetch on a miss ([resource-sitemap.md](resource-sitemap.md)) |
| Landing-page searches and pins (same `search_results` / `search_pins` keys) | 24 h, rewritten nightly by `warmLandingPages` | common searches only | [landing-pages.md](landing-pages.md#warm-up-and-count-job) |
| **Resources** (`/search/[id]`, `/details/original/[id]`, batch for favorites and printable directories) | **no** | **no** | almost every resource request is for a different id (bots crawl them one by one), so a cache only adds a Redis write and a round trip per request |

A **common search** (`isCommonSearch`,
`src/app/(app)/shared/lib/common-search.ts`) is:

- the first page of a category (`taxonomy`) search;
- with no filter values, location, coordinates, region or organization.

Within one request, React `cache()` still dedupes the resource a page and
its `generateMetadata` both read.

## Single flight

Concurrent misses for the same key in one instance share one fetch
(`createSingleFlight`, up to 30 s), so a burst on a cold key costs one
upstream call per instance. Resources aren't cached, so they don't get
this.
