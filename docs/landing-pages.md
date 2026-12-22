# SEO landing pages

A landing page is an indexable page for one topic in one place, such as "Food
pantries in Tacoma, WA" at `/food-pantries/tacoma-wa`. Each tenant chooses its
regions and topics in Payload. Norse generates a page for every region × topic
pair, in every locale the tenant has enabled, and lists each page in the
sitemaps so search engines find it.

**Status: built; Playwright e2e tests run in CI (see End-to-end tests).**

| Piece | Ticket |
| --- | --- |
| Region list endpoint (Norse-API) | ISS-2859 |
| Collections and CMS bridge | ISS-2860 |
| Generation job | ISS-2861 |
| Count job, count report | ISS-2862 |
| Tenant → SEO tab | ISS-2863 |
| Landing Pages tab, flag and region picker | ISS-2295 |
| Topics | ISS-2864 |
| Templates, previews, page list and editor, Apply changes | ISS-2865 |
| Landing page route | ISS-2296 |
| XML sitemap | ISS-2299 |
| HTML sitemap and footer link | ISS-2300 |
| Analytics | ISS-2301 |
| Coverage: indexing and redirect minimums, bigger-area alert, coverage email | ISS-2892 (ISS-2893…2897) |
| Feature doc and e2e tests | ISS-2866 |

Out of scope: organization pages (ISS-2675), results chosen by SUNE need code
(ISS-2668), pages made from any search intent (ISS-2686). Matching `/search`
URLs name the landing page as their canonical (ISS-2671):
[seo.md](seo.md). Resource pages in the sitemap (ISS-2679)
are their own feature: [resource-sitemap.md](resource-sitemap.md).

## Where it is configured

Settings are split by who edits them and what they apply to.

**Tenant → SEO** (the `seo` group; super-admin and support): only
`seo.noindex`, which keeps the host out of search engines. When it is on, the
host serves no landing pages and no sitemaps. Nothing else is configured per
host:

- **Canonical host:** the tenant's first trusted domain, which is the
  production domain by convention (`tenantCanonicalHost` in
  `src/utils/canonicalHost.ts`, exposed as `appConfig.canonicalHost`). It is
  used in canonical tags, hreflang links and sitemap URLs. To change it,
  reorder the trusted domains.
- **Sitemaps:** served whenever landing pages are served; there is no
  separate switch.

**Resource Directory → Landing Pages tab**: content, edited by tenant admins.
Every field is hidden until a super-admin turns on
`featureFlags.enableLandingPages`, the same pattern as printable directories.
Each tenant has its own Resource Directory.

- Summary card (`LandingSummaryCard`): live pages, locales, when pages were
  last generated and last counted, a link to the page list, **Apply
  changes** and **Recount results**. Apply changes is disabled while the
  form has unsaved edits, because it works from the saved settings.
  Recount results queues a fresh count of the tenant's live pages (see
  Count job); it is disabled while a run or a count is waiting
  or running, and the card shows "Counting results…" until it ends.
- Regions (`RegionPickerField` on the `landingPages.regions` JSON field): a
  state › county › city tree.
- Topics: the `landing-page-topics` records.
- Languages for search engines (`IndexedLocalesField` on
  `landingPages.indexedLocales`, a multiselect of the tenant's enabled
  locales; super-admins and support edit it): the locales search engines are
  pointed to. A selected locale the tenant later turns off stays selected
  until it is removed. Default English; empty means the tenant's default
  locale (`indexedLandingLocales`, exposed as
  `appConfig.landingPages.indexedLocales`). See Languages for search engines.
- Coverage (a collapsible section): the two coverage minimums (super-admins
  and support edit them; tenant admins see them read-only) with a live
  impact line, and the coverage email (tenant admins edit it). See Coverage.
- Landing Page SEO template (`landingPages.templates`): the copy templates,
  per locale. Super-admins only edit it (see Page copy, Admin).

A host serves landing pages when its Resource Directory has the flag on and
the Tenant is not `noindex`; otherwise every landing URL is a 404. A
deployment that does not allow search engines
(`NEXT_PUBLIC_ALLOW_SEARCH_ENGINES` not `true`) still serves them, with the
`noindex, nofollow` every page there gets, so they can be checked on
staging. Sitemaps are served only when the deployment allows search engines.

The "Landing pages" group in the admin menu (pages and topics) is
shown only while the selected tenant has the flag on
(`src/payload/components/LandingPagesNavGate`). Payload's `admin.hidden` sees
the user but not the selected tenant, and would also close the collections'
routes, so the group is hidden with CSS. The admin lists open at 100 rows.
The URLs collection (`landing-page-slugs`) is internal and not in the menu;
the page editor shows a page's URLs.

## Regions

The picker loads a state's counties and cities from Norse-API
`GET /regions?state=XX` through the generated SDK (`getStateRegions` in
`src/payload/services/stateRegions.ts`, cached in Redis for a day; the first
load of a state takes a few seconds). Each entry has `id`, `type`, `name`,
`state` and, for cities, `county_id` (the county containing the city's
centroid). The admin picks one or more states, then ticks counties and
cities: one row per county with its cities under it, plus "Cities outside any
county". The tree has search, "Select all counties", "Select all cities",
"Clear" and per-county all/none links. Counties and cities are sorted by
name; the region index has no population, so sorting by population waits
until it does.

- A selected state always gets its state pages. The state itself can't be
  unticked.
- ZIP codes are not offered.
- Some places are rural communities, not Census places, e.g. Mazama, WA
  (`place:gnis:<8-digit GNIS id>`, `place_type: community`). The picker marks
  them "(community)"; otherwise they are cities like any other. Their outline
  is not a legal limit, and many have few results, so tick the ones that have
  some rather than "Select all cities". `isPageRegionId`
  (`src/types/areaSearch.ts`) decides which ids can be saved here and on
  guides.
- The selection is saved as an **explicit list** of region ids, with name,
  type, state and `countyId` copied in. "Select all" ticks what the index holds
  now. A city added to the index later shows up as "N new cities available"
  and gets pages only after someone ticks it. Pages never appear or disappear
  just because the region index changed. To tell which cities are new, the
  state's entry stores `seen`: every region id the index held when the state
  was last edited. A city missing from `seen` is new; a state never edited in
  the picker shows none. Any edit of the state rewrites `seen`, but the badges
  stay as they were when the panel opened until the next visit. The list logic is `lib/regionSelection.ts`, tested in
  `tests/landing-pages-region-selection.test.ts`. A ticked region the index
  later drops stays selected, and its pages stay live: the picker lists it
  apart, under "No longer in the regions index", ticked, so it can be
  unticked (`missingRegions`). A list saved outside the picker with
  counties or cities but no entry for their state still shows that state
  (`selectedStates`); the next edit of the state adds the entry.

The tab's admin calls are custom endpoints on the `landing-pages` collection
(`src/payload/endpoints/landingPages.ts`). Each takes `tenantId` and allows
super-admins, support and admins of that tenant:

| Endpoint | Returns |
| --- | --- |
| `GET /api/landing-pages/admin/regions?tenantId=&state=` | The state's counties and cities; 502 when Norse-API fails. |
| `GET /api/landing-pages/admin/summary?tenantId=` | Live pages, locale count, last generated, last counted, the latest run, and `counting` (`idle`, `queued` or `running`) for the tenant's own count runs. |
| `POST /api/landing-pages/admin/preview` `{ tenantId }` | The plan's counts and the first conflicts, without writing. |
| `POST /api/landing-pages/admin/apply` `{ tenantId }` | Queues the generation job; 409 while a run is queued or running. |
| `POST /api/landing-pages/admin/recount` `{ tenantId }` | Queues a fresh count (`warmLandingPages` with `cached: false`) unless one is already queued or running; returns `counting`. |
| `GET /api/landing-pages/admin/coverage-impact?tenantId=&index=&redirect=` | How many live pages these minimums leave listed, not indexed or redirected. |
| `POST /api/landing-pages/admin/coverage-email` `{ tenantId }` | Sends the coverage email now; 400 without saved recipients. |

Cities are loaded for Washington first and will cover every US state, so
nothing here assumes Washington.

## Topics

A landing-page topic is its own record in `landing-page-topics`, created from:

- a topic-card subtopic (taxonomy or text; link subtopics have no search and
  can't be used),
- a search suggestion, or
- a custom query (free text, or taxonomy codes).

The topic keeps a **copy** of its search (`queryType` plus `query` or codes)
and a reference to its source. If the source subtopic or suggestion later
changes or is deleted, the editor shows a warning and nothing changes
automatically. "Re-copy from source" updates the search on request.

**In the admin.** The Landing Pages tab's Topics section
(`LandingTopicsField`) lists the tenant's topics (name, URL slug, search;
trashed ones greyed out as "In the trash") and has an **Add topics**
panel with three tabs: topic-card subtopics (multi-select, grouped by card;
link subtopics can't be ticked), search suggestions (their taxonomy codes),
and a custom query (text or comma-separated taxonomy codes). Each list has
"Select all", and each topic card its own; a subtopic or suggestion that is
already a topic is greyed out with a ✓. It reads the saved Resource Directory, so a
new card or suggestion appears after a save. `features/landing-pages/lib/topicSources.ts`
lists the sources and compares a topic with its source.

The topic editor shows a warning when its source subtopic or suggestion
changed (search or name) or is gone, with **Re-copy from source**, which
updates the form for the admin to save. Editing a slug that live pages use
shows that the ranking moves to the new URL and the old address redirects.
Saving the slug moves the topic's pages on its own, with no Apply changes:
the topic's afterChange hook (`queueAddressUpdate`) queues the
`generateLandingPages` job with `{ tenantId, topicId }`, which writes only
that topic's address changes (`topicAddressPlan` in `lib/plan.ts`, then
`applyTopicAddresses`). Until the job has run, within about a minute, the
pages keep their old URL and the topic editor says so
(`LandingTopicSlugWarning`, from the copy-context endpoint's sample path).

**Names and slugs in every locale.** A topic is written in English. On
create, an empty slug is filled from the name. Whenever the English name or
copy changes, the `translateLandingTopic` job (queue `translation`) translates
them into the tenant's other locales with `{…}` tags masked
(`lib/templateTags.ts`), and sets each locale's slug from its translated name.
It leaves a slug alone when someone edited it, and keeps none when another
topic already has it in that locale (two names can translate alike); a
locale with no slug uses the default locale's, as a non-Latin name does.
When a slug changed, the job moves the topic's pages to the new slugs
(`applyTopicAddresses`), so pages generated before the translation finished
don't keep the English slug in those locales (`/es/home-delivered-meals/…`
→ 308 `/es/comidas-a-domicilio/…`). The job's writes take no `req`: the
jobs of one run share it, and a Local API call with a `locale` writes that
locale onto it, so concurrent topics were saved into each other's locales.
Slugs are lower-case ASCII: accents are
dropped (`alimentación` → `alimentacion`). A name in a non-Latin script
(Chinese, Arabic, Russian…) has no ASCII slug, so that locale's slug stays
empty and its pages use the default locale's slug; the page is still in that
language. A slug must be unique among the tenant's topics in its locale and
must not be a reserved first segment (route folders and locale codes,
`RESERVED_TOPIC_SLUGS` in `features/landing-pages/lib/slugs.ts`);
`tests/landing-pages-slugs.test.ts` fails when a new route folder is missing
from that list.

## URLs

```
/{topic-slug}/{place-slug}           default locale (no prefix)
/{locale}/{topic-slug}/{place-slug}  other locales
```

| Page | English | Spanish |
| --- | --- | --- |
| State | `/food-pantries/washington` | `/es/bancos-de-alimentos/washington` |
| County | `/food-pantries/pierce-county-wa` | `/es/bancos-de-alimentos/pierce-county-wa` |
| City | `/food-pantries/tacoma-wa` | `/es/bancos-de-alimentos/tacoma-wa` |

- **Topic first.** The URL then follows the page hierarchy (topic → state →
  county → city), which is what breadcrumbs and the HTML sitemap show, and
  `/food-pantries` is the topic's hub: its services across the tenant (see
  "Topic hub").
- **Topic slugs are translated; region slugs are not.** Place names are proper
  nouns. Counties are `{name}-county-{st}`, cities `{name}-{st}`, and states
  use their full name. These rules keep Spokane city and Spokane County apart,
  and same-named cities in different states. If two places in one state still
  produce the same slug, the county is added.
- **No route prefix.** The host is already `search.…`, so a prefix would add
  nothing in search results. The route is `[locale]/(rest)/[topic]/[place]`.
  Static routes win over it, so a topic slug must never equal an app route's
  folder name. The CMS rejects reserved first segments, and a unit test reads
  the folder names under `src/app/(app)/[locale]/(rest)` and asserts each one
  is on the reserved list. Adding a route that clashes with an existing topic
  fails the test.
- Locale handling is the usual `next-i18n-router` behaviour
  ([locale-routing.md](locale-routing.md)).

On a deployment that serves its pages with a trailing slash
(`NEXT_PUBLIC_WITH_TRAILING_SLASHES`, MBOA), every landing address has one:
links, redirects, canonical, hreflang, breadcrumbs and sitemaps
(`localizedLandingHref`). The `.xml` files never do.

## Data model (Payload, Postgres)

Every collection is scoped to one Resource Directory.

- **`landing-page-topics`** (table `lp_topics`, with Payload's trash,
  `deletedAt`): localized `name` and `slug`; localized overrides for SEO
  title, meta description, H1 and intro; the copied search; `source`.
- **`landing-pages`** (table `lp_pages`): one row per region × topic. Topic
  relation; `regionId` (`state:WA`, `county:53053`, `place:5370000`, `place:gnis:01522828`) with the
  region's name, type, state and `countyId` copied in; the untranslated
  `placeSlug` (the region slug, read-only); `status` (`live`, `off`,
  `retired`); `redirect` (a target page, or a site path such as a `/search`
  URL); `resultCount`, `countedAt`; the coverage decision `visibility`
  (`listed`, `noindex`, `redirect`), `coverageTarget` (the bigger-area page)
  and `coverageHops` (see Coverage). Unique on
  Resource Directory + topic + region. Pages are never created or deleted
  by hand (`create` and `delete` are closed): the generation job writes
  them.
- **`landing-page-slugs`** (table `lp_slugs`): Resource Directory, locale,
  path (`topic-slug/region-slug`), page, `current`. Unique on Resource
  Directory + locale + path. Exactly one row per page and locale is current;
  rows are never deleted (`delete` is closed).

Topics and pages keep Payload versions (no drafts), which gives a dated change
history to compare with analytics. Tenant admins edit topics and
the copy templates. Only super-admins and support edit pages: status and
manual redirect targets.

The public app (`NORSE_ROLE=app`) has no Postgres. It reads through
`@/lib/cms` bridge functions backed by internal CMS routes
([cms-app-separation-plan.md](cms-app-separation-plan.md)):

- resolve a path for a tenant and locale to a page or a redirect,
- list live pages with their slugs in every locale (for the sitemaps),
- the **version**: the latest `updatedAt` among the tenant's topics, pages
  and slugs, so any change (the generation job, an admin edit) moves it.
  Page and sitemap caches include it in their keys. Each of the three
  tables has a `(tenant, updatedAt)` index, so reading it is one index
  lookup per table whatever the number of tenants.

The CMS side is `src/payload/services/landingPages.ts`, the bridge
`src/lib/cms/landing-pages.ts`, the routes
`/api/internal/landing-pages/{resolve,sitemap,search-map,topic-slugs,version}`. Path resolution
itself (`features/landing-pages/lib/resolve.ts`) is pure and tested against
a fake store in `tests/landing-pages-resolve.test.ts`.

## Generating pages

Saving the tab does not change any pages. **Apply changes** first runs the
generation diff without writing, shows what would change (new pages, pages
back live, retired pages, moved URLs, updated redirects, skipped
conflicts), and on confirmation queues the generation job. The card polls
until the run ends:

- new region × topic pairs → `live` rows, with a slug for each tenant locale;
- every selected state gets its state page for each topic;
- removed pairs → `retired`, with a redirect target (see below);
- unchanged pairs are left alone; running the job twice changes nothing;
- its writes move the version, so cached pages and sitemaps refresh.

Every generated page is live. A page's result count never changes its status;
an admin can turn any page `off`. The count can change how a live page is
shown (indexed, `noindex` or redirected to a bigger area) when the tenant
sets coverage minimums; see Coverage.

The preview does not count results: new pages are counted by the count job
that follows the run. To find thin pages, sort the page list by **Results**
or read the coverage email.

**How it is built.** The diff is `planGeneration` in
`features/landing-pages/lib/plan.ts`, a pure function tested in
`tests/landing-pages-plan.test.ts`. Its input is the selection
(`landingPages.regions` on the Resource Directory, a JSON list of
`{ id, type, name, state, countyId }`), the tenant's topics (trashed ones marked),
the tenant's enabled locales and the existing rows. `previewLandingPages`
returns the plan for the confirmation; the `generateLandingPages` job (queue
`landingPages`, input `{ tenantId }`, no retries) writes it in one transaction
with bulk SQL (`src/payload/services/landingPagesGeneration.ts`): inserts
and updates of 500 rows per statement, so generated rows get a Payload
version only once someone edits them. Written rows get `clock_timestamp()`
as `updated_at`, not `now()` (the transaction's start, before the lock wait
and the write): a Payload edit committed meanwhile could otherwise carry a
later time and hide the run from the cache version. With `topicId` in
its input it writes only that topic's moved URLs and redirects (no new or
retired pages, no count); a slug save and the translation job use that, and
`getLandingGenerationStatus` ignores those runs. Every writer (Apply changes, a topic's address update,
coverage) runs through `withTenantLock` (`services/landingPagesDb.ts`): a
transaction that takes an advisory lock on the tenant
(`pg_advisory_xact_lock(hashtext('landing_pages:<tenant>'))`) and reads the
page and address rows after it, so two runs never plan from the same stale
rows. While the lock is held, every query goes through that transaction:
the tenant, directory and topics are read before it. A transaction waiting
for the lock keeps its pool connection (the pool has 4), so a holder that
needed a second connection could wait forever behind its own waiters; this
hung the whole CMS when 46 new topics were translated at once. Writes also
queue per tenant in the process, so at most one connection per tenant
waits for the lock.
`getLandingGenerationStatus` reads the tenant's latest Apply changes job
(filtered on `input.tenantId` in the query): queued, running or failed.
Payload deletes a job once it succeeds, so a finished run leaves none
(`never`), and "last generated" is the newest page update. A successful run
deletes the tenant's earlier failed runs, so a stale failure is not shown. The
plan's `addressChanges` counts moved URLs only; a new page's or new
language's first URL is not a change. The job refuses to
run while `featureFlags.enableLandingPages` is off.

Rules the plan follows:

- A region keeps the region slug its pages already have; a new region whose
  slug is taken gets its county's name added, then its id
  (`fairview-wa-5300003`, `ford-wa-gnis01504949`).
- A page set to `off` stays off, whatever the selection says.
- A page retired now gets the nearest live parent for the same topic (county,
  then state), else the equivalent `/search` URL. A target an admin already
  set is kept while it still leads somewhere.
- A topic is removed by deleting it, which moves it to Payload's trash: the
  plan reads every topic with `trash: true`, retires the pages of trashed
  ones, and still uses their search for the redirect. Restoring the topic
  brings its pages back on the next Apply changes. A topic with pages can't
  be deleted from the trash for good. Its slugs stay reserved while it is in
  the trash, so a new topic can't take over its old URLs.
- An address change (topic slug edited or translated) makes the new path
  current and keeps the old row, which then redirects. Going back to an old slug makes that row
  current again. Two pages that would share an address are reported as
  conflicts and the second one is skipped.

## Old URLs keep working

The slug table maps every path ever issued to its page, so:

| Change | The old URL answers |
| --- | --- |
| Topic slug edited | 308 to the current slug |
| City removed | 308 to its county's page for the topic, else the state page |
| County removed | 308 to the state page |
| State removed | 308 to the equivalent `/search` URL |
| Topic moved to the trash | 308 to `/search` with the old query and region, unless an admin set a target |
| Page set to `off` | 404, or 308 when an admin set a target |
| Nothing sensible to point to | 404 (the App Router cannot answer a page with 410) |

Redirects use `permanentRedirect()` (308; `redirect()` gives a temporary 307).
Redirects never chain: when a page retires or a slug changes, every target
that pointed at it is recomputed. Editing a live slug shows the admin a
warning that its ranking moves to the new URL, with a short dip.

## Page copy

Four fields: SEO title, meta description, H1, intro. Each is filled from the
first layer that has it:

1. the topic override (`copy` on the topic),
2. the Resource Directory template (`landingPages.templates`, the "Landing
   Page SEO template" group on the Landing Pages tab),
3. the built-in default for the locale (`defaults` in
   `public/locales/<locale>/landing-pages.json`). The default intro asks to
   call `{phone}`, the tenant's number.

| Variable | Value |
| --- | --- |
| `{topic}` | the topic's name in the page locale |
| `{location}` | the region's display name in the page locale: "Pierce County" / "Condado de Pierce", "Tacoma, WA" |
| `{state}` | the state's name |
| `{name}`, `{phone}`, `{email}` | the tenant values ([template-tags.md](template-tags.md)) |

A known tag with no value becomes empty; unknown tags and `{{…}}` are left as
typed. The logic is `features/landing-pages/lib/copy.ts` (`pickCopy`,
`fillCopy`, `regionDisplayName`), tested in `tests/landing-pages-copy.test.ts`.

**Region names** come from the `region` patterns in the same locale file
(`"county": "Condado de {{name}}"`, `"place": "{{name}}, {{state}}"`), so every
locale works without data entry. The index name's state suffix is dropped
("Pierce County, WA" → "Pierce"); only names ending in "County" use the
pattern, so parishes and boroughs keep their name. State names stay in
English. The strings were machine-translated with `npm run sync-translations`
and the county patterns then corrected by hand; where the local word was
uncertain the English "County" is kept. The default copy of head-final
languages (Japanese, Korean, Chinese, Cantonese, Hindi, Gujarati, Nepali,
Odia) is written place first ("King 카운티의 돌봄"); machine translation had
swapped topic and place. `tests/landing-pages-locales.test.ts` checks that
every locale has every English string with the same `{{tags}}`.

**Translation.** Templates are written in English. Saving them queues the
`translate` job like other Resource Directory texts
(`AUTO_TRANSLATED_STRING_PATHS`). The job masks every single-brace tag before
sending text to the engine and restores it afterwards (`lib/templateTags.ts`,
lenient about sentinels the engine mangles); a tag the translation dropped is
appended. Clearing an English template clears it in every locale, so all
locales fall back to their built-in text together. Topic copy is translated
by `translateLandingTopic` the same way, and emptying an English topic field
empties it in every locale too (the save queues the job with the emptied
fields; a run without fields never clears). Pages have no copy of their own:
across hundreds of pages, per-page text would rarely be kept up.

**Admin.** The group is "Landing Page SEO template" on the Landing Pages tab
and on each topic. Only super-admins see and edit the four fields: field
`access` (`create`, `update`: `superAdminAccess`, `copyFields.ts`) drops a
write from anyone else, and `LandingCopyField` renders nothing for them.
Everyone else sees the Google preview and a note (`LandingCopyNote`) that
Connect211 sets the text, that changing it can hurt rankings, and to email
support@connect211.com to request a change.
Super-admins see the variables help in the same place.

Every copy field (templates and topic) shows what it inherits
as a greyed placeholder and where it comes from; a filled field says what it
overrides, with **Use inherited** to clear it. A row of variable chips under
each field inserts a tag at the cursor (at the end when the field is not
focused). Title and description show the
length with sample values filled in, against about 60 and 155 characters. A
Google-result preview follows each group, built from the form's unsaved
values. It uses a sample page: a live county page
of the topic if there is one, else any live page, else a selected region. The
preview reads `GET /api/landing-pages/admin/copy-context` (inherited layers,
tag values, the sample page's site path; `src/payload/services/landingCopy.ts`).

The result count is never put into copy, because a title that keeps changing
keeps moving the ranking.

## Page list and editor

**List** (`/admin/collections/landing-pages`, scoped by the tenant selector):
columns label, topic, level (state, county, city), status, result count,
visibility (Indexed, Not indexed, Redirects), redirect target and URL (the current URL in the default locale with a link, and how many
languages have one; the cells of one render share one query). Search matches the label and the region name; the
standard filters cover topic, level, status and result count (equals 0).
**Export CSV** downloads every page of the selected tenant with its current
URL in each locale (`GET /api/landing-pages/admin/export`).

**Editor:**

- URLs: the current URL in every locale with **Open page**, and the old URLs
  that redirect to it.
- Status: super-admins and support switch a page between Live and Off, one at
  a time or with bulk edit. Retired is set and cleared only by Apply changes;
  the API refuses it.
- Region slug: read-only. It is set when the page is generated and never
  changes, so a page's ranking never moves because of it.
- History: Payload versions (up to 50 per page). Pages written by the
  generation job get a version only once someone edits them.

## The page

`[locale]/(rest)/[topic]/[place]/page.tsx`, rendered on the server for every
request. It runs no AI classification or prediction, and it never redirects
to add coordinates (an area search needs none).

- **Unknown paths:** before any lookup, `couldBeLandingPath`
  (`server/landing-data.ts`) checks that both segments are slugs and that
  the first is a topic slug some address of the tenant ever had in any
  locale (`listLandingTopicSlugs`: current and old, each with its topic,
  one cached list per tenant). Anything else is a 404 with no lookup and no cache entry of its
  own, so made-up two-segment paths (bots, typos) cost nothing per path.
- **Another locale's address:** the language switcher keeps the path and
  swaps the locale prefix, so switching from `/es/bancos-de-alimentos/…`
  asks English for `/bancos-de-alimentos/…`. A path the locale never had
  but another locale has (current or old) resolves through that page
  (`findSlugElsewhere`, current addresses first) to the page's own path in
  the locale, as a 307 (`temporary`): a guess, not a move, so browsers do
  not keep it. The hub and the HTML sitemap's topic pages do the same with
  the topic slug (`topicSlugTarget`, `lib/hub.ts`).
- **Lookup:** `getLandingPage`
  (`features/landing-pages/server/landing-page-data.ts`) resolves the path
  through `getLandingResolution` (cached, see Caching). A redirect is a 308
  that keeps the visitor's refinements, merged into the target's query
  string when the target is a `/search` URL (`redirectHref`); `gone` and
  `not-found` are 404s.
  The page and its metadata share the lookup (React `cache`).
- **Resolution cost** (`resolveLandingPath` over `PayloadLandingStore`,
  `src/payload/services/landingPages.ts`), uncached: the slug by its unique
  `(tenant, locale, path)` index, the page by id (read once, shared by every
  step), then three reads in parallel (the topic, the page's current slugs,
  the topic's live pages in the state plus its state pages, with those
  pages' current slugs). Queries select only the columns they use. About
  6–9 ms locally for state, county and city pages; the result is then
  cached for a day. The state's pages with their slugs (`nearby`, the
  "other regions" links) are the same for every page of a topic and state,
  so the CMS caches them once for all of them (`landing_nearby`, see
  Caching): a crawler walking a state's pages reads them once, not once per
  page.
- **Metadata:** title and description from the copy; canonical pointing to
  itself on the canonical host (`appConfig.canonicalHost`, else the request
  host); hreflang for every locale the page has among the languages for
  search engines, plus `x-default` (the default locale, when it is one of
  them), from `landingAlternates` (`lib/seo.ts`). In any other locale the
  page is `noindex, nofollow` with no hreflang (`landingMetadata`).
- **Header** (`LandingHeader`, above the results list): breadcrumbs Home ›
  Topic › State › County › City, the H1 and the intro. The breadcrumbs are
  also a schema.org `BreadcrumbList` (`breadcrumbJsonLd`). The topic crumb
  links to the hub.
- **Results:** `landingBaseParams` (`lib/search.ts`) writes the topic's
  search plus a region search on the page's region
  ([area-search.md](area-search.md)) as `/search` URL parameters with
  `buildSearchUrl`, so the search is the one a visitor would run and shares
  its cache keys. From there it is the `/search` pipeline:
  `liftSearchRequest` → `toFindResourcesQuery` → `withAreaSettings` →
  `findResources`, then `SearchResultsProvider` and `SearchPageShell`, with
  map pins as on `/search`. The count job builds the search the same way.
  `?page=n` paginates, and each page has its own canonical (`?page=n`). A
  page past the last one (`?page=9999`) is a 404, so an empty page is never
  indexed; when the search itself fails, the page renders with no results
  instead.
- **Other regions** (`LandingPlaces`, below the results, with or without
  results): "Search for services in other regions", grouped by
  `landingAreas` (`lib/areas.ts`) from the topic's live pages:

  | Page | Groups |
  | --- | --- |
  | State | Counties in the state (its cities when it has no county pages); other states |
  | County | Its cities; other counties in the state |
  | City | Other cities in its county (in the state, for a city outside any county) |

  Groups without links are left out, and so is the section when none has
  any.
- **Location:** the location field shows the page's region. The page passes
  `fixedLocation` to `SearchStateSync`, so the visitor's location cookies
  are never changed.
- **Refining:** only `page`, `sort`, `age`, `distance` (miles past the
  region's outline; the plain page is "Area only") and `filters` are read
  from the query string; anything else in it is ignored. `FixedSearchProvider`
  (`features/search/context/fixed-search-context.tsx`) gives the results'
  controls the page's search, and a control's `/search` URL comes back to
  the page as a query string while the search is still the page's own
  (`toLandingHref`); a different search goes to `/search`. A refined
  variant (anything but `page`) is `noindex, follow`, with its canonical on
  the plain URL. Metadata only ever adds `noindex`: a deployment that
  blocks crawlers keeps its `noindex, nofollow`.
- **No results:** the usual no-results card, which shows the tenant's phone
  number; the rest of the page is unchanged.
- **Bot protection:** `protectPage` before any data fetch, like other
  directory pages ([bot-protection.md](bot-protection.md)).

### Topic hub

`[locale]/(rest)/[topic]/page.tsx`: `/{topic-slug}` (the topic crumb's
link) shows the topic's services across the whole tenant. It redirects only
an old slug of the locale to the current one (308) and another locale's slug
to the locale's own (307).

- **Data:** `getLandingHub` (`server/landing-page-data.ts`) finds the
  topic's live pages in the locale in the cached page list (`hubPages`,
  `lib/hub.ts`) and takes the topic's search and name from one of them
  (`getLandingResolution`, cached). A slug that is not current in the
  locale goes through the topic-slug list (`topicSlugTarget`): an old slug
  of the locale is a 308 to the current one (the HTML sitemap's topic pages
  too), another locale's a 307. An unknown slug, or a topic with no live
  page in the locale, is a 404.
- **Results:** the same pipeline as a page (`getLandingResults`), with the
  topic's search and no region. The location field is empty
  (`fixedLocation` with no location, so a saved location is not shown);
  refining works as on a page.
- **Links:** "Search for services by region": the topic's top-level pages
  (states, else counties, else cities). With one state, its counties (or
  cities) too.
- **SEO:** H1 and breadcrumbs (Home › topic, also as `BreadcrumbList`),
  title `{topic} | {brand}`, a canonical pointing to itself, hreflang to the
  topic's slug in each of the languages for search engines, `noindex,
  follow` when refined, `noindex, nofollow` in another locale. The hub is
  not in the sitemaps; the pages' breadcrumbs link to it.
- **Analytics:** none of its own; searches from it are ordinary search
  events.

The page labels (Home, the area headings) are in
`public/locales/<locale>/landing-pages.json` under `page`, in every locale
(machine-translated; "Home" from "Home page", so it does not read as
"house"). A locale missing one uses English.

Home page topic cards are unchanged; they still open `/search`.

## Languages for search engines

Landing pages exist in every locale the tenant has on, which multiplies the
URLs crawlers fetch. **Languages for search engines**
(`landingPages.indexedLocales` on the Landing Pages tab; super-admins and
support) picks the locales search engines are pointed to. Default English;
empty means the tenant's default locale. It applies to:

- the XML sitemap: URLs and `hreflang` alternates of those locales only;
- the pages', hubs' and HTML sitemaps' `hreflang`: those locales only;
- the HTML sitemap: indexable in those locales; in another locale it lists a
  selected locale's pages with `noindex, follow`;
- landing pages and hubs in another locale: `noindex, nofollow`, no
  `hreflang`. They still work for visitors (the language switcher).

It is read from the app config (`appConfig.landingPages.indexedLocales`),
so a change reaches pages and sitemaps with the config cache, without moving
the landing-pages version. Crawlers drop already-known URLs of other
locales gradually, as they see the `noindex`.

## Sitemaps

**XML.** `/sitemap.xml` is a sitemap index pointing to
`/sitemaps/landing-{n}.xml` files of up to 10,000 URLs each
(`src/app/sitemap.xml/route.ts`, `src/app/sitemaps/[file]/route.ts`,
builders in `features/landing-pages/lib/xmlSitemap.ts`).

- One URL per listed page and locale among the languages for search engines
  (pages coverage hides are left out). Each lists those locale versions of
  its page as an `xhtml:link rel="alternate" hreflang` entry, plus
  `x-default` (the default locale's version, when the default locale is one
  of them).
- `lastmod` is the later of the page's and its current slugs' `updatedAt`:
  slug or copy changes, never changing results. Each file in the index has
  the latest `lastmod` of its URLs.
- URLs are on the canonical host, like the pages' canonical tags.
- Landing files are served (otherwise 404) when the host serves landing
  pages, search engines may index it (`shouldBlockCrawlers`: the deployment
  allows them and the Tenant is not `noindex`), and it has at least one live
  page. The CMS role never serves them. Both paths skip the proxy, like
  `robots.txt`, so `sitemaps` and `sitemap` are reserved topic slugs.
- The index also lists `/sitemaps/resources-{n}.xml`, the resource pages
  ([resource-sitemap.md](resource-sitemap.md)), after the landing files. Those
  do not need the landing-pages flag, so a host with resource files and no
  landing pages still serves `/sitemap.xml`, listing only them.
- Between them, `/sitemaps/guides-{n}.xml`: the ready-made guide pages
  ([guides.md](guides.md#guide-pages)), in the same languages for search
  engines. They need the guides flag, not the landing-pages one.
- `robots.txt` adds a `Sitemap:` line when the host serves an index.
- Built per request from the cached page list (`landing_sitemap`, see
  Caching), with `Cache-Control: public, max-age=21600` (six hours: they
  change only on Apply changes, an admin edit or the nightly resource
  refresh).

**HTML.** `/sitemap` in each locale (`[locale]/(rest)/sitemap/page.tsx`,
tree in `lib/htmlSitemap.ts`). This page is how crawlers and people find the
landing pages, and links between the landing pages lead to the rest.

- **Footer link** on every page while the flag (or printable guides,
  whose pages close the sitemap: [guides.md](guides.md#guide-pages)) is on
  and the Tenant is not `noindex`. Its label is `footer.sitemap` in `common.json`, not the CMS
  footer menu.
- **Layout:** each topic, A–Z, as a heading over its places, every link
  visible (no collapsed sections): its states, then counties A–Z with their
  cities indented under them, as on a topic's own sitemap page. A state
  without a page is a heading without a link. Cities whose county has no
  page come last.
- **Size:** past 2,000 links in a locale (`HTML_SITEMAP_LINK_LIMIT`),
  `/sitemap` lists the topics only, and each topic gets
  `/sitemap/{topic-slug}`. Those pages always exist, but they are only
  linked once the page splits.
- **SEO:** indexable in the languages for search engines, with a canonical
  pointing to itself and hreflang to those of them that have pages (topic
  pages: the topic's slug in each).
- **Another locale, or one without pages,** lists the pages of a language
  for search engines (the default locale first, else the default locale's
  pages), so the footer link never leads to a 404. That variant is
  `noindex, follow`.
- **404** when the host serves no landing pages or has none at all.
- **Data:** built from the cached page list (`landing_sitemap`, see Caching).
- Metadata only ever adds `noindex`. A deployment that blocks crawlers keeps
  its `noindex, nofollow`.

**Scale.** `tests/landing-pages-sitemap-scale.test.ts` builds both sitemaps
for 36,000 pages in two locales (72,000 URLs): 8 XML files, each URL in
exactly one, each file far below the protocol's 50,000 URLs and 50 MB, a new
page never moving earlier ones to another file, and the HTML sitemap split
by topic, each step well under a second. The page list it is built from
(`listLandingSitemap`: three queries, narrow columns) took 41 ms for 1,332
pages locally, so about a second and 8 MB of JSON at that size. It runs only
when the version changes (or after a day) and is then served from Redis and
memory (`landing_sitemap`, 64 MB in memory). A topic page of the HTML
sitemap lists all that topic's pages: about 12,000 links in the test.

## Caching

| Value | Where | Key | TTL |
| --- | --- | --- | --- |
| Version (any change to the tenant's topics, pages or URLs) | memory | `landing_version:<tenant>` | 1 min |
| Resolved page | Redis + memory | `landing_page:<tenant>:<locale>:<hash of version and path>` | 1 day; a new version is a new key |
| Live pages per locale (hub, sitemaps) | Redis + memory | `landing_sitemap:<tenant>:<hash of version>` | 1 day; a new version is a new key |
| Topic slugs ever used, per locale, with their topic (unknown-path check, old hub slugs) | Redis + memory | `landing_topic_slugs:<tenant>:<hash of version>` | 1 day; a new version is a new key |
| Topics by taxonomy codes and places by region id, for `/search` titles and canonicals ([seo.md](seo.md)) | Redis + memory | `landing_search_map:<tenant>:<locale>:<hash of version>` | 1 day; a new version is a new key |
| A topic's live pages in a state, with their paths in a locale (the "other regions" links, read by the CMS when it resolves a page) | Redis + memory, in the CMS | `landing_nearby:<tenant>:<locale>:<hash of version, topic, state>` | 1 day; a new version is a new key |
| Landing-page search results | Redis | `search_results:…` (shared builder) | 24 h, written by the page (the count job reads them but never writes) |
| Landing-page map pins | not written (read only, like other pins) | `search_pins:…` | |
| XML and HTML sitemaps | built per request from the page list above | | XML: HTTP `max-age` 6 h |
| Region lists for the picker | Redis | state, type | 1 day |

The HTML of a page is not cached by a CDN, because a page served from the CDN
would skip the Arcjet check. New memory caches need a `MEMORY_CACHE_LIMITS`
entry ([caching.md](caching.md)).

**When the CMS fails.** The version is asked from the CMS once a minute per
instance. If that fails, the last known one is used (`withLastKnownVersion`,
`server/landing-data.ts`; kept in memory and in Redis as
`landing_version_last:<tenant>` for a day), so every page, sitemap and topic
list already in Redis keeps working, and the CMS is asked again a minute
later. A page not in Redis yet still needs the CMS and answers a 500, which
crawlers retry. This covers an outage of up to about an hour: the app config
and tenant every page needs are cached for an hour, and once they expire all
pages fail until the CMS is back.

## Count job

`warmLandingPages` (`src/payload/jobs/warmLandingPages.ts`, service
`src/payload/services/landingPagesWarmup.ts`) runs in the CMS process on the
`landingPages` queue. It counts results for coverage; it no longer warms the
search cache (warming a seventh of the pages each night saved few searches,
since a cached search lasts 24 hours, and cost one search per page).

- **When:** nightly at 03:30 for every tenant with the flag on, and for one
  tenant after each generation run (Apply changes queues it) or when an
  admin presses **Recount results**. Norse-API has no import-finished signal
  (the data is published by Dagster), so there is no automatic run after an
  import: Recount results is how to pick up new resources before the night.
- **Which pages** (`pagesToCount`, `features/landing-pages/lib/recount.ts`,
  tested in `tests/landing-pages-warmup.test.ts`): every count is a search
  on Norse-API and Elasticsearch, which serve visitors too, so a run counts
  only what it needs.

  | Run | Pages counted | Search |
  | --- | --- | --- |
  | Nightly | a slice per tenant: every page never counted, then the pages counted longest ago, up to `1 / LANDING_RECOUNT_DAYS` of the tenant's live pages (default 7: each page again within a week, about the same load every night) | a visitor's cached search when there is one |
  | After Apply changes | only pages never counted; the others keep their stored count | a visitor's cached search when there is one |
  | Recount results | every live page | always a fresh search |

- **What:** for each page it builds the page's search with
  `landingSearch` (`features/landing-pages/server/landing-search.ts`), the one
  builder the route uses too, in the tenant's default locale, and runs its
  first page of results. It reads the key the page reads
  (`search_results:…`) but never writes it (`cacheWrite: false` on
  `findResources`). The page writes its own searches for 24 h
  (`LANDING_SEARCH_TTL`); a page's first visit of the day runs its search.
- **Load:** `LANDING_WARMUP_CONCURRENCY` pages at a time (default 10), one
  search each, so a run keeps at most that many requests on Norse-API and
  Elasticsearch. Tenants run one after another. At about 300 ms a search,
  30,000 pages take about half an hour at 10; the nightly slice is a
  seventh of that by default.
- **Count:** `resultCount` and `countedAt` are written straight to `lp_pages`,
  not through Payload. A Payload update would bump `updatedAt`, which would
  move the sitemap `lastmod` and the cache version every night. Counts never
  change a page's status or copy. After counting, the job stores the pages'
  coverage decisions (`updateLandingCoverage`, see Coverage) from the stored
  counts of every live page, counted in this run or before.
- **Recount results** is queued only when none of the tenant's count runs
  is waiting or running (`queueLandingRecount`), so pressing it twice runs
  one count.
- **Failures:** a failing page is logged (`Landing page warm-up failed`) and
  skipped; the run goes on. The output has `tenants`, `pages` (counted in
  this run), `warmed` (counted), `zeroResults` and `failed`.
- Count searches are not counted in the search metrics.

The page list shows **Results** and **Counted** as sortable columns. **0
results** above the list filters it to `resultCount = 0` (it shows in
Filters), and **Export CSV** includes `result_count` and `counted_at`. The
summary card shows when pages were last counted.

## Coverage

Pages with few results can be kept out of search engines, and visitors of
city and county pages with too few results can be sent to a bigger area.
Both follow the stored result count (`resultCount`, see Count job), never
a count taken on the request.

**Settings** (Landing Pages tab → Coverage; super-admins and support edit
them, tenant admins see them read-only):

| Field | Default | Meaning |
| --- | --- | --- |
| `landingPages.indexMinResults` | 0 | A page with fewer results is `noindex` |
| `landingPages.redirectMinResults` | 0 | A city or county page with fewer results redirects to a bigger area |

0 is off (the fields take no negative numbers). A page not counted yet
behaves normally.

**Rules** (`planCoverage`, `features/landing-pages/lib/coverage.ts`, pure,
tested in `tests/landing-pages-coverage.test.ts`), per live page:

1. **Redirect:** a city or county page under the redirect minimum goes to
   the nearest live page of the same topic that is not under it: its county,
   then its state. A county without a page, or one that is not live, is
   skipped. With no such page the page stays (a thin city page beats a thin
   state page). State pages never redirect. A target is never itself
   redirected, so redirects never chain.
2. **Not indexed:** a page that does not redirect and is under the indexing
   minimum.
3. **Listed:** every other page.

| Visibility | Visitors | Search engines | XML sitemap, hub, links between pages |
| --- | --- | --- | --- |
| `listed` | the page | indexed | listed |
| `noindex` | the page | `noindex, follow` | left out |
| `redirect` | 307 to the bigger-area page, `?from=<place slug>` | 307 (temporary, so the city address is checked again later) | left out |

- A hidden page is still a breadcrumb of its children, as text without a
  link (and a `BreadcrumbList` item without `item`).
- The HTML sitemap only lists listed pages; a topic with none drops out,
  and its `/sitemap/<topic>` and topic hub are 404s.
- The redirect drops `page` and keeps the filters. It is resolved after an
  old address's 308 to the current one, so it never replaces it.
- A retired page whose target is a redirecting page answers its 308, then
  the target's 307.

**Stored decisions.** `updateLandingCoverage`
(`src/payload/services/landingPagesCoverage.ts`) computes every live page's
decision and writes the changed ones (`visibility`, `coverage_target_id`,
`coverage_hops`) with a new `updated_at`, which moves the version, so pages,
sitemaps and the hub follow within a minute. After the nightly count it
leaves `updated_at` alone (`touch: false`): moving the version would throw
away every cached page, "other regions" list and sitemap of the tenant each
night, so those decisions reach them when the entries expire (a day at
most) or at the next real change. It takes the tenant's generation lock. It
runs:

- after each count run (new counts; Recount results and the count after
  Apply changes move the version);
- after each generation run (revived pages may carry an old decision; new
  pages start listed);
- when a minimum is saved (`updateLandingCoverageAfterChange` on Resource
  Directories, with the saved values).

**Bigger-area alert.** The page a visitor is redirected to reads `from`
(`getLowResultsNotice`, `server/landing-page-data.ts`). It shows the note
only when `topic/from` really redirects to this page, so a made-up `from`
shows nothing: "We couldn't find {topic} in {place}, so we're showing
results for {area}." (`page.lowResults` in `landing-pages.json`, every
locale; machine-translated, the placeholder order fixed by hand where it
came out wrong). It is dismissible, and `from` is not a refinement, so the
canonical leaves it out. See Analytics for the event.

**Impact line.** Under the minimums, `LandingCoverageImpact` shows how many
live pages the typed values would leave unindexed or redirect, from the
stored counts (`GET /api/landing-pages/admin/coverage-impact?tenantId=&index=&redirect=`).

### Coverage email

Landing Pages tab → Coverage → Coverage email (`landingPages.coverageEmail`;
tenant admins edit it):

- **Recipients:** up to 20 addresses (table `rds_lp_email_recipients`). No
  recipients, no email.
- **List pages with fewer results than** (`minResults`, default 1).
- **Frequency:** daily, weekly (Mondays) or monthly (the 1st).
- **Send report now** (`LandingCoverageEmailSend`,
  `POST /api/landing-pages/admin/coverage-email` `{ tenantId }`): sends the
  email to the saved recipients at once, whatever the frequency. It is
  disabled while the form has unsaved edits or no recipients, and leaves
  `lastSentAt` alone, so the scheduled email still goes out.

`sendLandingCoverageEmails` (`src/payload/jobs/sendLandingCoverageEmails.ts`,
service `landingPagesCoverageEmail.ts`) runs hourly on the `landingPages`
queue and does work only in the 04:00 America/New_York hour, after the 03:30
count (Payload's scheduler has no time zone). Queue it with `{ force: true }`
to send today's due emails now. `lastSentAt` (hidden, written with SQL so
the directory's hooks do not run) stops a second send on the same New York
date. Without `SENDGRID_API_KEY` in production it sends nothing.

The email is in English. It lists the live, counted pages under the minimum,
grouped by topic and sorted by place, each with its count, a link to the
page in the default locale and, when the page redirects, where visitors go.
Past 200 rows (`COVERAGE_EMAIL_ROWS`) the body lists the first 200 and a CSV
of all of them is attached. When no page is under the minimum it still
sends: "all pages have at least N results". It ends with a link to the
Resource Directory in the admin.

## Analytics

Landing-page analytics come from Umami only. Search events (`search_text`,
`search_taxonomy`, `search_hybrid`) and the zero-results event
(`search_zero_results`) carry:

| Field | Value |
| --- | --- |
| `surface` | `landing` on a landing page, `search` everywhere else |
| `landingPageId` | the landing page's id (landing only) |
| `locale` | the page's locale |

Funnels and searches can then be split by surface and by page. The landing
page marks itself with `LandingAnalytics` (`landingPageIdAtom`, cleared when
the visitor leaves), so a search started from its search bar or dialog
reports `surface: landing`. `ResultsEvents` takes the page id as a prop. The
payload is built by `searchSurfacePayload` in
`src/app/(app)/shared/lib/analytics.ts`.

**Low-results redirect.** `landing_low_results_redirect` is sent once by the
bigger-area page a visitor was redirected to (`LandingLowResultsNotice`),
then `from` is removed from the address so a reload does not count again:

| Field | Value |
| --- | --- |
| `surface`, `landingPageId`, `locale` | as above, for the page shown (the bigger area) |
| `topic` | the topic slug in the locale |
| `fromPlace`, `fromLevel` | the place slug and level (`place`, `county`) of the page with too few results |
| `toPlace`, `toLevel` | the same for the page shown |
| `hops` | 1 (city → county, county → state, city without a county page → state) or 2 (city → state) |
| `fromCount` | the stored result count of the page with too few results |
| `minimum` | the redirect minimum in force |

No tenant field (each tenant has its own Umami site) and nothing about the
visitor.

Google Search numbers (impressions, clicks, position) are not imported; read
them in Google Search Console.

## End-to-end tests

Two Playwright specs, for tenants with a `landingPages` fixture
(`e2e/fixtures/tenants.ts`: today WA211 dev, with
`food-pantries-banks`). The data they need is the WA211 set: every
topic-card subtopic, the 39 counties and about 30 cities.

- `e2e/landing-pages.spec.ts` (project `landing-pages`): finds the topic's
  state, county and city pages in its HTML sitemap (`/sitemap/<topic>`), so
  it follows the live pages. Each level renders with its H1, title, topic
  crumb, self canonical and hreflang (the state page with results and
  links to other regions); the topic crumb opens the hub; English asked for
  the Spanish slug is a 307 to the English page; a refined variant is
  `noindex` with its canonical on the plain URL; `?page=9999` and an
  unknown topic are 404s; `/sitemap.xml` is a 404 on dev hosts (no
  `NEXT_PUBLIC_ALLOW_SEARCH_ENGINES`) and a sitemap index on prod. On dev
  the tenant's `seo.noindex` must be off: the deployment already keeps dev
  out of search engines, and the tenant flag would turn landing pages off.
- `e2e/cms/landing-pages.spec.ts` (project `cms`, dev CMS only): finds pages
  through the admin REST API as the super-admin, then requests them on the
  public host: a retired city page is a 308 to a live page, an old address
  a 308 to the current one, and a city and a county page under the redirect
  minimum a 307 to their bigger area with `from`, where the notice shows and
  the canonical leaves `from` out. A test skips when the tenant has no page
  in that state (no retired city page, or no redirect minimum set).

Run locally against a production build:
`E2E_TENANT_KEY=WA E2E_BASE_URL=http://localhost:3000 npm run test:e2e:landing-pages`;
the CMS spec also needs `E2E_CMS_BASE_URL` and a local
`test-cms-admin-dev@c211.io` super-admin with `TEST_CMS_PASSWORD`.
