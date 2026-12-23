# Printable guides

Ready-made printable lists of local services, built from guide templates a
tenant admin defines in Payload. A visitor picks a guide, confirms their
area and downloads a fresh PDF, without signing in (HLC211 milestone 3,
"Configurable Prebuilt Templates").

Guides are not printable directories (`docs/printable-directories.md`):
those are built and branded by an organisation's signed-in user. Guides are
the 211's own and need no account.

Status: the CMS part, the Norse-API endpoint, the public app (Guides
page, home page section, guide dialog, share links) and ready-made guides
are built, with an indexable page per ready-made guide. The UX proposal is
in the "Printable Guides — UX Proposal" doc.

## Resolving a guide

Norse-API's `POST /printable-guides/public/preview` (Norse-API
`docs/printable-guides.md`) takes a template's sections and searches, the
area and the locale, and returns each section's resources in the printable
directory preview shape. It stores nothing: templates stay in Payload. Every
source runs as a search in the area, sections are filled in order, a
resource is kept only in the first section that has it when
`removeDuplicates` is on, and each section's limit applies after that.
Results come nearest first: from the area's centroid (Norse-API's region
summary), after the tenant's pinned resources (unless its pinned mode is
`ignore`).
Client: `printableGuidesPublicApiClient` in `src/lib/api/clients.ts`.

## Where it's configured

Everything is hidden until a super-admin or support user turns on
**Resource Directory → Feature Flags → Enable Printable Guides**
(`featureFlags.enableGuides`).

### Resource Directory → Guides tab

| Field                                        | Default         | Meaning                                                                                          |
| -------------------------------------------- | --------------- | ------------------------------------------------------------------------------------------------ |
| `guides.homePlacement`                       | `below_topics`  | `below_topics`, `above_topics`, or `hidden` (Guides page and menu link only).                    |
| `guides.homeLayout`                          | `carousel`      | `carousel` (picture cards, three at a time, arrows and swipe) or `grid` (compact cards, all at once). |
| `guides.homeLimit`                           | 4               | Guides in the home page section: the first ones in order.                                        |
| `guides.showInHeaderMenu`                    | on              | Adds "Guides" to the header menu.                                                                |
| `guides.texts.heading` / `intro`             | empty           | Localized; the Guides page and home section use built-in text when empty.                        |
| `guides.texts.organizationLink`              | empty           | Localized text of the link to printable directories.                                             |
| `guides.showOrganizationLink`                | off             | Shows that link (needs printable directories on).                                                |
| `guides.regionSource`                        | `landing_pages` | Areas visitors can choose: the Landing Pages tab's regions, or `custom`.                         |
| `guides.regions`                             | empty           | The custom list, picked with the landing pages `RegionPickerField`.                              |

The tab starts with a summary of the tenant's guide templates
(`GuideTemplatesSummary`) linking to the collection.

The three texts are translated by the Resource Directory translation job
(`GUIDE_TEXT_PATHS` in `src/payload/jobs/translate.ts`, and
`AUTO_TRANSLATED_STRING_PATHS` for change detection). They sit in their own
`texts` group so the job saves only them. A text emptied in English is
emptied in every locale.

### Guide templates collection

`guide-templates` (admin group "Guides"), scoped to a tenant by the
multi-tenant plugin, `orderable` (drag rows in the list; the order is the
`_order` field). Access: super-admin, support and the tenant's admins.
The former "Show on home page" checkbox is gone; its columns are dropped
after release by
`migrations/postgres/destructive/20261218_074446_remove_guide_show_on_home_destructive.ts`.

| Field                  | Notes                                                                                         |
| ---------------------- | --------------------------------------------------------------------------------------------- |
| `name`                 | Localized, required. Built around a situation or audience, e.g. "Keeping your home".          |
| `slug`                 | Localized. The guide part of its pages' addresses (`food-help`); filled from the name, editable, unique per tenant and locale. See "Guide pages". |
| `oldSlugs`             | Hidden. Slugs the guide had before, in any locale; they redirect. |
| `status`               | `draft` / `published`; only published guides are shown.                                      |
| `description`          | Localized, one line on the card.                                                              |
| `image`                | Optional `tenant-media` upload for the Guides page card.                                      |
| `removeDuplicates`     | On: a resource is listed only in the first section that has it.                              |
| `defaultMaxPerSection` | 25; a section's `maxResources` overrides it.                                                  |
| `sections[]`           | `heading` (localized, required), `description` (localized), `maxResources`, `sources[]`.      |
| `sections[].sources[]` | `label`, `queryType` (`taxonomy`/`text`), `query`, `kind` (`subtopic`/`suggestion`/`custom`), `ref`. |
| `readyMadeAreas`       | Counties and cities where the guide is listed ready to download (`RegionPickerField`).        |

No slug: templates are referenced by id.

**Adding sources.** Under each section, "Add sources" (`GuideSourcePicker`)
offers the same choices as Add topics on the Landing Pages tab: topic-card
subtopics, search suggestions (both from `listTopicSources`) or a custom
query. Each becomes a source row holding a copy of its search; the picker
is the only way to add rows (Payload's own add-row button is hidden), and
`kind` is read-only and `ref` hidden. A source copied from a subtopic or
suggestion shows a warning with "Re-copy from source" when its search
differs from the original's or the original is gone
(`GuideSourceStatus`, using `sourceStatus`); nothing changes by itself. The
Resource Directory is read once per tenant for all of them
(`useDirectorySources`).

**Translation.** Saving in English queues `translateGuideTemplate` (queue
`translation`) with the texts that changed: `name`, `description`, and each
section's `heading` and `description` by row id (`changedGuideTexts`). The
job translates them into the tenant's other locales with Google, protecting
template tags like the landing topic job, and saves each locale's sections
whole, keeping that locale's untouched texts (saving an array in one locale
replaces that locale's values in every row).
Afterwards it puts back the editor's `updatedAt` and deletes the versions
its updates created (`hideTranslationWrites`), unless someone saved
meanwhile: otherwise an open edit view shows "Document modified" on its next
edit, and every save would use one version per locale of the 50 kept.
So a template's `updatedAt` does not move when translations land: caches of
guide data must not use it alone as their key.

## Public app

Everything here needs `featureFlags.enableGuides`; `AppConfig.guides`
(`buildGuidesConfig` in `shared/utils/buildAppConfig.ts`) carries the flag,
the tab's settings and the texts in the page's locale, else English.

- **Guides page** `/{locale}/guides` (`[locale]/(rest)/guides/page.tsx`, 404
  when guides are off): heading, intro, every published guide as a picture
  card in the collection's order, and the organization link. `guides` is a
  reserved landing topic slug. A card's image is drawn whole as an icon on
  a tinted band when it is an SVG or at most 256 px wide (a topic icon),
  else as a cover photo (`GuideImage.icon`, `guideImage()` in
  `src/payload/services/guides.ts`).
- **Home page**: `GuidesHomeSection`, above or below the topics
  (`homePlacement`; the new home layout has no topics, so it goes below the
  hero), as a carousel or a grid (`homeLayout`). It shows the first
  guides in the collection's order, up to `homeLimit`, and "See all guides"
  when there are more.
- **Header**: a "Guides" link when `showInHeaderMenu` is on.
- **Guide dialog** (`GuideDialog`): the visitor picks an area from the
  tenant's list (`AreaPicker`: a search field over the areas grouped as
  states, counties and cities, filtered in the browser, accents ignored;
  remembered in `localStorage` as `guide-area`) and downloads the PDF. "Customize" shows
  the sections (all ticked), the language of the guide (the page's by
  default) and the layout: the printable directories' templates, phone book
  (`line-listing`, default: address and phone, two columns), contact card
  (`summary-listing`: hours, phone, address, website and email, two
  columns) or full profile (`full-listing`: description and service details,
  one column). The layout only changes the PDF, so Download again and Print
  use the current one without making the guide again; a share link, a
  ready-made chip and a guide page's Download use the phone book. Making a guide takes a few seconds, shown as a loading state;
  then the dialog offers Download again, Print and Copy link. Print is only
  offered once the guide is made. Its tab opens on the click, with a waiting
  message until the PDF is ready (see
  [printable-directories.md](/docs/printable-directories.md#pdf-preview--download--print)).
- **Share links**: `/guides?guide=<template id>&area=<region id>` (any page
  with the provider) opens the dialog with that area; closing it drops the
  params.
- **Default area**: the share link's, else the visitor's last pick in the
  dialog, else the area of their saved search location (see "Ready-made
  guides"), else the state when the tenant's areas are in exactly one
  (Washington for WA211), else the only area.

`makeGuide` (`shared/serverActions/guides/makeGuide.ts`) makes a guide. It
runs `protectAction` with the `print` route (bot policy and the per-visitor
print rate limit) and takes the tenant from the request host, never from
the browser. It accepts only a published template of that tenant and one of
its listed areas, then calls Norse-API with the template's searches in the
chosen locale. Norse-API lists each section nearest first (see "Resolving a
guide").

The PDF is rendered in the browser with the printable directory components
(`PDFPrintableDirectory`, line listing, `guideToPdfData`):

- **Cover:** the tenant logo, the guide name, the area, the guide's
  description, "In this guide" with each section and how many places it
  lists, and a reminder to call before going. The cover's words come from
  `guides.json` `pdf.*` in the guide's language.
- **Header and footer:** the logo, the guide name in the centre and the
  area at the right (the shared header's `endText` piece), the site and
  date in the footer.
- **Sections:** empty ones are left out. Two columns fill row by row
  (`columnFlow="rows"`; printable directories keep `columns`, the first
  half down the left), so every page keeps the nearest-first order and a
  row never splits across pages.

The renderer (`components/guide-pdf.tsx`, with `@react-pdf/renderer`) is
loaded only when a visitor makes a guide; it starts loading while the
guide is made. The Guides page's first load carries none of it.

Guide data reaches the app through the CMS bridge (`@/lib/cms/guides`,
`getGuides` and `getGuideTemplateForPreview`), served by the CMS internal
routes `/api/internal/guides/list` and `/api/internal/guides/template`
(`src/payload/services/guides.ts`). Searches never reach the browser.
Both read with `fallbackLocale: 'en'` (the CMS has fallback off), so a
guide whose translation hasn't landed yet shows and makes in English: an
empty section heading would make Norse-API answer 400.

## Ready-made guides

A template's **Ready-made areas** (counties and cities from the tenant's
area list) are where it is offered as a one-click download, as Helpline
Center lists its regional guides.

**Job.** `checkReadyMadeGuides` (`src/payload/jobs/`, logic in
`src/payload/services/guidesReadyMade.ts`, queue `guides`) runs nightly at
04:00 for every tenant with guides on. For each published guide and each of
its ready-made areas still in the area list, it makes the guide in the
tenant's default locale with every section, through the same
`resolveGuide` as a visitor (`features/guides/server/resolve-guide.ts`),
but never caches it (`store: false`): with many tenants, guides and areas,
most made guides would never be asked for. The first download or page
view of a guide makes and caches it (6 h); a check after a save reuses
guides visitors cached. It stores the pairs with at least one place in
`guide_ready:<tenant>`, a few bytes per pair; a pair
that fails keeps its last result. Pairs run three at a time: each runs
every source of the guide as a Norse-API search.

Then it stores `guide_area_lookup:<tenant>`: for every county and city of
the states in the tenant's area list (Norse-API `GET /regions`, cached a
day as `state_regions:<state>`), the closest listed area: the region
itself, a city's county, else the state; by id, and by state, kind and
name (a name two regions of a state share with different answers is left
out). Both keys live 3 days, so a missed night changes nothing.

A guide template save that changes its status, ready-made areas or
searches, a template delete, and a Resource Directory save that turns
guides on or changes their areas, queue a run for that tenant with
`cached` on (guides visitors cached are reused; only the others search),
unless one is already waiting. Translations change only texts, so they
queue nothing.

**Visitor's area.** The home page and the Guides page read the
`user-pref-*` location cookies the search saves (`getGuidesExtras` in
`features/guides/server/guides-data.ts`, logic in
`features/guides/lib/ready-made.ts`): the picked area
(`user-pref-region-id`) when it is listed, else its lookup entry (a city
not listed gives its county or state); after an address search, which
saves no region id, the city (`user-pref-place`) and then the county
(`user-pref-district`) by name in the saved state (`user-pref-region`).
ZIP areas aren't in the lookup. The lookup is read only when the cookie
doesn't name a listed area.

**Guides page.** Below the cards, "Ready-made guides"
(`ReadyMadeGuides`, `#ready-made`) lists the areas with ready-made guides:
by state (headings only with several), each county followed by its cities,
then cities whose county has none (indented under it). Each area is a row
with its name and its guides as download chips; the visitor's area (or its
county's, for a city without its own) is outlined and marked "Your area".
From seven areas on, a filter narrows them by name. Hidden when there are
none.

Above the cards, `ReadyMadeForVisitor` repeats the visitor's area's guides
as chips under "Ready-made for <area>", with "Other areas" to
`#ready-made`, so a visitor with a saved location downloads in one click.

**Home page.** Under the cards: "Ready-made for Pierce County, WA:" and the
area's guides as chips, for the visitor's area (or its county); else "Browse guides
by area" to `/guides#ready-made` when the tenant has any.

A ready-made link points to the guide's page (see "Guide pages"), so search
engines and a new tab reach it; a click opens the dialog with that area and
makes and downloads the guide at once (`openGuide(id, area, { start: true })`).

## Guide pages

Every ready-made guide with places has a web page that search engines
index, listed in the XML sitemap:

```text
/guides/{guide-slug}/{area-slug}            default locale
/{locale}/guides/{guide-slug}/{area-slug}   other locales
/guides/food-help/tacoma-wa
/es/guides/ayuda-alimentaria/tacoma-wa
```

**Addresses** (`features/guides/lib/guide-pages.ts`). The guide slug is the
template's `slug` field in the page's locale. It is filled from the name
the first time a locale is saved (a new guide, or the translation job's
first save there), made unique among the tenant's guides with `-2`, `-3`;
an editor may change it (lowercase words and single hyphens, unique per
tenant and locale). Renaming a guide keeps its slug, so its addresses stay.
A locale without one (a name with no Latin letters: Amharic, Korean,
Russian, Chinese) uses the default locale's slug. A changed slug joins the
hidden `oldSlugs` field (all locales together). The page answers 308 to
the current address for a guide's slug in another locale or an old slug;
a current slug wins over another guide's old one. The area slug is the
landing pages' region slug (`placeSlug`: `washington`, `pierce-county-wa`,
`tacoma-wa`). Anything else 404s: guides off, an unknown guide or area, or
a pair that is not ready-made with places in the last check
(`guide_ready`). The guide list (`getGuides`, cached as `guides:`) carries
each guide's `slug` and `aliases` (its other locales' and old slugs), so a
page view needs no other lookup.

**The page** (`[locale]/(rest)/guides/[guide]/[area]/page.tsx`,
`GuideAreaPage`, data in `server/guide-page-data.ts`) is rendered on the
server: "Food help in Tacoma", the guide's description, the date it was
made and the call-first note, Download PDF (makes and downloads at once)
and "Choose sections or language" (the dialog on that area), the sections
with their place counts, then each section's places as cards (name linking
to the resource page, address, phone, website). A section with exactly one
search ends with "See more": that search on `/search` for the page's area,
written as a landing page writes its search (`guideSectionSearchHrefs`:
query, the section heading as the query label, the area as location and
`region`). Sections combining several searches have none: no single search
shows what they list. Under them, the area's
other ready-made guides and the guide's other ready-made areas, so every
guide page is reachable from the Guides page and from each other. Arcjet
checks it first (`protectPage`), as landing pages.

**Content and cost.** The page shows the same made guide a download gets
(every section, `getGuidePageContent` → `resolveGuide`), but keeps only
what it shows: each place's id, name, address, phone and website
(`guide_page:<tenant>:<locale>:<hash>`, about 4–8 KB gzipped instead of
75–475 KB for the full guide), in memory for 15 minutes and in Redis for 6
hours, keyed by the guide's searches like `guide_content`. A view reads it
from memory, else Redis; the first view in 6 h reads the made guide a
download cached, or makes it (about 4 s). The place cards' icons are SVG
symbols drawn once per page.

**Search engines.** Canonical and hreflang on the canonical host
(`landingMetadata`). The locales are the landing pages' "Languages for
search engines" (Landing Pages tab; the default locale when none is
picked): only those get hreflang and sitemap URLs, other locales are
`noindex, nofollow`. `/sitemap.xml` lists `/sitemaps/guides-{n}.xml`
between the landing and resource files (`getGuideSitemapUrls` in
`features/landing-pages/server/sitemaps.ts`), with the ready-made check's
time as `lastmod`. Like every sitemap it is served only where crawlers are
allowed (`shouldBlockCrawlers`: production with
`NEXT_PUBLIC_ALLOW_SEARCH_ENGINES=true`, tenant not `noindex`); elsewhere
the pages carry the deployment's `noindex, nofollow`.

**HTML sitemap.** `/sitemap` ends with a "Guides" section
(`GuidesSitemap`, data from `getGuideSitemapGroups`): a link to the Guides
page, then each guide's ready-made areas laid out like a topic's sitemap
page (counties A–Z, their cities indented under them, cities whose county
has no page last), every link visible. It uses the landing pages' locale
rule (a locale search engines are not pointed to lists the default
locale's pages and is `noindex`). With guides on, `/sitemap` and its footer
link exist even without landing pages (`getHtmlSitemap` in
`features/landing-pages/server/html-sitemap.ts`); `/sitemap/{topic}` still
needs landing pages.

Not done: links between a guide page and the landing pages of the same
area.

## Caching

| Key                                         | Where                | How long | Cleared                                       |
| ------------------------------------------- | -------------------- | -------- | --------------------------------------------- |
| `guides:<tenant>:<locale>` (list and areas) | memory 1 min + Redis | 1 h      | on any guide template or Resource Directory save |
| `guide_template:<tenant>:<locale>:<id>`     | memory 1 min + Redis | 1 h      | same                                          |
| `guide_content:v2:<tenant>:<locale>:<hash>` | Redis                | 6 h      | never: the hash covers the searches, area and sections, so an edit makes a new key; written by visitors only |
| `guide_page:<tenant>:<locale>:<hash>`       | memory 15 min + Redis | 6 h     | same; a guide page's places |
| `guide_ready:<tenant>`                      | memory 1 min + Redis | 3 days   | replaced by each ready-made check; the app never writes it |
| `guide_area_lookup:<tenant>`                | memory 1 min + Redis | 3 days   | same                                          |

`guide_content` keeps only what the PDF and the guide page show of each
resource (`toPrintPreview`, `shared/utils/listResource.ts`), never its service
area outline.

`clearGuidesCache` (`src/payload/services/guidesCache.ts`) runs from the
guide templates' `afterChange`/`afterDelete` hooks and the Resource
Directory's `revalidateCache`. Translations are saved through
`payload.update`, so they clear it too, even though they put back the
template's `updatedAt`.

## Code

- `src/payload/collections/ResourceDirectories/tabs/guides.ts` — the tab.
- `src/payload/collections/Guides/` — the collection and its admin components.
- `src/payload/jobs/translateGuideTemplate.ts` — the translation task.
- `src/payload/utilities/validateRegions.ts` — region list validation shared
  with the Landing Pages tab.
- `src/app/(app)/features/guides/` — the public app: components, view
  models (`lib/types.ts`), PDF data (`lib/guide-pdf-data.ts`) and renderer
  (`components/guide-pdf.tsx`), cached reads (`server/guides-data.ts`).
- `src/app/(app)/shared/serverActions/guides/makeGuide.ts` — makes a guide
  (`features/guides/server/resolve-guide.ts`, shared with the job).
- `src/payload/jobs/checkReadyMadeGuides.ts`,
  `src/payload/services/guidesReadyMade.ts` — the ready-made job;
  `features/guides/lib/ready-made.ts` — area lookup and ready-made lists.
- `src/lib/cms/guides.ts`, `src/payload/services/guides.ts`,
  `src/app/(payload)/api/internal/guides/` — the CMS bridge.
- `public/locales/*/guides.json` — the strings (`npm run sync-translations --
  guides.json` translates new English ones). Machine-translated, with the
  wrong readings found for WA211's languages corrected by hand; the sync
  keeps existing strings. Counted strings need every plural form of the
  language (`_few`, `_many`… in Russian, Ukrainian, Polish, Croatian and
  Arabic), which the sync does not add: a missing form shows in English.
- `features/guides/lib/guide-pages.ts`, `server/guide-page-data.ts`,
  `components/guide-area-page.tsx`, `[locale]/(rest)/guides/[guide]/[area]/`
  — guide pages; `sitemaps/[file]/route.ts` serves `guides-{n}.xml`.
- `tests/guides-pdf-data.test.ts`, `tests/guides-ready-made.test.ts`,
  `tests/guides-pages.test.ts`.
- `e2e/guides.spec.ts` (project `guides`, helpers `e2e/helpers/guides.ts`):
  making and downloading, share links, the home section and ready-made
  guides, for tenants with a `guides` fixture (`e2e/AGENTS.md`). Test ids:
  `guide-card` (`data-guide`), `guide-dialog`, `guide-area` (`data-area`),
  `guide-area-picker`, `guide-area-search`,
  `guide-download`, `guide-making`, `guide-ready` (`data-places`),
  `guide-error`, `home-guides`, `home-ready-made` (`data-area`),
  `ready-made-guides`, `ready-made-visitor` (`data-area`),
  `ready-made-area` (`data-area`, `data-yours`), `ready-made-guide`
  (`data-guide`), `guide-page-section`, `guide-page-place`,
  `guide-page-download`.
- Migration `20261217_200112_printable_guides`.
