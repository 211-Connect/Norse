# Technical SEO on existing pages

What Norse tells search engines about the pages it already serves: which URL is a resource page's own (its
canonical), the title, description and canonical of `/search` pages, and the resource pages in the XML sitemap
([resource-sitemap.md](resource-sitemap.md)).
Landing pages, their sitemaps, hreflang and caching are in [landing-pages.md](landing-pages.md).

## Resource detail pages (`/[locale]/search/[id]`, ISS-2678)

Code: `src/app/(app)/features/resource/seo/resourceSeo.ts`, used by `generateMetadata` in
`src/app/(app)/[locale]/(rest)/search/[id]/page.tsx`. No configuration: every tenant gets it.

**Canonical.** `<link rel="canonical">` points to the page itself (decided 2026-11-06 for WA RHTP; a partner
directory pointing to the record steward's own site is deferred to ISS-2676). It is built from:

- **the record's id** (`resource.id`, its service-at-location id), not the URL's. Norse-API's lookup falls back
  to the Mongo `_id` and then across tenants, so a page reached through a fallback still names the record's
  real URL;
- **the tenant's first trusted domain** (`trustedDomains[0]`, read through `@/lib/cms` and
  `tenantCanonicalHost` in `src/utils/canonicalHost.ts`), the primary domain Norse already uses elsewhere, so a
  tenant with several domains has one canonical. When the tenant cannot be read, it falls back to the request's
  host;
- the first value of `x-forwarded-proto` (a proxy chain can append more), the custom base path if set, and no
  locale prefix for the tenant's default locale (as `next-i18n-router` serves it). The id is lower-cased;
- a trailing slash when the deployment serves its pages with one (`NEXT_PUBLIC_WITH_TRAILING_SLASHES`, MBOA). The
  sitemap entries have it too, so search engines are not sent through a redirect.

A 404 or a redirect has no canonical, because `generateMetadata` returns nothing without a resource. Locally and
on staging the canonical names the tenant's first trusted domain, which may be the production one; those hosts
are not indexed.

**Ids will change.** Resource URLs are built from ids that a planned re-key will change. Old URLs redirect through
ISS-2514/ISS-2517, and the canonical always follows the page it is on.

Tests: `tests/resource-seo.test.ts`.

## Search pages (`/[locale]/search`, ISS-2670, ISS-2671, ISS-2680)

Code: `src/app/(app)/features/search/seo/` (`getSearchPageSeo` in `search-page-seo.ts`, the pure rules in
`searchSeo.ts`), used by the page's `generateMetadata` and its hidden H1. No configuration: every tenant gets it.

**Nothing a link's author writes reaches the title, description, H1 or Open Graph tags.** Spam links put their own
text in `query_label` and `location`, so neither is read, nor is the text of a free-text search. The search box, the
no-results card, the share text and analytics still use the label.

| Part | Taken from |
| --- | --- |
| Topic, for a search of taxonomy codes only (`taxonomySearchCodes`) | the tenant's own name for exactly that set of codes, in any order: landing topic, then topic card, then search suggestion. Else the taxonomy names from Norse-API `GET /taxonomy/term`, up to 3. More codes, or one unknown: no topic |
| Place | the region id's own name: the landing pages' regions, else Norse-API `GET /regions/{id}`. An address or a point search has no place |

| Search | Title and H1 (the title adds ` \| {brand}`) | Description |
| --- | --- | --- |
| Topic and place | the landing pages' built-in title, "Free Meals in Seattle, WA" | the landing pages' built-in description |
| Topic only | "Free Meals" | `search.topicDescription` |
| Place only | "Search results in Seattle, WA" | the tenant's |
| Neither, and every text or AI search | "Search results" | the tenant's |

The strings are in `public/locales/<locale>/landing-pages.json` (`defaults`, `search`). Tenants' own landing copy
templates are not used here.

**Canonical**, in this order. None on a `noindex` tenant, and none for anything but a taxonomy search.

1. **The landing page of the same search** (`landingCanonicalPath`), when the tenant serves landing pages and the
   locale is one of its languages for search engines. The codes must be the topic's exact set and the region the
   page's; without any place it is the topic's hub. The page must be listed: one that is off, retired, `noindex` or
   redirected for low results is skipped. As on the landing page itself, sort, filters, age and distance point to the
   plain page, and an unrefined `page=n` to its `?page=n`. Organization searches, addresses and v2 needs never match.
   Visitors are not redirected.
2. **The page's own tidy URL** (`taxonomyCanonicalSearch`): codes and region, no label, refinements or tracking
   parameters; none from page 2 on. v1 writes the codes as `query=` (it finds nothing with `taxonomy=`) and the
   region's own name as `location`; v2 writes `taxonomy=` and keeps the URL's `location`.

**Lookups and caching.** A search without codes or region looks nothing up.

| Value | Key | Kept |
| --- | --- | --- |
| Landing map: topics by codes, places by region id, and the pairs with no listed page (about 10 KB for 46 topics × 72 places) | `landing_search_map:<tenant>:<locale>:<hash of version>` | Redis 1 day, memory 1 min. A CMS change makes a new version, so a page turned off loses its canonical within about a minute |
| Taxonomy names | `taxonomy_names:<tenant>:<locale>:<hash of codes>` | Redis 7 days (1 hour with an unknown code), memory 1 min |
| Region name | `region_name:<id>` | Redis 7 days, memory 1 min |

The page list (`landing_sitemap`) is not used: it is megabytes, parsed on every memory hit.

**Failures.** Each lookup has 1 second (`createBudget`, `src/utilities/withinBudget.ts`). A slow or failed one is
left out (generic title, no landing canonical), logged as `Search page SEO lookup failed`, and not tried again for a
minute on that instance, or until its late answer arrives. Norse-API answers `/taxonomy/term` with an empty 200 when Elasticsearch fails; that counts
as a failure, not as an unknown code.

Tests: `tests/search-page-seo.test.ts`, `tests/search-v2-canonical.test.ts`, `e2e/search-page-seo.spec.ts` (every
tenant) and "the same search on /search" in `e2e/landing-pages.spec.ts`.

## Stale `/es/es/…` URLs

Old pagination links with a doubled locale prefix get a `301` to the single-prefix URL, so Search Console moves
them from 404 to "Page with redirect". See [locale-routing.md](locale-routing.md#repeated-locale-prefix-eses).

## Resource pages in the sitemap (ISS-2679)

`/sitemaps/resources-{n}.xml`, listed in `/sitemap.xml`, name every resource page on the canonical host with
`lastmod` from the record's `_sync.contentChangedAt`. Built nightly by a Payload job from a Norse-API listing and
served only from Redis and memory: [resource-sitemap.md](resource-sitemap.md).

## SEO Settings in the CMS

**Sites → (site) → SEO Settings** holds "Hide this site from search engines" (`seo.noindex`) and "Bots and
crawlers" (`seo.botPolicy`, [bot-policy.md](bot-policy.md)). Both only matter where search engines are let in at
all: `shouldBlockCrawlers` (`src/app/(app)/shared/utils/shouldBlockCrawlers.ts`) blocks every page unless the build
has `NEXT_PUBLIC_ALLOW_SEARCH_ENGINES=true`, which only the production deploy sets.

So the group is shown only when that variable is `true` (`seoSettingsAvailable` in
`src/payload/collections/Tenants/utils/seoSettingsAvailable.ts`, used as the group's `admin.condition`). Otherwise
a `ui` field (`SeoSettingsUnavailable`) takes its place: "SEO settings are available in production only; dev sites
are protected by email one-time code authorization." The variable, not `DEV_ACCESS_GATE_SECRET`, decides it: the
gate's secret is set on `norse-app` only, while `NEXT_PUBLIC_ALLOW_SEARCH_ENGINES` is baked into the CMS image as
well (`deploy-images.yaml`), and as a `NEXT_PUBLIC_` value it can be read where field conditions run, in the
browser. Hiding the group does not clear what is stored: the form still sends its values, Payload only skips their
validation. Locally, set the variable to `true` and restart to see the group.

## Not built yet (sub-issues of ISS-2672)

| Piece | Ticket | Blocked on |
| --- | --- | --- |
| Cacheable HTML for anonymous visitors | ISS-2681 | Arcjet bypass on cache hits, per-visitor HTML, first-visit cookies, Cloudflare rules |

Structured data (schema.org JSON-LD) on resource pages was tried and removed from this effort on 2026-11-08: Google
shows no rich result for it, and the data was not clean enough to publish safely.
