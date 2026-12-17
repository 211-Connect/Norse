# Technical SEO on existing pages

What Norse tells search engines about the pages it already serves. Today that is which URL is a resource page's
own (its canonical) and the resource pages in the XML sitemap ([resource-sitemap.md](resource-sitemap.md)).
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
  locale prefix for the tenant's default locale (as `next-i18n-router` serves it). The id is lower-cased.

A 404 or a redirect has no canonical, because `generateMetadata` returns nothing without a resource. Locally and
on staging the canonical names the tenant's first trusted domain, which may be the production one; those hosts
are not indexed.

**Ids will change.** Resource URLs are built from ids that a planned re-key will change. Old URLs redirect through
ISS-2514/ISS-2517, and the canonical always follows the page it is on.

Tests: `tests/resource-seo.test.ts`.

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
| Canonical on `/search` pages | ISS-2680 | the landing page → query → topic card design (`query_label` is part of the intent) |
| Cacheable HTML for anonymous visitors | ISS-2681 | Arcjet bypass on cache hits, per-visitor HTML, first-visit cookies, Cloudflare rules |

Structured data (schema.org JSON-LD) on resource pages was tried and removed from this effort on 2026-11-08: Google
shows no rich result for it, and the data was not clean enough to publish safely.
